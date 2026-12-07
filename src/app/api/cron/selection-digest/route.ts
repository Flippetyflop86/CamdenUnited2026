import { NextResponse } from "next/server";
import { getServerSupabase } from "@/lib/supabase";
import { sendEmail } from "@/lib/email-service";
import { isFormerPlayer } from "@/lib/utils";

type AvailabilityItem = {
    playerId: string;
    status: "Available" | "Maybe" | "Unavailable" | string;
    notes?: string;
};

function parseMatchAvailability(notes?: string | null): AvailabilityItem[] {
    if (!notes) return [];
    const match = notes.match(/\[AVAILABILITY:\s*(\[[\s\S]*?\])\s*\]/);
    if (!match?.[1]) return [];
    try {
        const parsed = JSON.parse(match[1]);
        return Array.isArray(parsed) ? parsed : [];
    } catch {
        return [];
    }
}

function addDaysIso(baseDateStr: string, days: number): string {
    const d = new Date(`${baseDateStr}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().split("T")[0];
}

function formatReadableDate(dateStr: string): string {
    try {
        return new Date(`${dateStr}T12:00:00Z`).toLocaleDateString("en-GB", {
            weekday: "long",
            day: "numeric",
            month: "short",
        });
    } catch {
        return dateStr;
    }
}

export async function GET(request: Request) {
    return handleSelectionDigest(request);
}

export async function POST(request: Request) {
    return handleSelectionDigest(request);
}

async function handleSelectionDigest(request: Request) {
    const supabase = getServerSupabase();
    const authHeader = request.headers.get("authorization");
    const isVercelCron = request.headers.get("x-vercel-cron") === "1";

    let targetClubId: string | null = null;
    let manualRecipientEmail: string | null = null;

    // Check if invoked by an authenticated manager for an immediate preview/send
    if (request.method === "POST" && !isVercelCron) {
        try {
            const body = await request.clone().json();
            if (body?.clubId && authHeader?.startsWith("Bearer ")) {
                const token = authHeader.replace("Bearer ", "").trim();
                if (!process.env.CRON_SECRET || token !== process.env.CRON_SECRET) {
                    const { data: userRes } = await supabase.auth.getUser(token);
                    if (userRes?.user) {
                        const { data: membership } = await supabase
                            .from("club_members")
                            .select("club_id, role")
                            .eq("club_id", body.clubId)
                            .eq("user_id", userRes.user.id)
                            .maybeSingle();
                        if (membership) {
                            targetClubId = body.clubId;
                            manualRecipientEmail = userRes.user.email || null;
                        }
                    }
                }
            }
        } catch {
            // Fall through to standard cron auth check
        }
    }

    if (!targetClubId) {
        if (process.env.CRON_SECRET) {
            if (authHeader !== `Bearer ${process.env.CRON_SECRET}` && !isVercelCron) {
                return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
            }
        } else if (process.env.NODE_ENV === "production" && !isVercelCron) {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }
    }

    try {
        const origin = process.env.NEXT_PUBLIC_SITE_URL || "https://www.clubflow.org.uk";
        const todayStr = new Date().toISOString().split("T")[0];
        const horizonStr = addDaysIso(todayStr, 4); // Thursday -> Monday window
        const sevenDaysAgoStr = addDaysIso(todayStr, -7);

        let matchQuery = supabase
            .from("matches")
            .select("*")
            .eq("result", "Pending")
            .gte("date", todayStr)
            .lte("date", horizonStr)
            .order("date", { ascending: true });

        if (targetClubId) {
            matchQuery = matchQuery.eq("club_id", targetClubId);
        }

        const { data: upcomingMatches, error: matchErr } = await matchQuery.limit(500);
        if (matchErr) throw matchErr;

        if (!upcomingMatches || upcomingMatches.length === 0) {
            return NextResponse.json({
                checkedClubs: 0,
                digestsSent: 0,
                message: "No upcoming pending fixtures in the next 4 days.",
            });
        }

        // Group earliest upcoming fixture per club
        const nextMatchByClub = new Map<string, any>();
        for (const m of upcomingMatches) {
            if (!m.club_id) continue;
            if (!nextMatchByClub.has(m.club_id)) {
                nextMatchByClub.set(m.club_id, m);
            }
        }

        const clubIds = Array.from(nextMatchByClub.keys());
        if (clubIds.length === 0) {
            return NextResponse.json({ checkedClubs: 0, digestsSent: 0 });
        }

        const [{ data: clubs }, { data: members }, { data: allPlayers }, { data: recentTrainings }] =
            await Promise.all([
                supabase.from("clubs").select("id, name, primary_color").in("id", clubIds),
                supabase.from("club_members").select("club_id, user_id, role").in("club_id", clubIds),
                supabase
                    .from("players")
                    .select("id, club_id, first_name, last_name, position, medical_status, notes")
                    .in("club_id", clubIds),
                supabase
                    .from("training_sessions")
                    .select("id, club_id, date, topic, attendance")
                    .in("club_id", clubIds)
                    .gte("date", sevenDaysAgoStr)
                    .lte("date", todayStr)
                    .order("date", { ascending: false }),
            ]);

        const clubMap = new Map((clubs || []).map((c: any) => [c.id, c]));
        let digestsSent = 0;

        for (const clubId of clubIds) {
            const match = nextMatchByClub.get(clubId);
            const club: any = clubMap.get(clubId);
            const clubName = club?.name || "Your Club";
            const accentHex =
                typeof club?.primary_color === "string" && /^#[0-9A-Fa-f]{6}$/.test(club.primary_color)
                    ? club.primary_color
                    : "#e11d48";

            // Resolve recipient emails for managers/owners of this club
            const recipientEmails = new Set<string>();
            if (manualRecipientEmail && targetClubId === clubId) {
                recipientEmails.add(manualRecipientEmail);
            } else {
                const clubMembers = (members || []).filter((m: any) => m.club_id === clubId);
                for (const mem of clubMembers) {
                    if (!mem.user_id) continue;
                    try {
                        const { data: authUser } = await supabase.auth.admin.getUserById(mem.user_id);
                        if (authUser?.user?.email) {
                            recipientEmails.add(authUser.user.email);
                        }
                    } catch {
                        // Ignore if service role key isn't available locally
                    }
                }
            }

            if (recipientEmails.size === 0) continue;

            const clubPlayers = (allPlayers || []).filter(
                (p: any) => p.club_id === clubId && !isFormerPlayer(p)
            );
            const fitPlayers = clubPlayers.filter(
                (p: any) => (p.medical_status || "Available") === "Available"
            );
            const unavailablePlayers = clubPlayers.filter(
                (p: any) => (p.medical_status || "Available") !== "Available"
            );

            const rsvps = parseMatchAvailability(match.notes);
            const inCount = rsvps.filter((r) => r.status === "Available").length;
            const maybeCount = rsvps.filter((r) => r.status === "Maybe").length;
            const outCount = rsvps.filter((r) => r.status === "Unavailable").length;

            const clubTrainings = (recentTrainings || []).filter((t: any) => t.club_id === clubId);
            const latestTraining = clubTrainings[0] || null;
            const trainedCount = latestTraining && Array.isArray(latestTraining.attendance)
                ? latestTraining.attendance.filter(
                      (a: any) => a.status === "Present" || a.status === "Late"
                  ).length
                : 0;

            const hasLineupSaved = Boolean(
                typeof match.notes === "string" && match.notes.includes("[Lineup: ")
            );

            const plannerUrl = `${origin}/matchday-xi?match=${match.id}`;
            const rsvpShareUrl = `${origin}/respond/${match.event_token || match.id}`;
            const venueTag = match.is_home ? "Home vs" : "Away at";
            const readableDate = formatReadableDate(match.date);

            const subject = `⚽ Selection Night: ${clubName} ${venueTag} ${match.opponent} (${readableDate})`;

            const unavailableNames = unavailablePlayers
                .slice(0, 6)
                .map((p: any) => `${p.first_name} ${p.last_name} (${p.medical_status})`)
                .join(", ");

            const text = [
                `Thursday Selection Briefing — ${clubName}`,
                ``,
                `Upcoming Fixture: ${venueTag} ${match.opponent}`,
                `Date & Kick-Off: ${readableDate} • ${match.time || "TBC"} (${match.competition || "League"})`,
                ``,
                `Squad Readiness:`,
                `- Squad Fit: ${fitPlayers.length} / ${clubPlayers.length} available`,
                rsvps.length > 0
                    ? `- Player RSVPs: ${inCount} In • ${maybeCount} Maybe • ${outCount} Out`
                    : `- Player RSVPs: No responses yet — share your 1-tap RSVP link: ${rsvpShareUrl}`,
                latestTraining
                    ? `- Latest Training (${latestTraining.date}): ${trainedCount} attended`
                    : `- Training this week: No attendance logged yet`,
                `- Starting XI Status: ${hasLineupSaved ? "Draft XI saved ✓" : "Not picked yet"}`,
                unavailableNames ? `- Unavailable list: ${unavailableNames}` : "",
                ``,
                `Pick your Starting XI & print your dressing-room sheet:`,
                plannerUrl,
            ]
                .filter(Boolean)
                .join("\n");

            const html = `
                <div style="font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; background: #0b101d; color: #f8fafc; border-radius: 16px; overflow: hidden; border: 1px solid #1e293b;">
                    <div style="height: 6px; background: ${accentHex};"></div>
                    <div style="padding: 28px 24px;">
                        <p style="margin: 0 0 6px; font-size: 11px; font-weight: 800; letter-spacing: 0.12em; text-transform: uppercase; color: ${accentHex};">
                            Thursday Selection Night • ${clubName}
                        </p>
                        <h1 style="margin: 0 0 8px; font-size: 22px; font-weight: 900; color: #ffffff;">
                            ${venueTag} ${match.opponent}
                        </h1>
                        <p style="margin: 0 0 20px; font-size: 14px; color: #94a3b8;">
                            ${readableDate} • Kick-off ${match.time || "TBC"} • ${match.competition || "League"}
                        </p>

                        <div style="background: #131b2e; border: 1px solid #1e293b; border-radius: 12px; padding: 16px; margin-bottom: 20px;">
                            <table style="width: 100%; border-collapse: collapse; font-size: 13px; color: #e2e8f0;">
                                <tr>
                                    <td style="padding: 6px 0; color: #94a3b8;">Squad Fitness</td>
                                    <td style="padding: 6px 0; text-align: right; font-weight: 700; color: #10b981;">
                                        ${fitPlayers.length} / ${clubPlayers.length} Fit
                                    </td>
                                </tr>
                                <tr>
                                    <td style="padding: 6px 0; color: #94a3b8;">Matchday RSVPs</td>
                                    <td style="padding: 6px 0; text-align: right; font-weight: 700;">
                                        ${
                                            rsvps.length > 0
                                                ? `<span style="color:#10b981;">${inCount} In</span> • <span style="color:#f59e0b;">${maybeCount} Maybe</span> • <span style="color:#f43f5e;">${outCount} Out</span>`
                                                : `<span style="color:#94a3b8;">0 replies yet</span>`
                                        }
                                    </td>
                                </tr>
                                <tr>
                                    <td style="padding: 6px 0; color: #94a3b8;">Trained This Week</td>
                                    <td style="padding: 6px 0; text-align: right; font-weight: 700;">
                                        ${latestTraining ? `${trainedCount} players (${latestTraining.date})` : "No register logged"}
                                    </td>
                                </tr>
                                <tr>
                                    <td style="padding: 6px 0; color: #94a3b8;">Starting XI</td>
                                    <td style="padding: 6px 0; text-align: right; font-weight: 700; color: ${hasLineupSaved ? "#10b981" : "#f59e0b"};">
                                        ${hasLineupSaved ? "Saved ✓" : "Ready to pick"}
                                    </td>
                                </tr>
                            </table>
                            ${
                                unavailableNames
                                    ? `<p style="margin: 12px 0 0; padding-top: 10px; border-top: 1px solid #1e293b; font-size: 12px; color: #fca5a5;"><strong>Unavailable:</strong> ${unavailableNames}</p>`
                                    : ""
                            }
                        </div>

                        <div style="text-align: center; margin-bottom: 16px;">
                            <a href="${plannerUrl}" style="display: inline-block; background: ${accentHex}; color: #ffffff; text-decoration: none; font-weight: 800; font-size: 14px; padding: 12px 24px; border-radius: 10px;">
                                Pick Starting XI &rarr;
                            </a>
                        </div>

                        <p style="margin: 0; font-size: 12px; color: #64748b; text-align: center;">
                            Need availability replies? Share your 1-tap squad link:<br/>
                            <a href="${rsvpShareUrl}" style="color: #94a3b8;">${rsvpShareUrl}</a>
                        </p>
                    </div>
                </div>
            `;

            for (const email of recipientEmails) {
                const sent = await sendEmail({
                    to: email,
                    subject,
                    text,
                    html,
                });
                if (sent) digestsSent += 1;
            }
        }

        return NextResponse.json({
            checkedClubs: clubIds.length,
            digestsSent,
        });
    } catch (err: any) {
        console.error("Thursday selection digest cron failed:", err);
        return NextResponse.json(
            { error: err.message || "Selection digest execution failed" },
            { status: 500 }
        );
    }
}
