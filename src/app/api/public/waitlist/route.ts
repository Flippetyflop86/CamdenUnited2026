import { NextResponse } from "next/server";
import crypto from "crypto";
import fs from "fs";
import os from "os";
import path from "path";
import { createClient } from "@supabase/supabase-js";
import { getServerSupabase } from "@/lib/supabase";
import {
    getPublicEmailStatus,
    saveFounderEmailConfig,
    sendEmailDetailed,
    sendWaitlistEmails,
    StoredFounderEmailConfig,
} from "@/lib/email-service";
import { isPlatformFounder } from "@/lib/feature-flags";
import { validateExternalLeagueUrl } from "@/lib/safe-url";

// Per-IP sliding window rate limiter (max 5 waitlist submissions per 10 minutes per IP)
const RATE_WINDOW_MS = 10 * 60 * 1000;
const RATE_MAX_REQUESTS = 5;
const ipHits = new Map<string, number[]>();

function isRateLimited(ip: string): boolean {
    const now = Date.now();
    const recent = (ipHits.get(ip) || []).filter((ts) => now - ts < RATE_WINDOW_MS);
    if (recent.length >= RATE_MAX_REQUESTS) {
        ipHits.set(ip, recent);
        return true;
    }
    recent.push(now);
    ipHits.set(ip, recent);
    if (ipHits.size > 1000) {
        for (const [k, v] of ipHits.entries()) {
            if (v.every((ts) => now - ts >= RATE_WINDOW_MS)) ipHits.delete(k);
        }
    }
    return false;
}

function getFounderHmacSecret(): string {
    return (
        process.env.FOUNDER_INVITE_SECRET ||
        process.env.SUPABASE_SERVICE_ROLE_KEY ||
        process.env.SMTP_PASS ||
        "clubflow-founder-hmac-v1"
    );
}

function createSignedFounderInviteToken(clubName: string, ttlDays = 30): string {
    const cleanClub = (clubName || "").trim().toLowerCase();
    const exp = Math.floor(Date.now() / 1000) + ttlDays * 86400;
    const sig = crypto
        .createHmac("sha256", getFounderHmacSecret())
        .update(`invite:${cleanClub}:${exp}`)
        .digest("hex")
        .slice(0, 32);
    return `${exp}.${sig}`;
}

function verifySignedFounderInviteToken(token: string, clubName: string): boolean {
    const raw = (token || "").trim();
    const dotIdx = raw.indexOf(".");
    if (dotIdx <= 0) return false;
    const expStr = raw.slice(0, dotIdx);
    const providedSig = raw.slice(dotIdx + 1);
    const exp = Number(expStr);
    if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) {
        return false;
    }
    if (!/^[a-f0-9]{32}$/.test(providedSig)) return false;

    const cleanClub = (clubName || "").trim().toLowerCase();
    const expectedSig = crypto
        .createHmac("sha256", getFounderHmacSecret())
        .update(`invite:${cleanClub}:${exp}`)
        .digest("hex")
        .slice(0, 32);

    try {
        return crypto.timingSafeEqual(
            Buffer.from(providedSig, "utf8"),
            Buffer.from(expectedSig, "utf8")
        );
    } catch {
        return false;
    }
}

function detectChannel(srcParam: string, referrer: string, ua: string): string {
    const s = (srcParam || "").trim().toLowerCase();
    if (s.startsWith("x") || s.includes("twitter")) return "X / Twitter";
    if (s === "wa" || s.includes("whatsapp")) return "WhatsApp";
    if (s === "ig" || s.includes("instagram")) return "Instagram";
    if (s.startsWith("fb") || s.includes("facebook")) return "Facebook";
    if (s.includes("reddit")) return "Reddit";
    if (s.includes("email")) return "Email";
    if (s) return srcParam.trim();

    const ref = (referrer || "").toLowerCase();
    if (ref.includes("t.co") || ref.includes("x.com") || ref.includes("twitter.com")) return "X / Twitter";
    if (ref.includes("whatsapp")) return "WhatsApp";
    if (ref.includes("instagram.com")) return "Instagram";
    if (ref.includes("facebook.com") || ref.includes("fb.com")) return "Facebook";
    if (ref.includes("reddit.com")) return "Reddit";
    if (ref.includes("google.")) return "Google";

    const u = (ua || "").toLowerCase();
    if (u.includes("twitter")) return "X / Twitter";
    if (u.includes("whatsapp")) return "WhatsApp";
    if (u.includes("instagram")) return "Instagram";
    if (u.includes("fban") || u.includes("fbav")) return "Facebook";

    return "Direct";
}

