import nodemailer from "nodemailer";

interface EmailPayload {
    to: string;
    subject: string;
    text: string;
    html?: string;
}

export interface WelcomeEmailPayload {
    to: string;
    clubName?: string | null;
    recipientName?: string | null;
    role?: "manager" | "coach" | "staff" | "player" | string;
    siteOrigin?: string | null;
    dedupeKey?: string | null;
}

const sentWelcomeKeys = new Set<string>();

function escapeHtml(raw: string): string {
    return String(raw || "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

export function isEmailConfigured(): boolean {
    return Boolean(
        process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS
    );
}

export async function sendEmail({ to, subject, text, html }: EmailPayload): Promise<boolean> {
    const host = process.env.SMTP_HOST;
    const port = process.env.SMTP_PORT ? parseInt(process.env.SMTP_PORT) : 587;
    const user = process.env.SMTP_USER;
    const pass = process.env.SMTP_PASS;
    const from = process.env.SMTP_FROM || '"ClubFlow" <noreply@clubflow.org.uk>';

    if (!host || !user || !pass) {
        console.warn(
            `[Email Service] SMTP credentials not configured (SMTP_HOST / SMTP_USER / SMTP_PASS missing). Skipping email to ${to} (${subject}).`
        );
        return false;
    }

    try {
        const transporter = nodemailer.createTransport({
            host,
            port,
            secure: port === 465,
            auth: {
                user,
                pass,
            },
        });

        await transporter.sendMail({
            from,
            to,
            subject,
            text,
            html: html || text.replace(/\n/g, "<br>"),
        });

        return true;
    } catch (error) {
        console.error("Failed to send email via SMTP:", error);
        // Fallback to console in case of failure to not block test flow
        console.log("\n=======================================================");
        console.log(`[SMTP FAIL MOCK FALLBACK] EMAIL DETAILED BELOW`);
        console.log(`To: ${to}`);
        console.log(`Subject: ${subject}`);
        console.log(`Body:\n${text}`);
        console.log("=======================================================\n");
        return false;
    }
}

export async function sendWelcomeEmail({
    to,
    clubName,
    recipientName,
    role = "manager",
    siteOrigin,
    dedupeKey,
}: WelcomeEmailPayload): Promise<boolean> {
    const cleanEmail = String(to || "").trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes("@")) return false;

    const memoryKey = (dedupeKey || `${cleanEmail}:${role}`).toLowerCase();
    if (sentWelcomeKeys.has(memoryKey)) {
        return true;
    }
    sentWelcomeKeys.add(memoryKey);

    const rawOrigin =
        process.env.NEXT_PUBLIC_SITE_URL ||
        siteOrigin ||
        "https://www.clubflow.org.uk";
    const baseUrl = /localhost|127\.0\.0\.1/i.test(rawOrigin)
        ? "https://www.clubflow.org.uk"
        : rawOrigin.replace(/\/$/, "");

    const normalizedRole = String(role || "manager").trim().toLowerCase();
    const isPlayer = normalizedRole === "player";
    const isStaff = !isPlayer && normalizedRole !== "manager";

    const cleanClub = String(clubName || "").trim() || "Your Club";
    const cleanName =
        String(recipientName || "").trim() ||
        (isPlayer ? "Player" : "Coach");

    const safeClub = escapeHtml(cleanClub);
    const safeName = escapeHtml(cleanName);
    const safeEmail = escapeHtml(cleanEmail);
    const roleLabel = isPlayer
        ? "Player"
        : isStaff
          ? String(role).charAt(0).toUpperCase() + String(role).slice(1)
          : "Club Manager";
    const safeRole = escapeHtml(roleLabel);

    const subject = isPlayer
        ? `Welcome to ClubFlow — Your Player Account is Ready`
        : isStaff
          ? `Welcome to ClubFlow — You've joined ${cleanClub}`
          : `Welcome to ClubFlow — ${cleanClub} is signed up & ready`;

    const ctaUrl = isPlayer ? `${baseUrl}/login` : `${baseUrl}/dashboard`;
    const ctaLabel = isPlayer
        ? "Open Player Portal"
        : `Open ${cleanClub} Hub`;

    const text = isPlayer
        ? [
              `Hi ${cleanName},`,
              ``,
              `Welcome to ClubFlow! Your player account (${cleanEmail})${clubName ? ` for ${cleanClub}` : ""} is now active.`,
              ``,
              `With ClubFlow you can:`,
              `• Confirm your training & matchday availability in one tap`,
              `• View upcoming fixtures, kick-off times & venues`,
              `• Keep your player profile & squad details up to date`,
              ``,
              `Sign in anytime here:`,
              `${ctaUrl}`,
              ``,
              `— The ClubFlow Team`,
          ].join("\n")
        : isStaff
          ? [
                `Hi ${cleanName},`,
                ``,
                `Welcome to ClubFlow! Your ${roleLabel} account (${cleanEmail}) is now connected to ${cleanClub}.`,
                ``,
                `Open your club hub anytime to manage squad availability, training sessions, matchday lineups, and opposition scouting:`,
                `${ctaUrl}`,
                ``,
                `Bookmark ${baseUrl}/login for quick access on your phone or laptop.`,
                ``,
                `— The ClubFlow Team`,
            ].join("\n")
          : [
                `Welcome to ClubFlow!`,
                ``,
                `You're all signed up — your manager account (${cleanEmail}) and workspace for ${cleanClub} are live.`,
                ``,
                `3 quick steps to get matchday-ready:`,
                `1. Sync your League Table & Fixtures — Paste your FA Full-Time link to pull standings & upcoming games automatically.`,
                `2. Add your Squad & Positions — Set up your players so you can pick your Starting XI and export walk-out videos in seconds.`,
                `3. Scout Saturday's Opposition — Paste any FA Full-Time team link in Opposition Hub for an instant visual scouting card.`,
                ``,
                `Open your ${cleanClub} hub here:`,
                `${ctaUrl}`,
                ``,
                `Bookmark ${baseUrl}/login anytime to sign back in.`,
                ``,
                `Spend less time organising. More time coaching.`,
                `— The ClubFlow Team`,
            ].join("\n");

    const checklistHtml = isPlayer
        ? `
            <div style="margin: 0 0 22px; space-y: 8px;">
                <p style="margin: 0 0 10px; font-size: 12px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.08em; color: #94a3b8;">
                    What You Can Do Inside ClubFlow
                </p>
                <div style="background: #131b2e; border: 1px solid #1e293b; border-radius: 12px; padding: 14px 16px; font-size: 13px; color: #e2e8f0; line-height: 1.6;">
                    <div>✓ <strong>1-Tap Availability</strong> — Confirm training &amp; matchday selection in seconds</div>
                    <div style="margin-top: 6px;">✓ <strong>Upcoming Fixtures</strong> — Check kick-off times, venues &amp; results</div>
                    <div style="margin-top: 6px;">✓ <strong>Squad Updates</strong> — Stay synced with your coaches all season</div>
                </div>
            </div>
        `
        : `
            <div style="margin: 0 0 22px;">
                <p style="margin: 0 0 10px; font-size: 12px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.08em; color: #94a3b8;">
                    ${isStaff ? "Inside Your Club Workspace" : "3 Quick Steps to Get Match-Ready"}
                </p>
                <div style="background: #131b2e; border: 1px solid #1e293b; border-radius: 12px; padding: 14px 16px; font-size: 13px; color: #e2e8f0; line-height: 1.65;">
                    <div><strong style="color:#34d399;">1. Sync League &amp; Fixtures</strong> — Connect your FA Full-Time link for live standings &amp; schedule updates.</div>
                    <div style="margin-top: 8px;"><strong style="color:#38bdf8;">2. Squad &amp; Starting XI</strong> — Add player positions, build tactical lineups &amp; export walk-out videos.</div>
                    <div style="margin-top: 8px;"><strong style="color:#fbbf24;">3. Instant Opposition Scout</strong> — Paste Saturday&apos;s opponent link for a 3-second scouting card.</div>
                </div>
            </div>
        `;

    const html = `
        <div style="font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; background: #0b101d; color: #f8fafc; border-radius: 16px; overflow: hidden; border: 1px solid #1e293b;">
            <div style="height: 6px; background: linear-gradient(90deg, #10b981, #38bdf8, #f59e0b);"></div>
            <div style="padding: 28px 24px;">
                <p style="margin: 0 0 8px; font-size: 11px; font-weight: 800; letter-spacing: 0.12em; text-transform: uppercase; color: #34d399;">
                    Welcome to ClubFlow
                </p>
                <h1 style="margin: 0 0 10px; font-size: 22px; font-weight: 900; color: #ffffff; line-height: 1.3;">
                    ${
                        isPlayer
                            ? `You&apos;re signed up, ${safeName}!`
                            : isStaff
                              ? `You&apos;ve joined ${safeClub} on ClubFlow`
                              : `You&apos;re signed up! ${safeClub} is ready.`
                    }
                </h1>
                <p style="margin: 0 0 20px; font-size: 14px; color: #cbd5e1; line-height: 1.55;">
                    ${
                        isPlayer
                            ? "Your ClubFlow player account is active and ready for the season."
                            : "Your ClubFlow account is confirmed and your private club hub is live. Spend less time on football admin and more time coaching."
                    }
                </p>

                <div style="background: #111827; border: 1px solid #1f2937; border-radius: 12px; padding: 14px 16px; margin-bottom: 20px;">
                    <table style="width: 100%; border-collapse: collapse; font-size: 13px; color: #e2e8f0;">
                        ${
                            clubName
                                ? `<tr>
                                    <td style="padding: 5px 0; color: #94a3b8;">Club</td>
                                    <td style="padding: 5px 0; text-align: right; font-weight: 800; color: #ffffff;">${safeClub}</td>
                                   </tr>`
                                : ""
                        }
                        <tr>
                            <td style="padding: 5px 0; color: #94a3b8;">Signed-Up Email</td>
                            <td style="padding: 5px 0; text-align: right; font-weight: 700; color: #34d399;">${safeEmail}</td>
                        </tr>
                        <tr>
                            <td style="padding: 5px 0; color: #94a3b8;">Account Role</td>
                            <td style="padding: 5px 0; text-align: right; font-weight: 700; color: #e2e8f0;">${safeRole}</td>
                        </tr>
                    </table>
                </div>

                ${checklistHtml}

                <div style="text-align: center; margin-bottom: 18px;">
                    <a href="${ctaUrl}" style="display: inline-block; background: #10b981; color: #050914; text-decoration: none; font-weight: 900; font-size: 14px; padding: 12px 26px; border-radius: 10px;">
                        ${escapeHtml(ctaLabel)} &rarr;
                    </a>
                </div>

                <p style="margin: 0; font-size: 12px; color: #64748b; text-align: center; line-height: 1.5;">
                    Sign in anytime at <a href="${baseUrl}/login" style="color: #94a3b8;">${baseUrl}/login</a>
                </p>
            </div>
        </div>
    `;

    const sent = await sendEmail({
        to: cleanEmail,
        subject,
        text,
        html,
    });

    if (!sent) {
        // Allow retry if SMTP failed transiently
        sentWelcomeKeys.delete(memoryKey);
    }

    return sent;
}

export interface PlayerSignupAlertEvent {
    id: string;
    playerName: string;
    playerEmail?: string | null;
    kind: "account" | "registration";
    signedUpAt: string;
}

/**
 * Records a Dashboard signup alert (`documents.category = 'PLAYER_SIGNUP_ALERTS'`) and emails
 * all Managers / Coaches / Super Admins of the club whenever a player signs up or registers.
 */
export async function notifyClubManagersOfPlayerSignup({
    supabase,
    clubId,
    playerName,
    playerEmail,
    kind = "account",
    siteOrigin,
}: {
    supabase: any;
    clubId: string;
    playerName: string;
    playerEmail?: string | null;
    kind?: "account" | "registration";
    siteOrigin?: string | null;
}): Promise<void> {
    if (!supabase || !clubId || !playerName) return;

    const nowIso = new Date().toISOString();
    const cleanPlayerName = playerName.trim();
    const cleanPlayerEmail = (playerEmail || "").trim() || null;

    // 1. Persist Dashboard Alert Event in `documents` (`category = 'PLAYER_SIGNUP_ALERTS'`)
    try {
        const { data: existingDocs } = await supabase
            .from("documents")
            .select("id, url")
            .eq("club_id", clubId)
            .eq("category", "PLAYER_SIGNUP_ALERTS")
            .order("created_at", { ascending: false })
            .limit(1);

        const existingDoc = existingDocs?.[0] || null;
        let events: PlayerSignupAlertEvent[] = [];
        let dismissedIds: string[] = [];

        if (existingDoc?.url) {
            try {
                const parsed = JSON.parse(existingDoc.url);
                if (Array.isArray(parsed?.events)) events = parsed.events;
                if (Array.isArray(parsed?.dismissedIds)) dismissedIds = parsed.dismissedIds;
            } catch {}
        }

        const newEvent: PlayerSignupAlertEvent = {
            id: `ps_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
            playerName: cleanPlayerName,
            playerEmail: cleanPlayerEmail,
            kind,
            signedUpAt: nowIso,
        };

        const nextPayload = JSON.stringify({
            events: [newEvent, ...events].slice(0, 30),
            dismissedIds: dismissedIds.slice(-60),
            updatedAt: nowIso,
        });

        if (existingDoc?.id) {
            await supabase
                .from("documents")
                .update({ url: nextPayload, name: "Player Signup Alerts" })
                .eq("id", existingDoc.id);
        } else {
            await supabase.from("documents").insert({
                club_id: clubId,
                name: "Player Signup Alerts",
                type: "JSON",
                category: "PLAYER_SIGNUP_ALERTS",
                url: nextPayload,
            });
        }
    } catch (docErr) {
        console.warn("Non-blocking player signup dashboard alert store error:", docErr);
    }

    // 2. Send Email Notification to Club Managers / Coaches
    try {
        const [{ data: clubRow }, { data: members }] = await Promise.all([
            supabase.from("clubs").select("name").eq("id", clubId).maybeSingle(),
            supabase.from("club_members").select("user_id, role").eq("club_id", clubId),
        ]);

        const clubName = String(clubRow?.name || "Your Club").trim();
        const staffMembers = (members || []).filter((m: any) => {
            const r = String(m?.role || "").toLowerCase();
            return r === "manager" || r === "super admin" || r === "coach";
        });

        const managerEmails = new Set<string>();
        for (const m of staffMembers) {
            if (!m?.user_id) continue;
            try {
                const { data: userRes } = await supabase.auth.admin.getUserById(m.user_id);
                const em = (userRes?.user?.email || "").trim().toLowerCase();
                if (em && em.includes("@") && em !== (cleanPlayerEmail || "").toLowerCase()) {
                    managerEmails.add(em);
                }
            } catch {}
        }

        if (managerEmails.size === 0) return;

        const rawOrigin =
            process.env.NEXT_PUBLIC_SITE_URL ||
            siteOrigin ||
            "https://www.clubflow.org.uk";
        const baseUrl = /localhost|127\.0\.0\.1/i.test(rawOrigin)
            ? "https://www.clubflow.org.uk"
            : rawOrigin.replace(/\/$/, "");

        const actionHeading =
            kind === "registration"
                ? `${cleanPlayerName} submitted a squad registration`
                : `${cleanPlayerName} created their ClubFlow Player Account`;
        const targetHref = kind === "registration" ? `${baseUrl}/squad` : `${baseUrl}/dashboard`;
        const subject = `✅ ${cleanPlayerName} joined ${clubName} on ClubFlow`;

        const text = [
            `New Player Signup — ${clubName}`,
            "",
            `${actionHeading}.`,
            cleanPlayerEmail ? `Email: ${cleanPlayerEmail}` : "",
            "",
            kind === "registration"
                ? `Review their squad profile here: ${targetHref}`
                : `They can now RSVP for fixtures & training and settle subs & fines from their account: ${targetHref}`,
        ]
            .filter(Boolean)
            .join("\n");

        const safePlayer = escapeHtml(cleanPlayerName);
        const safeClub = escapeHtml(clubName);
        const safePlayerEmail = cleanPlayerEmail ? escapeHtml(cleanPlayerEmail) : "";

        const html = `
            <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; max-width: 540px; margin: 0 auto; background: #ffffff; color: #0f172a; border-radius: 16px; overflow: hidden; border: 1px solid #e2e8f0;">
                <div style="background: #10b981; height: 6px;"></div>
                <div style="padding: 24px 24px 22px;">
                    <div style="font-size: 11px; font-weight: 800; letter-spacing: 0.08em; text-transform: uppercase; color: #059669; margin-bottom: 6px;">
                        New Player Signup • ${safeClub}
                    </div>
                    <h2 style="margin: 0 0 8px; font-size: 20px; font-weight: 800; color: #0f172a;">
                        ${escapeHtml(actionHeading)}
                    </h2>
                    <p style="margin: 0 0 18px; font-size: 14px; line-height: 1.55; color: #475569;">
                        ${
                            kind === "registration"
                                ? `${safePlayer} filled out your squad registration link and is ready for review on ClubFlow.`
                                : `${safePlayer} is now linked to ${safeClub} and ready for availability RSVPs, fixtures, and subs &amp; fines.`
                        }
                    </p>
                    <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 12px 14px; margin-bottom: 18px; font-size: 13px;">
                        <div><strong>Player:</strong> ${safePlayer}</div>
                        ${safePlayerEmail ? `<div style="margin-top: 4px;"><strong>Email:</strong> ${safePlayerEmail}</div>` : ""}
                    </div>
                    <a href="${targetHref}" style="display: inline-block; background: #dc2626; color: #ffffff; text-decoration: none; font-weight: 800; font-size: 13px; padding: 10px 20px; border-radius: 10px;">
                        Open ${safeClub} Dashboard &rarr;
                    </a>
                </div>
            </div>
        `;

        for (const toEmail of managerEmails) {
            await sendEmail({
                to: toEmail,
                subject,
                text,
                html,
            });
        }
    } catch (mailErr) {
        console.warn("Non-blocking manager signup email notification error:", mailErr);
    }
}

export async function sendWaitlistEmails({
    email,
    name,
    role,
    clubName,
    contactHandle,
    leagueUrl,
    channel,
    refTag,
    siteOrigin,
}: {
    email: string;
    name?: string | null;
    role?: string | null;
    clubName: string;
    contactHandle?: string | null;
    leagueUrl?: string | null;
    channel?: string | null;
    refTag?: string | null;
    siteOrigin?: string | null;
}): Promise<void> {
    const cleanEmail = String(email || "").trim().toLowerCase();
    const cleanClub = String(clubName || "").trim() || "Your Football Club";
    const cleanName = String(name || "").trim() || "Gaffer";
    const cleanRole = String(role || "").trim() || "Manager";
    const cleanHandle = String(contactHandle || "").trim();
    const cleanLeagueUrl = String(leagueUrl || "").trim();
    const cleanChannel = String(channel || "").trim() || "Direct";
    const cleanRef = String(refTag || "").trim();

    const rawOrigin =
        process.env.NEXT_PUBLIC_SITE_URL ||
        siteOrigin ||
        "https://www.clubflow.org.uk";
    const baseUrl = /localhost|127\.0\.0\.1/i.test(rawOrigin)
        ? "https://www.clubflow.org.uk"
        : rawOrigin.replace(/\/$/, "");

    // 1. Confirmation email to the prospective manager
    if (cleanEmail && cleanEmail.includes("@")) {
        const subject = `You're on the ClubFlow January Launch Waitlist — ${cleanClub}`;
        const text = [
            `Hi ${cleanName},`,
            "",
            `You're officially on the early access waitlist for ClubFlow's January 2027 launch with ${cleanClub}.`,
            "",
            cleanLeagueUrl
                ? `We received your league link (${cleanLeagueUrl}) and will pre-load ${cleanClub}'s division table, fixtures, and first January opponent ahead of launch.`
                : `When doors open in January, you'll get priority early access to set up ${cleanClub} for the second half of the season.`,
            "",
            `— Leon & The ClubFlow Team`,
            baseUrl,
        ].join("\n");

        const html = `
            <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; max-width: 540px; margin: 0 auto; background: #0b101d; color: #f8fafc; border-radius: 16px; overflow: hidden; border: 1px solid rgba(255,255,255,0.1);">
                <div style="background: #dc2626; height: 6px;"></div>
                <div style="padding: 26px 24px 24px;">
                    <div style="font-size: 11px; font-weight: 800; letter-spacing: 0.08em; text-transform: uppercase; color: #f87171; margin-bottom: 6px;">
                        January 2027 Official Launch • Early Access
                    </div>
                    <h2 style="margin: 0 0 10px; font-size: 21px; font-weight: 900; color: #ffffff;">
                        ${escapeHtml(cleanClub)} is on the list.
                    </h2>
                    <p style="margin: 0 0 16px; font-size: 14px; line-height: 1.6; color: #cbd5e1;">
                        Hi ${escapeHtml(cleanName)}, thanks for joining the ClubFlow January launch waitlist. You'll be among the first clubs invited in for the second-half season run-in.
                    </p>
                    ${
                        cleanLeagueUrl
                            ? `<div style="background: rgba(16,185,129,0.12); border: 1px solid rgba(16,185,129,0.3); border-radius: 12px; padding: 12px 14px; margin-bottom: 16px; font-size: 13px; color: #a7f3d0;">
                                <strong>✓ League link saved:</strong> We'll pre-load ${escapeHtml(cleanClub)}'s division standings, fixtures &amp; next opposition scouting card ready for January.
                               </div>`
                            : ""
                    }
                    <p style="margin: 0; font-size: 13px; color: #94a3b8;">
                        Keep an eye on your inbox — we'll send your priority launch invite shortly.
                    </p>
                </div>
            </div>
        `;

        sendEmail({ to: cleanEmail, subject, text, html }).catch(() => {});
    }

    // 2. Instant lead alert to founder (flippetyflopuk@gmail.com)
    const ownerEmail = (
        process.env.WAITLIST_NOTIFY_EMAIL || "flippetyflopuk@gmail.com"
    )
        .trim()
        .toLowerCase();

    if (ownerEmail && ownerEmail.includes("@")) {
        const adminUrl = `${baseUrl}/admin?tab=waitlist`;
        const subject = `🔥 New ClubFlow Waitlist Signup: ${cleanClub} (${cleanName})`;
        const text = [
            `New January Launch Waitlist Signup!`,
            "",
            `Club: ${cleanClub}`,
            `Contact: ${cleanName} (${cleanRole})`,
            `Email: ${cleanEmail}`,
            cleanHandle ? `X / WhatsApp: ${cleanHandle}` : "",
            cleanLeagueUrl ? `League URL: ${cleanLeagueUrl}` : "",
            `Source: ${cleanChannel}${cleanRef ? ` (ref=${cleanRef})` : ""}`,
            "",
            `View waitlist & build their preview: ${adminUrl}`,
        ]
            .filter(Boolean)
            .join("\n");

        const html = `
            <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; max-width: 540px; margin: 0 auto; background: #ffffff; color: #0f172a; border-radius: 16px; overflow: hidden; border: 1px solid #e2e8f0;">
                <div style="background: #dc2626; height: 6px;"></div>
                <div style="padding: 22px 24px;">
                    <div style="font-size: 11px; font-weight: 800; letter-spacing: 0.08em; text-transform: uppercase; color: #dc2626; margin-bottom: 6px;">
                        New Waitlist Lead • ${escapeHtml(cleanChannel)}
                    </div>
                    <h2 style="margin: 0 0 12px; font-size: 20px; font-weight: 900; color: #0f172a;">
                        ${escapeHtml(cleanClub)}
                    </h2>
                    <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 12px 14px; margin-bottom: 18px; font-size: 13px; line-height: 1.65;">
                        <div><strong>Name &amp; Role:</strong> ${escapeHtml(cleanName)} (${escapeHtml(cleanRole)})</div>
                        <div><strong>Email:</strong> ${escapeHtml(cleanEmail)}</div>
                        ${cleanHandle ? `<div><strong>X / WhatsApp:</strong> ${escapeHtml(cleanHandle)}</div>` : ""}
                        ${cleanLeagueUrl ? `<div><strong>League Link:</strong> <a href="${escapeHtml(cleanLeagueUrl)}">${escapeHtml(cleanLeagueUrl)}</a></div>` : ""}
                        <div><strong>Traffic Source:</strong> ${escapeHtml(cleanChannel)}${cleanRef ? ` (ref: ${escapeHtml(cleanRef)})` : ""}</div>
                    </div>
                    <a href="${adminUrl}" style="display: inline-block; background: #dc2626; color: #ffffff; text-decoration: none; font-weight: 800; font-size: 13px; padding: 10px 20px; border-radius: 10px;">
                        Open Waitlist &amp; Build Preview &rarr;
                    </a>
                </div>
            </div>
        `;

        sendEmail({ to: ownerEmail, subject, text, html }).catch(() => {});
    }
}
