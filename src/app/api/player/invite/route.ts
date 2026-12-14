import { NextResponse } from "next/server";
import { getServerSupabase } from "@/lib/supabase";
import { sendEmail } from "@/lib/email-service";
import crypto from "crypto";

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

export async function POST(request: Request) {
    const supabase = getServerSupabase();
    try {
        const authHeader = request.headers.get("Authorization");
        const token = authHeader?.split(" ")[1];
        if (!token) {
            return NextResponse.json({ success: false, error: "Unauthorized: Missing token" }, { status: 401 });
        }

        // 1. Verify user token
        const { data: { user }, error: authError } = await supabase.auth.getUser(token);
        if (authError || !user) {
            return NextResponse.json({ success: false, error: "Unauthorized: Invalid token" }, { status: 401 });
        }

        // 2. Fetch coach club membership role
        const { data: member, error: memberError } = await supabase
            .from("club_members")
            .select("club_id, role")
            .eq("user_id", user.id)
            .single();

        if (memberError || !member) {
            return NextResponse.json({ success: false, error: "Forbidden: Could not verify club membership" }, { status: 403 });
        }

        const roleClean = (member.role || "").toLowerCase();
        if (roleClean !== "manager" && roleClean !== "super admin" && roleClean !== "coach") {
            return NextResponse.json({ success: false, error: "Forbidden: Only coaches/managers can send invites" }, { status: 403 });
        }

        const origin =
            request.headers.get("origin") ||
            process.env.NEXT_PUBLIC_SITE_URL ||
            "https://www.clubflow.org.uk";

        const body = await request.json();

        // Group Spond-style signup link for the entire squad
        if (body?.mode === "club_link") {
            const key = makeClubSignupKey(member.club_id);
            const signupUrl = `${origin}/signup/player?club=${encodeURIComponent(member.club_id)}&key=${key}`;
            return NextResponse.json({
                success: true,
                signupUrl,
            });
        }

        const { playerId, email, mobileNumber } = body;

        if (!playerId) {
            return NextResponse.json({ success: false, error: "Missing playerId" }, { status: 400 });
        }

        // 3. Confirm player belongs to the same club
        const { data: player, error: playerFetchError } = await supabase
            .from("players")
            .select("*")
            .eq("id", playerId)
            .single();

        if (playerFetchError || !player) {
            return NextResponse.json({ success: false, error: "Player not found" }, { status: 404 });
        }

        if (player.club_id !== member.club_id) {
            return NextResponse.json({ success: false, error: "Forbidden: Player is in a different club" }, { status: 403 });
        }

        // 4. Generate token and expiry (7 days)
        const activationToken = crypto.randomBytes(32).toString("hex");
        const activationExpiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
        const cleanEmail = (email || player.email || "").trim();

        // 5. Update player entry
        const updatePayload: Record<string, any> = {
            activation_token: activationToken,
            activation_expires_at: activationExpiresAt,
            status: player.user_id ? "Registered" : "Pending Activation",
        };
        if (cleanEmail) updatePayload.email = cleanEmail;
        if (mobileNumber) updatePayload.mobile_number = mobileNumber;

        const { error: updateError } = await supabase
            .from("players")
            .update(updatePayload)
            .eq("id", playerId);

        if (updateError) {
            return NextResponse.json({ success: false, error: updateError.message }, { status: 500 });
        }

        const activationUrl = `${origin}/signup/player?token=${activationToken}`;
        let emailSent = false;

        if (cleanEmail) {
            const emailText = `Welcome to ClubFlow!\n\nYour club has invited you to create your ClubFlow Player Account for ${player.first_name} ${player.last_name}.\n\nOnce signed in, you can pay subs & fines, confirm availability, and view upcoming fixtures in seconds.\n\nClick below to set up your login:\n${activationUrl}`;
            try {
                await sendEmail({
                    to: cleanEmail,
                    subject: `Join Your Club on ClubFlow`,
                    text: emailText,
                });
                emailSent = true;
            } catch {}
        }

        return NextResponse.json({
            success: true,
            activationUrl,
            emailSent,
            message: emailSent ? "Invite email sent" : "Invite link created",
        });
    } catch (err: any) {
        console.error("Invite route error:", err);
        return NextResponse.json({ success: false, error: err.message }, { status: 500 });
    }
}