function getLocalWaitlistFile(): string {
    const dir = path.join(os.tmpdir(), "clubflow-waitlist");
    try {
        fs.mkdirSync(dir, { recursive: true });
    } catch {}
    return path.join(dir, "entries.json");
}

function getAuthedOrServiceSupabase(token?: string) {
    if (process.env.SUPABASE_SERVICE_ROLE_KEY) {
        return getServerSupabase();
    }
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";
    return createClient(url, anonKey, {
        auth: { autoRefreshToken: false, persistSession: false },
        ...(token ? { global: { headers: { Authorization: `Bearer ${token}` } } } : {}),
    });
}

async function resolveOwnerClubId(supabase: any): Promise<string | null> {
    try {
        const { data: camden } = await supabase
            .from("clubs")
            .select("id")
            .ilike("name", "%Camden United%")
            .limit(1)
            .maybeSingle();
        if (camden?.id) return camden.id;

        const { data: anyClub } = await supabase
            .from("clubs")
            .select("id")
            .limit(1)
            .maybeSingle();
        return anyClub?.id || null;
    } catch {
        return null;
    }
}

export async function POST(request: Request) {
    try {
        const ip =
            request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
            request.headers.get("x-real-ip") ||
            "unknown";

        const body = await request.json().catch(() => ({}));

        // 1. Silent honeypot trap — automated bots fill hidden "website" inputs
        if (typeof body?.website === "string" && body.website.trim().length > 0) {
            return NextResponse.json({ success: true });
        }

        // 2. Per-IP sliding-window rate limit
        if (isRateLimited(ip)) {
            return NextResponse.json(
                { error: "Too many waitlist requests from this connection. Please wait a few minutes." },
                { status: 429 }
            );
        }

        // 3. Input length bounds & email validation
        const email = String(body?.email || "").trim().toLowerCase().slice(0, 120);
        const clubName = String(body?.clubName || "").trim().slice(0, 100);
        const name = String(body?.name || "").trim().slice(0, 80);
        const role = String(body?.role || "Manager").trim().slice(0, 40);
        const contactHandle = String(body?.contactHandle || "").trim().slice(0, 80);
        const rawLeagueUrl = String(body?.leagueUrl || "").trim().slice(0, 400);
        const message = String(body?.message || "").trim().slice(0, 1200);
        const isFollowUpMessage = Boolean(body?.isFollowUpMessage);
        const claimPreviewId = String(body?.claimPreviewId || "").trim().slice(0, 80);
        const refTag = String(body?.ref || body?.src || "").trim().slice(0, 60);
        const referrer = String(body?.referrer || request.headers.get("referer") || "")
            .trim()
            .slice(0, 200);
        const ua = request.headers.get("user-agent") || "";

        if (!clubName) {
            return NextResponse.json({ error: "Please enter your club name." }, { status: 400 });
        }
        if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            return NextResponse.json({ error: "Please enter a valid email address." }, { status: 400 });
        }

        // Sanitize optional external league URL via SSRF/protocol validator so unsafe schemes (javascript:) never enter admin emails
        let safeLeagueUrl: string | null = null;
        if (rawLeagueUrl) {
            const validated = validateExternalLeagueUrl(rawLeagueUrl);
            if (validated.ok) {
                safeLeagueUrl = validated.url;
            }
        }

        const channel = detectChannel(refTag, referrer, ua);
        const nowIso = new Date().toISOString();
        const initialMessages = message
            ? [{ text: message, sentAt: nowIso, channel, from: "club" }]
            : [];
        const entry = {
            id: `wl-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            email,
            name: name || null,
            role: role || "Manager",
            clubName,
            contactHandle: contactHandle || null,
            leagueUrl: safeLeagueUrl,
            message: message || null,
            messages: initialMessages,
            hasMessage: Boolean(message),
            lastMessageAt: message ? nowIso : null,
            stage: message ? "Messaged" : "New",
            unread: true,
            claimPreviewId: claimPreviewId || null,
            channel,
            refTag: refTag || null,
            createdAt: nowIso,
        };

        const supabase = getServerSupabase();
        const ownerClubId = await resolveOwnerClubId(supabase);

        let savedToDb = false;
        if (ownerClubId) {
            try {
                const { data: existing } = await supabase
                    .from("documents")
                    .select("id, url")
                    .eq("club_id", ownerClubId)
                    .eq("category", "CLUBFLOW_WAITLIST")
                    .eq("name", email)
                    .limit(1)
                    .maybeSingle();

                if (existing?.id) {
                    let prev: any = {};
                    try {
                        prev = JSON.parse(existing.url || "{}");
                    } catch {}
                    const prevMessages = Array.isArray(prev.messages)
                        ? prev.messages
                        : prev.message
                        ? [{ text: String(prev.message), sentAt: prev.createdAt || nowIso }]
                        : [];
                    const nextMessages = message
                        ? [...prevMessages, { text: message, sentAt: nowIso, channel, from: "club" }].slice(-12)
                        : prevMessages;

                    const merged = {
                        ...prev,
                        id: prev.id || entry.id,
                        email,
                        clubName: clubName || prev.clubName,
                        name: name || prev.name || null,
                        role: body?.role ? role : prev.role || "Manager",
                        contactHandle: contactHandle || prev.contactHandle || null,
                        leagueUrl: safeLeagueUrl || prev.leagueUrl || null,
                        claimPreviewId: claimPreviewId || prev.claimPreviewId || null,
                        channel: prev.channel || channel,
                        refTag: refTag || prev.refTag || null,
                        message: message || prev.message || null,
                        messages: nextMessages,
                        hasMessage: Boolean(message || prev.hasMessage || nextMessages.length > 0),
                        lastMessageAt: message ? nowIso : prev.lastMessageAt || null,
                        stage:
                            prev.stage && prev.stage !== "New"
                                ? prev.stage
                                : message
                                ? "Messaged"
                                : "New",
                        createdAt: prev.createdAt || nowIso,
                        updatedAt: nowIso,
                        unread: true,
                    };
                    const { error: upErr } = await supabase
                        .from("documents")
                        .update({ url: JSON.stringify(merged) })
                        .eq("id", existing.id);
                    if (!upErr) savedToDb = true;
                } else {
                    const { error: insErr } = await supabase.from("documents").insert({
                        club_id: ownerClubId,
                        name: email,
                        type: "JSON",
                        category: "CLUBFLOW_WAITLIST",
                        url: JSON.stringify(entry),
                    });
                    if (!insErr) savedToDb = true;
                }
            } catch {}
        }

        if (!savedToDb) {
            try {
                const file = getLocalWaitlistFile();
                const list = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : [];
                const filtered = Array.isArray(list)
                    ? list.filter((x: any) => x?.email !== email)
                    : [];
                filtered.unshift(entry);
                fs.writeFileSync(file, JSON.stringify(filtered, null, 2), "utf8");
            } catch {}
        }

        const origin =
            request.headers.get("origin") ||
            new URL(request.url).origin ||
            process.env.NEXT_PUBLIC_SITE_URL ||
            "https://www.clubflow.org.uk";

        const mailResult = await sendWaitlistEmails({
            email,
            name,
            role,
            clubName,
            contactHandle,
            leagueUrl: safeLeagueUrl,
            message: message || null,
            isFollowUpMessage,
            channel,
            refTag,
            siteOrigin: origin,
        });

        // Stamp delivery status back onto the waitlist row so founder sees if confirmation went out
        if (savedToDb && ownerClubId && mailResult.prospectSent) {
            try {
                const { data: docRow } = await supabase
                    .from("documents")
                    .select("id, url")
                    .eq("club_id", ownerClubId)
                    .eq("category", "CLUBFLOW_WAITLIST")
                    .eq("name", email)
                    .limit(1)
                    .maybeSingle();
                if (docRow?.id) {
                    const parsed = JSON.parse(docRow.url || "{}");
                    await supabase
                        .from("documents")
                        .update({
                            url: JSON.stringify({
                                ...parsed,
                                emailSent: true,
                                emailSentAt: new Date().toISOString(),
                            }),
                        })
                        .eq("id", docRow.id);
                }
            } catch {}
        }

        return NextResponse.json({
            success: true,
            clubName,
            email,
            emailConfigured: mailResult.configured,
            emailSent: mailResult.prospectSent,
        });
    } catch (err: any) {
        return NextResponse.json(
            { error: err?.message || "Could not join waitlist right now. Please try again." },
            { status: 500 }
        );
    }
}

export async function GET(request: Request) {
    try {
        const reqUrl = new URL(request.url);
        const verifyToken = reqUrl.searchParams.get("verify_invite")?.trim();
        const verifyClub = reqUrl.searchParams.get("club")?.trim() || "";

        // Public cryptographic verification of a signed founder invite token (no secrets exposed)
        if (verifyToken) {
            const valid = verifySignedFounderInviteToken(verifyToken, verifyClub);
            return NextResponse.json({ valid });
        }

        const token = request.headers.get("Authorization")?.split(" ")[1];
        if (!token) {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }

        const supabase = getAuthedOrServiceSupabase(token);
        const {
            data: { user },
            error: authErr,
        } = await supabase.auth.getUser(token);
        if (authErr || !user) {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }

        // Strict founder-only authorization so other clubs can never read the platform waitlist
        if (!isPlatformFounder(user.email)) {
            return NextResponse.json({ error: "Forbidden" }, { status: 403 });
        }

        const { data: rows } = await supabase
            .from("documents")
            .select("id, name, url, created_at")
            .eq("category", "CLUBFLOW_WAITLIST")
            .order("created_at", { ascending: false })
            .limit(200);

        const entries: any[] = [];
        const seenEmails = new Set<string>();

        (rows || []).forEach((r: any) => {
            try {
                const parsed = JSON.parse(r.url);
                if (parsed && parsed.email && !seenEmails.has(parsed.email)) {
                    seenEmails.add(parsed.email);
                    entries.push({
                        ...parsed,
                        docId: r.id,
                        createdAt: parsed.createdAt || r.created_at,
                        inviteToken: createSignedFounderInviteToken(parsed.clubName || ""),
                    });
                }
            } catch {}
        });

        try {
            const file = getLocalWaitlistFile();
            if (fs.existsSync(file)) {
                const localList = JSON.parse(fs.readFileSync(file, "utf8"));
                if (Array.isArray(localList)) {
                    localList.forEach((item) => {
                        if (item?.email && !seenEmails.has(item.email)) {
                            seenEmails.add(item.email);
                            entries.push({
                                ...item,
                                inviteToken: createSignedFounderInviteToken(item.clubName || ""),
                            });
                        }
                    });
                }
            }
        } catch {}

        entries.sort((a, b) => String(b.updatedAt || b.createdAt || "").localeCompare(String(a.updatedAt || a.createdAt || "")));
        const unreadCount = entries.filter((e) => e.unread !== false && !e.readAt).length;
        if (reqUrl.searchParams.get("summary") === "1") {
            return NextResponse.json({ success: true, unreadCount, totalCount: entries.length });
        }

        const emailStatus = await getPublicEmailStatus();

        let replyTemplate: string | null = null;
        try {
            const { data: tplRow } = await supabase
                .from("documents")
                .select("url")
                .eq("category", "CLUBFLOW_WAITLIST_TEMPLATE")
                .eq("name", "default_opening_reply")
                .order("created_at", { ascending: false })
                .limit(1)
                .maybeSingle();
            if (tplRow?.url) {
                const parsedTpl = JSON.parse(tplRow.url);
                if (typeof parsedTpl?.openingTemplate === "string" && parsedTpl.openingTemplate.trim()) {
                    replyTemplate = parsedTpl.openingTemplate;
                }
            }
        } catch {}

        return NextResponse.json({
            success: true,
            entries,
            unreadCount,
            emailStatus,
            replyTemplate,
        });
    } catch (err: any) {
        return NextResponse.json(
            { error: err?.message || "Failed to load waitlist" },
            { status: 500 }
        );
    }
}

export async function PUT(request: Request) {
    try {
        const token = request.headers.get("Authorization")?.split(" ")[1];
        if (!token) {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }

        const supabase = getAuthedOrServiceSupabase(token);
        const {
            data: { user },
            error: authErr,
        } = await supabase.auth.getUser(token);
        if (authErr || !user) {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }
        if (!isPlatformFounder(user.email)) {
            return NextResponse.json({ error: "Forbidden" }, { status: 403 });
        }

        const body = await request.json().catch(() => ({}));
        const action = String(body?.action || "").trim();
        const origin =
            request.headers.get("origin") ||
            new URL(request.url).origin ||
            process.env.NEXT_PUBLIC_SITE_URL ||
            "https://www.clubflow.org.uk";

        if (action === "save_email_config") {
            const provider = String(body?.provider || "gmail").trim() as StoredFounderEmailConfig["provider"];
            const cfg: StoredFounderEmailConfig = {
                provider,
                smtpHost: body?.smtpHost ? String(body.smtpHost).trim() : undefined,
                smtpPort: body?.smtpPort ? Number(body.smtpPort) : undefined,
                smtpUser: body?.smtpUser ? String(body.smtpUser).trim() : undefined,
                smtpPass: body?.smtpPass ? String(body.smtpPass).trim() : undefined,
                smtpFrom: body?.smtpFrom ? String(body.smtpFrom).trim() : undefined,
                resendApiKey: body?.resendApiKey ? String(body.resendApiKey).trim() : undefined,
                resendFrom: body?.resendFrom ? String(body.resendFrom).trim() : undefined,
                replyTo: body?.replyTo ? String(body.replyTo).trim() : undefined,
            };

            const res = await saveFounderEmailConfig(cfg);
            if (!res.ok) {
                return NextResponse.json({ error: res.error || "Could not save email settings." }, { status: 400 });
            }
            return NextResponse.json({ success: true, emailStatus: res.status });
        }

        if (action === "clear_email_config") {
            const res = await saveFounderEmailConfig(null);
            if (!res.ok) {
                return NextResponse.json({ error: res.error || "Could not clear email settings." }, { status: 400 });
            }
            return NextResponse.json({ success: true, emailStatus: res.status });
        }

        if (action === "test_email") {
            const targetEmail = String(body?.targetEmail || "leon_louis@hotmail.co.uk")
                .trim()
                .toLowerCase();
            if (!targetEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(targetEmail)) {
                return NextResponse.json({ error: "Please enter a valid recipient email." }, { status: 400 });
            }

            const result = await sendWaitlistEmails({
                email: targetEmail,
                name: "Test Club Manager",
                role: "Manager",
                clubName: "Mock Waitlist FC",
                channel: "Admin Test",
                siteOrigin: origin,
            });

            if (!result.configured) {
                return NextResponse.json(
                    {
                        error:
                            "Email credentials are not configured yet. Connect a Gmail App Password or Resend API key first.",
                    },
                    { status: 400 }
                );
            }
            if (!result.prospectSent) {
                return NextResponse.json(
                    {
                        error: result.error || `Failed to deliver test email to ${targetEmail}.`,
                    },
                    { status: 500 }
                );
            }

            return NextResponse.json({
                success: true,
                prospectSent: result.prospectSent,
                ownerSent: result.ownerSent,
                provider: result.provider,
            });
        }

        if (action === "resend_entry") {
            const targetEmail = String(body?.email || "").trim().toLowerCase();
            if (!targetEmail) {
                return NextResponse.json({ error: "Missing entry email." }, { status: 400 });
            }

            const { data: docRow } = await supabase
                .from("documents")
                .select("id, url")
                .eq("category", "CLUBFLOW_WAITLIST")
                .eq("name", targetEmail)
                .limit(1)
                .maybeSingle();

            let entry: any = body?.entry || null;
            if (docRow?.url) {
                try {
                    entry = JSON.parse(docRow.url);
                } catch {}
            }
            if (!entry || !entry.email) {
                return NextResponse.json({ error: "Waitlist entry not found." }, { status: 404 });
            }

            const result = await sendWaitlistEmails({
                email: entry.email,
                name: entry.name,
                role: entry.role,
                clubName: entry.clubName,
                contactHandle: entry.contactHandle,
                leagueUrl: entry.leagueUrl,
                message: entry.message || null,
                channel: entry.channel,
                refTag: entry.refTag,
                siteOrigin: origin,
            });

            if (!result.configured || !result.prospectSent) {
                return NextResponse.json(
                    {
                        error:
                            result.error ||
                            "Could not send email. Please check your Email Delivery configuration above.",
                    },
                    { status: result.configured ? 500 : 400 }
                );
            }

            if (docRow?.id) {
                try {
                    await supabase
                        .from("documents")
                        .update({
                            url: JSON.stringify({
                                ...entry,
                                emailSent: true,
                                emailSentAt: new Date().toISOString(),
                            }),
                        })
                        .eq("id", docRow.id);
                } catch {}
            }

            return NextResponse.json({
                success: true,
                prospectSent: result.prospectSent,
                ownerSent: result.ownerSent,
            });
        }

        if (action === "update_stage") {
            const targetEmail = String(body?.email || "").trim().toLowerCase();
            const nextStage = String(body?.stage || "New").trim().slice(0, 40);
            if (!targetEmail) {
                return NextResponse.json({ error: "Missing entry email." }, { status: 400 });
            }

            const { data: docRow } = await supabase
                .from("documents")
                .select("id, url")
                .eq("category", "CLUBFLOW_WAITLIST")
                .eq("name", targetEmail)
                .limit(1)
                .maybeSingle();

            if (!docRow?.id) {
                return NextResponse.json({ error: "Waitlist entry not found." }, { status: 404 });
            }

            let parsed: any = {};
            try {
                parsed = JSON.parse(docRow.url || "{}");
            } catch {}

            await supabase
                .from("documents")
                .update({
                    url: JSON.stringify({
                        ...parsed,
                        stage: nextStage,
                        updatedAt: new Date().toISOString(),
                    }),
                })
                .eq("id", docRow.id);

            return NextResponse.json({ success: true, stage: nextStage });
        }

        if (action === "mark_read") {
            const targetEmail = String(body?.email || "").trim().toLowerCase();
            const nextUnread = Boolean(body?.unread);
            if (!targetEmail) {
                return NextResponse.json({ error: "Missing entry email." }, { status: 400 });
            }
            const { data: docRow } = await supabase
                .from("documents")
                .select("id, url")
                .eq("category", "CLUBFLOW_WAITLIST")
                .eq("name", targetEmail)
                .limit(1)
                .maybeSingle();
            if (docRow?.id) {
                let parsed: any = {};
                try { parsed = JSON.parse(docRow.url || "{}"); } catch {}
                await supabase
                    .from("documents")
                    .update({
                        url: JSON.stringify({
                            ...parsed,
                            unread: nextUnread,
                            readAt: nextUnread ? null : new Date().toISOString(),
                        }),
                    })
                    .eq("id", docRow.id);
            }
            return NextResponse.json({ success: true, unread: nextUnread });
        }

        if (action === "mark_all_read") {
            const { data: allRows } = await supabase
                .from("documents")
                .select("id, url")
                .eq("category", "CLUBFLOW_WAITLIST")
                .limit(250);
            const nowRead = new Date().toISOString();
            for (const row of allRows || []) {
                try {
                    const parsed = JSON.parse(row.url || "{}");
                    if (parsed.unread !== false && !parsed.readAt) {
                        await supabase
                            .from("documents")
                            .update({
                                url: JSON.stringify({ ...parsed, unread: false, readAt: nowRead }),
                            })
                            .eq("id", row.id);
                    }
                } catch {}
            }
            return NextResponse.json({ success: true });
        }

        if (action === "send_reply") {
            const targetEmail = String(body?.email || "").trim().toLowerCase();
            const replyText = String(body?.replyText || "").trim().slice(0, 3000);
            if (!targetEmail || !replyText) {
                return NextResponse.json({ error: "Recipient email and reply message are required." }, { status: 400 });
            }

            const { data: docRow } = await supabase
                .from("documents")
                .select("id, url")
                .eq("category", "CLUBFLOW_WAITLIST")
                .eq("name", targetEmail)
                .limit(1)
                .maybeSingle();

            let parsed: any = body?.entry || {};
            if (docRow?.url) {
                try { parsed = JSON.parse(docRow.url); } catch {}
            }

            const clubLabel = String(parsed.clubName || "Your Football Club").trim();
            const nowReply = new Date().toISOString();

            const sendRes = await sendEmailDetailed({
                to: targetEmail,
                subject: `Re: ClubFlow January Early Access — ${clubLabel}`,
                text: `${replyText}\n\n— ClubFlow Team\ninfo@clubflow.org.uk\nhttps://www.clubflow.org.uk`,
                replyTo: "info@clubflow.org.uk",
            });

            if (!sendRes.sent) {
                return NextResponse.json(
                    {
                        success: false,
                        emailConfigured: sendRes.configured,
                        emailDelivered: false,
                        error: sendRes.configured
                            ? `Could not send from info@clubflow.org.uk: ${sendRes.error || "SMTP delivery rejected."}`
                            : "Enter your info@clubflow.org.uk mailbox password once below so ClubFlow can send emails directly from info@clubflow.org.uk.",
                    },
                    { status: 400 }
                );
            }

            const prevMsgs = Array.isArray(parsed.messages)
                ? parsed.messages
                : parsed.message
                ? [{ text: String(parsed.message), sentAt: parsed.createdAt || nowReply, from: "club" }]
                : [];
            const nextMsgs = [
                ...prevMsgs,
                {
                    text: replyText,
                    sentAt: nowReply,
                    from: "founder",
                    delivered: true,
                },
            ].slice(-15);

            if (docRow?.id) {
                await supabase
                    .from("documents")
                    .update({
                        url: JSON.stringify({
                            ...parsed,
                            messages: nextMsgs,
                            unread: false,
                            readAt: nowReply,
                            stage: "Replied",
                            lastRepliedAt: nowReply,
                            updatedAt: nowReply,
                        }),
                    })
                    .eq("id", docRow.id);
            }

            return NextResponse.json({
                success: true,
                emailConfigured: true,
                emailDelivered: true,
                messages: nextMsgs,
            });
        }

        if (action === "save_reply_template") {
            const openingTemplate = String(body?.openingTemplate || "").slice(0, 4000).trim();
            if (!openingTemplate) {
                return NextResponse.json({ error: "Template cannot be empty." }, { status: 400 });
            }

            const ownerClubId = await resolveOwnerClubId(supabase);
            if (!ownerClubId) {
                return NextResponse.json({ error: "Could not resolve owner workspace." }, { status: 500 });
            }

            const payloadStr = JSON.stringify({
                openingTemplate,
                updatedAt: new Date().toISOString(),
            });

            const { data: existingTpl } = await supabase
                .from("documents")
                .select("id")
                .eq("category", "CLUBFLOW_WAITLIST_TEMPLATE")
                .eq("name", "default_opening_reply")
                .limit(1)
                .maybeSingle();

            if (existingTpl?.id) {
                const { error: upErr } = await supabase
                    .from("documents")
                    .update({ url: payloadStr })
                    .eq("id", existingTpl.id);
                if (upErr) {
                    return NextResponse.json({ error: upErr.message }, { status: 500 });
                }
            } else {
                const { error: insErr } = await supabase.from("documents").insert({
                    club_id: ownerClubId,
                    name: "default_opening_reply",
                    type: "JSON",
                    category: "CLUBFLOW_WAITLIST_TEMPLATE",
                    url: payloadStr,
                });
                if (insErr) {
                    return NextResponse.json({ error: insErr.message }, { status: 500 });
                }
            }

            return NextResponse.json({ success: true, replyTemplate: openingTemplate });
        }

        return NextResponse.json({ error: "Unknown action." }, { status: 400 });
    } catch (err: any) {
        return NextResponse.json(
            { error: err?.message || "Waitlist admin action failed." },
            { status: 500 }
        );
    }
}
