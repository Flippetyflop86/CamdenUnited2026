import { NextResponse } from "next/server";
import { getServerSupabase } from "@/lib/supabase";
import { sendWelcomeEmail, notifyClubManagersOfPlayerSignup } from "@/lib/email-service";
import { checkRateLimit, getClientIdentifier } from "@/lib/rate-limit";
import { getSafeSiteOrigin, hashPlayerPin, isValidUuid } from "@/lib/server-security";
import crypto from "crypto";

import { isFormerPlayer } from "@/lib/utils";

function makeClubSignupKey(clubId: string): string {
    const secret =
        process.env.SUPABASE_SERVICE_ROLE_KEY ||
        process.env.STRIPE_SECRET_KEY ||
        "clubflow-player-portal-secret";
    return crypto
        .createHmac("sha256", secret)
        .update(`club-player-signup:${clubId}`)
        .digest("hex")
        .slice(0, 24);
}

// Verify an invitation token or signed club group link for /signup/player without exposing full player table via client RLS
export async function GET(request: Request) {
    const supabase = getServerSupabase();
    try {
        const { searchParams } = new URL(request.url);
        const token = (searchParams.get("token") || "").trim();
        const clubId = (searchParams.get("club") || "").trim();
        const key = (searchParams.get("key") || "").trim();

        if (clubId && key) {
            const expectedKey = makeClubSignupKey(clubId);
            if (key !== expectedKey) {
                return NextResponse.json({ success: false, error: "Invalid club invite link." }, { status: 403 });
            }

            const [{ data: club }, { data: squadPlayers }] = await Promise.all([
                supabase
                    .from("clubs")
                    .select("id, name, logo, primary_color")
                    .eq("id", clubId)
                    .maybeSingle(),
                supabase
                    .from("players")
                    .select("id, first_name, last_name, position, user_id, notes")
                    .eq("club_id", clubId)
                    .order("first_name", { ascending: true }),
            ]);

            if (!club) {
                return NextResponse.json({ success: false, error: "Club not found." }, { status: 404 });
            }

            const unclaimedPlayers = (squadPlayers || [])
                .filter((p: any) => !p.user_id && !isFormerPlayer(p.notes))
                .map((p: any) => ({
                    id: p.id,
                    first_name: p.first_name,
                    last_name: p.last_name,
                    position: p.position || null,
                }));

            return NextResponse.json({
                success: true,
                club,
                unclaimedPlayers,
            });
        }

        if (!token) {
            return NextResponse.json({ success: false, error: "Missing activation token." }, { status: 400 });
        }

        const { data: player, error: fetchError } = await supabase
            .from("players")
            .select("id, club_id, first_name, last_name, email, activation_expires_at")
            .eq("activation_token", token)
            .maybeSingle();

        if (fetchError || !player) {
            return NextResponse.json({ success: false, error: "Invalid or expired activation link." }, { status: 404 });
        }

        if (player.activation_expires_at && new Date() > new Date(player.activation_expires_at)) {
            return NextResponse.json({ success: false, error: "Invitation link has expired." }, { status: 410 });
        }

        return NextResponse.json({
            success: true,
            player: {
                id: player.id,
                club_id: player.club_id,
                first_name: player.first_name,
                last_name: player.last_name,
                email: player.email,
            },
        });
    } catch (err: any) {
        return NextResponse.json({ success: false, error: err.message || "Activation lookup failed." }, { status: 500 });
    }
}

