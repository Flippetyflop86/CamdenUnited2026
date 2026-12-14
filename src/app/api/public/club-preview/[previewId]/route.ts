import { NextResponse } from "next/server";
import crypto from "crypto";
import fs from "fs";
import os from "os";
import path from "path";
import { getServerSupabase } from "@/lib/supabase";

function detectChannel(srcParam: string, referrer: string, ua: string): string {
    const s = (srcParam || "").trim().toLowerCase();
    if (s === "x" || s === "twitter" || s === "x_dm") return "X / Twitter";
    if (s === "wa" || s === "whatsapp") return "WhatsApp";
    if (s === "ig" || s === "instagram") return "Instagram";
    if (s === "fb" || s === "facebook") return "Facebook";
    if (s === "email") return "Email";
    if (s === "reddit") return "Reddit";
    if (s) return srcParam.trim();

    const ref = (referrer || "").toLowerCase();
    if (ref.includes("t.co") || ref.includes("x.com") || ref.includes("twitter.com")) return "X / Twitter";
    if (ref.includes("whatsapp")) return "WhatsApp";
    if (ref.includes("instagram.com")) return "Instagram";
    if (ref.includes("facebook.com") || ref.includes("fb.com")) return "Facebook";
    if (ref.includes("reddit.com")) return "Reddit";
    if (ref.includes("linkedin.com")) return "LinkedIn";
    if (ref.includes("google.")) return "Google";

    const u = (ua || "").toLowerCase();
    if (u.includes("whatsapp")) return "WhatsApp";
    if (u.includes("twitter")) return "X / Twitter";
    if (u.includes("instagram")) return "Instagram";
    if (u.includes("fban") || u.includes("fbav")) return "Facebook";

    return "Direct / DM Link";
}

function detectDevice(ua: string): string {
    const u = (ua || "").toLowerCase();
    if (u.includes("iphone")) return "iPhone";
    if (u.includes("ipad")) return "iPad";
    if (u.includes("android")) return "Android";
    if (u.includes("macintosh") || u.includes("mac os")) return "Mac";
    if (u.includes("windows")) return "Windows PC";
    if (u.includes("linux")) return "Desktop";
    return "Browser";
}

function isBotUserAgent(ua: string): boolean {
    return /bot|crawler|spider|preview|WhatsApp\/|Twitterbot|facebookexternalhit|Slackbot|Discordbot|TelegramBot|LinkedInBot/i.test(
        ua || ""
    );
}

export async function GET(
    _request: Request,
    context: { params: Promise<{ previewId: string }> }
) {
    try {
        const { previewId } = await context.params;
        const cleanId = String(previewId || "").trim().toLowerCase();
        if (!/^[a-z0-9\-]{4,80}$/.test(cleanId)) {
            return NextResponse.json({ error: "Invalid preview link." }, { status: 400 });
        }

        const supabase = getServerSupabase();
        const { data: doc } = await supabase
            .from("documents")
            .select("name, url, created_at")
            .eq("category", "CLAIMABLE_CLUB_PREVIEW")
            .eq("name", cleanId)
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle();

        if (doc?.url) {
            const parsed = JSON.parse(doc.url);
            const { analytics: _omitAnalytics, ...publicPreview } = parsed;
            return NextResponse.json({
                success: true,
                preview: publicPreview,
            });
        }

        const localFile = path.join(os.tmpdir(), "clubflow-claim-previews", `${cleanId}.json`);
        if (fs.existsSync(localFile)) {
            const rawLocal = fs.readFileSync(localFile, "utf8");
            const parsedLocal = JSON.parse(rawLocal);
            const { analytics: _omit, ...publicPreview } = parsedLocal;
            return NextResponse.json({
                success: true,
                preview: publicPreview,
            });
        }

        return NextResponse.json(
            { error: "This club preview link could not be found or has been removed." },
            { status: 404 }
        );
    } catch (err: any) {
        return NextResponse.json(
            { error: err.message || "Failed to load club preview." },
            { status: 500 }
        );
    }
}

export async function POST(
    request: Request,
    context: { params: Promise<{ previewId: string }> }
) {
    try {
        const { previewId } = await context.params;
        const cleanId = String(previewId || "").trim().toLowerCase();
        if (!/^[a-z0-9\-]{4,80}$/.test(cleanId)) {
            return NextResponse.json({ ok: false }, { status: 400 });
        }

        const ua = request.headers.get("user-agent") || "";
        if (isBotUserAgent(ua)) {
            return NextResponse.json({ ok: true, skipped: "bot" });
        }

        const body = await request.json().catch(() => ({}));
        if (body?.adminTest) {
            return NextResponse.json({ ok: true, skipped: "admin_test" });
        }

        const action = String(body?.action || "opened").slice(0, 40);
        const recipientTag = String(body?.to || "").trim().slice(0, 60) || null;
        const srcParam = String(body?.src || "").trim().slice(0, 40);
        const referrer = String(body?.referrer || request.headers.get("referer") || "").slice(0, 200);

        const ip =
            request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
            request.headers.get("x-real-ip") ||
            "unknown";
        const rawCity = request.headers.get("x-vercel-ip-city") || "";
        const country = request.headers.get("x-vercel-ip-country") || "";
        let location: string | null = null;
        try {
            const decodedCity = rawCity ? decodeURIComponent(rawCity) : "";
            location = [decodedCity, country].filter(Boolean).join(", ") || null;
        } catch {
            location = country || null;
        }

        const visitorId = crypto
            .createHash("sha256")
            .update(`${cleanId}:${ip}:${ua}`)
            .digest("hex")
            .slice(0, 10);

        const channel = detectChannel(srcParam, referrer, ua);
        const device = detectDevice(ua);
        const timestamp = new Date().toISOString();

        const supabase = getServerSupabase();
        const { data: doc } = await supabase
            .from("documents")
            .select("id, url")
            .eq("category", "CLAIMABLE_CLUB_PREVIEW")
            .eq("name", cleanId)
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle();

        if (!doc?.id || !doc?.url) {
            return NextResponse.json({ ok: true });
        }

        const parsed = JSON.parse(doc.url);
        const prevEvents: any[] = Array.isArray(parsed?.analytics?.events)
            ? parsed.analytics.events
            : [];

        const newEvent = {
            id: `ev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
            visitorId,
            recipientTag,
            channel,
            device,
            location,
            action,
            timestamp,
        };

        const nextEvents = [newEvent, ...prevEvents].slice(0, 60);
        const openEvents = nextEvents.filter(e => e.action === "opened");
        const uniqueVisitors = new Set(nextEvents.map(e => e.visitorId)).size;
        const claimClicks = nextEvents.filter(e => e.action === "clicked_claim").length;

        const updatedPayload = {
            ...parsed,
            analytics: {
                totalOpens: Math.max(Number(parsed?.analytics?.totalOpens || 0) + (action === "opened" ? 1 : 0), openEvents.length),
                uniqueVisitors: Math.max(Number(parsed?.analytics?.uniqueVisitors || 0), uniqueVisitors),
                claimClicks: Math.max(Number(parsed?.analytics?.claimClicks || 0) + (action === "clicked_claim" ? 1 : 0), claimClicks),
                lastOpenedAt: timestamp,
                events: nextEvents,
            },
        };

        await supabase
            .from("documents")
            .update({ url: JSON.stringify(updatedPayload) })
            .eq("id", doc.id);

        return NextResponse.json({ ok: true });
    } catch {
        return NextResponse.json({ ok: false }, { status: 500 });
    }
}
