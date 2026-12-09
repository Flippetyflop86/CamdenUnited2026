/**
 * Calculates the meet time based on kick-off time and an offset in minutes.
 * @param kickoffTime Kick-off time in "HH:MM" format
 * @param offsetMinutes Offset in minutes (negative for before, positive for after)
 */
export function calculateMeetTime(kickoffTime: string, offsetMinutes: number = -60): string {
    if (!kickoffTime || !kickoffTime.includes(':')) return "";
    const [hStr, mStr] = kickoffTime.split(':');
    const hours = parseInt(hStr, 10);
    const minutes = parseInt(mStr, 10);
    if (isNaN(hours) || isNaN(minutes)) return kickoffTime;

    let totalMinutes = hours * 60 + minutes + offsetMinutes;
    // Handle day boundary wrap around
    if (totalMinutes < 0) {
        totalMinutes = (totalMinutes % 1440) + 1440;
    }
    totalMinutes = totalMinutes % 1440;

    const newHours = Math.floor(totalMinutes / 60);
    const newMinutes = totalMinutes % 60;

    return `${String(newHours).padStart(2, '0')}:${String(newMinutes).padStart(2, '0')}`;
}

function readCachedClubDefaultKickoff(): string | null {
    if (typeof window === "undefined") return null;
    try {
        const raw = window.localStorage.getItem("clubflow_cache_clubSettings");
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        const val = typeof parsed?.defaultHomeKickOff === "string" ? parsed.defaultHomeKickOff.trim().slice(0, 5) : "";
        return /^\d{2}:\d{2}$/.test(val) ? val : null;
    } catch {
        return null;
    }
}

/**
 * Returns the default kick-off time for a given date:
 * - Uses the club's configured standard league kick-off time (`clubDefaultKickoff` or cached `defaultHomeKickOff`, fallback "15:00")
 * - For midweek dates (Monday–Friday), defaults to "19:45" unless the club's configured kick-off is already an evening slot (>= 17:00)
 */
export function getDefaultKickoffTime(
    dateStr?: string | null,
    clubDefaultKickoff?: string | null
): string {
    const rawPreferred = (clubDefaultKickoff || readCachedClubDefaultKickoff() || "15:00")
        .trim()
        .slice(0, 5);
    const preferred = /^\d{2}:\d{2}$/.test(rawPreferred) ? rawPreferred : "15:00";

    if (!dateStr) return preferred;
    const clean = dateStr.trim();
    if (!clean) return preferred;
    const d = new Date(clean.includes("T") ? clean : `${clean}T12:00:00`);
    if (isNaN(d.getTime())) return preferred;
    const day = d.getDay(); // 0 = Sun, 1..5 = Mon..Fri, 6 = Sat
    if (day >= 1 && day <= 5) {
        const hour = parseInt(preferred.slice(0, 2), 10);
        return !isNaN(hour) && hour >= 17 ? preferred : "19:45";
    }
    return preferred;
}

/**
 * Resolves a fixture's kick-off time, preserving any explicit HH:MM time (such as 10:30, 14:00, 15:00, 19:45)
 * and falling back to the club's typical league kick-off time when a fixture has no time set.
 */
export function resolveFixtureKickoffTime(
    dateStr?: string | null,
    rawTime?: string | null,
    clubDefaultKickoff?: string | null
): string {
    const clean = (rawTime || "").trim().slice(0, 5);
    if (/^\d{2}:\d{2}$/.test(clean)) {
        return clean;
    }
    return getDefaultKickoffTime(dateStr, clubDefaultKickoff);
}

/**
 * Known full ground addresses (with postcodes) for clubs and venues in the Middlesex County Football League & London area.
 */