// Complete /signup/player account linking server-side so RLS never blocks unauthenticated/new players
export async function PUT(request: Request) {
    const supabase = getServerSupabase();
    try {
        const body = await request.json();
        const {
            token,
            clubId,
            key,
            playerId,
            firstName,
            lastName,
            userId,
            email,
        } = body as {
            token?: string;
            clubId?: string;
            key?: string;
            playerId?: string;
            firstName?: string;
            lastName?: string;
            userId?: string;
            email?: string;
        };

        if (!isValidUuid(userId)) {
            return NextResponse.json({ success: false, error: "Missing or invalid user ID." }, { status: 400 });
        }

        const rl = checkRateLimit("player-activate-put", getClientIdentifier(request, userId), 15);
        if (!rl.allowed) {
            return NextResponse.json({ success: false, error: rl.errorMessage }, { status: 429 });
        }

        // Verify userId belongs to a genuine recent Supabase Auth user (or matches Authorization bearer token)
        if (process.env.SUPABASE_SERVICE_ROLE_KEY) {
            const authHeader = request.headers.get("authorization") || "";
            const bearer = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
            if (bearer) {
                const { data: authed } = await supabase.auth.getUser(bearer);
                if (!authed?.user || authed.user.id !== userId) {
                    return NextResponse.json({ success: false, error: "Session user mismatch." }, { status: 403 });
                }
            } else {
                const { data: lookedUp } = await supabase.auth.admin.getUserById(userId);
                if (!lookedUp?.user) {
                    return NextResponse.json({ success: false, error: "User account not found." }, { status: 404 });
                }
                const createdMs = lookedUp.user.created_at ? Date.parse(lookedUp.user.created_at) : 0;
                if (createdMs && Date.now() - createdMs > 30 * 60 * 1000) {
                    return NextResponse.json({ success: false, error: "Activation window expired; please sign in." }, { status: 403 });
                }
                if (
                    email &&
                    lookedUp.user.email &&
                    lookedUp.user.email.trim().toLowerCase() !== email.trim().toLowerCase()
                ) {
                    return NextResponse.json({ success: false, error: "Email mismatch." }, { status: 403 });
                }
            }
        }

        // Branch A: Signed Club Group Invite Link (?club=...&key=...)
        if (clubId && key) {
            if (key !== makeClubSignupKey(clubId)) {
                return NextResponse.json({ success: false, error: "Invalid club invite link." }, { status: 403 });
            }

            const cleanEmail = (email || "").trim().toLowerCase();
            let linkedFirstName = (firstName || "Player").trim();
            let linkedFullName = `${firstName || ""} ${lastName || ""}`.trim() || linkedFirstName;

            if (playerId && playerId !== "__new__") {
                const { data: targetPlayer } = await supabase
                    .from("players")
                    .select("id, club_id, first_name, last_name, user_id, email")
                    .eq("id", playerId)
                    .eq("club_id", clubId)
                    .maybeSingle();

                if (!targetPlayer) {
                    return NextResponse.json({ success: false, error: "Squad profile not found." }, { status: 404 });
                }
                if (targetPlayer.user_id && targetPlayer.user_id !== userId) {
                    return NextResponse.json(
                        { success: false, error: "That squad profile is already linked to an account." },
                        { status: 409 }
                    );
                }

                linkedFirstName = targetPlayer.first_name || linkedFirstName;
                linkedFullName =
                    `${targetPlayer.first_name || ""} ${targetPlayer.last_name || ""}`.trim() ||
                    linkedFullName;
                const { error: updErr } = await supabase
                    .from("players")
                    .update({
                        user_id: userId,
                        email: cleanEmail || targetPlayer.email || null,
                        status: "Registered",
                        activation_token: null,
                        activation_expires_at: null,
                    })
                    .eq("id", targetPlayer.id);
                if (updErr) throw updErr;
            } else {
                const { error: insErr } = await supabase.from("players").insert({
                    club_id: clubId,
                    user_id: userId,
                    first_name: (firstName || "Player").trim(),
                    last_name: (lastName || "").trim(),
                    email: cleanEmail || null,
                    status: "Registered",
                });
                if (insErr) throw insErr;
            }

            const { data: existingMember } = await supabase
                .from("club_members")
                .select("id")
                .eq("club_id", clubId)
                .eq("user_id", userId)
                .maybeSingle();

            if (!existingMember) {
                const { error: memberErr } = await supabase.from("club_members").insert({
                    club_id: clubId,
                    user_id: userId,
                    role: "Player",
                });
                if (memberErr) throw memberErr;
            }

            if (cleanEmail) {
                try {
                    const { data: clubRow } = await supabase
                        .from("clubs")
                        .select("name")
                        .eq("id", clubId)
                        .maybeSingle();
                    await sendWelcomeEmail({
                        to: cleanEmail,
                        clubName: clubRow?.name || null,
                        recipientName: linkedFirstName,
                        role: "player",
                        siteOrigin: getSafeSiteOrigin(request),
                        dedupeKey: `player:${userId}`,
                    });
                } catch {}
            }

            await notifyClubManagersOfPlayerSignup({
                supabase,
                clubId,
                playerName: linkedFullName,
                playerEmail: cleanEmail || null,
                kind: "account",
                siteOrigin: request.headers.get("origin"),
            });

            return NextResponse.json({ success: true });
        }

        if (!token) {
            return NextResponse.json({ success: false, error: "Missing token." }, { status: 400 });
        }

        const { data: player, error: fetchError } = await supabase
            .from("players")
            .select("id, club_id, first_name, last_name, email, activation_expires_at")
            .eq("activation_token", token)
            .maybeSingle();

        if (fetchError || !player) {
            return NextResponse.json({ success: false, error: "Invalid or already used invitation link." }, { status: 404 });
        }

        if (player.activation_expires_at && new Date() > new Date(player.activation_expires_at)) {
            return NextResponse.json({ success: false, error: "Invitation link has expired." }, { status: 410 });
        }

        if (player.email && email && player.email.trim().toLowerCase() !== email.trim().toLowerCase()) {
            return NextResponse.json(
                { success: false, error: "Email address does not match this player invitation." },
                { status: 403 }
            );
        }

        if (player.club_id) {
            const { data: existingMember } = await supabase
                .from("club_members")
                .select("id")
                .eq("club_id", player.club_id)
                .eq("user_id", userId)
                .maybeSingle();

            if (!existingMember) {
                const { error: memberErr } = await supabase.from("club_members").insert({
                    club_id: player.club_id,
                    user_id: userId,
                    role: "Player",
                });
                if (memberErr) throw memberErr;
            }

            const recipientEmail = (email || player.email || "").trim().toLowerCase();
            const { error: playerUpdateErr } = await supabase
                .from("players")
                .update({
                    user_id: userId,
                    email: recipientEmail || player.email || null,
                    status: "Registered",
                    activation_token: null,
                    activation_expires_at: null,
                })
                .eq("id", player.id);

            if (playerUpdateErr) throw playerUpdateErr;

            if (recipientEmail) {
                try {
                    const { data: clubRow } = await supabase
                        .from("clubs")
                        .select("name")
                        .eq("id", player.club_id)
                        .maybeSingle();

                    await sendWelcomeEmail({
                        to: recipientEmail,
                        clubName: clubRow?.name || null,
                        recipientName: player.first_name || "Player",
                        role: "player",
                        siteOrigin: getSafeSiteOrigin(request),
                        dedupeKey: `player:${userId}`,
                    });
                } catch (welcomeErr) {
                    console.warn("Non-blocking player welcome email error:", welcomeErr);
                }
            }

            const fullPlayerName =
                `${player.first_name || ""} ${(player as any).last_name || ""}`.trim() ||
                player.first_name ||
                "Player";
            await notifyClubManagersOfPlayerSignup({
                supabase,
                clubId: player.club_id,
                playerName: fullPlayerName,
                playerEmail: recipientEmail || player.email || null,
                kind: "account",
                siteOrigin: request.headers.get("origin"),
            });
        }

        return NextResponse.json({ success: true });
    } catch (err: any) {
        console.error("Player signup link error:", err);
        return NextResponse.json({ success: false, error: err.message || "Could not link player account." }, { status: 500 });
    }
}

