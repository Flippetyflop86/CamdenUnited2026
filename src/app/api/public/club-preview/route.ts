import { NextResponse } from "next/server";
import crypto from "crypto";
import fs from "fs";
import os from "os";
import path from "path";
import { createClient } from "@supabase/supabase-js";
import { getServerSupabase } from "@/lib/supabase";
import { parseUniversalStandings } from "@/lib/universal-league-parser";
import { isPlatformFounder } from "@/lib/feature-flags";

function getLocalPreviewCacheDir(): string {
    const dir = path.join(os.tmpdir(), "clubflow-claim-previews");
    try {
        fs.mkdirSync(dir, { recursive: true });
    } catch {}
    return dir;
}

function getAuthedOrServiceSupabase(token: string) {
    if (process.env.SUPABASE_SERVICE_ROLE_KEY) {
        return getServerSupabase();
    }
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";
    return createClient(url, anonKey, {
        auth: { autoRefreshToken: false, persistSession: false },
        global: { headers: { Authorization: `Bearer ${token}` } },
    });
}

type StandingsPreviewRow = {
    position: number;
    team_name: string;
    played: number;
    won: number;
    drawn: number;
    lost: number;
    goals_for: number;
    goals_against: number;
    goal_difference: number;
    points: number;
    form?: ("W" | "D" | "L")[];
    is_our_club: boolean;
};

function parsePastedStandingsRows(raw: string, targetClubName: string): StandingsPreviewRow[] {
    return parseUniversalStandings(raw, targetClubName);
}

async function resolveAdminMember(request: Request) {
    const token = request.headers.get("Authorization")?.split(" ")[1];
    if (!token) return { error: "Unauthorized", status: 401 as const };

    const supabase = getAuthedOrServiceSupabase(token);
    const {
        data: { user },
        error: authErr,
    } = await supabase.auth.getUser(token);
    if (authErr || !user) return { error: "Unauthorized", status: 401 as const };
    if (!isPlatformFounder(user.email)) {
        return { error: "Forbidden", status: 403 as const };
    }

    const { data: member } = await supabase
        .from("club_members")
        .select("club_id, role")
        .eq("user_id", user.id)
        .maybeSingle();

    if (!member?.club_id) {
        return { error: "Club membership not found", status: 404 as const };
    }

    return { user, member, supabase };
}

export async function GET(request: Request) {
    try {
        const auth = await resolveAdminMember(request);
        if ("error" in auth) {
            return NextResponse.json({ error: auth.error }, { status: auth.status });
        }

        const { data: rows } = await auth.supabase
            .from("documents")
            .select("id, name, url, created_at")
            .eq("club_id", auth.member.club_id)
            .eq("category", "CLAIMABLE_CLUB_PREVIEW")
            .order("created_at", { ascending: false })
            .limit(25);

        const previews = (rows || [])
            .map((r: any) => {
                try {
                    const parsed = JSON.parse(r.url);
                    return {
                        id: r.name,
                        docId: r.id,
                        clubName: parsed.clubName,
                        primaryColor: parsed.primaryColor,
                        competition: parsed.competition,
                        leaguePosition: parsed.leaguePosition,
                        teamsCount: Array.isArray(parsed.standings) ? parsed.standings.length : 0,
                        fixturesCount: Array.isArray(parsed.fixtures) ? parsed.fixtures.length : 0,
                        createdAt: parsed.createdAt || r.created_at,
                        analytics: parsed.analytics || {
                            totalOpens: 0,
                            uniqueVisitors: 0,
                            claimClicks: 0,
                            lastOpenedAt: null,
                            events: [],
                        },
                    };
                } catch {
                    return null;
                }
            })
            .filter(Boolean);

        return NextResponse.json({ success: true, previews });
    } catch (err: any) {
        return NextResponse.json({ error: err.message || "Failed to list previews" }, { status: 500 });
    }
}

