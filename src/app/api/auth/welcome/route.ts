import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { sendWelcomeEmail } from "@/lib/email-service";
import { checkRateLimit, getClientIdentifier } from "@/lib/rate-limit";

export async function POST(request: Request) {
    try {
        const clientId = getClientIdentifier(request, "welcome-email");
        const rl = checkRateLimit("welcome-email", clientId, 10);
        if (!rl.allowed) {
            return NextResponse.json({ success: false, error: rl.errorMessage }, { status: 429 });
        }

        const body = await request.json();
        const userId = String(body?.userId || "").trim();
        const email = String(body?.email || "").trim().toLowerCase();
        const clubName = body?.clubName ? String(body.clubName).trim() : null;
        const recipientName = body?.recipientName ? String(body.recipientName).trim() : null;
        const role = String(body?.role || "manager").trim().toLowerCase();

        if (!userId || !email || !email.includes("@")) {
            return NextResponse.json({ success: false, error: "Missing user details" }, { status: 400 });
        }

        const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
        if (serviceKey && process.env.NEXT_PUBLIC_SUPABASE_URL) {
            const supabaseAdmin = createClient(
                process.env.NEXT_PUBLIC_SUPABASE_URL,
                serviceKey
            );
            const { data: userLookup, error: lookupErr } =
                await supabaseAdmin.auth.admin.getUserById(userId);
            if (lookupErr || !userLookup?.user) {
                return NextResponse.json({ success: false, error: "User not found" }, { status: 404 });
            }
            const authUser = userLookup.user;
            if ((authUser.email || "").trim().toLowerCase() !== email) {
                return NextResponse.json({ success: false, error: "Email mismatch" }, { status: 403 });
            }
            if (authUser.user_metadata?.welcome_email_sent) {
                return NextResponse.json({ success: true, alreadySent: true });
            }

            // Only allow unauthenticated welcome trigger for accounts created within the last 30 minutes
            const createdMs = authUser.created_at ? Date.parse(authUser.created_at) : Date.now();
            if (!Number.isNaN(createdMs) && Date.now() - createdMs > 30 * 60 * 1000) {
                return NextResponse.json({ success: false, error: "Signup window expired" }, { status: 403 });
            }

            const sent = await sendWelcomeEmail({
                to: email,
                clubName: clubName || authUser.user_metadata?.club_name || null,
                recipientName:
                    recipientName ||
                    authUser.user_metadata?.first_name ||
                    authUser.user_metadata?.full_name ||
                    null,
                role,
                siteOrigin: request.headers.get("origin"),
                dedupeKey: `user:${authUser.id}`,
            });

            if (sent) {
                await supabaseAdmin.auth.admin
                    .updateUserById(authUser.id, {
                        user_metadata: {
                            ...authUser.user_metadata,
                            welcome_email_sent: true,
                            welcome_email_sent_at: new Date().toISOString(),
                        },
                    })
                    .catch(() => {});
            }

            return NextResponse.json({ success: true, emailSent: sent });
        }

        // Fallback if SUPABASE_SERVICE_ROLE_KEY is not set in local dev
        const sent = await sendWelcomeEmail({
            to: email,
            clubName,
            recipientName,
            role,
            siteOrigin: request.headers.get("origin"),
            dedupeKey: `user:${userId}`,
        });

        return NextResponse.json({ success: true, emailSent: sent });
    } catch (err: any) {
        console.error("Welcome email API error:", err);
        return NextResponse.json(
            { success: false, error: err.message || "Could not send welcome email" },
            { status: 500 }
        );
    }
}
