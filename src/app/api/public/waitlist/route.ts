import { NextResponse } from "next/server";
import crypto from "crypto";
import fs from "fs";
import os from "os";
import path from "path";
import { createClient } from "@supabase/supabase-js";
import { getServerSupabase } from "@/lib/supabase";
import { sendWaitlistEmails } from "@/lib/email-service";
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
        const entry = {
            id: `wl-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            email,
            name: name || null,
            role: role || "Manager",
            clubName,
            contactHandle: contactHandle || null,
            leagueUrl: safeLeagueUrl,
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
                    const merged = {
                        ...prev,
                        ...entry,
                        id: prev.id || entry.id,
                        createdAt: prev.createdAt || nowIso,
                        updatedAt: nowIso,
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

        await sendWaitlistEmails({
            email,
            name,
            role,
            clubName,
            contactHandle,
            leagueUrl: safeLeagueUrl,
            channel,
            refTag,
            siteOrigin: origin,
        });

        return NextResponse.json({
            success: true,
            clubName,
            email,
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

        entries.sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));

        return NextResponse.json({
            success: true,
            entries,
        });
    } catch (err: any) {
        return NextResponse.json(
            { error: err?.message || "Failed to load waitlist" },
            { status: 500 }
        );
    }
}
