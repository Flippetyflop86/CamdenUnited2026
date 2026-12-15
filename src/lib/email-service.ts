import crypto from "crypto";
import nodemailer from "nodemailer";
import { getServerSupabase } from "@/lib/supabase";

interface EmailPayload {
    to: string;
    subject: string;
    text: string;
    html?: string;
    replyTo?: string;
}

export interface EmailSendResult {
    sent: boolean;
    configured: boolean;
    provider: "resend" | "smtp" | "none";
    source: "env" | "admin" | "none";
    sender?: string;
    error?: string;
}

export interface StoredFounderEmailConfig {
    provider: "gmail" | "smtp" | "resend";
    smtpHost?: string;
    smtpPort?: number;
    smtpUser?: string;
    smtpPass?: string;
    smtpFrom?: string;
    resendApiKey?: string;
    resendFrom?: string;
    replyTo?: string;
    updatedAt?: string;
}

export interface PublicEmailStatus {
    configured: boolean;
    provider: "resend" | "smtp" | "none";
    mode?: "gmail" | "smtp" | "resend" | "none";
    source: "env" | "admin" | "none";
    senderLabel?: string;
    notifyRecipient: string;
}

export interface WaitlistEmailDispatchResult {
    configured: boolean;
    provider: "resend" | "smtp" | "none";
    prospectSent: boolean;
    ownerSent: boolean;
    error?: string;
}

export interface WelcomeEmailPayload {
    to: string;
    clubName?: string | null;
    recipientName?: string | null;
    role?: "manager" | "coach" | "staff" | "player" | string;
    siteOrigin?: string | null;
    dedupeKey?: string | null;
}

const EMAIL_CONFIG_CATEGORY = "CLUBFLOW_EMAIL_CONFIG_V1";
const EMAIL_CONFIG_DOC_NAME = "primary_transport";

const sentWelcomeKeys = new Set<string>();
let cachedAdminConfig: StoredFounderEmailConfig | null | undefined = undefined;
let cachedAdminConfigAt = 0;
const ADMIN_CONFIG_TTL_MS = 60_000;