const KNOWN_GROUND_ADDRESSES: Record<string, string> = {
    "new river": "New River Sports Centre, White Hart Lane, Wood Green, London, N22 5QW",
    "new river sports centre": "New River Sports Centre, White Hart Lane, Wood Green, London, N22 5QW",
    "new river stadium": "New River Sports Centre, White Hart Lane, Wood Green, London, N22 5QW",
    "camden united": "New River Sports Centre, White Hart Lane, Wood Green, London, N22 5QW",
    "bedfont sports": "Bedfont Sports Recreation Ground, Hatton Road, Bedfont, Feltham, TW14 9QT",
    "market road": "Market Road Football Pitches, Market Road, Islington, London, N7 9PL",
    "camden & islington united": "Market Road Football Pitches, Market Road, Islington, London, N7 9PL",
    "camden and islington united": "Market Road Football Pitches, Market Road, Islington, London, N7 9PL",
    "larkspur rovers": "Lord Halsbury Memorial Playing Fields, Priors Farm Lane, Northolt, UB5 5FE",
    "fh whistlers": "Brentham Club, 38A Meadvale Road, Ealing, London, W5 1NP",
    "apollo london": "Christ's College Finchley, East End Road, Finchley, London, N2 0SE",
    "lbs lions": "Club Des Sports, East Acton Lane, Acton, London, W3 7HB",
    "explorers": "Brunel University Sports Park, Kingston Lane, Uxbridge, UB8 3PW",
    "wood lane": "Brunel University Sports Park, Kingston Lane, Uxbridge, UB8 3PW",
    "london samurai rovers": "Rectory Meadow, Park Road, Hanworth, Feltham, TW13 6PN",
    "sporting duet": "Gunnersbury Park Sports Hub, Popes Lane, London, W3 8LQ",
    "sporting duet m 1st xi": "Gunnersbury Park Sports Hub, Popes Lane, London, W3 8LQ",
    "harrow united": "Claremont High School, Claremont Avenue, Kenton, Harrow, HA3 0UH",
    "kodak (harrow)": "Harrow Weald Recreation Ground, Uxbridge Road, Harrow Weald, HA3 6SW",
    "kodak": "Harrow Weald Recreation Ground, Uxbridge Road, Harrow Weald, HA3 6SW",
    "hayes & hillingdon": "Middlesex Stadium, Breakspear Road, Ruislip, HA4 7SB",
    "hayes and hillingdon": "Middlesex Stadium, Breakspear Road, Ruislip, HA4 7SB",
    "hayes & yeading": "SkyEx Community Stadium, Beaconsfield Road, Hayes, UB4 0SL",
    "hayes & yeading b team": "SkyEx Community Stadium, Beaconsfield Road, Hayes, UB4 0SL",
    "stonewall": "New River Sports Centre, White Hart Lane, Wood Green, London, N22 5QW",
    "kensington dragons": "Linford Christie Stadium, Du Cane Road, White City, London, W12 0DF",
    "indian gymkhana": "Indian Gymkhana Club, Thornbury Avenue, Osterley, Isleworth, TW7 4NQ",
    "indian gymkhana club": "Indian Gymkhana Club, Thornbury Avenue, Osterley, Isleworth, TW7 4NQ",
    "pfc victoria": "Robert Parker Stadium, Short Lane, Stanwell, Staines-upon-Thames, TW19 7BQ",
    "pfc victoria res.": "Robert Parker Stadium, Short Lane, Stanwell, Staines-upon-Thames, TW19 7BQ",
    "jolof sports": "Memorial Park 3G, Memorial Avenue, West Ham, London, E15 3DB",
    "london fennecs": "Paddington Recreation Ground, Randolph Avenue, Maida Vale, London, W9 1PD",
    "eagles land cricklewood": "Vale Farm Sports Centre, Watford Road, Wembley, HA0 3HG",
    "brook house": "Kingshill Avenue, Hayes, Middlesex, UB4 8BZ",
    "hilltop": "Silver Jubilee Park, Townsend Lane, Kingsbury, London, NW9 7NE",
    "hilltop 2nds": "Silver Jubilee Park, Townsend Lane, Kingsbury, London, NW9 7NE"
};

function isGenericVenueLabel(value?: string | null): boolean {
    if (!value) return true;
    const clean = value.trim().toLowerCase();
    return !clean || clean === "home" || clean === "away" || clean === "home ground" || clean === "away ground" || clean === "tbc" || clean === "tbd";
}

function expandKnownVenueAddress(rawVenue?: string | null): string {
    if (!rawVenue) return "";
    const trimmed = rawVenue.trim();
    if (!trimmed) return "";
    const lower = trimmed.toLowerCase();
    if (KNOWN_GROUND_ADDRESSES[lower]) {
        return KNOWN_GROUND_ADDRESSES[lower];
    }
    return trimmed;
}

function lookupOpponentGroundAddress(opponent?: string | null): string {
    if (!opponent) return "";
    const lower = opponent
        .toLowerCase()
        .replace(/\[\s*void\s*\]/gi, "")
        .replace(/\b(fc|afc|1st xi|first xi|reserves|res\.?)\b/gi, "")
        .replace(/\s+/g, " ")
        .trim();
    const rawLower = opponent.toLowerCase().trim();
    if (KNOWN_GROUND_ADDRESSES[rawLower]) return KNOWN_GROUND_ADDRESSES[rawLower];
    if (KNOWN_GROUND_ADDRESSES[lower]) return KNOWN_GROUND_ADDRESSES[lower];

    for (const [key, addr] of Object.entries(KNOWN_GROUND_ADDRESSES)) {
        if (key.length >= 4 && (rawLower.includes(key) || lower.includes(key))) {
            return addr;
        }
    }
    return "";
}

