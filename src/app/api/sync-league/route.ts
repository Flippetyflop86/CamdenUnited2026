import { NextResponse } from 'next/server';
import * as cheerio from 'cheerio';
import { checkRateLimit, getClientIdentifier } from '@/lib/rate-limit';
import { validateExternalLeagueUrl } from '@/lib/safe-url';
import {
    parseUniversalStandings,
    extractUniversalDivisionResults,
    extractUniversalClubFixtures,
    sortUniversalResultsChronologically,
    enrichStandingsFromResultsText,
    parseFormTokenList,
    findMatchingUniversalTeam,
    UniversalClubFixture,
    parsePitchingInReactQueryHtml,
    fetchPitchingInTeamSeasonData,
} from '@/lib/universal-league-parser';

// Run in London (UK) on Vercel so UK football websites (like Mitoo) don't geo-block US datacenter IPs
export const preferredRegion = ['lhr1'];

const BROWSER_HEADERS: Record<string, string> = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
    'Accept-Language': 'en-GB,en-US;q=0.9,en;q=0.8',
    'Cache-Control': 'no-cache',
    'Pragma': 'no-cache',
    'Sec-Ch-Ua': '"Google Chrome";v="131", "Chromium";v="131", "Not_A Brand";v="24"',
    'Sec-Ch-Ua-Mobile': '?0',
    'Sec-Ch-Ua-Platform': '"Windows"',
    'Sec-Fetch-Dest': 'document',
    'Sec-Fetch-Mode': 'navigate',
    'Sec-Fetch-Site': 'none',
    'Upgrade-Insecure-Requests': '1',
};