function escapeHtml(raw: string): string {
    return String(raw || "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

function getConfigEncryptionKey(): Buffer {
    const secret =
        process.env.SUPABASE_SERVICE_ROLE_KEY ||
        process.env.FOUNDER_INVITE_SECRET ||
        process.env.PLAYER_INVITE_SECRET ||
        "clubflow-local-email-config-key-v1";
    return crypto.createHash("sha256").update(`email-cfg:${secret}`).digest();
}

function encryptEmailConfig(cfg: StoredFounderEmailConfig): string {
    const key = getConfigEncryptionKey();
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
    const enc = Buffer.concat([cipher.update(JSON.stringify(cfg), "utf8"), cipher.final()]);
    const tag = cipher.getAuthTag();
    return JSON.stringify({
        v: 1,
        iv: iv.toString("base64"),
        tag: tag.toString("base64"),
        data: enc.toString("base64"),
    });
}

function decryptEmailConfig(raw: string): StoredFounderEmailConfig | null {
    try {
        const parsed = JSON.parse(raw);
        if (!parsed || parsed.v !== 1 || !parsed.iv || !parsed.tag || !parsed.data) return null;
        const key = getConfigEncryptionKey();
        const decipher = crypto.createDecipheriv(
            "aes-256-gcm",
            key,
            Buffer.from(parsed.iv, "base64")
        );
        decipher.setAuthTag(Buffer.from(parsed.tag, "base64"));
        const dec = Buffer.concat([
            decipher.update(Buffer.from(parsed.data, "base64")),
            decipher.final(),
        ]).toString("utf8");
        const cfg = JSON.parse(dec);
        return cfg && typeof cfg === "object" ? (cfg as StoredFounderEmailConfig) : null;
    } catch {
        return null;
    }
}

async function resolveOwnerClubIdForEmailConfig(): Promise<string | null> {
    try {
        const supabase = getServerSupabase();
        const { data: camden } = await supabase
            .from("clubs")
            .select("id")
            .ilike("name", "%Camden United%")
            .limit(1)
            .maybeSingle();
        if (camden?.id) return camden.id;

        const { data: anyClub } = await supabase.from("clubs").select("id").limit(1).maybeSingle();
        return anyClub?.id || null;
    } catch {
        return null;
    }
}

async function loadStoredFounderEmailConfig(forceRefresh = false): Promise<StoredFounderEmailConfig | null> {
    const now = Date.now();
    if (!forceRefresh && cachedAdminConfig !== undefined && now - cachedAdminConfigAt < ADMIN_CONFIG_TTL_MS) {
        return cachedAdminConfig;
    }
    try {
        const supabase = getServerSupabase();
        const { data: row } = await supabase
            .from("documents")
            .select("url")
            .eq("category", EMAIL_CONFIG_CATEGORY)
            .eq("name", EMAIL_CONFIG_DOC_NAME)
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle();

        const cfg = row?.url ? decryptEmailConfig(row.url) : null;
        cachedAdminConfig = cfg;
        cachedAdminConfigAt = now;
        return cfg;
    } catch {
        cachedAdminConfig = null;
        cachedAdminConfigAt = now;
        return null;
    }
}

function inferSmtpHostAndPort(user: string, explicitHost?: string, explicitPort?: number): { host: string; port: number } {
    const cleanHost = String(explicitHost || "").trim();
    const lowerUser = String(user || "").trim().toLowerCase();
    if (cleanHost) {
        const defaultPort =
            cleanHost.includes("gmail.com") || cleanHost.includes("hosts.co.uk") ? 465 : 587;
        return { host: cleanHost, port: explicitPort && explicitPort > 0 ? explicitPort : defaultPort };
    }
    if (lowerUser.endsWith("@clubflow.org.uk")) {
        return { host: "smtp.hosts.co.uk", port: explicitPort && explicitPort > 0 ? explicitPort : 465 };
    }
    if (lowerUser.endsWith("@gmail.com") || lowerUser.endsWith("@googlemail.com")) {
        return { host: "smtp.gmail.com", port: explicitPort && explicitPort > 0 ? explicitPort : 465 };
    }
    if (/@(hotmail\.|outlook\.|live\.|msn\.)/i.test(lowerUser)) {
        return { host: "smtp-mail.outlook.com", port: explicitPort && explicitPort > 0 ? explicitPort : 587 };
    }
    return { host: "", port: explicitPort && explicitPort > 0 ? explicitPort : 587 };
}

type ResolvedTransport =
    | {
          configured: true;
          provider: "resend";
          mode: "resend";
          source: "env" | "admin";
          apiKey: string;
          from: string;
          replyTo?: string;
      }
    | {
          configured: true;
          provider: "smtp";
          mode: "gmail" | "smtp";
          source: "env" | "admin";
          host: string;
          port: number;
          user: string;
          pass: string;
          from: string;
          replyTo?: string;
      }
    | {
          configured: false;
          provider: "none";
          mode: "none";
          source: "none";
      };

async function resolveTransport(forceRefresh = false): Promise<ResolvedTransport> {
    // 1. Check Vercel / Server Environment Variables first
    const envResendKey = String(process.env.RESEND_API_KEY || "").trim();
    if (envResendKey) {
        const from =
            String(process.env.RESEND_FROM || process.env.SMTP_FROM || "").trim() ||
            "ClubFlow <info@clubflow.org.uk>";
        return {
            configured: true,
            provider: "resend",
            mode: "resend",
            source: "env",
            apiKey: envResendKey,
            from,
            replyTo: String(process.env.SMTP_REPLY_TO || "info@clubflow.org.uk").trim(),
        };
    }

    const envUser = String(process.env.SMTP_USER || "").trim();
    const envPassRaw = String(process.env.SMTP_PASS || "").trim();
    if (envUser && envPassRaw) {
        const parsedPort = process.env.SMTP_PORT ? parseInt(process.env.SMTP_PORT, 10) : undefined;
        const { host, port } = inferSmtpHostAndPort(envUser, process.env.SMTP_HOST, parsedPort);
        if (host) {
            const isGmail = host.toLowerCase().includes("gmail.com");
            const pass = isGmail ? envPassRaw.replace(/\s+/g, "") : envPassRaw;
            // Important for Hotmail/Outlook deliverability: never spoof @clubflow.org.uk over Gmail/Outlook SMTP
            // unless SMTP_FROM was explicitly configured for a verified domain on that SMTP server.
            const explicitFrom = String(process.env.SMTP_FROM || "").trim();
            const from = explicitFrom || (envUser.includes("@") ? `"ClubFlow" <${envUser}>` : '"ClubFlow" <info@clubflow.org.uk>');
            return {
                configured: true,
                provider: "smtp",
                mode: isGmail ? "gmail" : "smtp",
                source: "env",
                host,
                port,
                user: envUser,
                pass,
                from,
                replyTo: String(process.env.SMTP_REPLY_TO || "info@clubflow.org.uk").trim(),
            };
        }
    }

    // 2. Fall back to Founder Encrypted Email Config saved in Supabase Admin
    const stored = await loadStoredFounderEmailConfig(forceRefresh);
    if (stored) {
        if (stored.provider === "resend" && stored.resendApiKey) {
            const from =
                String(stored.resendFrom || "").trim() ||
                "ClubFlow <info@clubflow.org.uk>";
            return {
                configured: true,
                provider: "resend",
                mode: "resend",
                source: "admin",
                apiKey: stored.resendApiKey.trim(),
                from,
                replyTo: String(stored.replyTo || "info@clubflow.org.uk").trim() || undefined,
            };
        }

        if ((stored.provider === "gmail" || stored.provider === "smtp") && stored.smtpUser && stored.smtpPass) {
            const { host, port } = inferSmtpHostAndPort(
                stored.smtpUser,
                stored.provider === "gmail" ? "smtp.gmail.com" : stored.smtpHost,
                stored.provider === "gmail" ? 465 : stored.smtpPort
            );
            if (host) {
                const isGmail = host.toLowerCase().includes("gmail.com");
                const cleanUser = stored.smtpUser.trim();
                const pass = isGmail ? stored.smtpPass.replace(/\s+/g, "") : stored.smtpPass.trim();
                const explicitFrom = String(stored.smtpFrom || "").trim();
                const from =
                    explicitFrom ||
                    (cleanUser.includes("@") ? `"ClubFlow" <${cleanUser}>` : '"ClubFlow" <info@clubflow.org.uk>');
                return {
                    configured: true,
                    provider: "smtp",
                    mode: isGmail ? "gmail" : "smtp",
                    source: "admin",
                    host,
                    port,
                    user: cleanUser,
                    pass,
                    from,
                    replyTo: String(stored.replyTo || "info@clubflow.org.uk").trim() || undefined,
                };
            }
        }
    }

    return { configured: false, provider: "none", mode: "none", source: "none" };
}

export function isEmailConfigured(): boolean {
    if (process.env.RESEND_API_KEY) return true;
    if (process.env.SMTP_USER && process.env.SMTP_PASS) {
        const { host } = inferSmtpHostAndPort(process.env.SMTP_USER, process.env.SMTP_HOST);
        if (host) return true;
    }
    return Boolean(cachedAdminConfig);
}

export async function getPublicEmailStatus(forceRefresh = false): Promise<PublicEmailStatus> {
    const resolved = await resolveTransport(forceRefresh);
    const notifyRecipient = (process.env.WAITLIST_NOTIFY_EMAIL || "info@clubflow.org.uk").trim().toLowerCase();
    if (!resolved.configured) {
        return {
            configured: false,
            provider: "none",
            mode: "none",
            source: "none",
            notifyRecipient,
        };
    }
    return {
        configured: true,
        provider: resolved.provider,
        mode: resolved.mode,
        source: resolved.source,
        senderLabel: resolved.from,
        notifyRecipient,
    };
}

export async function saveFounderEmailConfig(
    input: StoredFounderEmailConfig | null
): Promise<{ ok: boolean; error?: string; status?: PublicEmailStatus }> {
    const supabase = getServerSupabase();
    const ownerClubId = await resolveOwnerClubIdForEmailConfig();
    if (!ownerClubId) {
        return { ok: false, error: "Could not locate primary club record in Supabase (check SUPABASE_SERVICE_ROLE_KEY)." };
    }

    if (input === null) {
        await supabase
            .from("documents")
            .delete()
            .eq("category", EMAIL_CONFIG_CATEGORY)
            .eq("name", EMAIL_CONFIG_DOC_NAME);
        cachedAdminConfig = null;
        cachedAdminConfigAt = Date.now();
        return { ok: true, status: await getPublicEmailStatus(true) };
    }

    // Validate & verify credentials before saving so typos are caught immediately
    if (input.provider === "gmail" || input.provider === "smtp") {
        const cleanUser = String(input.smtpUser || "").trim();
        const rawPass = String(input.smtpPass || "").trim();
        if (!cleanUser || !rawPass) {
            return { ok: false, error: "Please enter both your email/SMTP username and password (or 16-character Gmail App Password)." };
        }
        const { host, port } = inferSmtpHostAndPort(
            cleanUser,
            input.provider === "gmail" ? "smtp.gmail.com" : input.smtpHost,
            input.provider === "gmail" ? 465 : input.smtpPort
        );
        if (!host) {
            return { ok: false, error: "Please enter the SMTP host (e.g. smtp.gmail.com)." };
        }
        const isGmail = host.toLowerCase().includes("gmail.com");
        const cleanPass = isGmail ? rawPass.replace(/\s+/g, "") : rawPass;

        try {
            const transporter = nodemailer.createTransport({
                host,
                port,
                secure: port === 465,
                auth: { user: cleanUser, pass: cleanPass },
                connectionTimeout: 8000,
                greetingTimeout: 8000,
                socketTimeout: 10000,
            });
            await transporter.verify();
        } catch (verifyErr: any) {
            const rawMsg = String(verifyErr?.message || "SMTP verification failed");
            const hint =
                isGmail && /535|Username and Password not accepted|Invalid login|Application-specific password/i.test(rawMsg)
                    ? "Google requires a 16-character Gmail App Password (not your normal Gmail login password). Create one at myaccount.google.com/apppasswords."
                    : rawMsg;
            return { ok: false, error: `SMTP login check failed: ${hint}` };
        }
    } else if (input.provider === "resend") {
        const key = String(input.resendApiKey || "").trim();
        if (!key.startsWith("re_")) {
            return { ok: false, error: "Resend API keys start with 're_'. Paste your key from resend.com/api-keys." };
        }
    } else {
        return { ok: false, error: "Unsupported email provider." };
    }

    const encrypted = encryptEmailConfig({
        ...input,
        updatedAt: new Date().toISOString(),
    });

    const { data: existing } = await supabase
        .from("documents")
        .select("id")
        .eq("category", EMAIL_CONFIG_CATEGORY)
        .eq("name", EMAIL_CONFIG_DOC_NAME)
        .limit(1)
        .maybeSingle();

    if (existing?.id) {
        const { error: upErr } = await supabase
            .from("documents")
            .update({ url: encrypted, club_id: ownerClubId })
            .eq("id", existing.id);
        if (upErr) return { ok: false, error: upErr.message };
    } else {
        const { error: insErr } = await supabase.from("documents").insert({
            club_id: ownerClubId,
            name: EMAIL_CONFIG_DOC_NAME,
            type: "ENC_JSON",
            category: EMAIL_CONFIG_CATEGORY,
            url: encrypted,
        });
        if (insErr) return { ok: false, error: insErr.message };
    }

    cachedAdminConfig = input;
    cachedAdminConfigAt = Date.now();
    return { ok: true, status: await getPublicEmailStatus(true) };
}

export async function sendEmailDetailed({
    to,
    subject,
    text,
    html,
    replyTo,
}: EmailPayload): Promise<EmailSendResult> {
    const transport = await resolveTransport();
    if (!transport.configured) {
        console.warn(
            `[Email Service] Email credentials not configured (set RESEND_API_KEY, SMTP_USER/SMTP_PASS, or connect in Admin -> Waitlist). Skipping email to ${to} (${subject}).`
        );
        return {
            sent: false,
            configured: false,
            provider: "none",
            source: "none",
            error: "Outbound email credentials are not configured yet.",
        };
    }

    if (transport.provider === "resend") {
        try {
            const res = await fetch("https://api.resend.com/emails", {
                method: "POST",
                headers: {
                    Authorization: `Bearer ${transport.apiKey}`,
                    "Content-Type": "application/json",
                },
                body: JSON.stringify({
                    from: transport.from,
                    to: [to],
                    subject,
                    text,
                    html: html || text.replace(/\n/g, "<br>"),
                    ...(replyTo || transport.replyTo ? { reply_to: replyTo || transport.replyTo } : {}),
                }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                const errMsg =
                    data?.message ||
                    data?.error?.message ||
                    `Resend HTTP ${res.status}`;
                console.error("[Email Service] Resend API failed:", errMsg);
                return {
                    sent: false,
                    configured: true,
                    provider: "resend",
                    source: transport.source,
                    sender: transport.from,
                    error: errMsg,
                };
            }
            return {
                sent: true,
                configured: true,
                provider: "resend",
                source: transport.source,
                sender: transport.from,
            };
        } catch (err: any) {
            const errMsg = err?.message || "Resend network error";
            console.error("[Email Service] Resend request error:", errMsg);
            return {
                sent: false,
                configured: true,
                provider: "resend",
                source: transport.source,
                sender: transport.from,
                error: errMsg,
            };
        }
    }

    try {
        const transporter = nodemailer.createTransport({
            host: transport.host,
            port: transport.port,
            secure: transport.port === 465,
            auth: {
                user: transport.user,
                pass: transport.pass,
            },
            connectionTimeout: 8000,
            greetingTimeout: 8000,
            socketTimeout: 10000,
        });

        await transporter.sendMail({
            from: transport.from,
            to,
            subject,
            text,
            html: html || text.replace(/\n/g, "<br>"),
            ...(replyTo || transport.replyTo ? { replyTo: replyTo || transport.replyTo } : {}),
        });

        return {
            sent: true,
            configured: true,
            provider: "smtp",
            source: transport.source,
            sender: transport.from,
        };
    } catch (error: any) {
        const errMsg = String(error?.message || "SMTP send error");
        console.error("Failed to send email via SMTP:", error);
        return {
            sent: false,
            configured: true,
            provider: "smtp",
            source: transport.source,
            sender: transport.from,
            error: errMsg,
        };
    }
}

export async function sendEmail(payload: EmailPayload): Promise<boolean> {
    const result = await sendEmailDetailed(payload);
    return result.sent;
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
    message,
    isFollowUpMessage,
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
    message?: string | null;
    isFollowUpMessage?: boolean;
    channel?: string | null;
    refTag?: string | null;
    siteOrigin?: string | null;
}): Promise<WaitlistEmailDispatchResult> {
    const cleanEmail = String(email || "").trim().toLowerCase();
    const cleanClub = String(clubName || "").trim() || "Your Football Club";
    const cleanName = String(name || "").trim() || "Gaffer";
    const cleanRole = String(role || "").trim() || "Manager";
    const cleanHandle = String(contactHandle || "").trim();
    const cleanLeagueUrl = String(leagueUrl || "").trim();
    const cleanMessage = String(message || "").trim();
    const cleanChannel = String(channel || "").trim() || "Direct";
    const cleanRef = String(refTag || "").trim();

    const rawOrigin =
        process.env.NEXT_PUBLIC_SITE_URL ||
        siteOrigin ||
        "https://www.clubflow.org.uk";
    const baseUrl = /localhost|127\.0\.0\.1/i.test(rawOrigin)
        ? "https://www.clubflow.org.uk"
        : rawOrigin.replace(/\/$/, "");

    const ownerEmail = (
        process.env.WAITLIST_NOTIFY_EMAIL || "info@clubflow.org.uk"
    )
        .trim()
        .toLowerCase();

    // 1. Confirmation email to the prospective manager (skipped on immediate post-signup follow-up note so they aren't emailed twice)
    const prospectPromise: Promise<EmailSendResult | null> =
        !isFollowUpMessage && cleanEmail && cleanEmail.includes("@")
            ? (() => {
                  const subject = `You're on the ClubFlow January Launch Waitlist — ${cleanClub}`;
                  const text = [
                      `Hi ${cleanName},`,
                      "",
                      `You're officially on the early access waitlist for ClubFlow's January 2027 launch with ${cleanClub}.`,
                      "",
                      cleanMessage
                          ? `We received your message ("${cleanMessage}") and will reply directly to this email.`
                          : cleanLeagueUrl
                          ? `We received your league link (${cleanLeagueUrl}) and will pre-load ${cleanClub}'s division table, fixtures, and first January opponent ahead of launch.`
                          : `When doors open in January, you'll get priority early access to set up ${cleanClub} for the second half of the season.`,
                      "",
                      `WANT TO JUMP THE JANUARY QUEUE?`,
                      `Just hit Reply to this email and let us know which league/division ${cleanClub} plays in (or what weekly club admin gives you the biggest headache). We're pre-building custom previews first for clubs who reply.`,
                      "",
                      `— The ClubFlow Team`,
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
                        cleanMessage
                            ? `<div style="background: rgba(16,185,129,0.12); border: 1px solid rgba(16,185,129,0.3); border-radius: 12px; padding: 12px 14px; margin-bottom: 16px; font-size: 13px; color: #a7f3d0;">
                                <strong>✓ Your message was received:</strong> &ldquo;${escapeHtml(cleanMessage)}&rdquo; — we'll reply directly to your inbox.
                               </div>`
                            : cleanLeagueUrl
                            ? `<div style="background: rgba(16,185,129,0.12); border: 1px solid rgba(16,185,129,0.3); border-radius: 12px; padding: 12px 14px; margin-bottom: 16px; font-size: 13px; color: #a7f3d0;">
                                <strong>✓ League link saved:</strong> We'll pre-load ${escapeHtml(cleanClub)}'s division standings, fixtures &amp; next opposition scouting card ready for January.
                               </div>`
                            : ""
                    }
                    <div style="background: rgba(255,255,255,0.05); border: 1px solid rgba(255,255,255,0.12); border-radius: 12px; padding: 14px 15px; margin-bottom: 16px; font-size: 13px; line-height: 1.55; color: #e2e8f0;">
                        <div style="font-weight: 800; color: #ffffff; margin-bottom: 4px;">💬 Want ${escapeHtml(cleanClub)}'s preview built first?</div>
                        Just <strong>hit Reply to this email</strong> and let us know which league &amp; division you play in (or your biggest weekly headache — chasing availability, scouting opponents, subs, or player budgets). We review every reply personally.
                    </div>
                    <p style="margin: 0; font-size: 13px; color: #94a3b8;">
                        — The ClubFlow Team
                    </p>
                </div>
            </div>
        `;

                  return sendEmailDetailed({
                      to: cleanEmail,
                      subject,
                      text,
                      html,
                      replyTo: ownerEmail || undefined,
                  });
              })()
            : Promise.resolve(null);

    // 2. Instant lead / message alert to founder (flippetyflopuk@gmail.com)
    const ownerPromise: Promise<EmailSendResult | null> =
        ownerEmail && ownerEmail.includes("@")
            ? (() => {
                  const adminUrl = `${baseUrl}/admin?tab=waitlist`;
                  const replyMailto = `mailto:${encodeURIComponent(cleanEmail)}?subject=${encodeURIComponent(
                      `Re: ClubFlow January Early Access — ${cleanClub}`
                  )}`;
                  const subject = cleanMessage
                      ? `💬 Message from ${cleanClub} (${cleanName}) — ClubFlow Waitlist`
                      : `🔥 New ClubFlow Waitlist Signup: ${cleanClub} (${cleanName})`;
                  const text = [
                      cleanMessage
                          ? `New Direct Message from ${cleanClub}!`
                          : `New January Launch Waitlist Signup!`,
                      "",
                      cleanMessage ? `MESSAGE:\n"${cleanMessage}"\n` : "",
                      `Club: ${cleanClub}`,
                      `Contact: ${cleanName} (${cleanRole})`,
                      `Email: ${cleanEmail} (Hit Reply in Gmail to message them straight back)`,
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
                        ${cleanMessage ? "💬 Direct Club Message" : "New Waitlist Lead"} • ${escapeHtml(cleanChannel)}
                    </div>
                    <h2 style="margin: 0 0 12px; font-size: 20px; font-weight: 900; color: #0f172a;">
                        ${escapeHtml(cleanClub)}
                    </h2>
                    ${
                        cleanMessage
                            ? `<div style="background: #fef2f2; border: 1px solid #fecaca; border-left: 4px solid #dc2626; border-radius: 10px; padding: 12px 14px; margin-bottom: 14px; font-size: 14px; line-height: 1.55; color: #1e293b;">
                                <div style="font-size: 11px; font-weight: 800; text-transform: uppercase; color: #dc2626; margin-bottom: 4px;">Message from ${escapeHtml(cleanName)}:</div>
                                &ldquo;${escapeHtml(cleanMessage).replace(/\n/g, "<br/>")}&rdquo;
                               </div>`
                            : ""
                    }
                    <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 12px 14px; margin-bottom: 18px; font-size: 13px; line-height: 1.65;">
                        <div><strong>Name &amp; Role:</strong> ${escapeHtml(cleanName)} (${escapeHtml(cleanRole)})</div>
                        <div><strong>Email:</strong> ${escapeHtml(cleanEmail)}</div>
                        ${cleanHandle ? `<div><strong>X / WhatsApp:</strong> ${escapeHtml(cleanHandle)}</div>` : ""}
                        ${cleanLeagueUrl ? `<div><strong>League Link:</strong> <a href="${escapeHtml(cleanLeagueUrl)}">${escapeHtml(cleanLeagueUrl)}</a></div>` : ""}
                        <div><strong>Traffic Source:</strong> ${escapeHtml(cleanChannel)}${cleanRef ? ` (ref: ${escapeHtml(cleanRef)})` : ""}</div>
                    </div>
                    <div style="display: flex; gap: 10px; flex-wrap: wrap;">
                        <a href="${replyMailto}" style="display: inline-block; background: #0f172a; color: #ffffff; text-decoration: none; font-weight: 800; font-size: 13px; padding: 10px 18px; border-radius: 10px; margin-right: 8px;">
                            Reply to ${escapeHtml(cleanName)} &rarr;
                        </a>
                        <a href="${adminUrl}" style="display: inline-block; background: #dc2626; color: #ffffff; text-decoration: none; font-weight: 800; font-size: 13px; padding: 10px 18px; border-radius: 10px;">
                            Open Waitlist &rarr;
                        </a>
                    </div>
                </div>
            </div>
        `;

                  return sendEmailDetailed({
                      to: ownerEmail,
                      subject,
                      text,
                      html,
                      replyTo: cleanEmail || undefined,
                  });
              })()
            : Promise.resolve(null);

    const [prospectRes, ownerRes] = await Promise.all([prospectPromise, ownerPromise]);
    const ref = prospectRes || ownerRes;

    return {
        configured: ref?.configured ?? false,
        provider: ref?.provider ?? "none",
        prospectSent: isFollowUpMessage ? Boolean(ownerRes?.sent) : Boolean(prospectRes?.sent),
        ownerSent: Boolean(ownerRes?.sent),
        error: prospectRes?.error || ownerRes?.error,
    };
}

export interface FixtureChangeAlertEmailPayload {
    to: string;
    clubName?: string | null;
    primaryColor?: string | null;
    changes: Array<{ type?: string; opponent?: string; message: string }>;
    whatsappMessage?: string;
    siteOrigin?: string | null;
}

export async function sendFixtureChangeAlertEmail({
    to,
    clubName,
    primaryColor,
    changes,
    whatsappMessage,
    siteOrigin,
}: FixtureChangeAlertEmailPayload): Promise<boolean> {
    const cleanEmail = String(to || "").trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes("@") || !Array.isArray(changes) || changes.length === 0) {
        return false;
    }

    const cleanClub = String(clubName || "").trim() || "Your Club";
    const accent = /^#[0-9a-f]{6}$/i.test(String(primaryColor || ""))
        ? String(primaryColor)
        : "#d97706";
    const rawOrigin =
        process.env.NEXT_PUBLIC_SITE_URL ||
        siteOrigin ||
        "https://www.clubflow.org.uk";
    const baseUrl = /localhost|127\.0\.0\.1/i.test(rawOrigin)
        ? "https://www.clubflow.org.uk"
        : rawOrigin.replace(/\/$/, "");
    const matchesUrl = `${baseUrl}/matches`;
    const waUrl = whatsappMessage
        ? `https://api.whatsapp.com/send?text=${encodeURIComponent(whatsappMessage)}`
        : "";

    const subject =
        changes.length === 1
            ? `⚠️ Fixture Updated — ${changes[0].message}`
            : `⚠️ ${changes.length} Fixture Updates Detected — ${cleanClub}`;

    const text = [
        `Fixture Update Detected for ${cleanClub}`,
        "",
        "ClubFlow's automatic league sync picked up the following fixture change(s):",
        "",
        ...changes.map((c) => `• ${c.message}`),
        "",
        `Review updated fixtures: ${matchesUrl}`,
        waUrl ? `1-Tap Share to Squad WhatsApp: ${waUrl}` : "",
        "",
        "— ClubFlow Automatic League Sync",
    ]
        .filter(Boolean)
        .join("\n");

    const listItemsHtml = changes
        .map(
            (c) =>
                `<li style="margin: 0 0 8px; padding-left: 4px; color: #0f172a; font-size: 14px; font-weight: 600; line-height: 1.5;">${escapeHtml(
                    c.message
                )}</li>`
        )
        .join("");

    const html = `
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; max-width: 540px; margin: 0 auto; background: #ffffff; color: #0f172a; border-radius: 16px; overflow: hidden; border: 1px solid #e2e8f0;">
            <div style="background: ${escapeHtml(accent)}; height: 6px;"></div>
            <div style="padding: 24px;">
                <div style="display: inline-block; background: #fef3c7; border: 1px solid #fde68a; color: #92400e; font-size: 11px; font-weight: 800; letter-spacing: 0.08em; text-transform: uppercase; padding: 4px 10px; border-radius: 999px; margin-bottom: 12px;">
                    ⚠️ Fixture Change Detected
                </div>
                <h2 style="margin: 0 0 8px; font-size: 20px; font-weight: 900; color: #0f172a;">
                    ${escapeHtml(cleanClub)} Schedule Updated
                </h2>
                <p style="margin: 0 0 16px; font-size: 14px; color: #475569; line-height: 1.55;">
                    ClubFlow's league sync detected an update on your official league fixtures page:
                </p>
                <div style="background: #fffbeb; border: 1px solid #fde68a; border-radius: 12px; padding: 14px 18px; margin-bottom: 20px;">
                    <ul style="margin: 0; padding-left: 18px;">
                        ${listItemsHtml}
                    </ul>
                </div>
                <div style="margin-bottom: 16px;">
                    ${
                        waUrl
                            ? `<a href="${waUrl}" style="display: inline-block; background: #16a34a; color: #ffffff; text-decoration: none; font-weight: 800; font-size: 13px; padding: 11px 18px; border-radius: 10px; margin-right: 10px; margin-bottom: 8px;">
                                Share Change to WhatsApp &rarr;
                               </a>`
                            : ""
                    }
                    <a href="${matchesUrl}" style="display: inline-block; background: #0f172a; color: #ffffff; text-decoration: none; font-weight: 800; font-size: 13px; padding: 11px 18px; border-radius: 10px; margin-bottom: 8px;">
                        Open Fixtures &rarr;
                    </a>
                </div>
                <p style="margin: 0; font-size: 12px; color: #94a3b8;">
                    You are receiving this because Automated Email Reminders are enabled in ${escapeHtml(cleanClub)}'s ClubFlow Settings.
                </p>
            </div>
        </div>
    `;

    return sendEmail({
        to: cleanEmail,
        subject,
        text,
        html,
    });
}