/**
 * Resolves the full ground address for any fixture (whether Home or Away).
 * Priority:
 * 1. Explicit full address set on the fixture (`customVenue`, `venueNotes`, `location`, `confirmDetails.stadiumAddress`, `confirmDetails.pollMeetLocation`)
 * 2. If Home match: club's configured `confirmDefaults.stadiumAddress` or `homeGround` (expanded to full address with postcode if known)
 * 3. If Away match: known opponent ground address lookup, or `<Opponent> Away Ground` if no specific address is stored yet.
 */
export function resolveFullMatchAddress(params: {
    isHome?: boolean;
    opponent?: string | null;
    location?: string | null;
    venueNotes?: string | null;
    stadiumAddress?: string | null;
    pollMeetLocation?: string | null;
    rawNotes?: string | null;
    homeGround?: string | null;
    defaultStadiumAddress?: string | null;
    clubName?: string | null;
}): string {
    const {
        isHome = true,
        opponent,
        location,
        venueNotes,
        stadiumAddress,
        pollMeetLocation,
        rawNotes,
        homeGround,
        defaultStadiumAddress,
        clubName
    } = params;

    let notesVenue = "";
    let notesConfirmAddress = "";
    let notesPollLocation = "";

    if (rawNotes) {
        const locMatch = rawNotes.match(/\[Location:\s*([^\]]*)\]/i);
        if (locMatch && locMatch[1]) {
            notesVenue = locMatch[1].trim();
        }
        const cdMatch = rawNotes.match(/\[ConfirmDetails:\s*([^\]]*)\]/i);
        if (cdMatch && cdMatch[1]) {
            try {
                const parsed = JSON.parse(decodeURIComponent(cdMatch[1].trim()));
                if (parsed?.stadiumAddress) notesConfirmAddress = String(parsed.stadiumAddress).trim();
                if (parsed?.pollMeetLocation) notesPollLocation = String(parsed.pollMeetLocation).trim();
            } catch {}
        }
        if (rawNotes.includes("[Lineup: ")) {
            try {
                const start = rawNotes.indexOf("[Lineup: ") + 9;
                const end = rawNotes.indexOf("}]", start);
                if (end !== -1) {
                    const parsedLineup = JSON.parse(rawNotes.slice(start, end + 1));
                    if (parsedLineup?.venueNotes && !isGenericVenueLabel(parsedLineup.venueNotes)) {
                        notesVenue = String(parsedLineup.venueNotes).trim();
                    }
                }
            } catch {}
        }
    }

    const explicitCandidates = [
        venueNotes,
        pollMeetLocation,
        stadiumAddress,
        location,
        notesPollLocation,
        notesConfirmAddress,
        notesVenue
    ];

    for (const candidate of explicitCandidates) {
        if (candidate && !isGenericVenueLabel(candidate)) {
            return expandKnownVenueAddress(candidate);
        }
    }

    if (isHome) {
        const homeCandidates = [defaultStadiumAddress, homeGround, clubName];
        for (const hc of homeCandidates) {
            if (hc && !isGenericVenueLabel(hc)) {
                const expanded = expandKnownVenueAddress(hc);
                if (expanded && expanded !== clubName) return expanded;
            }
        }
        if (clubName && KNOWN_GROUND_ADDRESSES[clubName.toLowerCase().trim()]) {
            return KNOWN_GROUND_ADDRESSES[clubName.toLowerCase().trim()];
        }
        return expandKnownVenueAddress(homeGround || defaultStadiumAddress || "New River Sports Centre, White Hart Lane, Wood Green, London, N22 5QW");
    }

    const oppGround = lookupOpponentGroundAddress(opponent);
    if (oppGround) {
        return oppGround;
    }

    return opponent ? `${opponent.trim()} Ground (Full address TBC)` : "Away Ground (Full address TBC)";
}

const KNOWN_GROUND_SURFACES: Record<string, "4G" | "Grass"> = {
    "rectory meadow": "4G",
    "london samurai rovers": "4G",
    "new river": "4G",
    "camden united": "4G",
    "stonewall": "4G",
    "bedfont sports": "4G",
    "market road": "4G",
    "camden & islington": "4G",
    "camden and islington": "4G",
    "gunnersbury park": "4G",
    "sporting duet": "4G",
    "brunel university": "4G",
    "explorers": "4G",
    "wood lane": "4G",
    "memorial park": "4G",
    "jolof sports": "4G",
    "silver jubilee park": "4G",
    "hilltop": "4G",
    "skyex": "4G",
    "hayes & yeading": "4G",
    "claremont high school": "4G",
    "harrow united": "4G",
    "christ's college": "4G",
    "apollo london": "4G",
    "club des sports": "4G",
    "lbs lions": "4G",
    "paddington recreation": "4G",
    "london fennecs": "4G",
    "vale farm": "4G",
    "eagles land": "4G",
    "lord halsbury": "Grass",
    "larkspur rovers": "Grass",
    "brentham club": "Grass",
    "fh whistlers": "Grass",
    "harrow weald recreation": "Grass",
    "kodak": "Grass",
    "middlesex stadium": "Grass",
    "hayes & hillingdon": "Grass",
    "hayes and hillingdon": "Grass",
    "linford christie": "Grass",
    "kensington dragons": "Grass",
    "indian gymkhana": "Grass",
    "robert parker stadium": "Grass",
    "pfc victoria": "Grass",
    "kingshill avenue": "Grass",
    "brook house": "Grass",
};