export async function POST(request: Request) {
    const supabase = getServerSupabase();
    try {
        const body = await request.json();
        const { token, pin } = body;

        if (!token || !pin) {
            return NextResponse.json({ success: false, error: "Token and PIN are required" }, { status: 400 });
        }

        if (pin.length !== 4 || !/^\d+$/.test(pin)) {
            return NextResponse.json({ success: false, error: "PIN must be exactly 4 digits" }, { status: 400 });
        }

        // 1. Fetch player by activation token
        const { data: player, error: fetchError } = await supabase
            .from("players")
            .select("*")
            .eq("activation_token", token)
            .single();

        if (fetchError || !player) {
            return NextResponse.json({ success: false, error: "Invalid or expired activation link" }, { status: 400 });
        }

        // 2. Validate expiration date
        if (player.activation_expires_at && new Date() > new Date(player.activation_expires_at)) {
            return NextResponse.json({ success: false, error: "Activation link has expired (48h limit)" }, { status: 400 });
        }

        // 3. Hash PIN securely with salted scrypt KDF
        const pinHash = hashPlayerPin(pin);

        // 4. Generate trusted device token
        const deviceToken = crypto.randomBytes(32).toString("hex");
        const newDevice = {
            token: deviceToken,
            name: "Initial Activated Device",
            trustedAt: new Date().toISOString(),
        };

        const trustedDevices = Array.isArray(player.trusted_devices) ? player.trusted_devices : [];
        trustedDevices.push(newDevice);

        // 5. Update database player entry
        const { error: updateError } = await supabase
            .from("players")
            .update({
                pin_hash: pinHash,
                status: "Active",
                activation_token: null,
                activation_expires_at: null,
                trusted_devices: trustedDevices,
                pin_attempts: 0,
                last_login: new Date().toISOString(),
            })
            .eq("id", player.id);

        if (updateError) {
            return NextResponse.json({ success: false, error: updateError.message }, { status: 500 });
        }

        // 6. Return device token to store in localStorage
        return NextResponse.json({
            success: true,
            playerId: player.id,
            deviceToken,
            playerName: `${player.first_name} ${player.last_name}`,
        });
    } catch (err: any) {
        console.error("Activation route error:", err);
        return NextResponse.json({ success: false, error: err.message }, { status: 500 });
    }
}
