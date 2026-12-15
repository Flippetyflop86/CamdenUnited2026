import { NextResponse } from "next/server";
import { getServerSupabase } from "@/lib/supabase";
import {
    reconcileClubFixtures,
    appendFixtureSyncLog,
    isUrgentFixtureChange,
    buildFixtureChangesWhatsAppMessage,
    type FixtureChange,
} from "@/lib/fixture-reconcile";
import { sendFixtureChangeAlertEmail } from "@/lib/email-service";
import { getSafeSiteOrigin, isAuthorizedCronRequest } from "@/lib/server-security";

export const preferredRegion = ["lhr1"];

function isOurClubName(candidate: string, clubName: string): boolean {
    const c = (candidate || "").toLowerCase().trim();
    const target = (clubName || "").toLowerCase().trim();
    const core = target.replace(/\bfc\b/g, "").trim();
    if (!c || !target) return false;
    if (c === target) return true;
    if (core.length >= 4 && c === core) return true;
    return c.includes(target);
}

export async function GET(request: Request) {
    return handleScheduledLeagueAndSquadSync(request);
}

export async function POST(request: Request) {
    return handleScheduledLeagueAndSquadSync(request);
}

async function handleScheduledLeagueAndSquadSync(request: Request) {
    const supabase = getServerSupabase();
    const authHeader = request.headers.get("authorization");
    const isCronAuthorized = isAuthorizedCronRequest(request);

    let scopedClubId: string | null = null;

    if (!isCronAuthorized) {
        // Allow an authenticated club staff member to trigger a background refresh for their own club
        const token = authHeader?.split(" ")[1];
        if (!token) {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }
        const {
            data: { user },
            error: authErr,
        } = await supabase.auth.getUser(token);
        if (authErr || !user) {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }
        const { data: member } = await supabase
            .from("club_members")
            .select("club_id")
            .eq("user_id", user.id)
            .maybeSingle();
        if (!member?.club_id) {
            return NextResponse.json({ error: "Club membership not found" }, { status: 404 });
        }
        scopedClubId = member.club_id;
    }

    try {
        const todayIso = new Date().toISOString().split("T")[0];
        const nowIso = new Date().toISOString();
        const origin = getSafeSiteOrigin(request);

        // 1. Auto-clear expired player injury return dates & expired holidays (#33)
        let playersQuery = supabase
            .from("players")
            .select("id, medical_status, holiday_end, notes")
            .in("medical_status", ["Injured", "Doubtful", "Holiday"]);
        if (scopedClubId) {
            playersQuery = playersQuery.eq("club_id", scopedClubId);
        }
        const { data: candidatePlayers } = await playersQuery;
        let clearedInjuriesCount = 0;

        for (const pl of candidatePlayers || []) {
            const notesStr = pl.notes || "";
            if (/\[LEFT_STATUS:[^\]]+\]/.test(notesStr)) continue;
            const retMatch = notesStr.match(/\[RETURN_DATE:([^\]]+)\]/);
            const retDate = retMatch ? retMatch[1].trim() : "";

            const injuryReady =
                (pl.medical_status === "Injured" || pl.medical_status === "Doubtful") &&
                Boolean(retDate && retDate <= todayIso);
            const holidayReady =
                pl.medical_status === "Holiday" &&
                Boolean(pl.holiday_end && String(pl.holiday_end).slice(0, 10) < todayIso);

            if (injuryReady || holidayReady) {
                const cleanedNotes = notesStr
                    .replace(/\[RETURN_DATE:[^\]]*\]\s*/g, "")
                    .replace(/\[INJURY:[^\]]*\]\s*/g, "")
                    .replace(/\[OUT_DURATION:[^\]]*\]\s*/g, "")
                    .trim();
                await supabase
                    .from("players")
                    .update({
                        medical_status: "Available",
                        availability: true,
                        notes: cleanedNotes,
                        holiday_start: null,
                        holiday_end: null,
                    })
                    .eq("id", pl.id);
                clearedInjuriesCount++;
            }
        }

        // 2. Sync League Table & Fixtures for clubs with a configured league_url (#22)
        let clubsQuery = supabase
            .from("clubs")
            .select(
                "id, name, primary_color, league_url, league_position, default_competition, last_import_history, notifications_enabled, notification_email"
            );
        if (scopedClubId) {
            clubsQuery = clubsQuery.eq("id", scopedClubId);
        } else {
            clubsQuery = clubsQuery.not("league_url", "is", null);
        }

        let { data: clubs, error: clubsQueryErr } = await clubsQuery;
        if (clubsQueryErr) {
            let fallbackQuery = supabase
                .from("clubs")
                .select("id, name, league_url, league_position, default_competition, last_import_history");
            fallbackQuery = scopedClubId
                ? fallbackQuery.eq("id", scopedClubId)
                : fallbackQuery.not("league_url", "is", null);
            const fallbackRes = await fallbackQuery;
            clubs = fallbackRes.data as any;
        }
        let syncedClubsCount = 0;
        let syncedFixturesCount = 0;
        const allFixtureChanges: FixtureChange[] = [];

        for (const club of clubs || []) {
            let leagueUrl = (club.league_url || "").trim();
            if (!leagueUrl && scopedClubId) {
                // No league URL saved on the club row — recover it from the league table the club already connected
                try {
                    const { data: cacheRows } = await supabase
                        .from("documents")
                        .select("url")
                        .eq("club_id", club.id)
                        .eq("category", "LEAGUE_TABLE_CACHE")
                        .order("created_at", { ascending: false })
                        .limit(1);
                    const cached = cacheRows?.[0]?.url ? JSON.parse(cacheRows[0].url) : null;
                    const recovered = String(cached?.connectedUrl || "").trim();
                    if (/^https?:\/\//i.test(recovered)) {
                        leagueUrl = recovered;
                        await supabase.from("clubs").update({ league_url: recovered }).eq("id", club.id);
                    }
                } catch {}
            }
            if (!leagueUrl || !/^https?:\/\//i.test(leagueUrl)) continue;

            try {
                let leagueTeamNames: string[] = [];
                // A. Sync League Standings
                const syncRes = await fetch(`${origin}/api/sync-league`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        url: leagueUrl,
                        clubName: club.name || "Club",
                        clubId: club.id,
                        divisionHint: (club as any).default_competition || undefined,
                    }),
                });
                const syncData = await syncRes.json().catch(() => null);
                const rawRows: any[] = Array.isArray(syncData?.standings)
                    ? syncData.standings
                    : Array.isArray(syncData?.teams)
                    ? syncData.teams
                    : Array.isArray(syncData?.table)
                    ? syncData.table
                    : [];

                if (rawRows.length > 0) {
                    const prevRows: any[] = Array.isArray(club.last_import_history?.leagueTable)
                        ? club.last_import_history.leagueTable
                        : [];
                    const prevPosByTeam = new Map<string, number>();
                    for (const pr of prevRows) {
                        if (pr?.team_name && typeof pr.position === "number") {
                            prevPosByTeam.set(String(pr.team_name).toLowerCase().trim(), pr.position);
                        }
                    }

                    const normalizedRows = rawRows.map((r: any, idx: number) => {
                        const teamName = String(r.team_name || r.team || "Club").trim();
                        const pos = Number(r.position ?? idx + 1);
                        const prevPos = prevPosByTeam.get(teamName.toLowerCase()) ?? pos;
                        return {
                            position: pos,
                            previous_position: prevPos,
                            team_name: teamName,
                            played: Number(r.played ?? 0),
                            won: Number(r.won ?? 0),
                            drawn: Number(r.drawn ?? 0),
                            lost: Number(r.lost ?? 0),
                            goals_for: Number(r.goals_for ?? r.gf ?? 0),
                            goals_against: Number(r.goals_against ?? r.ga ?? 0),
                            goal_difference: Number(
                                r.goal_difference ?? (Number(r.goals_for ?? 0) - Number(r.goals_against ?? 0))
                            ),
                            points: Number(r.points ?? r.pts ?? 0),
                            form: Array.isArray(r.form) ? r.form : undefined,
                            is_our_club: Boolean(r.is_our_club || isOurClubName(teamName, club.name || "")),
                        };
                    });

                    const ourRow = normalizedRows.find((r) => r.is_our_club);
                    leagueTeamNames = normalizedRows.filter((r) => !r.is_our_club).map((r) => r.team_name);
                    const resolvedLeagueUrl = syncData?.resolvedUrl || leagueUrl;
                    const nextHistory = {
                        ...(club.last_import_history || {}),
                        leagueTable: normalizedRows,
                        updatedAt: nowIso,
                    };

                    await supabase
                        .from("clubs")
                        .update({
                            league_position: ourRow ? ourRow.position : club.league_position,
                            last_import_history: nextHistory,
                        })
                        .eq("id", club.id);

                    const tablePayload = JSON.stringify({
                        teams: normalizedRows,
                        connectedUrl: resolvedLeagueUrl,
                        updatedAt: nowIso,
                    });
                    const { data: existingCache } = await supabase
                        .from("documents")
                        .select("id")
                        .eq("club_id", club.id)
                        .eq("category", "LEAGUE_TABLE_CACHE")
                        .maybeSingle();

                    if (existingCache?.id) {
                        await supabase
                            .from("documents")
                            .update({ url: tablePayload, name: "League Standings Cache" })
                            .eq("id", existingCache.id);
                    } else {
                        await supabase.from("documents").insert({
                            club_id: club.id,
                            name: "League Standings Cache",
                            type: "JSON",
                            category: "LEAGUE_TABLE_CACHE",
                            url: tablePayload,
                        });
                    }

                    syncedClubsCount++;
                }

                // B. Sync Fixtures & Full-Time Scores (non-destructive: never overwrites manual lineups or scorers)
                const fixRes = await fetch(`${origin}/api/sync-fixtures`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        url: syncData?.resolvedUrl || leagueUrl,
                        teamPageUrl: syncData?.teamPageUrl || undefined,
                        divisionHint: syncData?.leagueName || (club as any).default_competition || undefined,
                        clubName: club.name || "Club",
                        clubId: club.id,
                    }),
                });
                const fixData = await fixRes.json().catch(() => null);
                const incomingFixtures: any[] = [
                    ...(Array.isArray(fixData?.matches) ? fixData.matches : []),
                    ...(Array.isArray(syncData?.matches) ? syncData.matches : []),
                ];

                if (incomingFixtures.length > 0 && fixData?.success !== false) {
                    // The league's fixtures page is the source of truth: add, move and remove fixtures to match it
                    const { changes } = await reconcileClubFixtures(supabase, {
                        clubId: club.id,
                        incoming: incomingFixtures,
                        leagueTeamNames,
                        todayIso,
                    });
                    syncedFixturesCount += changes.filter((c) => c.type !== "needs_attention").length;
                    if (changes.length > 0) {
                        allFixtureChanges.push(...changes);
                        const newlyLogged = await appendFixtureSyncLog(supabase, club.id, changes, nowIso);
                        const urgentChanges = newlyLogged.filter((c) => isUrgentFixtureChange(c.type));

                        // Optional manager email alert when schedule changes (postponed, rescheduled, KO/venue moved)
                        if (urgentChanges.length > 0 && Boolean((club as any).notifications_enabled)) {
                            try {
                                let recipientEmail = String((club as any).notification_email || "").trim();
                                if (!recipientEmail.includes("@")) {
                                    const { data: managerRows } = await supabase
                                        .from("club_members")
                                        .select("user_id, role")
                                        .eq("club_id", club.id)
                                        .in("role", ["manager", "admin", "owner"])
                                        .limit(1);
                                    const managerUserId = managerRows?.[0]?.user_id;
                                    if (managerUserId) {
                                        const { data: userRes } = await supabase.auth.admin.getUserById(managerUserId);
                                        recipientEmail = String(userRes?.user?.email || "").trim();
                                    }
                                }
                                if (recipientEmail.includes("@")) {
                                    const whatsappMessage = buildFixtureChangesWhatsAppMessage(
                                        urgentChanges,
                                        club.name
                                    );
                                    await sendFixtureChangeAlertEmail({
                                        to: recipientEmail,
                                        clubName: club.name,
                                        primaryColor: (club as any).primary_color,
                                        changes: urgentChanges,
                                        whatsappMessage,
                                        siteOrigin: origin,
                                    });
                                }
                            } catch (notifyErr) {
                                console.warn(`Fixture change email alert warning for club ${club.id}:`, notifyErr);
                            }
                        }
                    }
                }
            } catch (clubSyncErr) {
                console.warn(`Scheduled league sync warning for club ${club.id}:`, clubSyncErr);
            }
        }

        return NextResponse.json({
            success: true,
            syncedClubsCount,
            syncedFixturesCount,
            ...(scopedClubId ? { fixtureChanges: allFixtureChanges } : {}),
            clearedInjuriesCount,
            syncedAt: nowIso,
        });
    } catch (err: any) {
        console.error("Scheduled league-sync error:", err);
        return NextResponse.json(
            { error: err.message || "Internal Server Error" },
            { status: 500 }
        );
    }
}