/**
 * Resolves whether a fixture's playing surface is "4G" (artificial 3G/4G turf) or natural "Grass".
 * Priority:
 * 1. Explicit `[Surface: ...]` tag saved on the match
 * 2. Surface keywords in the resolved venue/location string (`3G`, `4G`, `AGP`, `Astro` vs `Grass`)
 * 3. Known venue / club ground surface lookup
 * 4. Club's default home surface (for Home games) or "Grass" (for unknown Away grounds)
 */
export function resolveFixtureSurface(params: {
    explicitSurface?: string | null;
    isGenericImportSurface?: boolean;
    location?: string | null;
    opponent?: string | null;
    isHome?: boolean;
    homeGround?: string | null;
    defaultHomeSurface?: string | null;
}): "4G" | "Grass" {
    const {
        explicitSurface,
        isGenericImportSurface = false,
        location,
        opponent,
        isHome = true,
        homeGround,
        defaultHomeSurface,
    } = params;

    const combinedText = `${location || ""} ${isHome ? homeGround || "" : opponent || ""}`.toLowerCase();

    // If surface was explicitly set by user (not a generic `[Location: Away][Surface: 4G]` auto-import stamp), honour it first
    if (explicitSurface && explicitSurface.trim() && !isGenericImportSurface) {
        const cleanExp = explicitSurface.trim();
        if (/\b(3g|4g|agp|astro|artificial|synthetic)\b/i.test(cleanExp)) return "4G";
        if (/\bgrass\b/i.test(cleanExp)) return "Grass";
    }

    if (/\b(3g|4g|agp|astro|artificial|synthetic)\b/i.test(combinedText)) {
        return "4G";
    }
    if (/\bgrass\b/i.test(combinedText)) {
        return "Grass";
    }

    for (const [needle, surf] of Object.entries(KNOWN_GROUND_SURFACES)) {
        if (combinedText.includes(needle)) {
            return surf;
        }
    }

    if (explicitSurface && explicitSurface.trim()) {
        const cleanExp = explicitSurface.trim();
        if (/\b(3g|4g|agp|astro|artificial|synthetic)\b/i.test(cleanExp)) return "4G";
        if (/\bgrass\b/i.test(cleanExp)) return "Grass";
    }

    if (isHome) {
        if (defaultHomeSurface && /\bgrass\b/i.test(defaultHomeSurface)) return "Grass";
        return "4G";
    }

    return "Grass";
}

/**
 * Replaces placeholders in the template string with match details and customized inputs.
 */
export function generateWhatsAppMessage(
    template: string,
    match: { opponent: string; isHome: boolean; competition: string; date: string; time: string; location?: string; },
    vars: {
        meetTime: string;
        meetLocation: string;
        surface: string;
        notes: string;
        formation?: string;
        startingXi?: string;
        bench?: string;
    }
): string {
    if (!template) return "";

    const dateObj = new Date(match.date);
    const formattedDate = isNaN(dateObj.getTime())
        ? match.date
        : new Intl.DateTimeFormat("en-GB", { weekday: 'short', day: 'numeric', month: 'short' }).format(dateObj);

    const fullAddress = resolveFullMatchAddress({
        isHome: match.isHome,
        opponent: match.opponent,
        location: vars.meetLocation || match.location
    });

    return template
        .replace(/{opponent}/g, match.opponent || "TBD")
        .replace(/{venue}/g, fullAddress)
        .replace(/{competition}/g, match.competition || "TBD")
        .replace(/{date}/g, formattedDate)
        .replace(/{time}/g, match.time || "TBD")
        .replace(/{meet_time}/g, vars.meetTime || "TBD")
        .replace(/{meet_location}/g, fullAddress)
        .replace(/{surface}/g, vars.surface || "TBD")
        .replace(/{notes}/g, vars.notes || "")
        .replace(/{formation}/g, vars.formation || "TBD")
        .replace(/{starting_xi}/g, vars.startingXi || "TBD")
        .replace(/{bench}/g, vars.bench || "TBD");
}

