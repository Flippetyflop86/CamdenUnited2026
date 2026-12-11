export type LeagueZones = {
    promotionSpots: number;
    playoffSpots: number;
    relegationSpots: number;
};

export type DividerMeaning = "promotion" | "playoffs" | "relegation";

export interface DerivedZones {
    zones: LeagueZones;
    /** what each divider line means, keyed by the position of the row directly above the line */
    meanings: Record<number, DividerMeaning>;
    /** set when the lines couldn't all be interpreted */
    note: string | null;
}

/**
 * Works out what each horizontal line on a league table means, the way a supporter reads it:
 *  - lines in the TOP half: the first ends the promotion places, the second ends the play-off places
 *  - a line in the BOTTOM half: everything below it is relegation
 *
 * `dividersAfter` = the position of the row directly ABOVE each line.
 * e.g. a 20-team table with lines under 1st, under 5th and under 18th -> [1, 5, 18]
 *   => promotion 1st, play-offs 2nd-5th, relegation 19th-20th
 */
export function deriveZonesFromDividers(dividersAfter: number[], totalTeams: number): DerivedZones {
    const zones: LeagueZones = { promotionSpots: 0, playoffSpots: 0, relegationSpots: 0 };
    const meanings: Record<number, DividerMeaning> = {};
    const lines = Array.from(new Set(dividersAfter.map((d) => Math.round(d))))
        .filter((d) => d >= 1 && d < totalTeams)
        .sort((a, b) => a - b);

    const half = totalTeams / 2;
    const top = lines.filter((d) => d <= half);
    const bottom = lines.filter((d) => d > half);
    const notes: string[] = [];

    if (top.length >= 1) {
        zones.promotionSpots = top[0];
        meanings[top[0]] = "promotion";
    }
    if (top.length >= 2) {
        zones.playoffSpots = top[1] - top[0];
        meanings[top[1]] = "playoffs";
    }
    if (top.length > 2) {
        notes.push("More than two lines in the top half — only the first two are used.");
    }

    if (bottom.length >= 1) {
        // With several lines low down, use the lowest so we never over-claim relegation places
        const last = bottom[bottom.length - 1];
        zones.relegationSpots = totalTeams - last;
        meanings[last] = "relegation";
        if (bottom.length > 1) {
            notes.push("More than one line in the bottom half — the lowest one marks relegation.");
        }
    }

    return { zones, meanings, note: notes.length > 0 ? notes.join(" ") : null };
}

/** The divider lines that a set of zones implies (row position above each line) */
export function dividersFromZones(zones: LeagueZones, totalTeams: number): number[] {
    const out: number[] = [];
    if (zones.promotionSpots > 0) out.push(zones.promotionSpots);
    if (zones.playoffSpots > 0) out.push(zones.promotionSpots + zones.playoffSpots);
    if (zones.relegationSpots > 0) out.push(totalTeams - zones.relegationSpots);
    return out.filter((d) => d >= 1 && d < totalTeams);
}

export function describeZone(meaning: DividerMeaning): string {
    return meaning === "promotion" ? "Promotion" : meaning === "playoffs" ? "Play-offs" : "Relegation";
}