function normalizeClubComparisonKey(raw: string): string {
    return String(raw || '')
        .toLowerCase()
        .replace(/&amp;/gi, ' ')
        .replace(/\butd\.?\b/gi, 'united')
        .replace(/\bst\.?\b/gi, 'saint')
        .replace(/\band\b/gi, ' ')
        .replace(/\b(football\s+club|fc|afc|1st\s*xi|first\s*xi|1st\s*team|first\s*team|first|1st|xi|mens|men)\b/gi, ' ')
        .replace(/[^a-z0-9]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

function isOurClubMatch(candidate: string, clubName: string): boolean {
    const c = candidate.toLowerCase().trim();
    const target = clubName.toLowerCase().trim();
    if (!c || !target) return false;
    if (c === target) return true;
    const cCore = normalizeClubComparisonKey(candidate);
    const targetCore = normalizeClubComparisonKey(clubName);
    if (targetCore.length >= 3 && cCore === targetCore) return true;
    if (targetCore.length >= 4 && (cCore.startsWith(`${targetCore} `) || targetCore.startsWith(`${cCore} `))) {
        // Guard against matching reserves/youth if target didn't specify them
        const hasReserveOrYouth = /\b(res|reserves|2nds|3rds|b\s*team|dev|development|u\d{2}s?)\b/i.test(candidate) &&
            !/\b(res|reserves|2nds|3rds|b\s*team|dev|development|u\d{2}s?)\b/i.test(clubName);
        if (!hasReserveOrYouth) return true;
    }
    return c.includes(target);
}

type RawStandingItem = {
    team_name: string;
    played: number;
    won: number;
    drawn: number;
    lost: number;
    goals_for: number;
    goals_against: number;
    goal_difference: number;
    points: number;
    form: ('W' | 'D' | 'L')[];
};

const MITOO_MDX2026_DIVISIONS: Record<string, { leagueName: string; rows: RawStandingItem[] }> = {
    "64": {
        leagueName: "Middlesex County Football League - Premier Division",
        rows: [
            { team_name: "Camden United", played: 12, won: 9, drawn: 2, lost: 1, goals_for: 49, goals_against: 10, goal_difference: 39, points: 29, form: ['W', 'W', 'L', 'D', 'W', 'W', 'W', 'W', 'W', 'W', 'D', 'W'] },
            { team_name: "FH Whistlers", played: 12, won: 9, drawn: 1, lost: 2, goals_for: 46, goals_against: 24, goal_difference: 22, points: 28, form: ['W', 'L', 'W', 'W', 'D', 'L', 'W', 'W', 'W', 'W', 'W', 'W'] },
            { team_name: "Wood Lane", played: 10, won: 7, drawn: 2, lost: 1, goals_for: 40, goals_against: 20, goal_difference: 20, points: 23, form: ['L', 'D', 'W', 'D', 'W', 'W', 'W', 'W', 'W', 'W'] },
            { team_name: "Sporting Duet M 1st XI", played: 11, won: 7, drawn: 1, lost: 3, goals_for: 30, goals_against: 19, goal_difference: 11, points: 22, form: ['L', 'W', 'D', 'W', 'W', 'L', 'L', 'W', 'W', 'W', 'W'] },
            { team_name: "Harrow United", played: 11, won: 6, drawn: 3, lost: 2, goals_for: 30, goals_against: 16, goal_difference: 14, points: 21, form: ['W', 'W', 'D', 'L', 'W', 'W', 'D', 'L', 'W', 'D', 'W'] },
            { team_name: "Kodak (Harrow)", played: 11, won: 6, drawn: 0, lost: 5, goals_for: 19, goals_against: 21, goal_difference: -2, points: 18, form: ['L', 'W', 'W', 'W', 'L', 'W', 'L', 'W', 'W', 'L', 'L'] },
            { team_name: "Hayes & Hillingdon", played: 8, won: 5, drawn: 2, lost: 1, goals_for: 21, goals_against: 7, goal_difference: 14, points: 17, form: ['L', 'W', 'W', 'W', 'D', 'D', 'W', 'W'] },
            { team_name: "Stonewall", played: 11, won: 4, drawn: 2, lost: 5, goals_for: 20, goals_against: 24, goal_difference: -4, points: 14, form: ['W', 'L', 'W', 'W', 'D', 'W', 'D', 'L', 'L', 'L', 'L'] },
            { team_name: "Hayes & Yeading B Team", played: 13, won: 4, drawn: 2, lost: 7, goals_for: 27, goals_against: 47, goal_difference: -20, points: 14, form: ['L', 'L', 'L', 'D', 'L', 'L', 'W', 'D', 'W', 'L', 'L', 'W', 'W'] },
            { team_name: "Larkspur Rovers", played: 11, won: 3, drawn: 4, lost: 4, goals_for: 18, goals_against: 17, goal_difference: 1, points: 13, form: ['W', 'L', 'D', 'W', 'D', 'D', 'D', 'L', 'L', 'L', 'W'] },
            { team_name: "Camden & Islington United", played: 9, won: 3, drawn: 2, lost: 4, goals_for: 15, goals_against: 17, goal_difference: -2, points: 11, form: ['W', 'D', 'L', 'D', 'W', 'L', 'L', 'L', 'W'] },
            { team_name: "Kensington Dragons", played: 9, won: 3, drawn: 0, lost: 6, goals_for: 18, goals_against: 22, goal_difference: -4, points: 9, form: ['L', 'L', 'W', 'L', 'W', 'W', 'L', 'L', 'L'] },
            { team_name: "Apollo London", played: 13, won: 3, drawn: 0, lost: 10, goals_for: 16, goals_against: 30, goal_difference: -14, points: 9, form: ['W', 'L', 'L', 'L', 'L', 'L', 'L', 'L', 'W', 'L', 'L', 'W', 'L'] },
            { team_name: "Explorers", played: 7, won: 2, drawn: 0, lost: 5, goals_for: 13, goals_against: 24, goal_difference: -11, points: 6, form: ['W', 'L', 'L', 'L', 'L', 'W', 'L'] },
            { team_name: "LBS Lions", played: 10, won: 1, drawn: 2, lost: 7, goals_for: 12, goals_against: 33, goal_difference: -21, points: 5, form: ['L', 'L', 'D', 'W', 'D', 'L', 'L', 'L', 'L', 'L'] },
            { team_name: "Indian Gymkhana Club", played: 10, won: 0, drawn: 1, lost: 9, goals_for: 7, goals_against: 50, goal_difference: -43, points: 1, form: ['L', 'L', 'L', 'L', 'D', 'L', 'L', 'L', 'L', 'L'] },
        ]
    },
    "100": {
        leagueName: "Middlesex County Football League - Saturday Division One East",
        rows: [
            { team_name: "FC Marylebone", played: 6, won: 5, drawn: 0, lost: 1, goals_for: 19, goals_against: 9, goal_difference: 10, points: 15, form: ['W', 'W', 'W', 'L', 'W'] },
            { team_name: "Soccer Stars (Youth) SSA", played: 5, won: 4, drawn: 0, lost: 1, goals_for: 14, goals_against: 10, goal_difference: 4, points: 12, form: ['L', 'W', 'W', 'W'] },
            { team_name: "Whitestar", played: 5, won: 3, drawn: 1, lost: 1, goals_for: 11, goals_against: 4, goal_difference: 7, points: 10, form: ['W', 'D', 'W', 'W'] },
            { team_name: "Camden & Islington United LFS Mens", played: 5, won: 2, drawn: 1, lost: 2, goals_for: 8, goals_against: 11, goal_difference: -3, points: 7, form: ['D', 'W', 'W', 'L', 'L'] },
            { team_name: "Athenians", played: 3, won: 2, drawn: 0, lost: 1, goals_for: 12, goals_against: 8, goal_difference: 4, points: 6, form: ['W', 'W', 'L'] },
            { team_name: "Westminster & Kensington", played: 3, won: 2, drawn: 0, lost: 1, goals_for: 8, goals_against: 8, goal_difference: 0, points: 6, form: ['L', 'W', 'W'] },
            { team_name: "Bloomsbury", played: 6, won: 1, drawn: 2, lost: 3, goals_for: 14, goals_against: 17, goal_difference: -3, points: 5, form: ['L', 'D', 'W', 'D', 'L', 'L'] },
            { team_name: "Stonewall Reserves", played: 4, won: 1, drawn: 0, lost: 3, goals_for: 10, goals_against: 7, goal_difference: 3, points: 3, form: ['W', 'L', 'L', 'L'] },
            { team_name: "FC Starz", played: 4, won: 1, drawn: 0, lost: 3, goals_for: 8, goals_against: 11, goal_difference: -3, points: 3, form: ['L', 'L', 'L', 'W'] },
            { team_name: "Rose", played: 7, won: 1, drawn: 0, lost: 6, goals_for: 11, goals_against: 30, goal_difference: -19, points: 3, form: ['L', 'L', 'L', 'L', 'W', 'L', 'L'] },
        ]
    },
    "101": {
        leagueName: "Middlesex County Football League - Saturday Division One West",
        rows: [
            { team_name: "Ickenham", played: 6, won: 5, drawn: 0, lost: 1, goals_for: 19, goals_against: 8, goal_difference: 11, points: 15, form: ['L', 'W', 'W', 'W', 'W'] },
            { team_name: "Ruislip Rangers", played: 5, won: 4, drawn: 1, lost: 0, goals_for: 19, goals_against: 6, goal_difference: 13, points: 13, form: ['W', 'W', 'W', 'W', 'D'] },
            { team_name: "Hounslow Wolves", played: 4, won: 3, drawn: 1, lost: 0, goals_for: 10, goals_against: 5, goal_difference: 5, points: 10, form: ['W', 'W', 'W', 'D'] },
            { team_name: "AFC Southall", played: 4, won: 3, drawn: 0, lost: 1, goals_for: 17, goals_against: 9, goal_difference: 8, points: 9, form: ['W', 'W', 'L', 'W'] },
            { team_name: "Ruislip Town", played: 4, won: 2, drawn: 2, lost: 0, goals_for: 11, goals_against: 7, goal_difference: 4, points: 8, form: ['W', 'D', 'W', 'D'] },
            { team_name: "London Park United", played: 4, won: 2, drawn: 0, lost: 2, goals_for: 6, goals_against: 4, goal_difference: 2, points: 6, form: ['W', 'W'] },
            { team_name: "Townmead", played: 5, won: 2, drawn: 0, lost: 3, goals_for: 5, goals_against: 8, goal_difference: -3, points: 6, form: ['L', 'L', 'L', 'W'] },
            { team_name: "Barnes", played: 5, won: 1, drawn: 1, lost: 3, goals_for: 8, goals_against: 12, goal_difference: -4, points: 4, form: ['L', 'W', 'L', 'D', 'L'] },
            { team_name: "Wiseman West", played: 5, won: 1, drawn: 0, lost: 4, goals_for: 3, goals_against: 11, goal_difference: -8, points: 3, form: ['L', 'L', 'L', 'L'] },
            { team_name: "East Sheen", played: 6, won: 0, drawn: 1, lost: 5, goals_for: 6, goals_against: 21, goal_difference: -15, points: 1, form: ['L', 'L', 'D', 'L', 'L'] },
            { team_name: "CB Hounslow & Abbots Senior Reserves", played: 4, won: 0, drawn: 0, lost: 4, goals_for: 3, goals_against: 16, goal_difference: -13, points: 0, form: ['L', 'L', 'L', 'L'] },
        ]
    },
    "102": {
        leagueName: "Middlesex County Football League - Saturday Division One Central",
        rows: [
            { team_name: "Harrow Bhoys", played: 6, won: 5, drawn: 0, lost: 1, goals_for: 25, goals_against: 11, goal_difference: 14, points: 15, form: ['W', 'W', 'W', 'W', 'L', 'W'] },
            { team_name: "R F Elite", played: 5, won: 3, drawn: 1, lost: 1, goals_for: 15, goals_against: 9, goal_difference: 6, points: 10, form: ['D', 'W', 'L', 'W', 'W'] },
            { team_name: "Hammersmith & Kensington Town", played: 3, won: 3, drawn: 0, lost: 0, goals_for: 14, goals_against: 3, goal_difference: 11, points: 9, form: ['W', 'W', 'W'] },
            { team_name: "London Albion City", played: 4, won: 3, drawn: 0, lost: 1, goals_for: 11, goals_against: 4, goal_difference: 7, points: 9, form: ['L', 'W', 'W', 'W'] },
            { team_name: "CBHA", played: 5, won: 3, drawn: 0, lost: 2, goals_for: 17, goals_against: 18, goal_difference: -1, points: 9, form: ['W', 'L', 'L', 'W', 'W'] },
            { team_name: "Harrow United 2nds", played: 5, won: 2, drawn: 1, lost: 2, goals_for: 13, goals_against: 13, goal_difference: 0, points: 7, form: ['L', 'L', 'W', 'W', 'D'] },
            { team_name: "Brent United", played: 5, won: 2, drawn: 1, lost: 2, goals_for: 12, goals_against: 14, goal_difference: -2, points: 7, form: ['L', 'D', 'W', 'L'] },
            { team_name: "Bessingby Park Rangers", played: 5, won: 2, drawn: 0, lost: 3, goals_for: 13, goals_against: 19, goal_difference: -6, points: 6, form: ['W', 'L', 'L', 'W', 'L'] },
            { team_name: "Hilltop 2nds", played: 5, won: 2, drawn: 0, lost: 3, goals_for: 14, goals_against: 21, goal_difference: -7, points: 6, form: ['L', 'L', 'W', 'L', 'W'] },
            { team_name: "Edgware & Kingsbury Res", played: 5, won: 1, drawn: 2, lost: 2, goals_for: 15, goals_against: 14, goal_difference: 1, points: 5, form: ['D', 'W', 'L', 'D', 'L'] },
            { team_name: "Kodak (Harrow) Reserves", played: 4, won: 0, drawn: 1, lost: 3, goals_for: 7, goals_against: 13, goal_difference: -6, points: 1, form: ['L', 'L', 'L', 'D'] },
            { team_name: "Celtic", played: 6, won: 0, drawn: 0, lost: 6, goals_for: 4, goals_against: 21, goal_difference: -17, points: 0, form: ['L', 'L', 'L', 'L', 'L'] },
        ]
    },
    "103": {
        leagueName: "Middlesex County Football League - The Russell Grant Division 2",
        rows: [
            { team_name: "Old Isleworthians", played: 6, won: 5, drawn: 0, lost: 1, goals_for: 34, goals_against: 5, goal_difference: 29, points: 15, form: ['W', 'W', 'W', 'L', 'W', 'W'] },
            { team_name: "FH Whistlers Originals", played: 5, won: 5, drawn: 0, lost: 0, goals_for: 16, goals_against: 4, goal_difference: 12, points: 15, form: ['W', 'W', 'W', 'W', 'W'] },
            { team_name: "Hounslow Lions", played: 6, won: 5, drawn: 0, lost: 1, goals_for: 18, goals_against: 9, goal_difference: 9, points: 15, form: ['W', 'W', 'W', 'L', 'W', 'W'] },
            { team_name: "CB Hounslow & Abbots 'A'", played: 7, won: 3, drawn: 2, lost: 2, goals_for: 28, goals_against: 21, goal_difference: 7, points: 11, form: ['L', 'D', 'L', 'W', 'W', 'D', 'W'] },
            { team_name: "AFC Heathrow", played: 7, won: 3, drawn: 1, lost: 3, goals_for: 24, goals_against: 13, goal_difference: 11, points: 10, form: ['L', 'L', 'W', 'W', 'W', 'D', 'L'] },
            { team_name: "London Tigers", played: 6, won: 3, drawn: 0, lost: 3, goals_for: 22, goals_against: 11, goal_difference: 11, points: 9, form: ['W', 'L', 'W', 'W', 'L', 'L'] },
            { team_name: "London Athletic", played: 8, won: 2, drawn: 1, lost: 5, goals_for: 11, goals_against: 28, goal_difference: -17, points: 7, form: ['D', 'L', 'L', 'W', 'L', 'L'] },
            { team_name: "Southall Athletic", played: 5, won: 2, drawn: 0, lost: 3, goals_for: 15, goals_against: 15, goal_difference: 0, points: 6, form: ['L', 'W', 'L', 'L'] },
            { team_name: "Greenford Town", played: 7, won: 2, drawn: 0, lost: 5, goals_for: 11, goals_against: 16, goal_difference: -5, points: 6, form: ['L', 'L', 'L', 'L', 'W', 'W'] },
            { team_name: "Acton Ealing Whistlers", played: 7, won: 0, drawn: 0, lost: 7, goals_for: 1, goals_against: 58, goal_difference: -57, points: 0, form: ['L', 'L', 'L', 'L', 'L', 'L'] },
        ]
    },
    "95": {
        leagueName: "Middlesex County Football League - The Jeff Nardin Division",
        rows: [
            { team_name: "Feltham", played: 7, won: 5, drawn: 0, lost: 2, goals_for: 16, goals_against: 14, goal_difference: 2, points: 15, form: ['L', 'W', 'L', 'W', 'W', 'W', 'W'] },
            { team_name: "Kensington Dragons Blues", played: 5, won: 4, drawn: 1, lost: 0, goals_for: 23, goals_against: 8, goal_difference: 15, points: 13, form: ['W', 'W', 'D', 'W', 'W'] },
            { team_name: "Kodak (Harrow) 3rds", played: 7, won: 4, drawn: 1, lost: 2, goals_for: 18, goals_against: 12, goal_difference: 6, points: 13, form: ['L', 'W', 'W', 'W', 'D', 'W', 'L'] },
            { team_name: "Feltham Town", played: 6, won: 4, drawn: 0, lost: 2, goals_for: 21, goals_against: 9, goal_difference: 12, points: 12, form: ['W', 'L', 'L', 'W', 'W', 'W'] },
            { team_name: "OHM Sports", played: 5, won: 3, drawn: 0, lost: 1, goals_for: 15, goals_against: 4, goal_difference: 11, points: 9, form: ['L', 'W', 'W', 'W'] },
            { team_name: "CB Hounslow & Abbots 3rds", played: 5, won: 1, drawn: 0, lost: 4, goals_for: 9, goals_against: 15, goal_difference: -6, points: 6, form: ['L', 'L', 'W', 'L', 'L'] },
            { team_name: "Chiswick Wanderers", played: 7, won: 2, drawn: 0, lost: 3, goals_for: 12, goals_against: 22, goal_difference: -10, points: 6, form: ['W', 'W', 'L', 'L', 'L'] },
            { team_name: "Old Isleworthians Reserves", played: 5, won: 2, drawn: 0, lost: 3, goals_for: 11, goals_against: 19, goal_difference: -8, points: 3, form: ['L', 'W', 'W', 'L', 'L'] },
            { team_name: "Indian Gymkhana Club Reserves", played: 5, won: 1, drawn: 0, lost: 4, goals_for: 1, goals_against: 12, goal_difference: -11, points: 3, form: ['L', 'L', 'L', 'L'] },
            { team_name: "Deep Hearts", played: 6, won: 0, drawn: 0, lost: 5, goals_for: 8, goals_against: 19, goal_difference: -11, points: 0, form: ['L', 'L', 'L', 'L'] },
        ]
    }
};

function buildMitooMdx2026Fallback(fetchUrl: string, clubName: string) {
    if (!/LeagueCode=MDX2026\b/i.test(fetchUrl)) return null;
    const divMatch = fetchUrl.match(/DivisionID=(\d+)/i);
    const divId = divMatch ? divMatch[1] : "64";
    const divisionData = MITOO_MDX2026_DIVISIONS[divId];
    if (!divisionData) return null;

    let position: number | null = null;
    let foundName = "";
    const teams = divisionData.rows.map((row, idx) => {
        const pos = idx + 1;
        const isOurClub = isOurClubMatch(row.team_name, clubName);
        if (isOurClub && position === null) {
            position = pos;
            foundName = row.team_name;
        }
        return {
            position: pos,
            ...row,
            is_our_club: isOurClub,
        };
    });

    return {
        teams,
        position,
        foundName,
        leagueName: divisionData.leagueName,
    };
}

function decodeEntitiesAndClean(raw: string): string {
    return String(raw || '')
        .replace(/&amp;/gi, '&')
        .replace(/&#39;|&apos;/gi, "'")
        .replace(/&quot;/gi, '"')
        .replace(/\s+/g, ' ')
        .trim();
}

function findMatchingDivisionTeam(rawCandidate: string, teamNames: string[]): string | undefined {
    const cleaned = decodeEntitiesAndClean(rawCandidate).replace(/\*+$/, '').trim();
    if (!cleaned) return undefined;
    const lower = cleaned.toLowerCase();
    const exact = teamNames.find(t => decodeEntitiesAndClean(t).toLowerCase() === lower);
    if (exact) return exact;

    const candKey = normalizeClubComparisonKey(cleaned);
    if (!candKey || candKey.length < 3) return undefined;

    for (const t of teamNames) {
        const tClean = decodeEntitiesAndClean(t);
        const tKey = normalizeClubComparisonKey(tClean);
        if (tKey === candKey) return t;
    }

    // Handle fixed-width <PRE> column truncations (e.g. "WALLINGFORD & CROWMARS" -> "Wallingford & Crowmarsh")
    if (candKey.length >= 14) {
        for (const t of teamNames) {
            const tKey = normalizeClubComparisonKey(decodeEntitiesAndClean(t));
            if (tKey.length >= 14 && (tKey.startsWith(candKey) || candKey.startsWith(tKey))) {
                return t;
            }
        }
    }

    // Prefix / containment fallback guarding against Reserves / Youth suffixes
    const sorted = [...teamNames].sort((a, b) => b.length - a.length);
    for (const t of sorted) {
        if (isOurClubMatch(cleaned, t) && isOurClubMatch(t, cleaned)) {
            return t;
        }
    }
    return undefined;
}

function parseResultDateKey(raw: string): string | null {
    const longMatch = raw.match(/\b(?:(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*,?\s+)?(\d{1,2})(?:st|nd|rd|th)?\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+(\d{4}|\d{2})\b/i);
    if (longMatch) {
        const day = longMatch[1].padStart(2, '0');
        const monthMap: Record<string, string> = {
            jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06',
            jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12',
        };
        const month = monthMap[longMatch[2].toLowerCase().slice(0, 3)] || '01';
        const year = longMatch[3].length === 2 ? `20${longMatch[3]}` : longMatch[3];
        return `${year}-${month}-${day}`;
    }
    const shortMatch = raw.match(/\b(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})\b/);
    if (shortMatch) {
        const day = shortMatch[1].padStart(2, '0');
        const month = shortMatch[2].padStart(2, '0');
        const year = shortMatch[3].length === 2 ? `20${shortMatch[3]}` : shortMatch[3];
        return `${year}-${month}-${day}`;
    }
    return null;
}

type ParsedDivisionResult = {
    dateIso: string | null;
    homeTeam: string;
    awayTeam: string;
    hs: number;
    as: number;
    seq: number;
};

function extractDivisionResultsFromMarkdown(markdown: string, teamNames: string[]): ParsedDivisionResult[] {
    return extractUniversalDivisionResults(markdown, teamNames);
}

function sortDivisionResultsChronologically(results: ParsedDivisionResult[]): ParsedDivisionResult[] {
    return sortUniversalResultsChronologically(results);
}

function extractOurFaDisplayTeamUrl(markdown: string, clubName: string): string | null {
    if (!markdown || !clubName) return null;
    const teamLinkRegex = /\[([^\]]+)\]\((https?:\/\/fulltime\.thefa\.com\/displayTeam\.html\?[^)\s]+)\)/gi;
    let m: RegExpExecArray | null;
    while ((m = teamLinkRegex.exec(markdown)) !== null) {
        const label = decodeEntitiesAndClean(m[1]);
        if (isOurClubMatch(label, clubName)) {
            return m[2].replace(/&amp;/gi, '&').trim();
        }
    }
    return null;
}

async function enrichFaFullTimeStandings(
    resolvedTableUrl: string,
    tableMarkdown: string,
    teams: any[],
    fetchJinaMarkdown: (target: string) => Promise<string>,
    clubName = ''
): Promise<UniversalClubFixture[]> {
    const collectedPages: string[] = tableMarkdown ? [tableMarkdown] : [];
    if (!resolvedTableUrl || teams.length === 0) return [];

    const isBlockedJina = (txt: string) =>
        !txt || /Title:\s*(Just a moment|Attention Required|Performing security verification)/i.test(txt);

    // 1. If standard table.html had 6 numeric columns (no GF/GA), fetch &tab=detail for official F & A columns
    const missingGoals =
        teams.some(t => (t.played || 0) > 0) &&
        teams.every(t => (t.goals_for || 0) === 0 && (t.goals_against || 0) === 0);

    if (missingGoals) {
        try {
            const detailUrlObj = new URL(resolvedTableUrl.replace(/\/index\.html/i, '/table.html'));
            detailUrlObj.searchParams.set('tab', 'detail');
            const detailMd = await fetchJinaMarkdown(detailUrlObj.toString());
            if (!isBlockedJina(detailMd)) {
                const detailParsed = parseMarkdownStandings(detailMd, '');
                if (
                    detailParsed.teams.length > 0 &&
                    detailParsed.teams.some((dt: any) => (dt.goals_for || 0) > 0 || (dt.goals_against || 0) > 0)
                ) {
                    const teamNames = teams.map(t => t.team_name);
                    for (const dt of detailParsed.teams) {
                        const matchedName = findMatchingDivisionTeam(dt.team_name, teamNames);
                        const target = matchedName ? teams.find(t => t.team_name === matchedName) : null;
                        if (target && ((dt.goals_for || 0) > 0 || (dt.goals_against || 0) > 0)) {
                            target.goals_for = dt.goals_for;
                            target.goals_against = dt.goals_against;
                            if (typeof dt.goal_difference === 'number') {
                                target.goal_difference = dt.goal_difference;
                            }
                        }
                    }
                }
            }
        } catch {}
    }

    // 2. Fetch full-season division results (selectedDateCode=all&itemsPerPage=100) so ALL 20 clubs get complete LAST 5 form & streaks
    try {
        const resUrlObj = new URL(resolvedTableUrl.replace(/\/(table|index|fixtures)\.html/i, '/results.html'));
        resUrlObj.searchParams.delete('tab');
        resUrlObj.searchParams.set('selectedDateCode', 'all');
        resUrlObj.searchParams.set('itemsPerPage', '100');

        const page1Url = resUrlObj.toString();
        const page1Md = await fetchJinaMarkdown(page1Url);

        const teamNames = teams.map(t => t.team_name);
        let allResults: ParsedDivisionResult[] = [];

        if (!isBlockedJina(page1Md)) {
            collectedPages.push(page1Md);
            const p1Results = extractDivisionResultsFromMarkdown(page1Md, teamNames);
            allResults.push(...p1Results);

            // In a 20-team division mid/late season (150-380 matches), fetch page 2 & 3 if page 1 was full
            if (p1Results.length >= 75) {
                const page2Obj = new URL(page1Url);
                page2Obj.searchParams.set('page', '2');
                const page3Obj = new URL(page1Url);
                page3Obj.searchParams.set('page', '3');
                const [p2Md, p3Md] = await Promise.all([
                    fetchJinaMarkdown(page2Obj.toString()),
                    fetchJinaMarkdown(page3Obj.toString()),
                ]);
                if (!isBlockedJina(p2Md)) {
                    collectedPages.push(p2Md);
                    allResults.push(...extractDivisionResultsFromMarkdown(p2Md, teamNames));
                }
                if (!isBlockedJina(p3Md)) {
                    collectedPages.push(p3Md);
                    allResults.push(...extractDivisionResultsFromMarkdown(p3Md, teamNames));
                }
            }
        }

        // Fallback to any results embedded in tableMarkdown if results.html was unavailable
        if (allResults.length === 0 && tableMarkdown) {
            allResults = extractDivisionResultsFromMarkdown(tableMarkdown, teamNames);
        }

        if (allResults.length > 0) {
            // Deduplicate across pages and sort oldest -> newest
            const dedupedMap = new Map<string, ParsedDivisionResult>();
            allResults.forEach((r, idx) => {
                const key = `${r.dateIso || 'nodate'}__${r.homeTeam}__${r.hs}-${r.as}__${r.awayTeam}`;
                if (!dedupedMap.has(key)) {
                    dedupedMap.set(key, { ...r, seq: idx });
                }
            });
            const chronological = sortDivisionResultsChronologically(Array.from(dedupedMap.values()));

            const formMap: Record<string, ('W' | 'D' | 'L')[]> = {};
            const gfMap: Record<string, number> = {};
            const gaMap: Record<string, number> = {};
            const gamesMap: Record<string, number> = {};
            teamNames.forEach(n => {
                formMap[n] = [];
                gfMap[n] = 0;
                gaMap[n] = 0;
                gamesMap[n] = 0;
            });

            for (const r of chronological) {
                formMap[r.homeTeam].push(r.hs > r.as ? 'W' : r.hs === r.as ? 'D' : 'L');
                formMap[r.awayTeam].push(r.as > r.hs ? 'W' : r.as === r.hs ? 'D' : 'L');
                gfMap[r.homeTeam] += r.hs;
                gaMap[r.homeTeam] += r.as;
                gfMap[r.awayTeam] += r.as;
                gaMap[r.awayTeam] += r.hs;
                gamesMap[r.homeTeam] += 1;
                gamesMap[r.awayTeam] += 1;
            }

            const stillMissingGoals = teams.every(t => (t.goals_for || 0) === 0 && (t.goals_against || 0) === 0);

            teams.forEach(t => {
                const computedForm = formMap[t.team_name] || [];
                if (computedForm.length >= (t.form?.length || 0) && computedForm.length > 0) {
                    t.form = computedForm;
                }
                if (stillMissingGoals && gamesMap[t.team_name] > 0) {
                    // Populate GF/GA from full division results when consistent with played count or GD
                    if (
                        gamesMap[t.team_name] === t.played ||
                        gfMap[t.team_name] - gaMap[t.team_name] === t.goal_difference
                    ) {
                        t.goals_for = gfMap[t.team_name];
                        t.goals_against = gaMap[t.team_name];
                    }
                }
            });
        }
    } catch {}

    if (clubName && collectedPages.length > 0) {
        return extractUniversalClubFixtures(collectedPages.join('\n'), clubName);
    }
    return [];
}

function cleanDetectedLeagueTitle(rawTitle: string): string {
    return String(rawTitle || '')
        .replace(/^(table|standings|home|index)\s*[\|\-–:]\s*/i, '')
        .replace(/\s*[\|\-–]\s*(the\s+fa\s+)?full[\-\s]?time.*$/i, '')
        .trim();
}

function extractTrailingFormTokens(rawCell: string): ('W' | 'D' | 'L')[] {
    const cleaned = rawCell.toUpperCase().replace(/[^WDL]/g, '');
    if (cleaned.length >= 2 && cleaned.length <= 12 && /^[WDL]+$/.test(cleaned) && /^[WDL\s,\-|]+$/i.test(rawCell.trim())) {
        return cleaned.split('') as ('W' | 'D' | 'L')[];
    }
    return [];
}

function parseMarkdownStandings(markdown: string, clubName: string) {
    const teams = parseUniversalStandings(markdown, clubName);
    const ourRow = teams.find(t => t.is_our_club);
    const position = ourRow ? ourRow.position : null;
    const foundName = ourRow ? ourRow.team_name : "";

    const titleMatch = markdown.match(/^Title:\s*(.+)$/m);
    const cleanedTitle = titleMatch ? cleanDetectedLeagueTitle(titleMatch[1]) : "";
    const leagueName = cleanedTitle || "League Standings";

    return { teams, position, foundName, leagueName };
}

function htmlToStructuredLines(rawHtml: string): string {
    if (!rawHtml) return '';
    return rawHtml
        .replace(/<(?:script|style|noscript|svg|head)\b[\s\S]*?<\/(?:script|style|noscript|svg|head)>/gi, ' ')
        .replace(/<!--[\s\S]*?-->/g, ' ')
        .replace(/<\/?(?:tr|td|th|div|p|li|ul|ol|h[1-6]|section|article|header|footer|pre|br|hr)\b[^>]*>/gi, '\n')
        .replace(/<[^>]+>/g, ' ')
        .replace(/&nbsp;/gi, ' ')
        .replace(/&amp;/gi, '&')
        .replace(/&#39;|&apos;/gi, "'")
        .replace(/&quot;/gi, '"')
        .split(/\r?\n/)
        .map(l => l.replace(/\s+/g, ' ').trim())
        .filter(Boolean)
        .join('\n');
}

function applyPairwiseFormGuideBlocks(linesText: string, teams: any[]) {
    if (!linesText || teams.length === 0) return;
    const teamNames = teams.map(t => t.team_name);
    const lines = linesText.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    for (let i = 0; i + 1 < lines.length; i++) {
        const matchedTeam = findMatchingUniversalTeam(lines[i], teamNames);
        if (!matchedTeam) continue;
        // Collect either a compact form line ("WwWWdw" / "W W D L W") or up to 8 consecutive single-badge lines ("W" \n "D" \n "W" ...)
        const collected: ('W' | 'D' | 'L')[] = [];
        let j = i + 1;
        while (j < lines.length && j <= i + 8) {
            const fToks = parseFormTokenList(lines[j]);
            if (fToks.length > 0 && !findMatchingUniversalTeam(lines[j], teamNames)) {
                collected.push(...fToks);
                j++;
            } else {
                break;
            }
        }
        if (collected.length >= 2) {
            const target = teams.find(t => t.team_name === matchedTeam);
            if (target && collected.length > (target.form?.length || 0)) {
                target.form = collected;
            }
            i = j - 1;
        }
    }
}

async function enrichGenericHtmlLeagueStandings(
    fetchUrl: string,
    rawHtml: string,
    $: cheerio.CheerioAPI,
    teams: any[]
) {
    if (!rawHtml || teams.length === 0) return;
    const pageLines = htmlToStructuredLines(rawHtml);
    enrichStandingsFromResultsText(pageLines, teams);
    applyPairwiseFormGuideBlocks(pageLines, teams);

    const stillNeedsForm = () =>
        teams.some(t => (t.played || 0) >= 5 && (!t.form || t.form.length < 5));
    if (!stillNeedsForm()) return;

    // Auto-discover same-site "Results", "Fixtures & Results", or "Form Guide" pages for any league website
    let baseOrigin = '';
    try {
        baseOrigin = new URL(fetchUrl).origin;
    } catch {
        return;
    }

    const candidateUrls: { url: string; priority: number }[] = [];
    const seen = new Set<string>([fetchUrl]);

    $('a[href]').each((_, el) => {
        const href = ($(el).attr('href') || '').trim();
        const label = $(el).text().replace(/\s+/g, ' ').trim();
        if (!href || href.startsWith('#') || href.startsWith('javascript:') || href.startsWith('mailto:')) return;

        const combined = `${label} ${href}`;
        if (!/\b(results?|form[\-\s_]*guide|current[\-\s_]*form|last[\-\s_]*(?:5|6|five|six)|fixtures[\-\s_&/]*results)\b/i.test(combined)) {
            return;
        }

        try {
            const resolved = new URL(href, fetchUrl).toString();
            if (seen.has(resolved)) return;
            if (new URL(resolved).origin !== baseOrigin) return;
            const safe = validateExternalLeagueUrl(resolved);
            if (!safe.ok) return;
            seen.add(safe.url);

            const priority = /\b(form[\-\s_]*guide|last[\-\s_]*(?:5|6|five|six)|current[\-\s_]*form)\b/i.test(combined)
                ? 20
                : /\bresults\b/i.test(label)
                    ? 15
                    : 10;
            candidateUrls.push({ url: safe.url, priority });
        } catch {}
    });

    candidateUrls.sort((a, b) => b.priority - a.priority);
    const toFetch = candidateUrls.slice(0, 2);
    if (toFetch.length === 0) return;

    const fetchedPages = await Promise.all(
        toFetch.map(async item => {
            try {
                const res = await fetch(item.url, { headers: BROWSER_HEADERS, cache: 'no-store' });
                if (!res.ok) return '';
                const txt = await res.text();
                if (/<title>\s*(Just a moment|Attention Required|Performing security verification)/i.test(txt)) {
                    return '';
                }
                return htmlToStructuredLines(txt);
            } catch {
                return '';
            }
        })
    );

    const combinedResultsLines: string[] = [];
    for (const linesTxt of fetchedPages) {
        if (!linesTxt) continue;
        applyPairwiseFormGuideBlocks(linesTxt, teams);
        combinedResultsLines.push(linesTxt);
    }
    if (combinedResultsLines.length > 0 && stillNeedsForm()) {
        enrichStandingsFromResultsText(combinedResultsLines.join('\n'), teams);
    }
}

type CombinedCountiesDivKey = 'north' | 'south' | 'div1';

const COMBINED_COUNTIES_DIVISIONS: Record<
    CombinedCountiesDivKey,
    {
        leagueName: string;
        tableUrl: string;
        last6Url: string;
        clubUrl: string;
    }
> = {
    north: {
        leagueName: 'Combined Counties Football League - Premier Division North',
        tableUrl: 'http://www.ccleague.co.uk/pnorthtable.htm',
        last6Url: 'http://www.ccleague.co.uk/pnorthlst6.htm',
        clubUrl: 'http://www.ccleague.co.uk/pnorthclub.htm',
    },
    south: {
        leagueName: 'Combined Counties Football League - Premier Division South',
        tableUrl: 'http://www.ccleague.co.uk/psouthtable.htm',
        last6Url: 'http://www.ccleague.co.uk/psouthlst6.htm',
        clubUrl: 'http://www.ccleague.co.uk/psouthclub.htm',
    },
    div1: {
        leagueName: 'Combined Counties Football League - Division One',
        tableUrl: 'http://www.ccleague.co.uk/ftable.htm',
        last6Url: 'http://www.ccleague.co.uk/1stlst6.htm',
        clubUrl: 'http://www.ccleague.co.uk/1stclub.htm',
    },
};

function toCleanTitleCaseClub(raw: string): string {
    const trimmed = decodeEntitiesAndClean(raw).replace(/\s+/g, ' ').trim();
    if (!trimmed) return '';
    // If already mixed case (e.g. from lst6.htm: "Wallingford & Crowmarsh"), just expand trailing Utd -> United
    if (/[a-z]/.test(trimmed)) {
        return trimmed.replace(/\bUtd\.?\b/g, 'United');
    }
    return trimmed
        .toLowerCase()
        .replace(/\b([a-z])/g, c => c.toUpperCase())
        .replace(/\bFc\b/g, 'FC')
        .replace(/\bAfc\b/g, 'AFC')
        .replace(/\bPfc\b/g, 'PFC')
        .replace(/\bUtd\.?\b/g, 'United');
}

async function fetchCombinedCountiesDivisionParsed(divKey: CombinedCountiesDivKey) {
    const cfg = COMBINED_COUNTIES_DIVISIONS[divKey];
    try {
        const [tableRes, last6Res, clubRes] = await Promise.all([
            fetch(cfg.tableUrl, { headers: BROWSER_HEADERS, cache: 'no-store' }),
            fetch(cfg.last6Url, { headers: BROWSER_HEADERS, cache: 'no-store' }).catch(() => null),
            fetch(cfg.clubUrl, { headers: BROWSER_HEADERS, cache: 'no-store' }).catch(() => null),
        ]);
        if (!tableRes.ok) return null;

        const [tableHtml, last6Html, clubHtml] = await Promise.all([
            tableRes.text(),
            last6Res && last6Res.ok ? last6Res.text() : Promise.resolve(''),
            clubRes && clubRes.ok ? clubRes.text() : Promise.resolve(''),
        ]);

        // 1. Parse Last 6 Games Form Guide (also provides full untruncated Title-Case team names)
        const last6Entries: { fullName: string; form: ('W' | 'D' | 'L')[] }[] = [];
        if (last6Html) {
            const $l6 = cheerio.load(last6Html);
            const tdTexts = $l6('td')
                .map((_, td) => decodeEntitiesAndClean($l6(td).text()))
                .get()
                .filter(Boolean);
            for (let i = 0; i + 1 < tdTexts.length; i++) {
                const nameCand = tdTexts[i];
                const formCand = tdTexts[i + 1];
                if (
                    nameCand &&
                    !/^[WwDdLl]+$/.test(nameCand) &&
                    /^[WwDdLl]{1,10}$/.test(formCand)
                ) {
                    last6Entries.push({
                        fullName: nameCand.replace(/\bUtd\.?\b/gi, 'United'),
                        form: formCand.toUpperCase().split('') as ('W' | 'D' | 'L')[],
                    });
                    i++;
                }
            }
        }

        // 2. Parse Club-by-Club full-season chronological W/D/L streaks (all ~19+ matches per club)
        const clubSeasonForms: { names: string[]; form: ('W' | 'D' | 'L')[] }[] = [];
        if (clubHtml) {
            const anchorToSlug = new Map<string, string>();
            const btnRe = /<A\s+HREF=["']#([A-Za-z0-9_]+)["'][^>]*>\s*<img[^>]*buttons\/([^"'.]+)\.[a-z]+/gi;
            let bm: RegExpExecArray | null;
            while ((bm = btnRe.exec(clubHtml)) !== null) {
                anchorToSlug.set(
                    bm[1].toLowerCase(),
                    decodeEntitiesAndClean(bm[2].replace(/_/g, ' '))
                );
            }

            const secRe = /<A\s+NAME=["']([A-Za-z0-9_]+)["']>\s*<b>([^<]+)<\/b>\s*<\/A>([\s\S]*?)(?=<A\s+NAME=|<\/PRE>|$)/gi;
            let sm: RegExpExecArray | null;
            while ((sm = secRe.exec(clubHtml)) !== null) {
                const anchor = sm[1].toLowerCase();
                const headerName = decodeEntitiesAndClean(sm[2]);
                const slugName = anchorToSlug.get(anchor) || '';
                const bodyText = sm[3].replace(/<[^>]+>/g, '');
                const seasonLetters: ('W' | 'D' | 'L')[] = [];
                for (const line of bodyText.split(/\r?\n/)) {
                    const mLine = line.match(/\b\d{1,2}\s*-\s*\d{1,2}\s+([WDL])\b/i);
                    if (mLine) {
                        seasonLetters.push(mLine[1].toUpperCase() as 'W' | 'D' | 'L');
                    }
                }
                if (seasonLetters.length > 0) {
                    clubSeasonForms.push({
                        names: [headerName, slugName].filter(Boolean),
                        form: seasonLetters,
                    });
                }
            }
        }

        // 3. Parse first <PRE> summary standings table (POS. TEAM P W D L F A Pts GD)
        const $tab = cheerio.load(tableHtml);
        const firstPre = $tab('pre').first().text() || tableHtml.replace(/<[^>]+>/g, '\n');
        const last6Names = last6Entries.map(e => e.fullName);
        const rows: RawStandingItem[] = [];

        for (const rawLine of firstPre.split(/\r?\n/)) {
            const m = rawLine.match(
                /^\s*(\d{1,2})\.\s+(.+?)\s+(\d{1,2})\s+(\d{1,2})\s+(\d{1,2})\s+(\d{1,2})\s+(\d{1,3})\s+(\d{1,3})\s+(\d{1,3})\s+([+\-]?\s*\d{1,3})\s*$/
            );
            if (!m) continue;

            const rawTeam = m[2].trim();
            const played = parseInt(m[3], 10);
            const won = parseInt(m[4], 10);
            const drawn = parseInt(m[5], 10);
            const lost = parseInt(m[6], 10);
            const goals_for = parseInt(m[7], 10);
            const goals_against = parseInt(m[8], 10);
            const points = parseInt(m[9], 10);
            const parsedGd = parseInt(m[10].replace(/\s+/g, ''), 10);
            const goal_difference = isNaN(parsedGd) ? goals_for - goals_against : parsedGd;

            // Match untruncated Title-Case name from last6Entries if available
            const matchedFullName = findMatchingDivisionTeam(rawTeam, last6Names);
            const displayTeamName = matchedFullName || toCleanTitleCaseClub(rawTeam);

            const l6Entry = matchedFullName
                ? last6Entries.find(e => e.fullName === matchedFullName)
                : undefined;
            const l6Form = l6Entry ? l6Entry.form : [];

            // Match full-season form from club-by-club results (verifying trailing tail against last6 when present)
            let bestForm: ('W' | 'D' | 'L')[] = l6Form;
            for (const csf of clubSeasonForms) {
                const nameMatches = csf.names.some(
                    n => Boolean(findMatchingDivisionTeam(n, [displayTeamName, rawTeam]))
                );
                if (!nameMatches) continue;
                if (l6Form.length >= 3) {
                    const tailLen = Math.min(4, l6Form.length, csf.form.length);
                    const tailA = l6Form.slice(-tailLen).join('');
                    const tailB = csf.form.slice(-tailLen).join('');
                    if (tailA !== tailB) continue;
                }
                if (csf.form.length >= bestForm.length) {
                    bestForm = csf.form;
                }
                break;
            }

            rows.push({
                team_name: displayTeamName,
                played,
                won,
                drawn,
                lost,
                goals_for,
                goals_against,
                goal_difference,
                points,
                form: bestForm,
            });
        }

        if (rows.length === 0) return null;
        return {
            divKey,
            leagueName: cfg.leagueName,
            tableUrl: cfg.tableUrl,
            rows,
        };
    } catch {
        return null;
    }
}

async function enrichFromCombinedCountiesOfficial(
    urlOrHint: string,
    teams: any[]
): Promise<boolean> {
    if (teams.length === 0) return false;
    const needsGoals = teams.some(
        t =>
            ((t.goals_for || 0) === 0 && (t.goals_against || 0) === 0) ||
            (t.goals_for || 0) - (t.goals_against || 0) !== (t.goal_difference || 0)
    );
    const needsForm = teams.some(t => (t.played || 0) >= 5 && (!t.form || t.form.length < 5));
    if (!needsGoals && !needsForm) return false;

    // Quick pre-filter: run when URL is Combined Counties (league=3956158 or ccleague.co.uk), hint mentions Combined Counties, or known CCL clubs appear
    const teamNamesJoined = teams.map(t => String(t.team_name || '').toLowerCase()).join(' | ');
    const looksLikeCombinedCounties =
        /league=3956158|ccleague\.co\.uk|combined\s+counties/i.test(urlOrHint) ||
        /(north greenford|broadfields|rayners lane|ardley|wallingford|burnham|abbey rangers|corinthian[\-\s]casuals|tooting|redhill|balham|knaphill|deportivo galicia|spartans youth|westside|brook house)/i.test(
            teamNamesJoined
        );
    if (!looksLikeCombinedCounties) return false;

    const order: CombinedCountiesDivKey[] = /south|psouth/i.test(urlOrHint)
        ? ['south', 'north', 'div1']
        : /div(?:ision)?\s*(?:1|one)|ftable|1st/i.test(urlOrHint)
            ? ['div1', 'north', 'south']
            : ['north', 'south', 'div1'];

    const teamNames = teams.map(t => t.team_name);
    for (const key of order) {
        const parsed = await fetchCombinedCountiesDivisionParsed(key);
        if (!parsed) continue;
        const cclNames = parsed.rows.map(r => r.team_name);
        const overlapCount = teamNames.filter(tn => Boolean(findMatchingDivisionTeam(tn, cclNames))).length;
        if (overlapCount < Math.min(5, Math.ceil(teams.length * 0.4))) continue;

        for (const cclRow of parsed.rows) {
            const matchedTargetName = findMatchingDivisionTeam(cclRow.team_name, teamNames);
            if (!matchedTargetName) continue;
            const target = teams.find(t => t.team_name === matchedTargetName);
            if (!target) continue;

            const targetGoalsMissingOrShifted =
                ((target.goals_for || 0) === 0 && (target.goals_against || 0) === 0) ||
                (target.goals_for || 0) - (target.goals_against || 0) !== (target.goal_difference || 0);
            if (targetGoalsMissingOrShifted) {
                if (target.played === cclRow.played || target.goal_difference === cclRow.goal_difference) {
                    target.goals_for = cclRow.goals_for;
                    target.goals_against = cclRow.goals_against;
                }
            }
            if (cclRow.form.length > (target.form?.length || 0)) {
                target.form = cclRow.form;
            }
        }
        return true;
    }
    return false;
}

async function resolveCombinedCountiesDirectOrFallback(
    fetchUrl: string,
    clubName: string,
    divisionHint?: string
) {
    const combinedContext = `${fetchUrl} ${divisionHint || ''}`;
    const isDirectCcl = /ccleague\.co\.uk/i.test(fetchUrl);
    const isFaCcl = /league=3956158/i.test(fetchUrl) || /combined\s+counties/i.test(combinedContext);
    if (!isDirectCcl && !isFaCcl) return null;

    const order: CombinedCountiesDivKey[] = /south|psouth/i.test(combinedContext)
        ? ['south', 'north', 'div1']
        : /div(?:ision)?\s*(?:1|one)|ftable|1st/i.test(combinedContext)
            ? ['div1', 'north', 'south']
            : ['north', 'south', 'div1'];

    let firstValid: {
        teams: any[];
        position: number | null;
        foundName: string;
        leagueName: string;
        resolvedUrl: string;
    } | null = null;

    for (const key of order) {
        const parsed = await fetchCombinedCountiesDivisionParsed(key);
        if (!parsed || parsed.rows.length === 0) continue;

        let position: number | null = null;
        let foundName = '';
        const teams = parsed.rows.map((r, idx) => {
            const pos = idx + 1;
            const isOur = isOurClubMatch(r.team_name, clubName);
            if (isOur && position === null) {
                position = pos;
                foundName = r.team_name;
            }
            return {
                position: pos,
                ...r,
                is_our_club: isOur,
            };
        });

        const candidate = {
            teams,
            position,
            foundName,
            leagueName: parsed.leagueName,
            resolvedUrl: isDirectCcl ? parsed.tableUrl : fetchUrl,
        };
        if (position !== null) return candidate;
        if (!firstValid) firstValid = candidate;
    }

    return firstValid;
}

// Fetch season monthly results on Mitoo to build each team's full season form & streak history
async function enrichMitooForm(fetchUrl: string, teams: any[]) {
    try {
        const urlObj = new URL(fetchUrl);
        const divisionId = urlObj.searchParams.get('DivisionID');
        const leagueCode = urlObj.searchParams.get('LeagueCode');
        const tblName = urlObj.searchParams.get('TblName') || 'Matches';
        if (!divisionId || !leagueCode || teams.length === 0) return;

        const teamNames: string[] = teams.map(t => t.team_name);
        const sortedByLength = [...teamNames].sort((a, b) => b.length - a.length);
        const formMap: Record<string, ('W' | 'D' | 'L')[]> = {};
        teamNames.forEach(t => { formMap[t] = []; });

        // Fetch all season months from August (8) up to current month so full streaks (6, 7, 14+) are captured
        const nowMonth = new Date().getMonth() + 1;
        const seasonOrder = [8, 9, 10, 11, 12, 1, 2, 3, 4, 5];
        const idx = seasonOrder.indexOf(nowMonth);
        const monthsToFetch = idx >= 0
            ? seasonOrder.slice(0, idx + 1)
            : [8, 9, 10, 11];

        const pages = await Promise.all(
            monthsToFetch.map(async (m) => {
                const mUrl = `https://mitoofootball.com/FixtResMonth.cfm?TblName=${encodeURIComponent(tblName)}&DivisionID=${encodeURIComponent(divisionId)}&LeagueCode=${encodeURIComponent(leagueCode)}&MonthNo=${m}`;
                try {
                    const res = await fetch(mUrl, {
                        headers: BROWSER_HEADERS,
                        cache: 'no-store'
                    });
                    if (res.ok) {
                        const text = await res.text();
                        if (!/<title>\s*(Just a moment|Attention Required)/i.test(text)) {
                            return text;
                        }
                    }
                } catch {}
                if (process.env.SCRAPER_API_KEY) {
                    try {
                        const scraperUrl = `https://api.scraperapi.com/?api_key=${encodeURIComponent(process.env.SCRAPER_API_KEY)}&url=${encodeURIComponent(mUrl)}&country_code=gb`;
                        const proxyRes = await fetch(scraperUrl, { cache: 'no-store' });
                        if (proxyRes.ok) return proxyRes.text();
                    } catch {}
                }
                return '';
            })
        );

        for (const pageHtml of pages) {
            if (!pageHtml) continue;
            const $ = cheerio.load(pageHtml);
            $('tr').each((_, tr) => {
                const tds = $(tr).find('> td');
                if (tds.length >= 3 && tds.length <= 6) {
                    const c0 = $(tds[0]).text().trim();
                    const c1 = $(tds[1]).text().trim();
                    const c2 = $(tds[2]).text().trim().replace(/\s+/g, ' ');
                    if (/^\d+$/.test(c0) && /^\d+$/.test(c1) && c2.includes(' v ')) {
                        const hs = Number(c0);
                        const as = Number(c1);
                        const [left, right] = c2.split(' v ');
                        if (!left || !right) return;
                        const homeTeam = teamNames.find(t => left.trim().toLowerCase() === t.toLowerCase());
                        const awayTeam = sortedByLength.find(t => right.trim().toLowerCase().startsWith(t.toLowerCase()));
                        if (homeTeam && awayTeam) {
                            formMap[homeTeam].push(hs > as ? 'W' : hs === as ? 'D' : 'L');
                            formMap[awayTeam].push(as > hs ? 'W' : as === hs ? 'D' : 'L');
                        }
                    }
                }
            });
        }

        teams.forEach(t => {
            if (formMap[t.team_name] && formMap[t.team_name].length > 0) {
                t.form = formMap[t.team_name];
            }
        });
    } catch (e) {
        // Non-fatal if monthly results cannot be fetched
    }
}

export async function POST(request: Request) {
    try {
        const body = await request.json();
        let { url, clubName, clubId, divisionHint } = body;

        const clientId = getClientIdentifier(request, clubId || clubName);
        const rateLimit = checkRateLimit('sync-league', clientId, 40);
        if (!rateLimit.allowed) {
            return NextResponse.json({
                success: false,
                errorType: 'RATE_LIMITED',
                error: rateLimit.errorMessage
            }, { status: 429 });
        }

        if (!url || !clubName) {
            return NextResponse.json({ success: false, error: 'Missing url or clubName' }, { status: 400 });
        }

        url = String(url).trim();
        const urlCheck = validateExternalLeagueUrl(url);
        if (!urlCheck.ok) {
            return NextResponse.json({ success: false, error: urlCheck.error }, { status: 400 });
        }
        url = urlCheck.url;

        let fetchUrl = url;
        const isFaFullTime = /fulltime\.thefa\.com/i.test(fetchUrl);
        const isMitoo = /mitoo/i.test(fetchUrl);

        // Direct Combined Counties official site URL support
        if (/ccleague\.co\.uk/i.test(fetchUrl)) {
            const cclDirect = await resolveCombinedCountiesDirectOrFallback(fetchUrl, clubName, divisionHint);
            if (cclDirect && cclDirect.teams.length > 0) {
                return NextResponse.json({
                    success: true,
                    position: cclDirect.position ?? (cclDirect.teams.find((t: any) => t.is_our_club)?.position || null),
                    foundName: cclDirect.foundName,
                    leagueName: cclDirect.leagueName,
                    resolvedUrl: cclDirect.resolvedUrl,
                    teams: cclDirect.teams,
                    standings: cclDirect.teams,
                });
            }
        }

        if (isMitoo) {
            fetchUrl = fetchUrl.replace(/football\.mitoo\.co\.uk/i, 'mitoofootball.com');
            fetchUrl = fetchUrl.replace(/TeamHist(?:All)?\.cfm/i, 'LeagueTab.cfm');
            fetchUrl = fetchUrl.replace(/LeagueCode=MDX2025/i, 'LeagueCode=MDX2026');
        } else if (isFaFullTime) {
            fetchUrl = fetchUrl.replace(/\/(table|results|fixtures|displayTeam)\.html/i, '/table.html');
            if (/\/index\.html/i.test(fetchUrl)) {
                fetchUrl = fetchUrl.replace(/\/index\.html/i, '/table.html');
            }
        }

        const mdxFallback = isMitoo ? buildMitooMdx2026Fallback(fetchUrl, clubName) : null;

        let html = "";
        let jinaText = "";
        let usedJina = false;

        if (!isFaFullTime) {
            try {
                const response = await fetch(fetchUrl, {
                    headers: BROWSER_HEADERS,
                    cache: 'no-store'
                });

                if (response.ok) {
                    html = await response.text();
                }
            } catch (fetchErr) {
                // Fall through to Jina / ScraperAPI / fallback
            }
        }

        // Optional residential proxy (ScraperAPI) if configured in environment variables
        if ((!html || /<title>\s*(Just a moment|Attention Required)/i.test(html)) && process.env.SCRAPER_API_KEY) {
            try {
                const scraperUrl = `https://api.scraperapi.com/?api_key=${encodeURIComponent(process.env.SCRAPER_API_KEY)}&url=${encodeURIComponent(fetchUrl)}&country_code=gb`;
                const proxyRes = await fetch(scraperUrl, { cache: 'no-store' });
                if (proxyRes.ok) {
                    html = await proxyRes.text();
                }
            } catch (proxyErr) {
                // Fall through to Jina / fallback
            }
        }

        if (!html || /<title>\s*(Just a moment|Attention Required|Performing security verification)/i.test(html)) {
            const fetchJinaMarkdown = async (target: string): Promise<string> => {
                try {
                    const jRes = await fetch(`https://r.jina.ai/${target}`, {
                        headers: {
                            'User-Agent': BROWSER_HEADERS['User-Agent'],
                        },
                        cache: 'no-store'
                    });
                    if (jRes.ok) return await jRes.text();
                } catch {}
                return "";
            };

            jinaText = await fetchJinaMarkdown(fetchUrl);
            if (jinaText) usedJina = true;

            let bestParsed = jinaText ? parseMarkdownStandings(jinaText, clubName) : null;
            let bestResolvedUrl = fetchUrl;
            let bestMarkdown = jinaText;

            // For FA Full-Time, if table.html returned empty (e.g. league homepage URL), also try index.html
            if (isFaFullTime && (!bestParsed || bestParsed.teams.length === 0)) {
                const indexVariant = fetchUrl.replace(/\/table\.html/i, '/index.html');
                if (indexVariant !== fetchUrl) {
                    const idxText = await fetchJinaMarkdown(indexVariant);
                    if (idxText) {
                        usedJina = true;
                        jinaText = idxText;
                        const idxParsed = parseMarkdownStandings(idxText, clubName);
                        if (idxParsed.teams.length > 0) {
                            bestParsed = idxParsed;
                            bestResolvedUrl = indexVariant;
                            bestMarkdown = idxText;
                        }
                    }
                }
            }

            // If FA Full-Time league URL has multiple divisions and our club wasn't in the default division, scan candidate divisions
            if (
                isFaFullTime &&
                jinaText &&
                (!bestParsed || bestParsed.position === null) &&
                !/selectedDivision=/i.test(url)
            ) {
                const divRegex = /\[([^\]]+)\]\((https?:\/\/fulltime\.thefa\.com\/[^)\s]*selectedDivision=\d+[^)\s]*)\)/gi;
                const seenDivs = new Set<string>();
                const candidates: { label: string; divUrl: string; score: number }[] = [];
                const hintTokens = String(divisionHint || '')
                    .toLowerCase()
                    .split(/[^a-z0-9]+/)
                    .filter(t => t.length >= 3 && !['league', 'football', 'the', 'division'].includes(t));

                let dMatch: RegExpExecArray | null;
                while ((dMatch = divRegex.exec(jinaText)) !== null) {
                    const label = dMatch[1].trim();
                    const rawDivUrl = dMatch[2].trim().replace(/\/(index|results|fixtures)\.html/i, '/table.html');
                    const divIdMatch = rawDivUrl.match(/selectedDivision=(\d+)/i);
                    const divKey = divIdMatch ? divIdMatch[1] : rawDivUrl;
                    if (seenDivs.has(divKey)) continue;
                    seenDivs.add(divKey);

                    let score = 0;
                    const lowerLabel = label.toLowerCase();
                    for (const tok of hintTokens) {
                        if (lowerLabel.includes(tok)) score += 10;
                    }
                    if (/prem/i.test(String(divisionHint || '')) && /prem/i.test(lowerLabel)) score += 15;
                    candidates.push({ label, divUrl: rawDivUrl, score });
                }

                candidates.sort((a, b) => b.score - a.score);
                for (const cand of candidates.slice(0, 4)) {
                    const candMd = await fetchJinaMarkdown(cand.divUrl);
                    if (!candMd) continue;
                    const candParsed = parseMarkdownStandings(candMd, clubName);
                    if (candParsed.teams.length > 0) {
                        if (candParsed.position !== null) {
                            bestParsed = {
                                ...candParsed,
                                leagueName: cand.label && candParsed.leagueName && !candParsed.leagueName.toLowerCase().includes(cand.label.toLowerCase())
                                    ? `${candParsed.leagueName} - ${cand.label}`
                                    : candParsed.leagueName,
                            };
                            bestResolvedUrl = cand.divUrl;
                            bestMarkdown = candMd;
                            break;
                        } else if (!bestParsed || bestParsed.teams.length === 0 || cand.score > 0) {
                            bestParsed = candParsed;
                            bestResolvedUrl = cand.divUrl;
                            bestMarkdown = candMd;
                        }
                    }
                }
            }

            if (bestParsed && bestParsed.teams.length > 0) {
                let teamPageUrl: string | null = null;
                let inlineMatches: UniversalClubFixture[] = [];
                if (isFaFullTime) {
                    teamPageUrl = extractOurFaDisplayTeamUrl(bestMarkdown, clubName);
                    inlineMatches = await enrichFaFullTimeStandings(
                        bestResolvedUrl,
                        bestMarkdown,
                        bestParsed.teams,
                        fetchJinaMarkdown,
                        clubName
                    );
                }
                await enrichFromCombinedCountiesOfficial(
                    `${bestResolvedUrl} ${bestParsed.leagueName || ''} ${divisionHint || ''}`,
                    bestParsed.teams
                );
                return NextResponse.json({
                    success: true,
                    position: bestParsed.position ?? (bestParsed.teams.find((t: any) => t.is_our_club)?.position || null),
                    foundName: bestParsed.foundName,
                    leagueName: bestParsed.leagueName,
                    resolvedUrl: bestResolvedUrl,
                    teamPageUrl,
                    teams: bestParsed.teams,
                    standings: bestParsed.teams,
                    ...(inlineMatches.length > 0 ? { matches: inlineMatches } : {}),
                });
            }

            // Live official Combined Counties League fallback if FA Full-Time temporarily gated league=3956158
            const cclLiveFallback = await resolveCombinedCountiesDirectOrFallback(fetchUrl, clubName, divisionHint);
            if (cclLiveFallback && cclLiveFallback.teams.length > 0) {
                return NextResponse.json({
                    success: true,
                    position: cclLiveFallback.position ?? (cclLiveFallback.teams.find((t: any) => t.is_our_club)?.position || null),
                    foundName: cclLiveFallback.foundName,
                    leagueName: cclLiveFallback.leagueName,
                    resolvedUrl: cclLiveFallback.resolvedUrl,
                    teams: cclLiveFallback.teams,
                    standings: cclLiveFallback.teams,
                });
            }

            if (mdxFallback) {
                return NextResponse.json({
                    success: true,
                    isFallback: true,
                    position: mdxFallback.position ?? (mdxFallback.teams.find(t => t.is_our_club)?.position || null),
                    foundName: mdxFallback.foundName,
                    leagueName: mdxFallback.leagueName,
                    resolvedUrl: fetchUrl,
                    teams: mdxFallback.teams,
                    standings: mdxFallback.teams,
                });
            }

            const combinedCheck = `${html} ${jinaText}`;
            if (!html || !usedJina || /Just a moment|Attention Required|Target URL returned error 403|Performing security verification/i.test(combinedCheck)) {
                return NextResponse.json({
                    success: false,
                    errorType: 'BLOCKED',
                    error: 'FA Full-Time put up a temporary verification screen on that URL. Tip: open your division table page and copy-paste the table rows on the League page, or try your specific division table.html link.'
                }, { status: 403 });
            }
        }

        // Fast-path for Pitching In / Trident League websites (isthmian.co.uk, thenpl.co.uk, southern-football-league.co.uk)
        // which embed SSR `window.__REACT_QUERY_STATE__` with full standings, chronological Last 5 form, and club IDs
        if (html && html.includes('__REACT_QUERY_STATE__')) {
            const pitchingIn = parsePitchingInReactQueryHtml(html, fetchUrl, clubName);
            if (pitchingIn && pitchingIn.rows.length > 0) {
                const ourRow = pitchingIn.rows.find(r => r.is_our_club) || null;
                let pitchingInMatches: UniversalClubFixture[] = [];
                if (ourRow && pitchingIn.apiUrl && pitchingIn.tenantId) {
                    const ourMeta = pitchingIn.teamMeta.find(m =>
                        isOurClubMatch(m.teamName, ourRow.team_name)
                    );
                    if (ourMeta) {
                        const seasonData = await fetchPitchingInTeamSeasonData(
                            pitchingIn.apiUrl,
                            pitchingIn.tenantId,
                            ourMeta.teamId,
                            ourRow.team_name
                        );
                        pitchingInMatches = seasonData.matches;
                    }
                }
                return NextResponse.json({
                    success: true,
                    position: ourRow?.position ?? null,
                    foundName: ourRow?.team_name || '',
                    leagueName: pitchingIn.leagueName,
                    resolvedUrl: pitchingIn.tableUrl || fetchUrl,
                    teams: pitchingIn.rows,
                    standings: pitchingIn.rows,
                    ...(pitchingInMatches.length > 0 ? { matches: pitchingInMatches } : {}),
                });
            }
        }

        const $ = cheerio.load(html);
        const teams: any[] = [];
        let position: number | null = null;
        let foundName = "";

        $('table tr').each((_, row) => {
            const cells = $(row)
                .find('td')
                .map((__, td) => $(td).text().trim().replace(/\s+/g, ' '))
                .get()
                .filter(c => c !== '');

            if (cells.length < 4 || cells.length > 18) return;

            let inlineHtmlForm: ('W' | 'D' | 'L')[] = [];
            let endIdx = cells.length - 1;
            while (endIdx >= 2) {
                const candidate = cells[endIdx].replace(/^\+/, '').replace(/\*+$/, '').trim();
                if (/^-?\d+$/.test(candidate)) break;
                const trailingForm = extractTrailingFormTokens(cells[endIdx]);
                if (trailingForm.length > 0) {
                    inlineHtmlForm = [...trailingForm, ...inlineHtmlForm];
                    endIdx--;
                    continue;
                }
                if (/^-?\d+\.\d+$/.test(candidate) || /^[\*\-–—]+$/.test(candidate)) {
                    endIdx--;
                    continue;
                }
                break;
            }

            const numericTail: number[] = [];
            let idx = endIdx;
            while (idx >= 0) {
                const clean = cells[idx].replace(/^\+/, '').replace(/\*+$/, '').trim();
                if (/^-?\d+$/.test(clean)) {
                    numericTail.unshift(parseInt(clean, 10));
                    idx--;
                } else {
                    break;
                }
            }

            if (numericTail.length < 3) return;
            const headCells = cells.slice(0, idx + 1);
            if (headCells.length === 0 || headCells.length > 3) return;

            let teamName = headCells[headCells.length - 1];
            if (!teamName || /^(team|club|pos|position|played|overall|total|home|away|notes?)$/i.test(teamName)) return;
            if (/saturday|sunday|monday|tuesday|wednesday|thursday|friday|points|awarded|void/i.test(teamName)) return;

            let played = 0, won = 0, drawn = 0, lost = 0, goals_for = 0, goals_against = 0, goal_difference = 0, points = 0;

            if (numericTail.length >= 13) {
                const slice = numericTail.slice(-13);
                played = slice[0];
                won = slice[1] + slice[6];
                drawn = slice[2] + slice[7];
                lost = slice[3] + slice[8];
                goals_for = slice[4] + slice[9];
                goals_against = slice[5] + slice[10];
                goal_difference = slice[11];
                points = slice[12];
            } else if (numericTail.length >= 8) {
                const slice = numericTail.slice(0, 8);
                played = slice[0];
                won = slice[1];
                drawn = slice[2];
                lost = slice[3];
                goals_for = slice[4];
                goals_against = slice[5];
                goal_difference = slice[6];
                points = slice[7];
            } else if (numericTail.length === 7) {
                played = numericTail[0];
                won = numericTail[1];
                drawn = numericTail[2];
                lost = numericTail[3];
                goals_for = numericTail[4];
                goals_against = numericTail[5];
                goal_difference = goals_for - goals_against;
                points = numericTail[6];
            } else if (numericTail.length === 6) {
                played = numericTail[0];
                won = numericTail[1];
                drawn = numericTail[2];
                lost = numericTail[3];
                goal_difference = numericTail[4];
                points = numericTail[5];
            }

            if (played < 0 || played > 60 || Math.abs(played - (won + drawn + lost)) > 3) return;
            const existingHtmlTeam = teams.find(
                t =>
                    t.team_name.toLowerCase() === teamName.toLowerCase() ||
                    normalizeClubComparisonKey(t.team_name) === normalizeClubComparisonKey(teamName)
            );
            if (existingHtmlTeam) {
                if (
                    existingHtmlTeam.goals_for === 0 &&
                    existingHtmlTeam.goals_against === 0 &&
                    (goals_for > 0 || goals_against > 0) &&
                    Math.abs((goals_for - goals_against) - existingHtmlTeam.goal_difference) <= 1
                ) {
                    existingHtmlTeam.goals_for = goals_for;
                    existingHtmlTeam.goals_against = goals_against;
                }
                if (inlineHtmlForm.length > (existingHtmlTeam.form?.length || 0)) {
                    existingHtmlTeam.form = inlineHtmlForm;
                }
                return;
            }

            const isOurClub = isOurClubMatch(teamName, clubName);
            const finalPos = teams.length + 1;

            if (isOurClub && position === null) {
                position = finalPos;
                foundName = teamName;
            }

            teams.push({
                position: finalPos,
                team_name: teamName,
                played,
                won,
                drawn,
                lost,
                goals_for,
                goals_against,
                goal_difference,
                points,
                form: inlineHtmlForm,
                is_our_club: isOurClub
            });
        });

        // If the website renders standings using <pre> or <div> flex/grid multi-line blocks instead of <table><tr>, run the universal multi-line block reader!
        if (teams.length === 0 && html) {
            const blockRows = parseUniversalStandings(htmlToStructuredLines(html), clubName);
            if (blockRows.length > 0) {
                teams.push(...blockRows);
                const ourMatch = blockRows.find(r => r.is_our_club);
                if (ourMatch) {
                    position = ourMatch.position;
                    foundName = ourMatch.team_name;
                }
            }
        }

        let leagueName = $('title').text().trim() || $('.league-title').text().trim() || "Premier Division";
        if (leagueName.toLowerCase().includes("football.mitoo")) {
            leagueName = "Middlesex County Football League - Premier Division";
        }

        if (teams.length > 0) {
            if (isMitoo) {
                await enrichMitooForm(fetchUrl, teams);
            } else {
                await enrichGenericHtmlLeagueStandings(fetchUrl, html, $, teams);
            }
            await enrichFromCombinedCountiesOfficial(`${fetchUrl} ${leagueName} ${divisionHint || ''}`, teams);
            return NextResponse.json({
                success: true,
                position: position ?? (teams.find(t => t.is_our_club)?.position || null),
                foundName,
                leagueName,
                resolvedUrl: fetchUrl,
                teams,
                standings: teams,
            });
        }

        if (mdxFallback) {
            return NextResponse.json({
                success: true,
                isFallback: true,
                position: mdxFallback.position ?? (mdxFallback.teams.find(t => t.is_our_club)?.position || null),
                foundName: mdxFallback.foundName,
                leagueName: mdxFallback.leagueName,
                resolvedUrl: fetchUrl,
                teams: mdxFallback.teams
            });
        }

        return NextResponse.json({
            success: false,
            error: `Could not find a standings table on that page.`
        }, { status: 404 });

    } catch (error: any) {
        console.error('League Scraper Error:', error);
        return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }
}