export async function POST(request: Request) {
    try {
        const auth = await resolveAdminMember(request);
        if ("error" in auth) {
            return NextResponse.json({ error: auth.error }, { status: auth.status });
        }

        const body = await request.json();
        const clubName = String(body?.clubName || "").trim();
        if (!clubName) {
            return NextResponse.json({ error: "Please enter a target club name." }, { status: 400 });
        }

        const primaryColor = /^#[0-9a-f]{3,6}$/i.test(String(body?.primaryColor || "").trim())
            ? String(body.primaryColor).trim()
            : "#dc2626";
        const awayColor = /^#[0-9a-f]{3,6}$/i.test(String(body?.awayColor || "").trim())
            ? String(body.awayColor).trim()
            : "#1e293b";
        const logoUrl = body?.logoUrl ? String(body.logoUrl).trim() : null;
        let competition = String(body?.competition || "").trim();
        const location = String(body?.location || "").trim();
        let leagueUrl = String(body?.leagueUrl || "").trim();
        const rawStandingsPaste = String(body?.rawStandingsPaste || "").trim();

        const origin =
            request.headers.get("origin") ||
            new URL(request.url).origin ||
            process.env.NEXT_PUBLIC_SITE_URL ||
            "https://www.clubflow.org.uk";

        let standings: StandingsPreviewRow[] = [];
        let fixtures: any[] = [];
        let leaguePosition: number | null = null;
        let teamPageUrl: string | null = null;
        let syncNote = "";

        if (rawStandingsPaste) {
            standings = parsePastedStandingsRows(rawStandingsPaste, clubName);
            const ourRow = standings.find((r) => r.is_our_club);
            if (ourRow) leaguePosition = ourRow.position;
        }

        if (leagueUrl) {
            if (standings.length === 0) {
                try {
                    const syncRes = await fetch(`${origin}/api/sync-league`, {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                            url: leagueUrl,
                            clubName,
                            divisionHint: competition || undefined,
                        }),
                    });
                    const syncData = await syncRes.json().catch(() => null);
                    if (syncData?.success && Array.isArray(syncData.teams) && syncData.teams.length > 0) {
                        standings = syncData.teams;
                        leaguePosition = syncData.position || standings.find((r) => r.is_our_club)?.position || null;
                        if (syncData.resolvedUrl) leagueUrl = syncData.resolvedUrl;
                        if (syncData.teamPageUrl) teamPageUrl = syncData.teamPageUrl;
                        if (syncData.leagueName && !competition) competition = syncData.leagueName;
                    } else if (syncData?.error) {
                        syncNote = syncData.error;
                    }
                } catch {}
            }

            try {
                const fixRes = await fetch(`${origin}/api/sync-fixtures`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        url: leagueUrl,
                        teamPageUrl: teamPageUrl || undefined,
                        clubName,
                    }),
                });
                const fixData = await fixRes.json().catch(() => null);
                if (fixData?.success && Array.isArray(fixData.matches) && fixData.matches.length > 0) {
                    fixtures = fixData.matches.slice(0, 50);
                }
            } catch {}
        }

        const slugBase = clubName
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/^-+|-+$/g, "")
            .slice(0, 32) || "club";
        const suffix = crypto.randomBytes(3).toString("hex");
        const previewId = `${slugBase}-${suffix}`;
        const createdAt = new Date().toISOString();

        const previewPayload = {
            id: previewId,
            clubName,
            primaryColor,
            awayColor,
            logoUrl,
            competition: competition || "League",
            location: location || null,
            leagueUrl: leagueUrl || null,
            leaguePosition,
            standings,
            fixtures,
            createdAt,
        };

        const payloadJson = JSON.stringify(previewPayload);
        try {
            fs.writeFileSync(
                path.join(getLocalPreviewCacheDir(), `${previewId}.json`),
                payloadJson,
                "utf8"
            );
        } catch {}

        const { error: insertErr } = await auth.supabase.from("documents").insert({
            club_id: auth.member.club_id,
            name: previewId,
            type: "JSON",
            category: "CLAIMABLE_CLUB_PREVIEW",
            url: payloadJson,
        });

        if (insertErr) {
            return NextResponse.json({ error: insertErr.message }, { status: 500 });
        }

        return NextResponse.json({
            success: true,
            preview: previewPayload,
            shareUrl: `${origin}/claim/${previewId}`,
            syncNote: syncNote || undefined,
        });
    } catch (err: any) {
        return NextResponse.json({ error: err.message || "Failed to generate preview" }, { status: 500 });
    }
}
