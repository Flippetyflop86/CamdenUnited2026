import { NextResponse } from "next/server";
import fs from "fs";
import os from "os";
import path from "path";
import { createClient } from "@supabase/supabase-js";
import { getServerSupabase } from "@/lib/supabase";
import { sendWaitlistEmails } from "@/lib/email-service";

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
        const body = await request.json().catch(() => ({}));
        const email = String(body?.email || "").trim().toLowerCase();
        const clubName = String(body?.clubName || "").trim();
        const name = String(body?.name || "").trim();
        const role = String(body?.role || "Manager").trim();
        const contactHandle = String(body?.contactHandle || "").trim();
        const leagueUrl = String(body?.leagueUrl || "").trim();
        const claimPreviewId = String(body?.claimPreviewId || "").trim();
        const refTag = String(body?.ref || body?.src || "").trim();
        const referrer = String(body?.referrer || request.headers.get("referer") || "").trim();
        const ua = request.headers.get("user-agent") || "";

        if (!clubName) {
            return NextResponse.json({ error: "Please enter your club name." }, { status: 400 });
        }
        if (!email || !email.includes("@")) {
            return NextResponse.json({ error: "Please enter a valid email address." }, { status: 400 });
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
            leagueUrl: leagueUrl || null,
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

        // Local fallback file in case service key isn't present in local dev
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
            leagueUrl,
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
                            entries.push(item);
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
