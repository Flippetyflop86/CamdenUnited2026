import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import crypto from "crypto";
import { sendEmail } from "@/lib/email-service";
import { checkRateLimit, getClientIdentifier } from "@/lib/rate-limit";
import { isValidUuid } from "@/lib/server-security";

function getAdminClient() {
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!key) {
        console.warn("SUPABASE_SERVICE_ROLE_KEY environment variable is missing on the server. Falling back to Anon Key.");
        return createClient(
            process.env.NEXT_PUBLIC_SUPABASE_URL!,
            process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
        );
    }
    return createClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        key
    );
}

export async function POST(request: Request) {
    const supabaseAdmin = getAdminClient();
    try {
        const clientId = getClientIdentifier(request, "request-otp");
        const rl = checkRateLimit("request-otp", clientId, 10);
        if (!rl.allowed) {
            return NextResponse.json({ success: false, error: rl.errorMessage }, { status: 429 });
        }

        const body = await request.json();
        const { playerId, purpose } = body; // 'new_device' or 'reset_pin'

        if (!isValidUuid(playerId) || (purpose !== "new_device" && purpose !== "reset_pin")) {
            return NextResponse.json({ success: false, error: "Valid Player ID and purpose are required" }, { status: 400 });
        }

        // 1. Fetch player details
        const { data: player, error: fetchError } = await supabaseAdmin
            .from("players")
            .select("*")
            .eq("id", playerId)
            .single();

        if (fetchError || !player) {
            return NextResponse.json({ success: false, error: "Player not found" }, { status: 404 });
        }

        if (!player.email) {
            return NextResponse.json({ success: false, error: "Player has no registered email. Please contact your coach." }, { status: 400 });
        }

        // Rate limit: enforce a 60-second cooldown between OTP requests for the same player
        if (player.verification_expires_at) {
            const msRemaining = new Date(player.verification_expires_at).getTime() - Date.now();
            // Since OTPs expire after 10 minutes (600,000ms), > 9 minutes remaining means it was requested < 60s ago
            if (msRemaining > 9 * 60 * 1000) {
                const waitSec = Math.ceil((msRemaining - 9 * 60 * 1000) / 1000);
                return NextResponse.json(
                    { success: false, error: `Please wait ${waitSec}s before requesting another verification code.` },
                    { status: 429 }
                );
            }
        }

        // 2. Generate cryptographically random 6-digit OTP
        const otpCode = crypto.randomInt(100000, 1000000).toString();
        const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString(); // 10 minutes

        // 3. Save OTP details to database and reset attempt counter
        const { error: updateError } = await supabaseAdmin
            .from("players")
            .update({
                verification_code: otpCode,
                verification_expires_at: expiresAt,
                pin_attempts: 0
            })
            .eq("id", playerId);

        if (updateError) {
            return NextResponse.json({ success: false, error: updateError.message }, { status: 500 });
        }

        // 4. Send Email containing OTP
        let subject = "ClubFlow Verification Code";
        let bodyText = "";

        if (purpose === "new_device") {
            subject = "New Device Verification Code - ClubFlow";
            bodyText = `Hi ${player.first_name},\n\nWe detected a login attempt from an unknown device. Use the 6-digit code below to trust this device:\n\n👉 ${otpCode}\n\nThis code will expire in 10 minutes. If you did not request this, please contact your coach.`;
        } else {
            subject = "PIN Reset Request - ClubFlow";
            bodyText = `Hi ${player.first_name},\n\nYou have requested to reset your secure Player Portal PIN. Use the verification code below to authorize the change:\n\n👉 ${otpCode}\n\nThis code will expire in 10 minutes.`;
        }

        await sendEmail({
            to: player.email,
            subject,
            text: bodyText
        });

        return NextResponse.json({ success: true, message: "OTP sent successfully" });
    } catch (err: any) {
        console.error("Request OTP error:", err);
        return NextResponse.json({ success: false, error: err.message }, { status: 500 });
    }
}
