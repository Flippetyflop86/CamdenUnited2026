import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Keeps a club's fixture list in step with its league's fixtures page.
 *
 * The league page is treated as the source of truth for FUTURE league fixtures:
 *  - new fixture on the league page            -> added
 *  - same opponent moved to a new date         -> rescheduled (same fixture, lineup/RSVPs kept)
 *  - kick-off time changed on the league page  -> time updated
 *  - fixture disappeared (postponed/cancelled) -> removed, unless it has lineup/availability data
 *  - full-time score published                 -> result filled in
 *
 * Safety rules (so a bad scrape can never wipe a fixture list):
 *  - only future, unplayed, league-type fixtures against clubs in the league table are ever moved or removed
 *  - fixtures with a saved lineup or player availability replies are never deleted (flagged instead)
 *  - removals are skipped if the scrape looks incomplete or would remove an unusually large share
 *  - friendlies, trials and cups the league page does not list are never touched
 */

export type FixtureChangeType =
    | "added"
    | "rescheduled"
    | "time_changed"
    | "venue_changed"
    | "removed"
    | "needs_attention"
    | "result";

export type FixtureChange = {
    type: FixtureChangeType;
    opponent: string;
    message: string;
};

export function isUrgentFixtureChange(type?: string | null): boolean {
    return (
        type === "rescheduled" ||
        type === "time_changed" ||
        type === "venue_changed" ||
        type === "removed" ||
        type === "needs_attention"
    );
}

export function buildFixtureChangesWhatsAppMessage(
    entries: Array<{ type?: string; message: string }>,
    clubName?: string | null
): string {
    const cleanClub = String(clubName || "").trim() || "Club";
    const hasUrgent = entries.some((e) => isUrgentFixtureChange(e.type));
    const header = hasUrgent
        ? `⚠️ *${cleanClub} — Fixture Update*`
        : `📅 *${cleanClub} — New Fixtures Added*`;

    const lines = entries.map((e) => {
        const icon =
            e.type === "time_changed"
                ? "⏰"
                : e.type === "rescheduled"
                  ? "🔄"
                  : e.type === "venue_changed"
                    ? "🏟️"
                    : e.type === "removed" || e.type === "needs_attention"
                      ? "🚫"
                      : "➕";
        // Strip internal staff-only note suffix so squad WhatsApp copy stays clean
        const squadClean = String(e.message || "")
            .replace(/\s*—?\s*kept because.*$/i, "")
            .replace(/\s*Kept because.*$/i, "")
            .trim();
        return `${icon} ${squadClean}`;
    });

    const footer = hasUrgent
        ? "Please take note of the updated matchday schedule & confirm availability."
        : "Check upcoming dates & confirm your availability.";

    return [header, "", ...lines, "", footer].join("\n");
}

type IncomingFixture = {
    date?: string;
    time?: string;
    opponent?: string;
    is_home?: boolean;
    competition?: string;
    scoreline?: string | null;
    result?: string | null;
    notes?: string | null;
};

type ExistingMatch = {
    id: string;
    date: string;
    time: string | null;
    opponent: string | null;
    scoreline: string | null;
    result: string | null;
    competition: string | null;
    is_home: boolean | null;
    notes: string | null;
};

const DEFAULT_TIMES = ["15:00", "19:45"];

export function normalizeOpponentKey(name?: string | null): string {
    return String(name || "")
        .toLowerCase()
        .replace(/&amp;/g, "&")
        .replace(/\b(football\s+club|fc|afc|1st\s*xi|first\s*xi|1st\s*team|first\s*team|1st|first|xi)\b/g, " ")
        .replace(/[^a-z0-9]+/g, "")
        .trim();
}

function competitionType(comp?: string | null): "league" | "cup" | "friendly" {
    const lower = String(comp || "").toLowerCase();
    if (lower.includes("friendly") || lower.includes("trial") || lower.includes("pre-season")) return "friendly";
    if (lower.includes("cup") || lower.includes("trophy") || lower.includes("shield")) return "cup";
    return "league";
}

function hasUserData(notes?: string | null): boolean {
    const n = String(notes || "");
    return n.includes("[Lineup:") || n.includes("[AVAILABILITY:");
}

function formatShortDate(iso: string): string {
    const d = new Date(`${iso}T12:00:00`);
    if (isNaN(d.getTime())) return iso;
    return d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
}

function validTime(t?: string | null): string {
    const s = String(t || "").trim().slice(0, 5);
    return /^\d{2}:\d{2}$/.test(s) ? s : "";
}

function newToken(): string {
    return Math.random().toString(36).substring(2, 15) + Math.random().toString(36).substring(2, 15);
}

