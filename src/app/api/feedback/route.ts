import { NextResponse } from "next/server";
import { getServerSupabase } from "@/lib/supabase";
import { sendEmail, isEmailConfigured } from "@/lib/email-service";

export async function POST(request: Request) {
    try {
        const body = await request.json().catch(() => ({}));
        const category = String(body.category || "Bug").slice(0, 40);
        const message = String(body.message || "").trim().slice(0, 3000);
        const pageUrl = String(body.pageUrl || "").slice(0, 300);
        const contactEmail = String(body.contactEmail || "").trim().slice(0, 160);
        const clubName = String(body.clubName || "").trim().slice(0, 120);
        const clubId = body.clubId ? String(body.clubId).slice(0, 64) : undefined;
        const userAgent = request.headers.get("user-agent")?.slice(0, 240) || "Unknown";

        if (!message) {
            return NextResponse.json(
                { error: "Please enter a brief description of your feedback or issue." },
                { status: 400 }
            );
        }

        let resolvedEmail = contactEmail;
        let resolvedUserId: string | undefined;

        const token = request.headers.get("Authorization")?.split(" ")[1];
        if (token) {
            try {
                const supabase = getServerSupabase();
                const { data } = await supabase.auth.getUser(token);
                if (data?.user) {
                    resolvedUserId = data.user.id;
                    resolvedEmail = resolvedEmail || data.user.email || "";
                }
            } catch {}
        }

        console.log(
            "[ClubFlow Tester Feedback]",
            JSON.stringify({
                ts: new Date().toISOString(),
                category,
                pageUrl,
                clubId,
                clubName,
                userId: resolvedUserId,
                email: resolvedEmail,
                message,
                userAgent,
            })
        );

        const recipient =
            process.env.FEEDBACK_EMAIL ||
            process.env.SMTP_USER ||
            "leon_louis@hotmail.co.uk";

        let emailSent = false;
        if (isEmailConfigured() && recipient) {
            emailSent = await sendEmail({
                to: recipient,
                subject: `[ClubFlow ${category}] ${clubName || "Tester"} — ${pageUrl || "/"}`,
                text: [
                    `Category: ${category}`,
                    `From: ${resolvedEmail || "Anonymous tester"}`,
                    `Club: ${clubName || "N/A"} (${clubId || "N/A"})`,
                    `Page: ${pageUrl || "N/A"}`,
                    `Device: ${userAgent}`,
                    "",
                    "Message:",
                    message,
                ].join("\n"),
            });
        }

        return NextResponse.json({ ok: true, emailSent });
    } catch (err: any) {
        return NextResponse.json(
            { error: err?.message || "Failed to submit feedback." },
            { status: 500 }
        );
    }
}