export async function reconcileClubFixtures(
    supabase: SupabaseClient,
    opts: {
        clubId: string;
        incoming: IncomingFixture[];
        leagueTeamNames: string[];
        todayIso: string;
    }
): Promise<{ changes: FixtureChange[] }> {
    const { clubId, todayIso } = opts;
    const changes: FixtureChange[] = [];

    // De-duplicate incoming fixtures by date + opponent
    const seen = new Set<string>();
    const incoming = opts.incoming.filter((f) => {
        if (!f?.date || !f?.opponent) return false;
        const key = `${f.date}__${normalizeOpponentKey(f.opponent)}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
    });
    if (incoming.length === 0) return { changes };

    const { data: existingRows } = await supabase
        .from("matches")
        .select("id, date, time, opponent, scoreline, result, competition, is_home, notes")
        .eq("club_id", clubId);
    const existing = (existingRows || []) as ExistingMatch[];

    const leagueKeys = new Set(opts.leagueTeamNames.map((n) => normalizeOpponentKey(n)).filter(Boolean));
    const usedExisting = new Set<string>();
    const usedIncoming = new Set<number>();

    const isUnplayed = (e: ExistingMatch) =>
        !(e.scoreline && String(e.scoreline).trim()) && (!e.result || e.result === "Pending");

    // ── Pass 1: exact matches (same date + opponent) → fill results / update kick-off time ──
    for (let idx = 0; idx < incoming.length; idx++) {
        const inc = incoming[idx];
        const key = normalizeOpponentKey(inc.opponent);
        const e = existing.find(
            (x) => !usedExisting.has(x.id) && x.date === inc.date && normalizeOpponentKey(x.opponent) === key
        );
        if (!e) continue;
        usedExisting.add(e.id);
        usedIncoming.add(idx);

        if (
            inc.scoreline &&
            inc.result &&
            inc.result !== "Pending" &&
            (!e.scoreline || e.result === "Pending")
        ) {
            await supabase.from("matches").update({ scoreline: inc.scoreline, result: inc.result }).eq("id", e.id);
            changes.push({
                type: "result",
                opponent: String(inc.opponent),
                message: `Result added: ${inc.scoreline} vs ${inc.opponent}`,
            });
            continue;
        }

        if (inc.date! >= todayIso && isUnplayed(e)) {
            const incTime = validTime(inc.time);
            const exTime = validTime(e.time);
            const patch: Record<string, any> = {};

            // Only trust the league's time when it is not just the club default fallback
            if (incTime && incTime !== exTime && !DEFAULT_TIMES.includes(incTime)) {
                patch.time = incTime;
                changes.push({
                    type: "time_changed",
                    opponent: String(inc.opponent),
                    message: exTime
                        ? `vs ${inc.opponent} (${formatShortDate(inc.date!)}) moved from ${exTime} → ${incTime}`
                        : `vs ${inc.opponent} (${formatShortDate(inc.date!)}) kick-off set to ${incTime}`,
                });
            }

            if (typeof inc.is_home === "boolean" && typeof e.is_home === "boolean" && inc.is_home !== e.is_home) {
                patch.is_home = inc.is_home;
                changes.push({
                    type: "venue_changed",
                    opponent: String(inc.opponent),
                    message: `vs ${inc.opponent} (${formatShortDate(inc.date!)}) venue switched to ${
                        inc.is_home ? "Home" : "Away"
                    }`,
                });
            }

            if (Object.keys(patch).length > 0) {
                await supabase.from("matches").update(patch).eq("id", e.id);
            }
        }
    }

    // ── Which existing fixtures is the league page allowed to move or remove? ──
    const isManaged = (e: ExistingMatch) =>
        !usedExisting.has(e.id) &&
        e.date >= todayIso &&
        isUnplayed(e) &&
        competitionType(e.competition) === "league" &&
        (leagueKeys.size === 0 || leagueKeys.has(normalizeOpponentKey(e.opponent)));
    const managed = existing.filter(isManaged);

    // ── Pass 2: rescheduled (same opponent + home/away, new date) ──
    for (const e of managed) {
        const key = normalizeOpponentKey(e.opponent);
        const candidates = incoming
            .map((inc, idx) => ({ inc, idx }))
            .filter(
                ({ inc, idx }) =>
                    !usedIncoming.has(idx) &&
                    inc.date! >= todayIso &&
                    !(inc.scoreline && String(inc.scoreline).trim()) &&
                    normalizeOpponentKey(inc.opponent) === key &&
                    Boolean(inc.is_home) === Boolean(e.is_home) &&
                    competitionType(inc.competition) !== "friendly"
            );
        if (candidates.length === 0) continue;
        const target = new Date(`${e.date}T12:00:00`).getTime();
        candidates.sort(
            (a, b) =>
                Math.abs(new Date(`${a.inc.date}T12:00:00`).getTime() - target) -
                Math.abs(new Date(`${b.inc.date}T12:00:00`).getTime() - target)
        );
        const { inc, idx } = candidates[0];
        usedIncoming.add(idx);
        usedExisting.add(e.id);
        const patch: Record<string, any> = { date: inc.date };
        const incTime = validTime(inc.time);
        if (incTime && !DEFAULT_TIMES.includes(incTime)) patch.time = incTime;
        await supabase.from("matches").update(patch).eq("id", e.id);
        changes.push({
            type: "rescheduled",
            opponent: String(e.opponent),
            message: `vs ${e.opponent} moved from ${formatShortDate(e.date)} → ${formatShortDate(inc.date!)}${
                patch.time ? ` (KO ${patch.time})` : ""
            }`,
        });
    }

    // ── Pass 3: brand-new fixtures on the league page → add ──
    for (let idx = 0; idx < incoming.length; idx++) {
        if (usedIncoming.has(idx)) continue;
        const inc = incoming[idx];
        const { error } = await supabase.from("matches").insert([
            {
                club_id: clubId,
                date: inc.date,
                time: validTime(inc.time) || "15:00",
                opponent: inc.opponent,
                is_home: Boolean(inc.is_home),
                competition: inc.competition || "League",
                scoreline: inc.scoreline || "",
                result: inc.result || "Pending",
                notes: inc.notes || "",
                event_token: newToken(),
            },
        ]);
        if (!error && inc.date! >= todayIso) {
            changes.push({
                type: "added",
                opponent: String(inc.opponent),
                message: `New fixture: ${inc.is_home === false ? "away at" : "vs"} ${inc.opponent} on ${formatShortDate(inc.date!)}`,
            });
        }
    }

    // ── Pass 4: fixtures that vanished from the league page (postponed / cancelled) ──
    const stillMissing = managed.filter((e) => !usedExisting.has(e.id));
    if (stillMissing.length > 0) {
        const looksHealthy = incoming.length >= 3 && leagueKeys.size > 0;
        const tooMany = stillMissing.length > Math.max(2, Math.ceil(managed.length * 0.4));
        for (const e of stillMissing) {
            const when = `${e.opponent} (${formatShortDate(e.date)})`;
            if (!looksHealthy || tooMany) {
                continue; // incomplete scrape — leave everything alone
            }
            if (hasUserData(e.notes)) {
                changes.push({
                    type: "needs_attention",
                    opponent: String(e.opponent),
                    message: `vs ${when} postponed or removed from league fixtures — kept because lineup/availability is saved`,
                });
                continue;
            }
            const { error } = await supabase.from("matches").delete().eq("id", e.id);
            if (!error) {
                changes.push({
                    type: "removed",
                    opponent: String(e.opponent),
                    message: `vs ${when} postponed / removed from league fixtures`,
                });
            }
        }
    }

    return { changes };
}

/** Keeps the latest fixture changes so Dashboard & Fixtures can show "what changed" after a sync. Returns newly logged entries. */
export async function appendFixtureSyncLog(
    supabase: SupabaseClient,
    clubId: string,
    changes: FixtureChange[],
    nowIso: string
): Promise<Array<FixtureChange & { at: string }>> {
    const fresh = changes.filter((c) => c.type !== "result");
    if (fresh.length === 0) return [];

    const { data: rows } = await supabase
        .from("documents")
        .select("id, url")
        .eq("club_id", clubId)
        .eq("category", "FIXTURE_SYNC_LOG")
        .order("created_at", { ascending: false })
        .limit(1);
    const row = rows?.[0];

    let entries: Array<FixtureChange & { at: string }> = [];
    if (row?.url) {
        try {
            const parsed = JSON.parse(row.url);
            if (Array.isArray(parsed?.entries)) entries = parsed.entries;
        } catch {}
    }

    const cutoff = Date.now() - 14 * 24 * 60 * 60 * 1000;
    const recentMessages = new Set(
        entries.filter((e) => new Date(e.at).getTime() > cutoff).map((e) => e.message)
    );
    const toAdd = fresh.filter((c) => !recentMessages.has(c.message)).map((c) => ({ ...c, at: nowIso }));
    if (toAdd.length === 0) return [];

    const payload = JSON.stringify({ entries: [...toAdd, ...entries].slice(0, 40) });
    if (row?.id) {
        await supabase.from("documents").update({ url: payload, name: "Fixture Sync Log" }).eq("id", row.id);
    } else {
        await supabase.from("documents").insert({
            club_id: clubId,
            name: "Fixture Sync Log",
            type: "JSON",
            category: "FIXTURE_SYNC_LOG",
            url: payload,
        });
    }
    return toAdd;
}
