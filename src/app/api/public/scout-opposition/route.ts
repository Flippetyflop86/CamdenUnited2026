import { NextResponse } from 'next/server';
import * as cheerio from 'cheerio';
import { checkRateLimit, getClientIdentifier } from '@/lib/rate-limit';
import { validateExternalLeagueUrl } from '@/lib/safe-url';
import { isYouthU18CompetitionOrSquad } from '@/lib/utils';
import {
    parseUniversalStandings,
    extractUniversalClubFixtures,
    extractUniversalDivisionResults,
    sortUniversalResultsChronologically,
    enrichStandingsFromResultsText,
    isUniversalClubMatch,
    normalizeUniversalClubKey,
    findMatchingUniversalTeam,
    parseUniversalDateKey,
    UniversalClubFixture,
    parsePitchingInReactQueryHtml,
    fetchPitchingInTeamSeasonData,
} from '@/lib/universal-league-parser';

export const preferredRegion = ['lhr1'];

const BROWSER_HEADERS: Record<string, string> = {
    'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
    'Accept-Language': 'en-GB,en-US;q=0.9,en;q=0.8',
    'Cache-Control': 'no-cache',
};

export interface ScoutedPlayerStat {
    name: string;
    appearances: number;
    goals: number;
    yellowCards: number;
    redCards: number;
    goalsPerGame: number;
    roleTag: string;
    tacticalNote: string;
}

export interface ScoutedRecentMatch {
    date: string;
    opponent: string;
    isHome: boolean;
    goalsFor: number;
    goalsAgainst: number;
    outcome: 'W' | 'D' | 'L';
    scoreLabel: string;
    competition: string;
    competitionLabel?: string;
}

export interface CupCompetitionSummary {
    played: number;
    won: number;
    drawn: number;
    lost: number;
    goalsFor: number;
    goalsAgainst: number;
    competitions: string[];
    recentMatches: ScoutedRecentMatch[];
}

export interface SplitRecord {
    played: number;
    won: number;
    drawn: number;
    lost: number;
    goalsFor: number;
    goalsAgainst: number;
    ppg: number;
    goalsPerGame: number;
    concededPerGame: number;
    cleanSheets: number;
}

export interface EverPresentPlayer {
    name: string;
    appearances: number;
}

export interface RestDaysAlert {
    daysSinceLastMatch: number;
    wasMidweek: boolean;
    lastOpponent: string;
    lastDate: string;
    isShortTurnaround: boolean;
    label: string;
}

export interface SquadIntelSummary {
    totalPlayersUsed: number;
    rotationLabel: string;
    everPresents: EverPresentPlayer[];
    totalYellows: number;
    totalReds: number;
    cardsPerGame: number;
    hasCardData?: boolean;
}

export interface TopScorerAvailability {
    playerName: string;
    goals: number;
    status: 'present' | 'absent_last_1' | 'absent_last_2';
    checkedMatches: number;
    latestOpponent: string;
    label: string;
}

export interface ScoutDivisionTeamItem {
    position: number;
    teamName: string;
    played: number;
    won: number;
    drawn: number;
    lost: number;
    goalsFor: number;
    goalsAgainst: number;
    goalDifference: number;
    points: number;
    ppg: number;
    ppgRank: number | null;
    teamUrl: string | null;
    badgeUrl?: string | null;
}

export interface ScoutOppositionReportData {
    teamName: string;
    leagueName: string;
    sourceUrl: string;
    badgeUrl?: string | null;
    position: number | null;
    totalTeams: number | null;
    ppgRank: number | null;
    attackRank: number | null;
    defenceRank: number | null;
    played: number;
    won: number;
    drawn: number;
    lost: number;
    goalsFor: number;
    goalsAgainst: number;
    goalDifference: number;
    points: number;
    ppg: number;
    goalsPerGame: number;
    concededPerGame: number;
    cleanSheets: number;
    cleanSheetPct: number;
    failedToScore: number;
    failedToScorePct: number;
    bttsPct: number;
    over25Pct: number;
    last5: ('W' | 'D' | 'L')[];
    streakLabel: string;
    homeRecord: SplitRecord;
    awayRecord: SplitRecord;
    vsTopHalf: SplitRecord | null;
    vsBottomHalf: SplitRecord | null;
    restAlert: RestDaysAlert | null;
    squadIntel: SquadIntelSummary | null;
    topScorerAvailability: TopScorerAvailability | null;
    recentMatches: ScoutedRecentMatch[];
    cupSummary?: CupCompetitionSummary | null;
    nextFixture: { date: string; opponent: string; isHome: boolean; time?: string } | null;
    dangerPlayers: ScoutedPlayerStat[];
    disciplineTarget: ScoutedPlayerStat | null;
    threatTier:
        | 'TOP OF THE TABLE'
        | 'TOP 3'
        | 'TOP HALF'
        | 'MID-TABLE'
        | 'BOTTOM HALF'
        | 'IN RELEGATION ZONE'
        | 'LEAGUE RECORD';
    threatScore: number; // 1-99 rating
    isEarlySeasonSample?: boolean;
    isYouthSafeguarded?: boolean;
    headlineVerdict: string;
    strengths: string[];
    weaknesses: string[];
}

function decodeClean(raw: string): string {
    return String(raw || '')
        .replace(/&amp;/gi, '&')
        .replace(/&nbsp;/gi, ' ')
        .replace(/&#39;|&apos;/gi, "'")
        .replace(/&quot;/gi, '"')
        .replace(/\u00a0/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

function isBlockedJina(txt: string): boolean {
    return (
        !txt ||
        /Title:\s*(Just a moment|Attention Required|Performing security verification)/i.test(txt) ||
        /<title[^>]*>\s*(Just a moment|Attention Required|Performing security verification)/i.test(txt)
    );
}

async function sleepMs(ms: number): Promise<void> {
    await new Promise(resolve => setTimeout(resolve, ms));
}

async function fetchDirectHtml(targetUrl: string, timeoutMs = 8000): Promise<string> {
    for (let attempt = 0; attempt < 2; attempt++) {
        try {
            const directRes = await fetch(targetUrl, {
                headers: BROWSER_HEADERS,
                cache: 'no-store',
                signal: AbortSignal.timeout(timeoutMs),
            });
            if (directRes.ok) {
                const txt = await directRes.text();
                if (!isBlockedJina(txt)) return txt;
            }
            if (directRes.status >= 400 && directRes.status < 500 && directRes.status !== 429) {
                break;
            }
        } catch {}
        if (attempt === 0) await sleepMs(450);
    }
    return '';
}

async function fetchJinaMarkdown(targetUrl: string, timeoutMs = 11500): Promise<string> {
    // Non-FA sites like Mitoo respond directly in ~250ms without waiting on Jina cold-renders
    if (/mitoofootball\.com|mitoo\.co\.uk|ccleague\.co\.uk/i.test(targetUrl)) {
        const directFirst = await fetchDirectHtml(targetUrl, Math.min(timeoutMs, 8000));
        if (directFirst) return directFirst;
    }

    for (let attempt = 0; attempt < 2; attempt++) {
        try {
            const res = await fetch(`https://r.jina.ai/${targetUrl}`, {
                headers: {
                    'User-Agent': BROWSER_HEADERS['User-Agent'],
                },
                cache: 'no-store',
                signal: AbortSignal.timeout(timeoutMs),
            });
            if (res.ok) {
                const txt = await res.text();
                if (!isBlockedJina(txt)) return txt;
                // If target itself put up a security verification page, retrying Jina immediately won't bypass it
                if (/Performing security verification|Just a moment/i.test(txt)) break;
            } else if (res.status !== 429 && res.status < 500) {
                break;
            }
        } catch {}
        if (attempt === 0) await sleepMs(650);
    }

    // Direct HTML fallback if Jina is rate-limited or unavailable
    return fetchDirectHtml(targetUrl, Math.min(timeoutMs, 8000));
}

async function fetchJinaHtml(targetUrl: string, timeoutMs = 6500): Promise<string> {
    try {
        const res = await fetch(`https://r.jina.ai/${targetUrl}`, {
            headers: {
                'User-Agent': BROWSER_HEADERS['User-Agent'],
                'X-Return-Format': 'html',
            },
            cache: 'no-store',
            signal: AbortSignal.timeout(timeoutMs),
        });
        if (res.ok) {
            const html = await res.text();
            if (
                html &&
                !/<title[^>]*>\s*(Just a moment|Attention Required|Performing security verification)/i.test(
                    html
                )
            ) {
                return html;
            }
        }
    } catch {}

    try {
        const directRes = await fetch(targetUrl, {
            headers: BROWSER_HEADERS,
            cache: 'no-store',
            signal: AbortSignal.timeout(timeoutMs),
        });
        if (directRes.ok) {
            const html = await directRes.text();
            if (
                html &&
                !/<title[^>]*>\s*(Just a moment|Attention Required|Performing security verification)/i.test(
                    html
                )
            ) {
                return html;
            }
        }
    } catch {}

    return '';
}

function extractFaDivisionCandidatesFromRawHtml(
    rawHtml: string,
    sourceUrl: string
): FaDivisionCandidate[] {
    if (!rawHtml || !/<(?:select|option|a)\b/i.test(rawHtml)) return [];
    const out: FaDivisionCandidate[] = [];
    const seen = new Set<string>();

    try {
        const $ = cheerio.load(rawHtml);
        let leagueId = '';
        let seasonId = '';

        try {
            const u = new URL(sourceUrl);
            leagueId = u.searchParams.get('league') || '';
            seasonId = u.searchParams.get('selectedSeason') || '';
        } catch {}

        if (!seasonId) {
            seasonId =
                $('select[name="selectedSeason"] option[selected]').attr('value') ||
                $('select[name*="Season" i] option[selected]').attr('value') ||
                $('input[name="selectedSeason"]').attr('value') ||
                $('select[name="selectedSeason"] option')
                    .map((_, el) => ($(el).attr('value') || '').trim())
                    .get()
                    .find((v: string) => /^\d+$/.test(v) && v !== '0') ||
                rawHtml.match(/selectedSeason=(\d+)/i)?.[1] ||
                '';
        }
        if (!leagueId) {
            leagueId =
                $('input[name="league"]').attr('value') ||
                rawHtml.match(/[?&]league=(\d+)/i)?.[1] ||
                '';
        }

        // Parse <select name="selectedDivision"> options (which Jina Markdown normally strips!)
        $('select[name="selectedDivision"] option, select[id*="selectedDivision" i] option, select[name*="Division" i] option').each(
            (_, opt) => {
                const divVal = ($(opt).attr('value') || '').trim();
                const label = decodeClean($(opt).text());
                if (!/^\d+$/.test(divVal) || divVal === '0') return;
                if (seen.has(divVal)) return;
                seen.add(divVal);

                const tUrl = new URL('https://fulltime.thefa.com/table.html');
                if (seasonId) tUrl.searchParams.set('selectedSeason', seasonId);
                tUrl.searchParams.set('selectedDivision', divVal);
                if (leagueId) tUrl.searchParams.set('league', leagueId);

                let score = 30;
                if (/\b(premier|division|div|north|south|east|west|central)\b/i.test(label)) {
                    score += 25;
                }
                if (/\b(cup|trophy|vase|shield|plate|charity|play[\-\s]?off)\b/i.test(label)) {
                    score -= 50;
                }
                out.push({ url: tUrl.toString(), label, score });
            }
        );

        // Also capture any <a href="...table.html..."> links in the HTML
        $('a[href*="selectedDivision="], a[href*="divisionseason="], a[href*="table.html"]').each(
            (_, a) => {
                const href = ($(a).attr('href') || '').trim();
                const label = decodeClean($(a).text());
                if (!href) return;
                const full = href.startsWith('http')
                    ? href
                    : `https://fulltime.thefa.com/${href.replace(/^\//, '')}`;
                const tableVariant = full.replace(
                    /\/(index|results|fixtures|displayTeam)\.html/i,
                    '/table.html'
                );
                const divKey =
                    tableVariant.match(/selectedDivision=(\d+)/i)?.[1] ||
                    tableVariant.match(/divisionseason=(\d+)/i)?.[1] ||
                    tableVariant;
                if (seen.has(divKey)) return;
                seen.add(divKey);
                let score = 20;
                if (/\b(table|standings|premier|division)\b/i.test(label)) score += 20;
                if (/\b(cup|trophy|vase|shield|plate)\b/i.test(label)) score -= 45;
                out.push({ url: tableVariant, label, score });
            }
        );
    } catch {}

    out.sort((a, b) => b.score - a.score);
    return out;
}

const CCL_OFFICIAL_TABLES: Array<{
    slug: string;
    label: string;
    leagueName: string;
    tableUrl: string;
    last6Url: string;
    clubUrl: string;
}> = [
    {
        slug: 'premier-north',
        label: 'Premier Division North',
        leagueName: 'Cherry Red Records Combined Counties Football League — Premier Division North',
        tableUrl: 'http://www.ccleague.co.uk/pnorthtable.htm',
        last6Url: 'http://www.ccleague.co.uk/pnorthlst6.htm',
        clubUrl: 'http://www.ccleague.co.uk/pnorthclub.htm',
    },
    {
        slug: 'premier-south',
        label: 'Premier Division South',
        leagueName: 'Cherry Red Records Combined Counties Football League — Premier Division South',
        tableUrl: 'http://www.ccleague.co.uk/psouthtable.htm',
        last6Url: 'http://www.ccleague.co.uk/psouthlst6.htm',
        clubUrl: 'http://www.ccleague.co.uk/psouthclub.htm',
    },
    {
        slug: 'division-one',
        label: 'Division One',
        leagueName: 'Cherry Red Records Combined Counties Football League — Division One',
        tableUrl: 'http://www.ccleague.co.uk/ftable.htm',
        last6Url: 'http://www.ccleague.co.uk/1stlst6.htm',
        clubUrl: 'http://www.ccleague.co.uk/1stclub.htm',
    },
];

function formatCclClubTitleCase(raw: string): string {
    const trimmed = decodeClean(raw);
    if (!trimmed) return '';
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

function parseCclClubMatchesFromHtml(
    clubHtml: string,
    targetTeamName: string,
    divisionTeamNames: string[]
): UniversalClubFixture[] {
    if (!clubHtml || !targetTeamName) return [];
    const anchorToSlug = new Map<string, string>();
    const btnRe =
        /<A\s+HREF=["']#([A-Za-z0-9_]+)["'][^>]*>\s*<img[^>]*buttons\/([^"'.]+)\.[a-z]+/gi;
    let bm: RegExpExecArray | null;
    while ((bm = btnRe.exec(clubHtml)) !== null) {
        anchorToSlug.set(bm[1].toLowerCase(), decodeClean(bm[2].replace(/_/g, ' ')));
    }

    const secRe =
        /<A\s+NAME=["']([A-Za-z0-9_]+)["']>\s*<b>([^<]+)<\/b>\s*<\/A>([\s\S]*?)(?=<A\s+NAME=|<\/PRE>|$)/gi;
    let sm: RegExpExecArray | null;
    const nowYear = new Date().getUTCFullYear();
    const nowMonth = new Date().getUTCMonth() + 1;
    const seasonStartYear = nowMonth >= 7 ? nowYear : nowYear - 1;

    while ((sm = secRe.exec(clubHtml)) !== null) {
        const anchor = sm[1].toLowerCase();
        const headerName = decodeClean(sm[2]);
        const slugName = anchorToSlug.get(anchor) || '';
        const matchesTarget = [headerName, slugName]
            .filter(Boolean)
            .some(n => isUniversalClubMatch(n, targetTeamName));
        if (!matchesTarget) continue;

        const bodyText = sm[3].replace(/<[^>]+>/g, '');
        const out: UniversalClubFixture[] = [];
        let seq = 0;

        for (const rawLine of bodyText.split(/\r?\n/)) {
            const scoreMatch = rawLine.match(/^(.*?)\b(\d{1,2})\s*-\s*(\d{1,2})\s+([WDL])\b/i);
            if (!scoreMatch) continue;
            const prefix = scoreMatch[1].trim();
            const n1 = parseInt(scoreMatch[2], 10);
            const n2 = parseInt(scoreMatch[3], 10);
            const outcome = scoreMatch[4].toUpperCase() as 'W' | 'D' | 'L';

            const gf = outcome === 'W' ? Math.max(n1, n2) : outcome === 'L' ? Math.min(n1, n2) : n1;
            const ga = outcome === 'W' ? Math.min(n1, n2) : outcome === 'L' ? Math.max(n1, n2) : n2;

            let dateIso = parseUniversalDateKey(prefix);
            let usedSyntheticDate = false;
            if (!dateIso) {
                const dm = prefix.match(/\b(\d{1,2})[\/\.\-](\d{1,2})(?:[\/\.\-](\d{2,4}))?\b/);
                if (dm) {
                    const dd = dm[1].padStart(2, '0');
                    const mm = dm[2].padStart(2, '0');
                    const yr = dm[3]
                        ? dm[3].length === 2
                            ? `20${dm[3]}`
                            : dm[3]
                        : Number(mm) >= 7
                          ? String(seasonStartYear)
                          : String(seasonStartYear + 1);
                    dateIso = `${yr}-${mm}-${dd}`;
                }
            }
            if (!dateIso) {
                const monthMap: Record<string, string> = {
                    jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06',
                    jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12',
                };
                const dMon =
                    prefix.match(
                        /\b(\d{1,2})(?:st|nd|rd|th)?[\s\-]+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/i
                    ) ||
                    prefix.match(
                        /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[\s\-]+(\d{1,2})(?:st|nd|rd|th)?\b/i
                    );
                if (dMon) {
                    const isMonthFirst = /^[a-z]/i.test(dMon[1]);
                    const dd = (isMonthFirst ? dMon[2] : dMon[1]).padStart(2, '0');
                    const monKey = (isMonthFirst ? dMon[1] : dMon[2]).toLowerCase().slice(0, 3);
                    const mm = monthMap[monKey] || '08';
                    const yr =
                        Number(mm) >= 7 ? String(seasonStartYear) : String(seasonStartYear + 1);
                    dateIso = `${yr}-${mm}-${dd}`;
                }
            }
            if (!dateIso) {
                const synthetic = new Date(Date.UTC(seasonStartYear, 7, 1 + seq * 3));
                dateIso = synthetic.toISOString().slice(0, 10);
                usedSyntheticDate = true;
            }
            seq++;

            let stripped = prefix
                .replace(
                    /\b(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*,?\s*/gi,
                    ' '
                )
                .replace(/\b\d{1,2}[\/\.\-]\d{1,2}(?:[\/\.\-]\d{2,4})?\b/g, ' ')
                .replace(
                    /\b\d{1,2}(?:st|nd|rd|th)?[\s\-]+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*(?:\s+\d{2,4})?\b/gi,
                    ' '
                )
                .replace(
                    /\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[\s\-]+\d{1,2}(?:st|nd|rd|th)?(?:\s+\d{2,4})?\b/gi,
                    ' '
                )
                .replace(/\s+/g, ' ')
                .trim();

            let isHome = true;
            const leadVenue = stripped.match(/^(H|A|HOME|AWAY)\b\s+(.+)$/i);
            const trailVenue = stripped.match(/^(.+?)\s+(?:\((H|A|HOME|AWAY)\)|(H|A|HOME|AWAY))$/i);
            if (leadVenue) {
                isHome = leadVenue[1].toUpperCase().startsWith('H');
                stripped = leadVenue[2].trim();
            } else if (trailVenue) {
                const vTok = (trailVenue[2] || trailVenue[3] || 'H').toUpperCase();
                isHome = vTok.startsWith('H');
                stripped = trailVenue[1].trim();
            }

            if (!stripped) continue;
            const matchedOpp =
                findMatchingUniversalTeam(stripped, divisionTeamNames) ||
                formatCclClubTitleCase(stripped);
            const isDivOpp = divisionTeamNames.some(dn => isUniversalClubMatch(dn, matchedOpp));
            const homeGoals = isHome ? gf : ga;
            const awayGoals = isHome ? ga : gf;

            out.push({
                date: dateIso,
                time: '15:00',
                opponent: matchedOpp,
                is_home: isHome,
                competition: isDivOpp ? 'League' : 'Cup',
                notes: `[Location: ${isHome ? 'Home' : 'Away'}][Surface: 4G]${usedSyntheticDate ? '[SyntheticDate]' : ''}`,
                result: outcome === 'W' ? 'Win' : outcome === 'L' ? 'Loss' : 'Draw',
                scoreline: `${homeGoals}-${awayGoals}`,
            });
        }
        return out;
    }
    return [];
}

async function fetchOfficialCclStandingsForClub(targetTeamName: string): Promise<{
    leagueName: string;
    rows: ReturnType<typeof parseUniversalStandings>;
    clubMatches: UniversalClubFixture[];
} | null> {
    if (!targetTeamName) return null;
    for (const div of CCL_OFFICIAL_TABLES) {
        try {
            const [res, l6Res, clubRes] = await Promise.all([
                fetch(div.tableUrl, {
                    headers: BROWSER_HEADERS,
                    cache: 'no-store',
                    signal: AbortSignal.timeout(4500),
                }),
                fetch(div.last6Url, {
                    headers: BROWSER_HEADERS,
                    cache: 'no-store',
                    signal: AbortSignal.timeout(3500),
                }).catch(() => null),
                fetch(div.clubUrl, {
                    headers: BROWSER_HEADERS,
                    cache: 'no-store',
                    signal: AbortSignal.timeout(4500),
                }).catch(() => null),
            ]);
            if (!res.ok) continue;
            const [html, l6Html, clubHtml] = await Promise.all([
                res.text(),
                l6Res && l6Res.ok ? l6Res.text() : Promise.resolve(''),
                clubRes && clubRes.ok ? clubRes.text() : Promise.resolve(''),
            ]);

            const fullTitleNames: string[] = [];
            if (l6Html) {
                const $l6 = cheerio.load(l6Html);
                const tds = $l6('td')
                    .map((_, td) => decodeClean($l6(td).text()))
                    .get()
                    .filter(Boolean);
                for (let i = 0; i + 1 < tds.length; i++) {
                    if (!/^[WwDdLl]+$/.test(tds[i]) && /^[WwDdLl]{1,10}$/.test(tds[i + 1])) {
                        fullTitleNames.push(tds[i].replace(/\bUtd\.?\b/gi, 'United'));
                        i++;
                    }
                }
            }

            const $ = cheerio.load(html);
            const firstPre = $('pre').first().text() || html.replace(/<[^>]+>/g, '\n');
            const parsed = parseUniversalStandings(firstPre, targetTeamName).map(r => {
                const fullMatch = fullTitleNames.find(fn => isUniversalClubMatch(fn, r.team_name));
                const cleanName = fullMatch || formatCclClubTitleCase(r.team_name);
                return {
                    ...r,
                    team_name: cleanName,
                    is_our_club: r.is_our_club || isUniversalClubMatch(cleanName, targetTeamName),
                };
            });
            if (
                parsed.length >= 8 &&
                parsed.some(r => r.is_our_club || isUniversalClubMatch(r.team_name, targetTeamName))
            ) {
                const divNames = parsed.map(r => r.team_name);
                const clubMatches = parseCclClubMatchesFromHtml(clubHtml, targetTeamName, divNames);
                return { leagueName: div.leagueName, rows: parsed, clubMatches };
            }
        } catch {}
    }
    return null;
}

interface LeagueDivisionOption {
    slug: string;
    label: string;
    leagueName: string;
    sourceUrl: string;
    teams: ScoutDivisionTeamItem[];
}

/** Official Combined Counties tables, kept as three SEPARATE divisions (never merged) */
async function fetchOfficialCclDivisionOptions(rootUrl: string): Promise<LeagueDivisionOption[]> {
    const base = rootUrl.replace(/#.*$/, '');
    const options: LeagueDivisionOption[] = [];
    for (const div of CCL_OFFICIAL_TABLES) {
        try {
            const [res, l6Res] = await Promise.all([
                fetch(div.tableUrl, {
                    headers: BROWSER_HEADERS,
                    cache: 'no-store',
                    signal: AbortSignal.timeout(4000),
                }),
                fetch(div.last6Url, {
                    headers: BROWSER_HEADERS,
                    cache: 'no-store',
                    signal: AbortSignal.timeout(3500),
                }).catch(() => null),
            ]);
            if (!res.ok) continue;
            const [html, l6Html] = await Promise.all([
                res.text(),
                l6Res && l6Res.ok ? l6Res.text() : Promise.resolve(''),
            ]);
            const fullTitleNames: string[] = [];
            if (l6Html) {
                const $l6 = cheerio.load(l6Html);
                const tds = $l6('td')
                    .map((_, td) => decodeClean($l6(td).text()))
                    .get()
                    .filter(Boolean);
                for (let i = 0; i + 1 < tds.length; i++) {
                    if (!/^[WwDdLl]+$/.test(tds[i]) && /^[WwDdLl]{1,10}$/.test(tds[i + 1])) {
                        fullTitleNames.push(tds[i].replace(/\bUtd\.?\b/gi, 'United'));
                        i++;
                    }
                }
            }
            const $ = cheerio.load(html);
            const firstPre = $('pre').first().text() || html.replace(/<[^>]+>/g, '\n');
            const parsed = parseUniversalStandings(firstPre, '');
            if (parsed.length < 4) continue;
            const ppgRanks = buildPpgRankLookup(parsed);
            const teams: ScoutDivisionTeamItem[] = parsed.map((r, idx) => {
                const fullMatch = fullTitleNames.find(fn => isUniversalClubMatch(fn, r.team_name));
                const cleanName = fullMatch || formatCclClubTitleCase(r.team_name);
                const normKey = normalizeUniversalClubKey(r.team_name) || r.team_name.toLowerCase();
                return {
                    position: r.position || idx + 1,
                    teamName: cleanName,
                    played: r.played,
                    won: r.won,
                    drawn: r.drawn,
                    lost: r.lost,
                    goalsFor: r.goals_for,
                    goalsAgainst: r.goals_against,
                    goalDifference: r.goal_difference,
                    points: r.points,
                    ppg: r.played > 0 ? Math.round((r.points / r.played) * 100) / 100 : 0,
                    ppgRank: r.played > 0 ? ppgRanks.get(normKey) ?? null : null,
                    teamUrl: null,
                };
            });
            options.push({
                slug: div.slug,
                label: div.label,
                leagueName: div.leagueName,
                sourceUrl: `${base}#division=${div.slug}`,
                teams,
            });
        } catch {}
    }
    return options;
}

function slugifyDivisionLabel(label: string): string {
    return (
        decodeClean(label)
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-+|-+$/g, '')
            .slice(0, 48) || 'division'
    );
}

/** Picks the division to show: the one in the link, else the one containing the user's own club */
function pickLeagueDivision(
    options: LeagueDivisionOption[],
    wantedSlug: string,
    clubHint: string
): LeagueDivisionOption | null {
    if (options.length === 1) return options[0];
    if (wantedSlug) {
        const hit = options.find(o => o.slug === wantedSlug);
        if (hit) return hit;
    }
    if (clubHint) {
        const key = normalizeUniversalClubKey(clubHint);
        if (key) {
            const hits = options.filter(o =>
                o.teams.some(t => normalizeUniversalClubKey(t.teamName) === key)
            );
            if (hits.length === 1) return hits[0];
        }
    }
    return null;
}

/** One division -> its own roster. Several and none identified as the user's -> ask which one. */
function divisionOptionsResponse(
    options: LeagueDivisionOption[],
    baseLeagueName: string,
    cleanUrl: string,
    wantedSlug: string,
    clubHint: string
) {
    const chosen = pickLeagueDivision(options, wantedSlug, clubHint);
    if (chosen) {
        return NextResponse.json({
            success: true,
            mode: 'pick_team',
            leagueName: chosen.leagueName,
            sourceUrl: chosen.sourceUrl,
            teams: chosen.teams,
        });
    }
    return NextResponse.json({
        success: true,
        mode: 'pick_division',
        leagueName: baseLeagueName,
        sourceUrl: cleanUrl,
        divisions: options.map(o => ({
            slug: o.slug,
            label: o.label,
            leagueName: o.leagueName,
            sourceUrl: o.sourceUrl,
            teamCount: o.teams.length,
            teams: o.teams,
        })),
    });
}

/** Several tables glued together (positions start again at 1) -> one segment per table */
function splitStandingsByPositionReset<T extends { position?: number }>(rows: T[]): T[][] {
    const segments: T[][] = [];
    let current: T[] = [];
    let prev = 0;
    for (const r of rows) {
        const pos = Number(r.position) || 0;
        if (current.length > 0 && pos > 0 && pos <= prev) {
            segments.push(current);
            current = [];
        }
        current.push(r);
        if (pos > 0) prev = pos;
    }
    if (current.length > 0) segments.push(current);
    return segments;
}

function expandFullLeagueAndDivisionName(raw: string): string {
    if (!raw) return '';
    let out = decodeClean(raw)
        .replace(/\bMCFL\b/gi, 'Middlesex County Football League')
        .replace(/\bCCFL\b/gi, 'Combined Counties Football League')
        .replace(/\bSSML\b/gi, 'Spartan South Midlands Football League')
        .replace(/\bSCEFL\b/gi, 'Southern Counties East Football League')
        .replace(/\bSCFL\b/gi, 'Southern Combination Football League')
        .replace(/\bESL\b/gi, 'Essex Senior Football League')
        .replace(/\bHSL\b/gi, 'Hellenic Football League')
        .replace(/\bSat\.?\s+Div(?:ision)?\b/gi, 'Saturday Division')
        .replace(/\bPrem\.?\s+Div\.?(?=\s|$|—|-)/gi, 'Premier Division')
        .replace(/\bPrem\.?(?=\s+(?:North|South|East|West|Central)\b)/gi, 'Premier Division')
        .replace(/\bDiv\.?\s*1\b/gi, 'Division One')
        .replace(/\bDiv\.?\s*2\b/gi, 'Division Two')
        .replace(/\bDiv\.?\s*3\b/gi, 'Division Three')
        .replace(/\bDiv\.?\s*4\b/gi, 'Division Four')
        .replace(/\bDivision\s+1\b(?!\d)/gi, 'Division One')
        .replace(/\bDivision\s+2\b(?!\d)/gi, 'Division Two')
        .replace(/\bDivision\s+3\b(?!\d)/gi, 'Division Three')
        .replace(/\bDivision\s+4\b(?!\d)/gi, 'Division Four')
        .replace(/\s+(?:[-–—]|\|)\s+/g, ' — ')
        .replace(/\s+/g, ' ')
        .trim();

    // Deduplicate identical segments around " — "
    const parts = out
        .split(' — ')
        .map(p => p.trim())
        .filter(Boolean);
    const uniqueParts: string[] = [];
    for (const part of parts) {
        if (
            !uniqueParts.some(
                existing =>
                    existing.toLowerCase() === part.toLowerCase() ||
                    existing.toLowerCase().includes(part.toLowerCase())
            )
        ) {
            uniqueParts.push(part);
        }
    }
    out = uniqueParts.join(' — ');
    return out;
}

async function buildFaLeagueDivisionOptions(
    inputUrl: string,
    indexContent: string
): Promise<LeagueDivisionOption[]> {
    const base = inputUrl.replace(/#.*$/, '');
    const isDivisionUrl = (u: string) => /(?:selectedDivision|divisionseason)=\d+/i.test(u);
    const divKey = (u: string) =>
        u.match(/selectedDivision=(\d+)/i)?.[1] || u.match(/divisionseason=(\d+)/i)?.[1] || u;
    const found: FaDivisionCandidate[] = [];
    const seen = new Set<string>();
    const add = (list: FaDivisionCandidate[]) => {
        for (const c of list) {
            if (!isDivisionUrl(c.url)) continue;
            if (/\b(cup|trophy|vase|shield|plate|charity|play[\-\s]?off)\b/i.test(c.label)) continue;
            const k = divKey(c.url);
            if (seen.has(k)) continue;
            seen.add(k);
            found.push(c);
        }
    };

    if (indexContent) add(extractFaDivisionTableCandidates(indexContent, base));
    if (found.length < 2) {
        const raw = await fetchJinaHtml(base, 6000);
        if (raw) add(extractFaDivisionCandidatesFromRawHtml(raw, base));
    }
    if (found.length < 2) return [];

    const picked = found.slice(0, 6);
    const built = await Promise.all(
        picked.map(async (cand, idx): Promise<LeagueDivisionOption | null> => {
            const md = await fetchJinaMarkdown(cand.url, 6000);
            if (!md) return null;
            const rows = parseUniversalStandings(md, '');
            if (rows.length < 4) return null;
            const links = extractFaDisplayTeamLinks(md);
            const badges = extractTeamBadgeUrlsFromContent(md, cand.url);
            const teams = buildDivisionTeamRoster(rows, links, badges);
            const meta = extractTeamAndLeagueTitleFromPage(md);
            const generic = /^(current url|team division|table|standings|home|league table home|current url division)$/i;
            const labelFromCand = !generic.test(cand.label) ? cand.label : '';
            let leagueName = meta.leagueName || '';
            if (labelFromCand && !leagueName.toLowerCase().includes(labelFromCand.toLowerCase())) {
                leagueName = leagueName ? `${leagueName} — ${labelFromCand}` : labelFromCand;
            }
            leagueName = expandFullLeagueAndDivisionName(leagueName || `Division ${idx + 1}`);
            const label = leagueName.split(' — ').pop() || labelFromCand || `Division ${idx + 1}`;
            return {
                slug: slugifyDivisionLabel(label),
                label,
                leagueName,
                sourceUrl: '',
                teams,
            };
        })
    );

    const options: LeagueDivisionOption[] = [];
    const usedSlugs = new Set<string>();
    for (const o of built) {
        if (!o) continue;
        let slug = o.slug;
        let n = 2;
        while (usedSlugs.has(slug)) slug = `${o.slug}-${n++}`;
        usedSlugs.add(slug);
        options.push({ ...o, slug, sourceUrl: `${base}#division=${slug}` });
    }
    return options;
}

function isLikelyClubBadgeUrl(rawUrl: string): boolean {
    if (!rawUrl || rawUrl.length < 10) return false;
    const lower = rawUrl.toLowerCase();
    if (/^data:image\/gif/i.test(lower)) return false;
    if (
        /(?:spacer|blank|pixel|spinner|loader|cookie|banner|advert|sponsor|twitter|facebook|instagram|youtube|tiktok|whatsapp|thefa[-_]?logo|full[-_]?time|mitoo|favicon|arrow|icon[-_]|flag)/i.test(
            lower
        )
    ) {
        return false;
    }
    return /\.(?:png|jpe?g|webp|svg)(?:\?.*)?$/i.test(lower) || /badge|crest|emblem|team|club|logo/i.test(lower);
}

function extractTeamBadgeUrlsFromContent(
    content: string,
    baseUrl: string
): Map<string, string> {
    const map = new Map<string, string>();
    if (!content) return map;

    const toAbsUrl = (raw: string): string => {
        const cleaned = raw.replace(/&amp;/gi, '&').trim();
        if (!cleaned) return '';
        if (/^https?:\/\//i.test(cleaned)) return cleaned;
        if (cleaned.startsWith('//')) return `https:${cleaned}`;
        try {
            return new URL(cleaned, baseUrl).toString();
        } catch {
            return '';
        }
    };

    // 1. Markdown images ![Club Name](https://...)
    const mdImgRe = /!\[([^\]]{2,60})\]\((https?:\/\/[^)\s"'<>]+)\)/gi;
    let m: RegExpExecArray | null;
    while ((m = mdImgRe.exec(content)) !== null) {
        const alt = decodeClean(m[1]).replace(/\b(?:logo|badge|crest|emblem)\b/gi, '').trim();
        const url = toAbsUrl(m[2]);
        if (!alt || !isLikelyClubBadgeUrl(url)) continue;
        const key = normalizeUniversalClubKey(alt);
        if (key && !map.has(key)) {
            map.set(key, url);
        }
    }

    // 2. HTML <img> inside table rows or headers
    if (/<img\b/i.test(content)) {
        try {
            const $ = cheerio.load(content);
            $('img').each((_, img) => {
                const rawSrc =
                    $(img).attr('src') ||
                    $(img).attr('data-src') ||
                    $(img).attr('data-lazy-src') ||
                    '';
                const abs = toAbsUrl(rawSrc);
                if (!isLikelyClubBadgeUrl(abs)) return;

                const alt = decodeClean($(img).attr('alt') || $(img).attr('title') || '')
                    .replace(/\b(?:logo|badge|crest|emblem)\b/gi, '')
                    .trim();
                if (alt && alt.length >= 3 && alt.length <= 55) {
                    const key = normalizeUniversalClubKey(alt);
                    if (key && !map.has(key)) map.set(key, abs);
                }

                const tr = $(img).closest('tr');
                if (tr.length > 0 && tr.find('table').length === 0) {
                    const anchorText = decodeClean(tr.find('a').first().text());
                    if (anchorText && anchorText.length >= 3 && anchorText.length <= 55) {
                        const key = normalizeUniversalClubKey(anchorText);
                        if (key && !map.has(key)) map.set(key, abs);
                    }
                }
            });
        } catch {}
    }

    return map;
}

function buildPpgRankLookup(
    rows: ReturnType<typeof parseUniversalStandings>
): Map<string, number> {
    const rankMap = new Map<string, number>();
    const active = rows.filter(r => r.played > 0);
    if (active.length < 2) return rankMap;

    const sortedByPpg = [...active].sort((a, b) => {
        const aPpg = a.points / Math.max(1, a.played);
        const bPpg = b.points / Math.max(1, b.played);
        if (Math.abs(bPpg - aPpg) > 1e-6) return bPpg - aPpg;
        const aGdPg = a.goal_difference / Math.max(1, a.played);
        const bGdPg = b.goal_difference / Math.max(1, b.played);
        if (Math.abs(bGdPg - aGdPg) > 1e-6) return bGdPg - aGdPg;
        return b.points - a.points || b.goal_difference - a.goal_difference;
    });

    sortedByPpg.forEach((row, idx) => {
        const key = normalizeUniversalClubKey(row.team_name) || row.team_name.toLowerCase();
        if (!rankMap.has(key)) {
            rankMap.set(key, idx + 1);
        }
    });

    return rankMap;
}

function buildDivisionTeamRoster(
    rows: ReturnType<typeof parseUniversalStandings>,
    teamLinks: Array<{ name: string; url: string }>,
    badgeMap?: Map<string, string>
): ScoutDivisionTeamItem[] {
    if (rows.length > 0) {
        const ppgRanks = buildPpgRankLookup(rows);
        return rows.map((t, idx) => {
            const normKey = normalizeUniversalClubKey(t.team_name) || t.team_name.toLowerCase();
            const exactLink =
                teamLinks.find(l => normalizeUniversalClubKey(l.name) === normKey) ||
                teamLinks.find(l => isUniversalClubMatch(l.name, t.team_name));
            const ppg = t.played > 0 ? Math.round((t.points / t.played) * 100) / 100 : 0;
            const badgeUrl = badgeMap?.get(normKey) || null;
            return {
                position: t.position || idx + 1,
                teamName: t.team_name,
                played: t.played,
                won: t.won,
                drawn: t.drawn,
                lost: t.lost,
                goalsFor: t.goals_for,
                goalsAgainst: t.goals_against,
                goalDifference: t.goal_difference,
                points: t.points,
                ppg,
                ppgRank: t.played > 0 ? ppgRanks.get(normKey) ?? null : null,
                teamUrl: exactLink?.url || null,
                badgeUrl,
            };
        });
    }

    return teamLinks.map((l, idx) => {
        const normKey = normalizeUniversalClubKey(l.name) || l.name.toLowerCase();
        return {
            position: idx + 1,
            teamName: l.name,
            played: 0,
            won: 0,
            drawn: 0,
            lost: 0,
            goalsFor: 0,
            goalsAgainst: 0,
            goalDifference: 0,
            points: 0,
            ppg: 0,
            ppgRank: null,
            teamUrl: l.url,
            badgeUrl: badgeMap?.get(normKey) || null,
        };
    });
}

function extractTeamAndLeagueTitleFromPage(content: string): { teamName: string; leagueName: string } {
    let teamName = '';
    let leagueName = '';

    // 1. Jina Title header: "Title: Burnham First | Combined Counties Football League - The FA"
    const titleMatch = content.match(/^Title:\s*(.+)$/im);
    if (titleMatch) {
        const rawTitle = decodeClean(titleMatch[1])
            .replace(/\s*-\s*(?:The\s+FA|Full-Time|FA\s+Full-Time).*$/i, '')
            .trim();
        const pipeParts = rawTitle.split(/\s*\|\s*/).map(s => s.trim()).filter(Boolean);
        if (pipeParts.length >= 2) {
            if (!/^(?:table|standings|results|fixtures|home|index)/i.test(pipeParts[0])) {
                teamName = pipeParts[0];
            }
            leagueName = pipeParts.slice(1).join(' — ');
        } else if (pipeParts.length === 1 && !/full-time|league|division/i.test(pipeParts[0])) {
            teamName = pipeParts[0];
        } else if (pipeParts.length === 1) {
            leagueName = pipeParts[0];
        }
    }

    // 2. HTML <title> fallback
    if (!teamName && /<title>/i.test(content)) {
        const htmlTitle = content.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '';
        const cleaned = decodeClean(htmlTitle).replace(/\s*-\s*(?:The\s+FA|Full-Time).*$/i, '').trim();
        const parts = cleaned.split(/\s*\|\s*/).map(s => s.trim()).filter(Boolean);
        if (parts.length >= 2) {
            if (!/^(?:table|standings|results|fixtures|home|index)/i.test(parts[0])) {
                teamName = parts[0];
            }
            if (!leagueName) leagueName = parts.slice(1).join(' — ');
        }
    }

    // 3. Markdown H1/H2 heading fallback
    if (!teamName) {
        const hMatch = content.match(/^#{1,2}\s+([A-Za-z0-9][^\n|]{2,55})$/m);
        if (hMatch) {
            const cand = decodeClean(hMatch[1]);
            if (!/full-time|fixtures|results|table|standings|cookie|sign\s*in/i.test(cand)) {
                teamName = cand;
            }
        }
    }

    // 4. Extract active division name if not already included in leagueName (e.g. HTML <select> or Markdown subheading)
    let divisionHeading = '';
    if (/<select\b/i.test(content)) {
        try {
            const $ = cheerio.load(content);
            const selDiv = decodeClean(
                $(
                    'select[name="selectedDivision"] option[selected], select[name*="Division" i] option[selected], select[id*="Division" i] option[selected]'
                )
                    .first()
                    .text()
            );
            if (
                selDiv &&
                selDiv.length >= 3 &&
                selDiv.length <= 75 &&
                !/^(?:all|select|choose)\b/i.test(selDiv)
            ) {
                divisionHeading = selDiv;
            }
        } catch {}
    }
    if (!divisionHeading) {
        const divMdMatch =
            content.match(/(?:^|\n)#{1,4}\s*([^\n#|]{3,65}\b(?:Premier\s+Division(?:\s+(?:North|South|East|West|Central))?|Division\s+(?:One|Two|Three|Four|\d+)(?:\s+(?:North|South|East|West|Central))?))\s*(?:\n|$)/i) ||
            content.match(/\bDivision:\s*([^\n|]{3,65})/i);
        if (divMdMatch) {
            const candDiv = decodeClean(divMdMatch[1]).replace(/^(?:Table|Standings)\s*[-–:]\s*/i, '').trim();
            if (candDiv && !/cup|trophy|shield|vase|plate/i.test(candDiv)) {
                divisionHeading = candDiv;
            }
        }
    }

    if (
        divisionHeading &&
        leagueName &&
        !leagueName.toLowerCase().includes(divisionHeading.toLowerCase())
    ) {
        leagueName = `${leagueName} — ${divisionHeading}`;
    } else if (divisionHeading && !leagueName) {
        leagueName = divisionHeading;
    }

    leagueName = expandFullLeagueAndDivisionName(leagueName);

    return { teamName, leagueName };
}

interface FaDivisionCandidate {
    url: string;
    label: string;
    score: number;
}

function extractFaDivisionTableCandidates(
    markdownOrHtml: string,
    currentUrl: string
): FaDivisionCandidate[] {
    const candidates: FaDivisionCandidate[] = [];
    const seenKeys = new Set<string>();

    const addCandidate = (rawUrl: string, label = '', bonus = 0) => {
        if (!rawUrl) return;
        let cleaned = rawUrl
            .replace(/&amp;/gi, '&')
            .replace(/[)>'"\s]+$/, '')
            .trim();
        if (!cleaned.startsWith('http')) {
            cleaned = `https://fulltime.thefa.com/${cleaned.replace(/^\//, '')}`;
        }
        if (!/fulltime\.thefa\.com/i.test(cleaned)) return;

        const hasDiv = /(?:selectedDivision|divisionseason)=\d+/i.test(cleaned);
        const hasSeason = /selectedSeason=\d+/i.test(cleaned);
        const hasLeague = /[?&]league=\d+/i.test(cleaned);
        if (!hasDiv && !hasSeason && !hasLeague) return;

        const tableUrl = hasDiv
            ? cleaned.replace(/\/(index|results|fixtures|displayTeam)\.html/i, '/table.html')
            : cleaned.replace(/\/(table|results|fixtures|displayTeam)\.html/i, '/index.html');

        const divMatch =
            tableUrl.match(/selectedDivision=(\d+)/i) ||
            tableUrl.match(/divisionseason=(\d+)/i);
        const dedupeKey = divMatch ? `div:${divMatch[1]}` : tableUrl;
        if (seenKeys.has(dedupeKey)) return;
        seenKeys.add(dedupeKey);

        const cleanLabel = decodeClean(label);
        let score = bonus;
        if (/selecteddivision=[1-9]\d*/i.test(tableUrl)) score += 25;
        if (/divisionseason=[1-9]\d*/i.test(tableUrl)) score += 30;
        if (hasLeague && !hasDiv) score += 10;
        if (/\/table\.html/i.test(cleaned)) score += 15;
        if (/\b(table|standings|premier|division|div|north|south|east|west|central)\b/i.test(cleanLabel)) {
            score += 20;
        }
        if (/\b(cup|trophy|vase|shield|plate|charity|play[\-\s]?off)\b/i.test(cleanLabel)) {
            score -= 45;
        }

        candidates.push({ url: tableUrl, label: cleanLabel, score });
    };

    // 1. Direct query parameters on currentUrl (e.g. displayTeam.html?id=...&divisionseason=...)
    try {
        const u = new URL(currentUrl);
        if (/fulltime\.thefa\.com/i.test(u.hostname)) {
            const season = u.searchParams.get('selectedSeason');
            const selectedDiv = u.searchParams.get('selectedDivision');
            const divSeason = u.searchParams.get('divisionseason');
            const league = u.searchParams.get('league');

            if (season && selectedDiv) {
                const tUrl = new URL('https://fulltime.thefa.com/table.html');
                tUrl.searchParams.set('selectedSeason', season);
                tUrl.searchParams.set('selectedDivision', selectedDiv);
                if (league) tUrl.searchParams.set('league', league);
                addCandidate(tUrl.toString(), 'Current URL Division', 40);
            }
            if (divSeason) {
                const dsUrl = new URL('https://fulltime.thefa.com/table.html');
                dsUrl.searchParams.set('divisionseason', divSeason);
                addCandidate(dsUrl.toString(), 'Team Division Season', 35);
            }
            if (league && !selectedDiv) {
                const lgUrl = new URL('https://fulltime.thefa.com/table.html');
                lgUrl.searchParams.set('league', league);
                addCandidate(lgUrl.toString(), 'League Table Home', 15);
            }
        }
    } catch {}

    // 2. Markdown links [Label](https://fulltime.thefa.com/...)
    const mdLinkRe =
        /\[([^\]]*)\]\(((?:https?:\/\/fulltime\.thefa\.com\/|\/)?(?:index|table|results|fixtures)\.html\?[^)\s"'<>]+)\)/gi;
    let m: RegExpExecArray | null;
    while ((m = mdLinkRe.exec(markdownOrHtml)) !== null) {
        addCandidate(m[2], m[1]);
    }

    // 3. Raw absolute or relative URLs in HTML / Markdown
    const rawRe =
        /(?:https?:\/\/fulltime\.thefa\.com\/|(?:\/|^|\(|"))((?:index|table)\.html\?[^)\s"'<>]*(?:selectedSeason|selectedDivision|divisionseason|league)=\d+[^)\s"'<>]*)/gi;
    while ((m = rawRe.exec(markdownOrHtml)) !== null) {
        const full = m[0].startsWith('http') ? m[0] : m[1];
        addCandidate(full, '');
    }

    candidates.sort((a, b) => b.score - a.score);
    return candidates;
}

function extractFaDisplayTeamLinks(markdownOrHtml: string): Array<{ name: string; url: string }> {
    const out: Array<{ name: string; url: string }> = [];
    const seen = new Set<string>();

    // Markdown links: [Team Name](https://fulltime.thefa.com/displayTeam.html?...)
    const mdRe = /\[([^\]]+)\]\((https?:\/\/fulltime\.thefa\.com\/displayTeam\.html\?[^)\s]+)\)/gi;
    let m: RegExpExecArray | null;
    while ((m = mdRe.exec(markdownOrHtml)) !== null) {
        const name = decodeClean(m[1]);
        const url = m[2].replace(/&amp;/gi, '&').trim();
        const key = normalizeUniversalClubKey(name);
        if (!name || !key || seen.has(key)) continue;
        if (/^(?:view|team|details|more|click)$/i.test(name)) continue;
        seen.add(key);
        out.push({ name, url });
    }

    // HTML anchor fallback
    if (out.length === 0 && /<a\b/i.test(markdownOrHtml)) {
        const $ = cheerio.load(markdownOrHtml);
        $('a[href*="displayTeam.html"]').each((_, el) => {
            const name = decodeClean($(el).text());
            const rawHref = ($(el).attr('href') || '').trim();
            if (!name || !rawHref) return;
            const key = normalizeUniversalClubKey(name);
            if (!key || seen.has(key)) return;
            const url = rawHref.startsWith('http')
                ? rawHref
                : `https://fulltime.thefa.com/${rawHref.replace(/^\//, '')}`;
            seen.add(key);
            out.push({ name, url });
        });
    }

    return out;
}

function parsePlayerStatsFromContent(content: string): ScoutedPlayerStat[] {
    if (!content) return [];
    const playersMap = new Map<string, { name: string; apps: number; goals: number; yellows: number; reds: number }>();

    const cleanPlayerName = (raw: string): string => {
        const stripped = decodeClean(
            raw
                .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
                .replace(/[*_`~]/g, '')
        );
        // Reject obvious non-player headers / totals / dates
        if (!stripped || stripped.length < 3 || stripped.length > 44) return '';
        if (
            /^(?:player|name|total|totals|overall|appearances|apps|goals|yellow|red|cards|pos|position|team|club|date|time|opponent|competition|result|score)$/i.test(
                stripped
            )
        ) {
            return '';
        }
        if (/\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4}/.test(stripped)) return '';
        if (!/[A-Za-z]{2,}/.test(stripped)) return '';
        // Format "SMITH, Jack" -> "Jack Smith"
        const commaMatch = stripped.match(/^([A-Za-z' -]+),\s*([A-Za-z' -]+)$/);
        if (commaMatch) {
            const toTitle = (s: string) =>
                s
                    .trim()
                    .toLowerCase()
                    .replace(/\b[a-z]/g, c => c.toUpperCase());
            return `${toTitle(commaMatch[2])} ${toTitle(commaMatch[1])}`.trim();
        }
        // Convert ALL CAPS names cleanly
        if (stripped === stripped.toUpperCase() && stripped.includes(' ')) {
            return stripped
                .toLowerCase()
                .replace(/\b[a-z]/g, c => c.toUpperCase());
        }
        return stripped;
    };

    // 1. Parse Markdown Pipe Tables containing Player / Goal / Appearance headers
    const lines = content.split(/\r?\n/);
    let headerCols: string[] | null = null;
    for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line.includes('|')) {
            if (line === '' || /^#{1,4}\s/.test(line)) headerCols = null;
            continue;
        }
        const cells = line
            .replace(/^\|/, '')
            .replace(/\|$/, '')
            .split('|')
            .map(c => c.trim());
        if (cells.length < 2) continue;
        if (cells.every(c => /^[:\-]+$/.test(c))) continue;

        const joinedLower = cells.join(' ').toLowerCase();
        if (
            !headerCols &&
            /\b(player|name)\b/.test(joinedLower) &&
            /\b(app|appearances|overall|played|goal|goals|yellow|cards)\b/.test(joinedLower)
        ) {
            headerCols = cells.map(c => c.toLowerCase());
            continue;
        }

        if (headerCols) {
            const nameIdx = Math.max(
                0,
                headerCols.findIndex(h => /\b(player|name)\b/.test(h))
            );
            const appIdx = headerCols.findIndex(h => /\b(overall|app|appearances|played|pld|games)\b/.test(h));
            const goalIdx = headerCols.findIndex(h => /\b(goal|goals|gls)\b/.test(h));
            const yellowIdx = headerCols.findIndex(h => /\b(yellow|yc|cautions)\b/.test(h));
            const redIdx = headerCols.findIndex(h => /\b(red|rc|dismissals)\b/.test(h));

            const pName = cleanPlayerName(cells[nameIdx] || '');
            if (!pName) continue;

            const toInt = (idx: number) => {
                if (idx < 0 || idx >= cells.length) return 0;
                const m = cells[idx].match(/-?\d+/);
                return m ? Math.max(0, parseInt(m[0], 10)) : 0;
            };

            const apps = appIdx >= 0 ? toInt(appIdx) : 0;
            const goals = goalIdx >= 0 ? toInt(goalIdx) : 0;
            const yellows = yellowIdx >= 0 ? toInt(yellowIdx) : 0;
            const reds = redIdx >= 0 ? toInt(redIdx) : 0;

            if (apps > 0 || goals > 0 || yellows > 0 || reds > 0) {
                const key = pName.toLowerCase();
                const prev = playersMap.get(key);
                playersMap.set(key, {
                    name: pName,
                    apps: Math.max(prev?.apps || 0, apps),
                    goals: Math.max(prev?.goals || 0, goals),
                    yellows: Math.max(prev?.yellows || 0, yellows),
                    reds: Math.max(prev?.reds || 0, reds),
                });
            }
        }
    }

    // 2. HTML <table> fallback if direct HTML was returned
    if (playersMap.size === 0 && /<table\b/i.test(content)) {
        const $ = cheerio.load(content);
        $('table').each((_, tbl) => {
            const headers: string[] = [];
            $(tbl)
                .find('thead th, tr:first-child th')
                .each((__, th) => {
                    headers.push(decodeClean($(th).text()).toLowerCase());
                });
            const hJoined = headers.join(' ');
            if (!/\b(player|name)\b/.test(hJoined) || !/\b(app|overall|goal|yellow)\b/.test(hJoined)) return;

            const nameIdx = Math.max(0, headers.findIndex(h => /\b(player|name)\b/.test(h)));
            const appIdx = headers.findIndex(h => /\b(overall|app|appearances|played)\b/.test(h));
            const goalIdx = headers.findIndex(h => /\b(goal|goals)\b/.test(h));
            const yellowIdx = headers.findIndex(h => /\b(yellow|yc)\b/.test(h));
            const redIdx = headers.findIndex(h => /\b(red|rc)\b/.test(h));

            $(tbl)
                .find('tbody tr, tr')
                .each((__, tr) => {
                    const tds = $(tr).find('td');
                    if (tds.length < 2) return;
                    const pName = cleanPlayerName($(tds[nameIdx]).text());
                    if (!pName) return;
                    const readCell = (idx: number) =>
                        idx >= 0 && idx < tds.length
                            ? Math.max(0, parseInt($(tds[idx]).text().trim(), 10) || 0)
                            : 0;
                    const apps = readCell(appIdx);
                    const goals = readCell(goalIdx);
                    const yellows = readCell(yellowIdx);
                    const reds = readCell(redIdx);
                    if (apps > 0 || goals > 0 || yellows > 0 || reds > 0) {
                        playersMap.set(pName.toLowerCase(), { name: pName, apps, goals, yellows, reds });
                    }
                });
        });
    }

    return Array.from(playersMap.values()).map(p => {
        const gpg = p.apps > 0 ? Math.round((p.goals / p.apps) * 100) / 100 : p.goals;
        let roleTag = 'Squad Regular';
        const cardNote =
            p.yellows > 0 || p.reds > 0
                ? `${p.yellows > 0 ? `${p.yellows} yellow${p.yellows === 1 ? '' : 's'}` : ''}${p.yellows > 0 && p.reds > 0 ? ', ' : ''}${p.reds > 0 ? `${p.reds} red` : ''}`
                : '';
        let tacticalNote = `${p.apps} appearance${p.apps === 1 ? '' : 's'}${cardNote ? ` • ${cardNote}` : ''}`;
        if (p.goals >= 8 || (p.goals >= 4 && gpg >= 0.65)) {
            roleTag = 'Top Scorer';
            tacticalNote = `${gpg.toFixed(2)} goals per game${cardNote ? ` • ${cardNote}` : ''}`;
        } else if (p.goals >= 1) {
            roleTag = 'Goalscorer';
            tacticalNote = `${gpg.toFixed(2)} goals per game${cardNote ? ` • ${cardNote}` : ''}`;
        } else if (p.reds > 0 || p.yellows >= 3) {
            roleTag = 'Most Booked';
            tacticalNote = `${p.apps} apps • ${cardNote}`;
        }
        return {
            name: p.name,
            appearances: p.apps,
            goals: p.goals,
            yellowCards: p.yellows,
            redCards: p.reds,
            goalsPerGame: gpg,
            roleTag,
            tacticalNote,
        };
    });
}

function buildSplitRecord(matches: ScoutedRecentMatch[]): SplitRecord {
    const played = matches.length;
    let won = 0;
    let drawn = 0;
    let lost = 0;
    let goalsFor = 0;
    let goalsAgainst = 0;
    let cleanSheets = 0;

    for (const m of matches) {
        goalsFor += m.goalsFor;
        goalsAgainst += m.goalsAgainst;
        if (m.goalsAgainst === 0) cleanSheets += 1;
        if (m.outcome === 'W') won += 1;
        else if (m.outcome === 'D') drawn += 1;
        else lost += 1;
    }

    const pts = won * 3 + drawn;
    return {
        played,
        won,
        drawn,
        lost,
        goalsFor,
        goalsAgainst,
        ppg: played > 0 ? Math.round((pts / played) * 100) / 100 : 0,
        goalsPerGame: played > 0 ? Math.round((goalsFor / played) * 100) / 100 : 0,
        concededPerGame: played > 0 ? Math.round((goalsAgainst / played) * 100) / 100 : 0,
        cleanSheets,
    };
}

function computeStreakLabel(seasonOutcomes: ('W' | 'D' | 'L')[]): string {
    if (seasonOutcomes.length === 0) return 'Season underway';
    const latest = seasonOutcomes[seasonOutcomes.length - 1];
    let run = 0;
    for (let i = seasonOutcomes.length - 1; i >= 0; i--) {
        if (seasonOutcomes[i] === latest) run++;
        else break;
    }

    let unbeaten = 0;
    for (let i = seasonOutcomes.length - 1; i >= 0; i--) {
        if (seasonOutcomes[i] !== 'L') unbeaten++;
        else break;
    }

    let winless = 0;
    for (let i = seasonOutcomes.length - 1; i >= 0; i--) {
        if (seasonOutcomes[i] !== 'W') winless++;
        else break;
    }

    if (latest === 'W' && run >= 2) {
        if (unbeaten > run && unbeaten >= 5) {
            return run >= 3
                ? `${unbeaten} Games Unbeaten (${run}W Streak)`
                : `${unbeaten} Games Unbeaten`;
        }
        return `${run}-Game Win Streak`;
    }
    if (latest === 'L' && run >= 2) {
        if (winless > run && winless >= 5) {
            return run >= 3
                ? `Lost ${run} Straight (${winless} Winless)`
                : `${winless} Games Winless`;
        }
        return `Lost ${run} Straight`;
    }

    if (unbeaten >= 3) return `${unbeaten} Games Unbeaten`;
    if (winless >= 3) return `${winless} Games Winless`;

    const recentWindow = seasonOutcomes.slice(-5);
    const winsInRecent = recentWindow.filter(r => r === 'W').length;
    return `${winsInRecent}W from Last ${recentWindow.length}`;
}

function extractFaFixtureUrlsForRecentMatches(
    content: string,
    recentCompletedDesc: ScoutedRecentMatch[]
): Array<{ url: string; opponent: string }> {
    if (!content || recentCompletedDesc.length === 0) return [];

    const candidates: Array<{ url: string; contextLower: string }> = [];
    const seenUrls = new Set<string>();
    const lines = content.split(/\r?\n/);

    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const re = /(?:https?:\/\/fulltime\.thefa\.com\/|\/)?displayFixture\.html\?[^)\s"'<>]*id=\d+[^)\s"'<>]*/gi;
        let m: RegExpExecArray | null;
        while ((m = re.exec(line)) !== null) {
            const raw = m[0].replace(/&amp;/gi, '&').trim();
            const fullUrl = raw.startsWith('http')
                ? raw
                : `https://fulltime.thefa.com/${raw.replace(/^\//, '')}`;
            if (seenUrls.has(fullUrl)) continue;
            seenUrls.add(fullUrl);
            const windowText = lines
                .slice(Math.max(0, i - 3), Math.min(lines.length, i + 4))
                .join(' ')
                .toLowerCase();
            candidates.push({ url: fullUrl, contextLower: windowText });
        }
    }

    if (candidates.length === 0) return [];

    const matched: Array<{ url: string; opponent: string }> = [];
    const usedUrls = new Set<string>();

    for (const match of recentCompletedDesc.slice(0, 2)) {
        const oppLower = match.opponent.toLowerCase().trim();
        const oppKeyWords = oppLower
            .replace(/[^a-z0-9\s]/g, ' ')
            .split(/\s+/)
            .filter(w => w.length >= 4 && !/^(united|city|town|athletic|rovers|wanderers|first|fc)$/.test(w));

        const hit = candidates.find(c => {
            if (usedUrls.has(c.url)) return false;
            if (oppLower.length >= 4 && c.contextLower.includes(oppLower)) return true;
            if (oppKeyWords.length > 0 && oppKeyWords.every(w => c.contextLower.includes(w))) return true;
            return false;
        });

        if (hit) {
            usedUrls.add(hit.url);
            matched.push({ url: hit.url, opponent: match.opponent });
        }
    }

    return matched;
}

function doesPlayerAppearInMatchSheet(playerName: string, sheetLower: string): boolean {
    const clean = playerName
        .toLowerCase()
        .replace(/[^a-z' -]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    if (!clean || clean.length < 3) return false;
    if (sheetLower.includes(clean)) return true;

    const parts = clean.split(' ').filter(Boolean);
    if (parts.length >= 2) {
        const first = parts[0];
        const last = parts[parts.length - 1];
        // Check "surname, firstname" format common on FA Full-Time match sheets
        if (sheetLower.includes(`${last}, ${first}`)) return true;
        if (first.length >= 2 && last.length >= 3) {
            const escapedFirst = first.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            const escapedLast = last.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            const nearRe = new RegExp(
                `\\b(?:${escapedFirst}[\\s,.'-]{1,24}${escapedLast}|${escapedLast}[\\s,.'-]{1,24}${escapedFirst})\\b`,
                'i'
            );
            if (nearRe.test(sheetLower)) return true;
        }
    }
    return false;
}

async function checkTopScorerAvailability(
    topScorer: ScoutedPlayerStat,
    allPlayers: ScoutedPlayerStat[],
    fixtureLinks: Array<{ url: string; opponent: string }>
): Promise<TopScorerAvailability | null> {
    if (!topScorer || topScorer.goals < 2 || allPlayers.length < 7 || fixtureLinks.length === 0) {
        return null;
    }

    const targets = fixtureLinks.slice(0, 2);
    const sheets = await Promise.all(targets.map(t => fetchJinaMarkdown(t.url, 3500)));

    const outcomes: Array<'present' | 'absent' | 'unknown'> = sheets.map(raw => {
        if (!raw || raw.length < 150) return 'unknown';
        const lower = decodeClean(raw).toLowerCase();
        if (doesPlayerAppearInMatchSheet(topScorer.name, lower)) {
            return 'present';
        }
        const teammatesFound = allPlayers.filter(p =>
            doesPlayerAppearInMatchSheet(p.name, lower)
        ).length;
        // Require >= 7 known squad teammates on the page to confirm full lineups were published
        if (teammatesFound >= 7) {
            return 'absent';
        }
        return 'unknown';
    });

    if (outcomes[0] === 'unknown') return null;

    const latestOpponent = targets[0].opponent;
    const checkedMatches = outcomes.filter(o => o !== 'unknown').length;

    if (outcomes[0] === 'absent' && outcomes[1] === 'absent') {
        return {
            playerName: topScorer.name,
            goals: topScorer.goals,
            status: 'absent_last_2',
            checkedMatches,
            latestOpponent,
            label: `${topScorer.name} (${topScorer.goals}G) missed last 2 match squads`,
        };
    }

    if (outcomes[0] === 'absent') {
        return {
            playerName: topScorer.name,
            goals: topScorer.goals,
            status: 'absent_last_1',
            checkedMatches,
            latestOpponent,
            label: `${topScorer.name} (${topScorer.goals}G) not in latest squad vs ${latestOpponent}`,
        };
    }

    return {
        playerName: topScorer.name,
        goals: topScorer.goals,
        status: 'present',
        checkedMatches,
        latestOpponent,
        label: `${topScorer.name} in latest squad vs ${latestOpponent}`,
    };
}

function normalizeMitooUrl(raw: string): string {
    let u = raw
        .trim()
        .replace(/^(https?:\/\/)(?:www\.)?football\.mitoo\.co\.uk/i, 'https://mitoofootball.com')
        .replace(/^(https?:\/\/)(?:www\.)?mitoo\.co\.uk/i, 'https://mitoofootball.com')
        .replace(/^http:\/\/mitoofootball\.com/i, 'https://mitoofootball.com')
        .replace(/LeagueCode=MDX2025\b/i, 'LeagueCode=MDX2026');
    if (/TeamHist\.cfm/i.test(u)) {
        u = u.replace(/TeamHist\.cfm/i, 'TeamHistAll.cfm');
    }
    return u;
}

function buildMitooLeagueTabUrl(mitooUrl: string): string {
    try {
        const parsed = new URL(mitooUrl);
        const divId = parsed.searchParams.get('DivisionID') || parsed.searchParams.get('divisionid');
        const leagueCode =
            parsed.searchParams.get('LeagueCode') || parsed.searchParams.get('leaguecode');
        const tblName =
            parsed.searchParams.get('TblName') || parsed.searchParams.get('tblname') || 'Matches';
        if (divId && leagueCode) {
            return `https://mitoofootball.com/LeagueTab.cfm?TblName=${encodeURIComponent(tblName)}&DivisionID=${encodeURIComponent(divId)}&LeagueCode=${encodeURIComponent(leagueCode)}`;
        }
    } catch {}
    return '';
}

function formatMitooPlayerName(raw: string): string {
    const cleaned = decodeClean(raw)
        .replace(/^see\s+appearances\s*/i, '')
        .replace(/\s+/g, ' ')
        .trim();
    if (!cleaned || cleaned === '-' || /^own\s*goal\b/i.test(cleaned)) return '';
    if (
        /^(?:goalscorers?|appearances?|played|started|games|sub\s*used\??|yes|no|player|name|totals?)$/i.test(
            cleaned
        )
    ) {
        return '';
    }
    // Mitoo prints "Surname Initial" (e.g. "Santana M", "Al Nashi M", "McCreeth W") -> "M. Santana"
    const surnameInitial = cleaned.match(/^([A-Za-z][A-Za-z' \-]{1,36}?)\s+([A-Z])\.?$/);
    if (surnameInitial) {
        return `${surnameInitial[2]}. ${surnameInitial[1].trim()}`;
    }
    return cleaned;
}

const MITOO_LEAGUE_CODE_NAMES: Record<string, string> = {
    MDX: 'Middlesex County Football League',
    SSML: 'Spartan South Midlands Football League',
    HSL: 'Hellenic Football League',
    CCL: 'Combined Counties Football League',
    ESL: 'Essex Senior Football League',
    SCEFL: 'Southern Counties East Football League',
    SCFL: 'Southern Combination Football League',
    UCL: 'United Counties Football League',
    THURLOW: 'Eastern Counties Football League',
};

const MITOO_KNOWN_DIVISION_NAMES: Record<string, Record<string, string>> = {
    MDX: {
        '64': 'Premier Division',
        '100': 'Saturday Division One East',
        '101': 'Saturday Division One West',
        '102': 'Saturday Division One Central',
        '103': 'The Russell Grant Division Two',
        '95': 'The Jeff Nardin Division',
    },
};

function inferMitooLeagueTitleFromUrl(mitooUrl: string): string {
    try {
        const u = new URL(mitooUrl);
        const lc = (u.searchParams.get('LeagueCode') || u.searchParams.get('leaguecode') || '').toUpperCase();
        const prefix = lc.replace(/\d+$/, '');
        if (prefix && MITOO_LEAGUE_CODE_NAMES[prefix]) {
            return MITOO_LEAGUE_CODE_NAMES[prefix];
        }
    } catch {}
    return '';
}

function inferMitooDivisionNameFromUrl(mitooUrl: string): string {
    try {
        const u = new URL(mitooUrl);
        const lc = (u.searchParams.get('LeagueCode') || u.searchParams.get('leaguecode') || '').toUpperCase();
        const prefix = lc.replace(/\d+$/, '');
        const divId = (u.searchParams.get('DivisionID') || u.searchParams.get('divisionid') || '').trim();
        if (prefix && divId && MITOO_KNOWN_DIVISION_NAMES[prefix]?.[divId]) {
            return MITOO_KNOWN_DIVISION_NAMES[prefix][divId];
        }
    } catch {}
    return '';
}

function cleanMitooHeadingCandidate(raw: string): string {
    const cleaned = decodeClean(raw)
        .replace(/\b(?:https?:\/\/)?(?:www\.)?football\.mitoo(?:\.co\.uk)?\b/gi, '')
        .replace(/\b(?:https?:\/\/)?(?:www\.)?mitoofootball(?:\.com)?\b/gi, '')
        .replace(/\bmitoo\b/gi, '')
        .replace(/^[\s\-|–:.]+|[\s\-|–:.]+$/g, '')
        .trim();
    if (!cleaned || /^football\.?$/i.test(cleaned) || cleaned.length < 4) return '';
    return cleaned;
}

function parseMitooLeagueTabHtml(
    html: string,
    targetTeamName: string,
    sourceUrl = ''
): {
    leagueName: string;
    divisionName: string;
    rows: ReturnType<typeof parseUniversalStandings>;
    teamLinks: Array<{ name: string; url: string }>;
    homeAwaySplits: Array<{
        teamName: string;
        home: SplitRecord;
        away: SplitRecord;
    }>;
} {
    const $ = cheerio.load(html);
    const teamLinks: Array<{ name: string; url: string }> = [];
    const seenLinks = new Set<string>();

    $('a[href]').each((_, a) => {
        const href = ($(a).attr('href') || '').trim();
        if (!/teamhist/i.test(href)) return;
        const name = decodeClean($(a).text());
        if (!name || /^see\s+appearances$/i.test(name)) return;
        const abs = href.startsWith('http')
            ? normalizeMitooUrl(href)
            : normalizeMitooUrl(`https://mitoofootball.com/${href.replace(/^\//, '')}`);
        const key = `${name.toLowerCase()}__${abs}`;
        if (seenLinks.has(key)) return;
        seenLinks.add(key);
        teamLinks.push({ name, url: abs });
    });

    const pipeRows: string[] = [];
    const homeAwaySplits: Array<{
        teamName: string;
        home: SplitRecord;
        away: SplitRecord;
    }> = [];

    $('table tr').each((_, tr) => {
        if ($(tr).find('table').length > 0) return;
        const cells = $(tr)
            .find('td, th')
            .map((__, td) => decodeClean($(td).text()))
            .get()
            .filter(c => c !== '');
        if (cells.length >= 4 && cells.length <= 18) {
            pipeRows.push(`| ${cells.join(' | ')} |`);

            // Extract 13-col official Mitoo Home/Away split: [Pos?, Team, P, HW, HD, HL, HF, HA, AW, AD, AL, AF, AA, GD, PTS]
            const numericTail: number[] = [];
            let idx = cells.length - 1;
            while (idx >= 0) {
                const clean = cells[idx].replace(/^\+/, '').replace(/\*+$/, '').trim();
                if (/^-?\d+$/.test(clean)) {
                    numericTail.unshift(parseInt(clean, 10));
                    idx--;
                } else {
                    break;
                }
            }
            if (numericTail.length >= 13 && idx >= 0) {
                const head = cells.slice(0, idx + 1);
                const tName = head[head.length - 1]?.replace(/^\d+[\.\)]\s*/, '').trim() || '';
                const s13 = numericTail.slice(-13);
                const p = s13[0];
                const hw = s13[1],
                    hd = s13[2],
                    hl = s13[3],
                    hf = s13[4],
                    ha = s13[5];
                const aw = s13[6],
                    ad = s13[7],
                    al = s13[8],
                    af = s13[9],
                    aa = s13[10];
                const hp = hw + hd + hl;
                const ap = aw + ad + al;
                if (tName && p > 0 && hp + ap === p) {
                    const hPts = hw * 3 + hd;
                    const aPts = aw * 3 + ad;
                    homeAwaySplits.push({
                        teamName: tName,
                        home: {
                            played: hp,
                            won: hw,
                            drawn: hd,
                            lost: hl,
                            goalsFor: hf,
                            goalsAgainst: ha,
                            ppg: hp > 0 ? Math.round((hPts / hp) * 100) / 100 : 0,
                            goalsPerGame: hp > 0 ? Math.round((hf / hp) * 100) / 100 : 0,
                            concededPerGame: hp > 0 ? Math.round((ha / hp) * 100) / 100 : 0,
                            cleanSheets: 0,
                        },
                        away: {
                            played: ap,
                            won: aw,
                            drawn: ad,
                            lost: al,
                            goalsFor: af,
                            goalsAgainst: aa,
                            ppg: ap > 0 ? Math.round((aPts / ap) * 100) / 100 : 0,
                            goalsPerGame: ap > 0 ? Math.round((af / ap) * 100) / 100 : 0,
                            concededPerGame: ap > 0 ? Math.round((aa / ap) * 100) / 100 : 0,
                            cleanSheets: 0,
                        },
                    });
                }
            }
        }
    });

    const rows = parseUniversalStandings(pipeRows.join('\n'), targetTeamName);

    let leagueName = cleanMitooHeadingCandidate($('title').first().text());
    let divisionName = '';

    // 1. Check Mitoo Division dropdown (<select name="DivisionID"><option selected>)
    const selectedDivOption = cleanMitooHeadingCandidate(
        $(
            'select[name*="Division" i] option[selected], select[id*="Division" i] option[selected]'
        )
            .first()
            .text()
    );
    if (
        selectedDivOption &&
        selectedDivOption.length >= 3 &&
        selectedDivOption.length <= 75 &&
        !/^(?:all|select|choose)\b/i.test(selectedDivOption)
    ) {
        divisionName = selectedDivOption;
    }

    // 2. Scan headings, bold elements, captions, and standalone header cells
    $('h1, h2, h3, h4, caption, .LeagueName, .DivisionName, td b, th b, font b, span b, td strong').each(
        (_, el) => {
            const t = cleanMitooHeadingCandidate($(el).text());
            if (!t || t.length < 4 || t.length > 90) return;
            if (
                !leagueName &&
                /\b(league|combination|alliance|competition)\b/i.test(t) &&
                !/\b(table|fixtures|results|goalscorers|appearances)\b/i.test(t)
            ) {
                leagueName = t;
            }
            if (
                !divisionName &&
                /\b(premier|division|div\.?\s*\d|north|south|east|west|central|senior)\b/i.test(t) &&
                !/\b(league\b.*league|cup|trophy|shield|goalscorers|appearances|table|fixtures|results|select)\b/i.test(
                    t
                )
            ) {
                divisionName = t;
            }
        }
    );

    // 3. Scan plain (non-bold) single-text cells near top of Mitoo page if divisionName still missing
    if (!divisionName) {
        $('th, td, font, span, div').each((_, el) => {
            if (divisionName) return;
            if ($(el).children('table, tr, td, select').length > 0) return;
            const t = cleanMitooHeadingCandidate($(el).text());
            if (!t || t.length < 6 || t.length > 55) return;
            if (
                /^(?:the\s+)?(?:[a-z]+\s+){0,3}(?:premier\s+division|division\s+(?:one|two|three|four|\d+))(?:\s+(?:north|south|east|west|central))?$/i.test(
                    t
                )
            ) {
                divisionName = t;
            }
        });
    }

    // 4. URL LeagueCode & DivisionID fallbacks (guarantees full official league & division titles)
    const inferredUrlLeague = sourceUrl ? inferMitooLeagueTitleFromUrl(sourceUrl) : '';
    if (
        inferredUrlLeague &&
        (!leagueName || !/\b(league|combination|alliance)\b/i.test(leagueName))
    ) {
        if (
            leagueName &&
            !divisionName &&
            /\b(premier|division|div)\b/i.test(leagueName)
        ) {
            divisionName = leagueName;
        }
        leagueName = inferredUrlLeague;
    }

    if (!divisionName && sourceUrl) {
        divisionName = inferMitooDivisionNameFromUrl(sourceUrl);
    }

    if (leagueName && divisionName && !leagueName.toLowerCase().includes(divisionName.toLowerCase())) {
        leagueName = `${leagueName} — ${divisionName}`;
    } else if (!leagueName && divisionName) {
        leagueName = divisionName;
    }

    leagueName = expandFullLeagueAndDivisionName(leagueName);
    divisionName = expandFullLeagueAndDivisionName(divisionName);

    return { leagueName, divisionName, rows, teamLinks, homeAwaySplits };
}

function parseMitooTeamHistHtml(
    html: string,
    fallbackTeamName: string,
    knownDivisionName = ''
): {
    teamName: string;
    divisionName: string;
    matches: UniversalClubFixture[];
    players: ScoutedPlayerStat[];
} {
    const $ = cheerio.load(html);

    // 1. Collect fixture rows directly from non-wrapper <tr> elements
    // (Mitoo's outer layout <table> nests bottom sub-tables, so we must check $(row).find('table').length === 0 on the <tr>, NOT on <table>!)
    interface RawMitooFixtureRow {
        dateIso: string;
        outcomeLetter: string;
        compCell: string;
        homeTeam: string;
        awayTeam: string;
        homeScore: string;
        awayScore: string;
        bracketNote: string;
    }
    const stripMitooTeamNotes = (rawName: string): { cleanName: string; note: string } => {
        const notes: string[] = [];
        const cleanName = String(rawName || '')
            .replace(/\[([^\]]+)\]/g, (_m, inner) => {
                notes.push(String(inner || '').trim());
                return ' ';
            })
            .replace(/\s+/g, ' ')
            .trim();
        return { cleanName, note: notes.join(' | ') };
    };
    const rawFixtureRows: RawMitooFixtureRow[] = [];

    $('table tr').each((_, row) => {
        if ($(row).find('table').length > 0) return;
        const rawCells = $(row)
            .find('td')
            .map((__, td) => decodeClean($(td).text()))
            .get();
        if (rawCells.length < 5 || rawCells.length > 11) return;
        if (rawCells.some(c => /\[\s*void\s*\]|\bpostponed\b|\babandoned\b/i.test(c))) {
            return;
        }

        let dateIso: string | null = null;
        let dateIdx = -1;
        for (let ci = rawCells.length - 1; ci >= 0; ci--) {
            const d = parseUniversalDateKey(rawCells[ci]);
            if (d) {
                dateIso = d;
                dateIdx = ci;
                break;
            }
        }
        if (!dateIso || dateIdx < 4) return;

        // Relative-to-dateIdx parsing handles 6-col (TeamHist), 7-col (TeamHistAll), and 8-col (with '-' separator or trailing notes)
        const awayTeam = (rawCells[dateIdx - 1] || '').trim();
        if (!awayTeam || /^\d+$/.test(awayTeam)) return;

        const scoreTokens: string[] = [];
        let cursor = dateIdx - 2;
        while (cursor >= 1) {
            const val = (rawCells[cursor] || '').trim();
            if (val === '' || /^[\-–vV]$|^vs\.?$/i.test(val)) {
                cursor--;
                continue;
            }
            // Combined "5 - 0" in single cell
            const combined = val.match(/^(\d{1,2})\s*[\-–]\s*(\d{1,2})$/);
            if (combined && scoreTokens.length === 0) {
                scoreTokens.unshift(combined[1], combined[2]);
                cursor--;
                break;
            }
            if (/^\d{1,2}$/.test(val) && scoreTokens.length < 2) {
                scoreTokens.unshift(val);
                cursor--;
                continue;
            }
            break;
        }

        const homeTeam = cursor >= 0 ? (rawCells[cursor] || '').trim() : '';
        if (!homeTeam || /^\d+$/.test(homeTeam)) return;

        // Remaining cells before homeTeam: capture single-letter outcome ('W'|'D'|'L') and competition name
        let compCell = '';
        let outcomeLetter = '';
        for (let ci = 0; ci < cursor; ci++) {
            const c = (rawCells[ci] || '').trim();
            if (!c) continue;
            if (/^[WDL]$/i.test(c)) {
                if (!outcomeLetter) outcomeLetter = c.toUpperCase();
                continue;
            }
            if (/^[FP]$/i.test(c)) continue;
            compCell = c;
            break;
        }

        // Strip bracketed Mitoo annotations such as "[ Away Win on penalties ]", "[ Home Win on penalties ]", "[ AET ]"
        // from team cells BEFORE club-name matching so penalty shootout cup ties are never skipped!
        const parsedHome = stripMitooTeamNotes(homeTeam);
        const parsedAway = stripMitooTeamNotes(awayTeam);
        if (!parsedHome.cleanName || !parsedAway.cleanName) return;

        rawFixtureRows.push({
            dateIso,
            outcomeLetter,
            compCell,
            homeTeam: parsedHome.cleanName,
            homeScore: scoreTokens.length === 2 ? scoreTokens[0] : '',
            awayScore: scoreTokens.length === 2 ? scoreTokens[1] : '',
            awayTeam: parsedAway.cleanName,
            bracketNote: [parsedHome.note, parsedAway.note].filter(Boolean).join(' | '),
        });
    });

    const cellTextSpaced = (el: any): string =>
        decodeClean(
            ($(el).html() || '')
                .replace(/<br\s*\/?>/gi, ' ')
                .replace(/<\/(?:td|th|tr|div|p|li|b|strong|span)>/gi, ' ')
                .replace(/<[^>]+>/g, ' ')
        );

    // Detect exact club name from Goalscorers/Appearances header OR frequency across fixture rows
    let detectedTeamName = '';
    $('td, th').each((_, cell) => {
        if (detectedTeamName || $(cell).find('table').length > 0) return;
        const txt = cellTextSpaced(cell);
        const m = txt.match(
            /^(?:Goalscorers|Appearances)\s*(?:All\s+Competitions|League\s+Only|League)\s+(.+)$/i
        );
        if (m && m[1] && m[1].trim().length >= 2 && m[1].trim().length <= 55) {
            detectedTeamName = m[1].trim();
        }
    });

    if (!detectedTeamName && rawFixtureRows.length >= 2) {
        const freq = new Map<string, { display: string; count: number }>();
        for (const r of rawFixtureRows) {
            for (const cand of [r.homeTeam, r.awayTeam]) {
                const clean = cand.trim();
                if (!clean || clean.length < 2) continue;
                const key = clean.toLowerCase();
                const prev = freq.get(key);
                freq.set(key, { display: prev?.display || clean, count: (prev?.count || 0) + 1 });
            }
        }
        const sorted = Array.from(freq.values()).sort((a, b) => b.count - a.count);
        if (sorted[0] && sorted[0].count >= Math.ceil(rawFixtureRows.length * 0.65)) {
            detectedTeamName = sorted[0].display;
        }
    }

    if (!detectedTeamName) {
        detectedTeamName = fallbackTeamName;
    }

    // Determine primary league division label from non-cup competition cells
    const isCupCompLabel = (lbl: string) =>
        /\b(cup|trophy|shield|plate|vase|bowl|charity|memorial|challenge|supplementary|knockout|invitational|group\s+[a-z0-9]|quarter[\s\-]*finals?|semi[\s\-]*finals?|final\b|round\s+\d+|first\s+round|second\s+round|third\s+round|fourth\s+round|preliminary)\b/i.test(
            lbl
        );

    let primaryDivLabel = knownDivisionName;
    if (!primaryDivLabel) {
        const compCounts = new Map<string, number>();
        for (const r of rawFixtureRows) {
            const c = r.compCell.trim();
            if (!c || isCupCompLabel(c)) continue;
            compCounts.set(c, (compCounts.get(c) || 0) + 1);
        }
        const topComp = Array.from(compCounts.entries()).sort((a, b) => b[1] - a[1])[0];
        if (topComp) primaryDivLabel = topComp[0];
    }

    const matchesExactMitooClub = (cand: string): boolean => {
        if (!cand || !detectedTeamName) return false;
        const cLow = cand.trim().toLowerCase();
        const tLow = detectedTeamName.trim().toLowerCase();
        if (cLow === tLow) return true;
        return normalizeUniversalClubKey(cand) === normalizeUniversalClubKey(detectedTeamName);
    };

    const matches: UniversalClubFixture[] = [];
    for (const r of rawFixtureRows) {
        const weAreHome = matchesExactMitooClub(r.homeTeam);
        const weAreAway = matchesExactMitooClub(r.awayTeam);
        if (!weAreHome && !weAreAway) continue;
        if (weAreHome && weAreAway) continue;

        const opponent = (weAreHome ? r.awayTeam : r.homeTeam).replace(/\[\s*void\s*\]/gi, '').trim();
        if (!opponent) continue;

        const compText = r.compCell.trim();
        let competition: 'League' | 'Cup' | 'Friendly' = 'League';
        if (/\b(friendly|pre[\-\s]?season)\b/i.test(compText)) {
            competition = 'Friendly';
        } else if (isCupCompLabel(compText)) {
            competition = 'Cup';
        } else if (
            compText &&
            primaryDivLabel &&
            compText.toLowerCase() !== primaryDivLabel.toLowerCase() &&
            !primaryDivLabel.toLowerCase().includes(compText.toLowerCase()) &&
            !compText.toLowerCase().includes(primaryDivLabel.toLowerCase())
        ) {
            competition = 'Cup';
        }

        let scoreline: string | null = null;
        let result: 'Win' | 'Draw' | 'Loss' | 'Pending' = 'Pending';
        const wentToPens = /penalt/i.test(r.bracketNote || '');
        if (/^\d+$/.test(r.homeScore) && /^\d+$/.test(r.awayScore)) {
            const h = parseInt(r.homeScore, 10);
            const a = parseInt(r.awayScore, 10);
            scoreline = `${h}-${a}`;
            const gf = weAreHome ? h : a;
            const ga = weAreHome ? a : h;
            if (gf > ga) {
                result = 'Win';
            } else if (gf < ga) {
                result = 'Loss';
            } else if (r.outcomeLetter === 'W') {
                result = 'Win';
            } else if (r.outcomeLetter === 'L') {
                result = 'Loss';
            } else if (/home\s+win\b/i.test(r.bracketNote)) {
                result = weAreHome ? 'Win' : 'Loss';
            } else if (/away\s+win\b/i.test(r.bracketNote)) {
                result = weAreAway ? 'Win' : 'Loss';
            } else {
                result = 'Draw';
            }
        }

        const dt = new Date(`${r.dateIso}T12:00:00Z`);
        const dow = Number.isNaN(dt.getTime()) ? 6 : dt.getUTCDay();
        const ko = dow === 0 || dow === 6 ? '15:00' : '19:45';

        matches.push({
            date: r.dateIso,
            time: ko,
            opponent,
            is_home: weAreHome,
            competition,
            notes: `[Location: ${weAreHome ? 'Home' : 'Away'}][Surface: 4G]${compText ? `[CompLabel: ${compText}]` : ''}${wentToPens ? '[Pens: 1]' : ''}`,
            result,
            scoreline,
        });
    }

    // 2. Parse Mitoo Goalscorers & Appearances bottom tables (supports <td> and <th> + trailing empty cells)
    const playerMap = new Map<
        string,
        { name: string; appearances: number; goals: number }
    >();

    $('table').each((_, tbl) => {
        if ($(tbl).find('table').length > 0) return;
        const tblText = cellTextSpaced(tbl);
        const isGoalscorersTbl =
            /goalscorers/i.test(tblText) && /played/i.test(tblText);
        const isAppearancesTbl =
            !isGoalscorersTbl &&
            /appearances/i.test(tblText) &&
            /played/i.test(tblText);

        if (!isGoalscorersTbl && !isAppearancesTbl) return;

        $(tbl)
            .find('tr')
            .each((__, tr) => {
                if ($(tr).find('table').length > 0) return;
                const cells = $(tr)
                    .find('td, th')
                    .map((___, td) => cellTextSpaced(td))
                    .get();
                if (cells.length < 3) return;

                const hasSeeAppsCol = /^see\s+appearances$/i.test(cells[0]);
                const nameIdx = hasSeeAppsCol ? 1 : 0;
                const rawName = cells[nameIdx] || '';
                const cleanPlayer = formatMitooPlayerName(rawName);
                if (!cleanPlayer) return;

                const playedMatch = (cells[nameIdx + 1] || '').match(/^(\d{1,3})\b/);
                if (!playedMatch) return;
                const playedNum = parseInt(playedMatch[1], 10);

                let goalsNum = 0;
                if (isGoalscorersTbl) {
                    // Mitoo Goalscorers columns after Name: [+1] Played, [+2] Started, [+3] Sub Yes, [+4] Sub No, [+5] Goals
                    // Scan backwards from rightmost cell down to nameIdx + 4 (or last non-empty cell if compact 4-col table)
                    const minGoalIdx = cells.length >= nameIdx + 6 ? nameIdx + 5 : nameIdx + 2;
                    for (let gi = cells.length - 1; gi >= minGoalIdx; gi--) {
                        const gm = (cells[gi] || '').trim().match(/^(\d{1,3})\b/);
                        if (gm) {
                            goalsNum = parseInt(gm[1], 10);
                            break;
                        }
                    }
                }

                // Skip unused substitutes with 0 appearances and 0 goals (e.g. "Sufi O | 0 | | | 1")
                if (playedNum <= 0 && goalsNum <= 0) return;

                const key = cleanPlayer.toLowerCase();
                const prev = playerMap.get(key);
                playerMap.set(key, {
                    name: prev?.name || cleanPlayer,
                    appearances: Math.max(prev?.appearances || 0, playedNum),
                    goals: Math.max(prev?.goals || 0, goalsNum),
                });
            });
    });

    const players: ScoutedPlayerStat[] = Array.from(playerMap.values())
        .map(p => ({
            name: p.name,
            appearances: p.appearances,
            goals: p.goals,
            yellowCards: 0,
            redCards: 0,
            motm: 0,
            goalsPerGame:
                p.appearances > 0 ? Math.round((p.goals / p.appearances) * 100) / 100 : 0,
            roleTag: p.goals > 0 ? 'Goalscorer' : 'Regular',
            tacticalNote: '',
        }))
        .sort(
            (a, b) =>
                b.goals - a.goals ||
                b.goalsPerGame - a.goalsPerGame ||
                b.appearances - a.appearances
        );

    return {
        teamName: detectedTeamName,
        divisionName: primaryDivLabel,
        matches,
        players,
    };
}

export async function POST(request: Request) {
    try {
        const body = await request.json();
        const rawUrlWithFragment = String(body?.url || '').trim();
        const wantedDivisionSlug = (
            /#division=([a-z0-9\-]+)\s*$/i.exec(rawUrlWithFragment)?.[1] || ''
        ).toLowerCase();
        const rawUrl = rawUrlWithFragment.replace(/#.*$/, '');
        const clubNameHint = decodeClean(String(body?.clubNameHint || ''));
        const requestedTeamName = decodeClean(String(body?.targetTeamName || body?.teamName || ''));

        const clientId = getClientIdentifier(request, 'public-scout');
        const rl = checkRateLimit('scout-opposition', clientId, 30);
        if (!rl.allowed) {
            return NextResponse.json({ success: false, error: rl.errorMessage }, { status: 429 });
        }

        if (!rawUrl) {
            return NextResponse.json(
                { success: false, error: 'Paste an FA Full-Time or league table URL to scout.' },
                { status: 400 }
            );
        }

        const urlCheck = validateExternalLeagueUrl(rawUrl);
        if (!urlCheck.ok) {
            return NextResponse.json({ success: false, error: urlCheck.error }, { status: 400 });
        }

        const isMitooDomain = /mitoofootball\.com|mitoo\.co\.uk/i.test(urlCheck.url);
        const inputUrl = isMitooDomain ? normalizeMitooUrl(urlCheck.url) : urlCheck.url;
        const isFaTeamPage = /fulltime\.thefa\.com\/displayTeam\.html/i.test(inputUrl);
        const isFaDomain = /fulltime\.thefa\.com/i.test(inputUrl);
        const isMitooTeamPage = isMitooDomain && /TeamHist(?:All)?\.cfm/i.test(inputUrl);

        let teamPageContent = '';
        let tablePageContent = '';
        let resolvedTeamName = requestedTeamName;
        let resolvedLeagueName = '';
        let resolvedTeamUrl = isFaTeamPage || isMitooTeamPage ? inputUrl : '';
        let resolvedTableUrl = !isFaTeamPage && !isMitooTeamPage ? inputUrl : '';
        let mitooParsedMatches: UniversalClubFixture[] = [];
        let mitooParsedPlayers: ScoutedPlayerStat[] = [];
        let preParsedMitooStandings: ReturnType<typeof parseUniversalStandings> = [];
        let mitooTableLinks: Array<{ name: string; url: string }> = [];
        let mitooTableSplits: Array<{
            teamName: string;
            home: SplitRecord;
            away: SplitRecord;
        }> = [];

        if (isMitooDomain) {
            // Dedicated fast Mitoo pipeline (direct HTML fetch, ~250ms, full fixtures + standings + bottom Goalscorers/Appearances tables)
            const derivedLeagueTabUrl = isMitooTeamPage
                ? buildMitooLeagueTabUrl(inputUrl)
                : /LeagueTab\.cfm/i.test(inputUrl)
                  ? inputUrl
                  : buildMitooLeagueTabUrl(inputUrl) || inputUrl;

            if (isMitooTeamPage) {
                const [teamHtml, tabHtml] = await Promise.all([
                    fetchDirectHtml(inputUrl, 8000),
                    derivedLeagueTabUrl ? fetchDirectHtml(derivedLeagueTabUrl, 7000) : Promise.resolve(''),
                ]);
                if (!teamHtml) {
                    return NextResponse.json(
                        {
                            success: false,
                            error: 'Could not reach Football Mitoo right now. Please try again in a moment.',
                        },
                        { status: 502 }
                    );
                }
                teamPageContent = teamHtml;
                let knownDiv = '';
                if (tabHtml) {
                    tablePageContent = tabHtml;
                    resolvedTableUrl = derivedLeagueTabUrl;
                    const tabParsed = parseMitooLeagueTabHtml(
                        tabHtml,
                        resolvedTeamName,
                        derivedLeagueTabUrl
                    );
                    knownDiv = tabParsed.divisionName;
                    if (tabParsed.leagueName) resolvedLeagueName = tabParsed.leagueName;
                    preParsedMitooStandings = tabParsed.rows;
                    mitooTableLinks = tabParsed.teamLinks;
                    mitooTableSplits = tabParsed.homeAwaySplits;
                }
                const mitooTeam = parseMitooTeamHistHtml(teamHtml, resolvedTeamName, knownDiv);
                if (mitooTeam.teamName) {
                    resolvedTeamName = mitooTeam.teamName;
                }
                const inferredMitooLeague = inferMitooLeagueTitleFromUrl(inputUrl);
                if (!resolvedLeagueName) {
                    resolvedLeagueName =
                        inferredMitooLeague && mitooTeam.divisionName
                            ? `${inferredMitooLeague} — ${mitooTeam.divisionName}`
                            : mitooTeam.divisionName || inferredMitooLeague;
                } else if (
                    mitooTeam.divisionName &&
                    !resolvedLeagueName.toLowerCase().includes(mitooTeam.divisionName.toLowerCase())
                ) {
                    resolvedLeagueName = `${resolvedLeagueName} — ${mitooTeam.divisionName}`;
                }
                // Re-flag is_our_club in standings now that resolvedTeamName is known from TeamHistAll.cfm
                if (preParsedMitooStandings.length > 0 && resolvedTeamName) {
                    preParsedMitooStandings = preParsedMitooStandings.map(r => ({
                        ...r,
                        is_our_club: isUniversalClubMatch(r.team_name, resolvedTeamName),
                    }));
                }
                mitooParsedMatches = mitooTeam.matches;
                mitooParsedPlayers = mitooTeam.players;
            } else {
                // User pasted a Mitoo LeagueTab.cfm division URL
                resolvedTableUrl = derivedLeagueTabUrl;
                const tabHtml = await fetchDirectHtml(derivedLeagueTabUrl, 8000);
                if (!tabHtml) {
                    return NextResponse.json(
                        {
                            success: false,
                            error: 'Could not read that Football Mitoo division table. Try pasting the team or LeagueTab link again.',
                        },
                        { status: 502 }
                    );
                }
                tablePageContent = tabHtml;
                const tabParsed = parseMitooLeagueTabHtml(
                    tabHtml,
                    resolvedTeamName,
                    derivedLeagueTabUrl
                );
                if (tabParsed.leagueName) resolvedLeagueName = tabParsed.leagueName;
                preParsedMitooStandings = tabParsed.rows;
                mitooTableLinks = tabParsed.teamLinks;
                mitooTableSplits = tabParsed.homeAwaySplits;

                if (!resolvedTeamName) {
                    const mitooBadges = extractTeamBadgeUrlsFromContent(
                        tabHtml,
                        derivedLeagueTabUrl
                    );
                    const candidateTeams = buildDivisionTeamRoster(
                        tabParsed.rows,
                        tabParsed.teamLinks,
                        mitooBadges
                    );

                    if (candidateTeams.length > 1) {
                        return NextResponse.json({
                            success: true,
                            mode: 'pick_team',
                            leagueName: expandFullLeagueAndDivisionName(
                                resolvedLeagueName || 'Football Mitoo Division'
                            ),
                            sourceUrl: derivedLeagueTabUrl || inputUrl,
                            teams: candidateTeams,
                        });
                    } else if (candidateTeams.length === 1) {
                        resolvedTeamName = candidateTeams[0].teamName;
                        if (candidateTeams[0].teamUrl) resolvedTeamUrl = candidateTeams[0].teamUrl;
                    }
                }

                if (resolvedTeamName && !resolvedTeamUrl) {
                    // Prefer exact normalized match so "Camden United" doesn't match "Camden & Islington United"
                    const exactLink =
                        tabParsed.teamLinks.find(
                            l =>
                                normalizeUniversalClubKey(l.name) ===
                                normalizeUniversalClubKey(resolvedTeamName)
                        ) ||
                        tabParsed.teamLinks.find(l =>
                            isUniversalClubMatch(l.name, resolvedTeamName)
                        );
                    if (exactLink) {
                        resolvedTeamUrl = exactLink.url;
                    }
                }

                if (resolvedTeamUrl) {
                    const teamHtml = await fetchDirectHtml(resolvedTeamUrl, 8000);
                    if (teamHtml) {
                        teamPageContent = teamHtml;
                        const mitooTeam = parseMitooTeamHistHtml(
                            teamHtml,
                            resolvedTeamName,
                            tabParsed.divisionName
                        );
                        if (mitooTeam.teamName) resolvedTeamName = mitooTeam.teamName;
                        if (
                            mitooTeam.divisionName &&
                            resolvedLeagueName &&
                            !resolvedLeagueName
                                .toLowerCase()
                                .includes(mitooTeam.divisionName.toLowerCase())
                        ) {
                            resolvedLeagueName = `${resolvedLeagueName} — ${mitooTeam.divisionName}`;
                        }
                        mitooParsedMatches = mitooTeam.matches;
                        mitooParsedPlayers = mitooTeam.players;
                    }
                }
            }
        } else if (isFaTeamPage) {
            teamPageContent = await fetchJinaMarkdown(inputUrl);
            if (!teamPageContent) {
                return NextResponse.json(
                    {
                        success: false,
                        error: 'Could not reach FA Full-Time right now. Please try again in a few seconds.',
                    },
                    { status: 502 }
                );
            }
            const meta = extractTeamAndLeagueTitleFromPage(teamPageContent);
            const cleanedMetaTeam = meta.teamName.replace(/\s+First$/i, '').trim();
            if (!resolvedTeamName && cleanedMetaTeam) {
                resolvedTeamName = cleanedMetaTeam;
            } else if (
                resolvedTeamName &&
                cleanedMetaTeam &&
                isUniversalClubMatch(cleanedMetaTeam, resolvedTeamName) &&
                cleanedMetaTeam.length > resolvedTeamName.length
            ) {
                resolvedTeamName = cleanedMetaTeam;
            }
            if (meta.leagueName) resolvedLeagueName = meta.leagueName;
        } else {
            // Fast-path check for Pitching In / Trident League websites (isthmian.co.uk, thenpl.co.uk, southern-football-league.co.uk)
            // which embed SSR `window.__REACT_QUERY_STATE__` and expose a fast JSON API without needing Jina.
            let handledByPitchingIn = false;
            if (!isFaDomain) {
                const directHtml = await fetchDirectHtml(inputUrl, 7000);
                const pitchingIn = directHtml
                    ? parsePitchingInReactQueryHtml(directHtml, inputUrl, resolvedTeamName)
                    : null;
                if (pitchingIn) {
                    handledByPitchingIn = true;
                    resolvedLeagueName = pitchingIn.leagueName;
                    resolvedTableUrl = pitchingIn.tableUrl || inputUrl;
                    preParsedMitooStandings = pitchingIn.rows;
                    mitooTableLinks = pitchingIn.teamLinks;
                    mitooTableSplits = pitchingIn.teamMeta.map(m => ({
                        teamName: m.teamName,
                        home: m.home,
                        away: m.away,
                    }));

                    if (!resolvedTeamName && pitchingIn.detectedClubName) {
                        resolvedTeamName = pitchingIn.detectedClubName;
                        preParsedMitooStandings = pitchingIn.rows.map(r => ({
                            ...r,
                            is_our_club: isUniversalClubMatch(r.team_name, resolvedTeamName),
                        }));
                    }

                    if (!resolvedTeamName) {
                        const candidateTeams = buildDivisionTeamRoster(
                            pitchingIn.rows,
                            pitchingIn.teamLinks,
                            new Map<string, string>()
                        );
                        if (candidateTeams.length > 1) {
                            return NextResponse.json({
                                success: true,
                                mode: 'pick_team',
                                leagueName: expandFullLeagueAndDivisionName(
                                    resolvedLeagueName || 'League Division'
                                ),
                                sourceUrl: resolvedTableUrl || inputUrl,
                                teams: candidateTeams,
                            });
                        } else if (candidateTeams.length === 1) {
                            resolvedTeamName = candidateTeams[0].teamName;
                            if (candidateTeams[0].teamUrl) resolvedTeamUrl = candidateTeams[0].teamUrl;
                        }
                    }

                    if (resolvedTeamName) {
                        const matchedMeta =
                            pitchingIn.teamMeta.find(
                                m =>
                                    normalizeUniversalClubKey(m.teamName) ===
                                    normalizeUniversalClubKey(resolvedTeamName)
                            ) ||
                            pitchingIn.teamMeta.find(m =>
                                isUniversalClubMatch(m.teamName, resolvedTeamName)
                            );
                        if (matchedMeta) {
                            resolvedTeamName = matchedMeta.teamName;
                            if (matchedMeta.teamUrl) resolvedTeamUrl = matchedMeta.teamUrl;
                            preParsedMitooStandings = pitchingIn.rows.map(r => ({
                                ...r,
                                is_our_club: isUniversalClubMatch(r.team_name, resolvedTeamName),
                            }));
                            const seasonData = await fetchPitchingInTeamSeasonData(
                                pitchingIn.apiUrl,
                                pitchingIn.tenantId,
                                matchedMeta.teamId,
                                resolvedTeamName
                            );
                            mitooParsedMatches = seasonData.matches;
                            mitooParsedPlayers = seasonData.players.map(p => ({
                                ...p,
                                roleTag: '',
                                tacticalNote: '',
                            }));
                        }
                    }
                }
            }

            if (!handledByPitchingIn) {
            // User pasted a division / league table / results URL
            const hasDivisionParam = /(?:selectedDivision|divisionseason)=/i.test(inputUrl);
            const normalizedTableInput =
                isFaDomain && hasDivisionParam
                    ? inputUrl.replace(/\/(index|results|fixtures)\.html/i, '/table.html')
                    : inputUrl;
            resolvedTableUrl = normalizedTableInput;
            tablePageContent = await fetchJinaMarkdown(normalizedTableInput);

            if (!tablePageContent && normalizedTableInput !== inputUrl) {
                resolvedTableUrl = inputUrl;
                tablePageContent = await fetchJinaMarkdown(inputUrl);
            }

            const isDirectOrFaCcl = /league=3956158|ccleague\.co\.uk|combined\s+counties/i.test(
                inputUrl
            );

            if (!tablePageContent && !isDirectOrFaCcl) {
                return NextResponse.json(
                    {
                        success: false,
                        error: 'Could not read that league page. Try pasting the team or division table URL directly.',
                    },
                    { status: 502 }
                );
            }

            // A league-wide link (no division chosen) must never mix every division into one list
            if (!resolvedTeamName && isFaDomain && !hasDivisionParam && /[?&]league=\d+/i.test(inputUrl)) {
                const baseLeagueName = expandFullLeagueAndDivisionName(
                    (tablePageContent ? extractTeamAndLeagueTitleFromPage(tablePageContent).leagueName : '') ||
                        (isDirectOrFaCcl ? 'Cherry Red Records Combined Counties Football League' : 'League')
                ).split(' — ')[0];
                try {
                    let divOptions = await buildFaLeagueDivisionOptions(inputUrl, tablePageContent);
                    if (divOptions.length < 2 && isDirectOrFaCcl) {
                        divOptions = await fetchOfficialCclDivisionOptions(inputUrl);
                    }
                    if (divOptions.length >= 2) {
                        return divisionOptionsResponse(
                            divOptions,
                            baseLeagueName,
                            inputUrl,
                            wantedDivisionSlug,
                            clubNameHint
                        );
                    }
                } catch {}
            }

            if (tablePageContent) {
                const meta = extractTeamAndLeagueTitleFromPage(tablePageContent);
                if (meta.leagueName) resolvedLeagueName = meta.leagueName;

                const parsedDivisionRows = parseUniversalStandings(
                    tablePageContent,
                    resolvedTeamName
                );

                const teamLinks = isFaDomain ? extractFaDisplayTeamLinks(tablePageContent) : [];

                // If user pasted a division URL without specifying which team to scout, return the instant team picker!
                if (!resolvedTeamName) {
                    // If FA Full-Time page didn't expose the active division name in Markdown, check raw HTML <select name="selectedDivision">
                    if (
                        isFaDomain &&
                        resolvedTableUrl &&
                        !/\b(premier|division|north|south|east|west|central)\b/i.test(
                            resolvedLeagueName
                        )
                    ) {
                        try {
                            const rawTableHtml = await fetchJinaHtml(resolvedTableUrl, 4500);
                            if (rawTableHtml) {
                                const htmlMeta = extractTeamAndLeagueTitleFromPage(rawTableHtml);
                                if (
                                    htmlMeta.leagueName &&
                                    htmlMeta.leagueName.length > resolvedLeagueName.length
                                ) {
                                    resolvedLeagueName = htmlMeta.leagueName;
                                }
                            }
                        } catch {}
                    }

                    const stackedTables = splitStandingsByPositionReset(parsedDivisionRows).filter(
                        seg => seg.length >= 4
                    );
                    if (stackedTables.length >= 2) {
                        const stackedBadges = extractTeamBadgeUrlsFromContent(
                            tablePageContent,
                            resolvedTableUrl || inputUrl
                        );
                        const stackedOptions: LeagueDivisionOption[] = stackedTables.map((seg, i) => ({
                            slug: `table-${i + 1}`,
                            label: `Division ${i + 1} (${seg[0].team_name}, ${seg[1]?.team_name || ''}…)`,
                            leagueName: expandFullLeagueAndDivisionName(
                                `${resolvedLeagueName || 'League'} — Division ${i + 1}`
                            ),
                            sourceUrl: `${(resolvedTableUrl || inputUrl).replace(/#.*$/, '')}#division=table-${i + 1}`,
                            teams: buildDivisionTeamRoster(seg, teamLinks, stackedBadges),
                        }));
                        return divisionOptionsResponse(
                            stackedOptions,
                            expandFullLeagueAndDivisionName(resolvedLeagueName || 'League'),
                            inputUrl,
                            wantedDivisionSlug,
                            clubNameHint
                        );
                    }

                    const pageBadges = extractTeamBadgeUrlsFromContent(
                        tablePageContent,
                        resolvedTableUrl || inputUrl
                    );
                    const candidateTeams = buildDivisionTeamRoster(
                        parsedDivisionRows,
                        teamLinks,
                        pageBadges
                    );

                    if (candidateTeams.length > 1) {
                        return NextResponse.json({
                            success: true,
                            mode: 'pick_team',
                            leagueName: expandFullLeagueAndDivisionName(
                                resolvedLeagueName || 'League Division'
                            ),
                            sourceUrl: resolvedTableUrl || inputUrl,
                            teams: candidateTeams,
                        });
                    } else if (candidateTeams.length === 1) {
                        resolvedTeamName = candidateTeams[0].teamName;
                        if (candidateTeams[0].teamUrl) resolvedTeamUrl = candidateTeams[0].teamUrl;
                    }
                }

                if (resolvedTeamName && isFaDomain && !resolvedTeamUrl) {
                    const matchedLink = teamLinks.find(l =>
                        isUniversalClubMatch(l.name, resolvedTeamName)
                    );
                    if (matchedLink) {
                        resolvedTeamUrl = matchedLink.url;
                    }
                }
            } else if (isDirectOrFaCcl && !resolvedTeamName) {
                const cclOptions = await fetchOfficialCclDivisionOptions(inputUrl);
                if (cclOptions.length > 0) {
                    return divisionOptionsResponse(
                        cclOptions,
                        'Cherry Red Records Combined Counties Football League',
                        inputUrl,
                        wantedDivisionSlug,
                        clubNameHint
                    );
                }
            }
            }
        }

        // Parse standings if we already have a division table page
        let standingsRows =
            preParsedMitooStandings.length > 0
                ? preParsedMitooStandings
                : tablePageContent
                  ? parseUniversalStandings(tablePageContent, resolvedTeamName)
                  : [];

        // Multi-division FA Full-Time discovery:
        // If we started on displayTeam.html OR our target club isn't in the default division table
        // (e.g. Combined Counties has Premier North, Premier South & Division One),
        // scan candidate division URLs (including division dropdown links discovered on the first fetched table page)
        // until we find the division standings table that actually contains `resolvedTeamName`.
        const hasTargetInStandings = (rows: typeof standingsRows) =>
            Boolean(
                resolvedTeamName &&
                    rows.some(t => t.is_our_club || isUniversalClubMatch(t.team_name, resolvedTeamName))
            );

        // Never keep standings rows from a sibling division that does not contain our scouted club
        if (resolvedTeamName && standingsRows.length > 0 && !hasTargetInStandings(standingsRows)) {
            standingsRows = [];
        }

        if (isFaDomain && resolvedTeamName && !hasTargetInStandings(standingsRows)) {
            const seedSource = teamPageContent || tablePageContent;
            const queue: FaDivisionCandidate[] = extractFaDivisionTableCandidates(seedSource, inputUrl);
            const triedUrls = new Set<string>(resolvedTableUrl ? [resolvedTableUrl] : []);
            const htmlProbedUrls = new Set<string>();
            let attempts = 0;

            const enqueueCandidates = (items: FaDivisionCandidate[]) => {
                for (const item of items) {
                    if (!triedUrls.has(item.url) && !queue.some(q => q.url === item.url)) {
                        queue.push(item);
                    }
                }
                queue.sort((a, b) => b.score - a.score);
            };

            const expandHtmlDropdownDivisions = async (probeUrl: string) => {
                if (!probeUrl || htmlProbedUrls.has(probeUrl) || htmlProbedUrls.size >= 2) return;
                htmlProbedUrls.add(probeUrl);
                const rawHtml = await fetchJinaHtml(probeUrl, 6000);
                if (!rawHtml) return;
                const htmlDivs = extractFaDivisionCandidatesFromRawHtml(rawHtml, probeUrl);
                enqueueCandidates(htmlDivs);
            };

            // If we started on a league/table page whose Markdown stripped the <select name="selectedDivision"> dropdown,
            // immediately probe its raw HTML so all sibling divisions are added to the queue.
            if (
                !isFaTeamPage &&
                !queue.some(q => /(?:selectedDivision|divisionseason)=\d+/i.test(q.url))
            ) {
                await expandHtmlDropdownDivisions(resolvedTableUrl || inputUrl);
            }

            while (queue.length > 0 && attempts < 8) {
                const cand = queue.shift()!;
                if (triedUrls.has(cand.url)) continue;
                triedUrls.add(cand.url);
                attempts++;

                const candMd = await fetchJinaMarkdown(cand.url, 5500);
                if (!candMd) continue;

                const candRows = parseUniversalStandings(candMd, resolvedTeamName);
                if (hasTargetInStandings(candRows)) {
                    resolvedTableUrl = cand.url;
                    tablePageContent = candMd;
                    standingsRows = candRows;

                    const candMeta = extractTeamAndLeagueTitleFromPage(candMd);
                    if (candMeta.leagueName && !resolvedLeagueName) {
                        resolvedLeagueName = candMeta.leagueName;
                    }
                    if (
                        cand.label &&
                        !/^(current url|team division|table|standings|home|league table home)$/i.test(
                            cand.label
                        ) &&
                        !resolvedLeagueName.toLowerCase().includes(cand.label.toLowerCase())
                    ) {
                        resolvedLeagueName = resolvedLeagueName
                            ? `${resolvedLeagueName} — ${cand.label}`
                            : cand.label;
                    }

                    // If we didn't have a teamPageUrl yet, grab it from the matched division page!
                    if (!resolvedTeamUrl) {
                        const divTeamLinks = extractFaDisplayTeamLinks(candMd);
                        const matchedLink = divTeamLinks.find(l =>
                            isUniversalClubMatch(l.name, resolvedTeamName)
                        );
                        if (matchedLink) {
                            resolvedTeamUrl = matchedLink.url;
                        }
                    }
                    break;
                }

                // Enqueue any division links discovered in Markdown (e.g. from index.html?league=...)
                enqueueCandidates(extractFaDivisionTableCandidates(candMd, cand.url));

                // If Markdown still didn't expose selectedDivision= links (HTML <select> dropdown), probe raw HTML!
                if (!queue.some(q => /(?:selectedDivision|divisionseason)=\d+/i.test(q.url))) {
                    await expandHtmlDropdownDivisions(cand.url);
                    const tableVariant = cand.url.replace(/\/index\.html/i, '/table.html');
                    if (
                        tableVariant !== cand.url &&
                        !queue.some(q => /(?:selectedDivision|divisionseason)=\d+/i.test(q.url))
                    ) {
                        await expandHtmlDropdownDivisions(tableVariant);
                    }
                }
            }
        }

        // Fetch team page now if we started from a league URL and discovered resolvedTeamUrl
        if (resolvedTeamUrl && !teamPageContent) {
            teamPageContent = await fetchJinaMarkdown(resolvedTeamUrl);
        }

        // If FA Full-Time standard table lacked GF/GA columns (e.g. P | W | D | L | GD | PTS), fetch &tab=detail on the matched division!
        if (
            isFaDomain &&
            resolvedTableUrl &&
            standingsRows.length > 0 &&
            standingsRows.some(t => t.played > 0) &&
            standingsRows.every(t => t.goals_for === 0 && t.goals_against === 0)
        ) {
            try {
                const detailUrl = new URL(resolvedTableUrl.replace(/\/index\.html/i, '/table.html'));
                detailUrl.searchParams.set('tab', 'detail');
                const detailMd = await fetchJinaMarkdown(detailUrl.toString(), 5500);
                if (detailMd) {
                    const detailParsed = parseUniversalStandings(detailMd, resolvedTeamName);
                    if (
                        hasTargetInStandings(detailParsed) &&
                        detailParsed.some(t => t.goals_for > 0 || t.goals_against > 0)
                    ) {
                        standingsRows = detailParsed;
                    }
                }
            } catch {}
        }

        // Combined Counties official standings enrichment / fallback (supplies GF/GA omitted on FA Full-Time summary tables,
        // and acts as an instant fallback if FA Full-Time temporarily gates table.html)
        const combinedLeagueHint = `${inputUrl} ${resolvedTableUrl} ${resolvedLeagueName}`;
        let cclFallbackMatches: UniversalClubFixture[] = [];
        let cclUsedAsPrimaryStandings = false;
        if (
            resolvedTeamName &&
            /league=3956158|ccleague\.co\.uk|combined\s+counties/i.test(combinedLeagueHint) &&
            (!hasTargetInStandings(standingsRows) ||
                standingsRows.every(t => t.goals_for === 0 && t.goals_against === 0))
        ) {
            const cclData = await fetchOfficialCclStandingsForClub(resolvedTeamName);
            if (cclData && cclData.rows.length > 0) {
                cclFallbackMatches = cclData.clubMatches;
                if (!hasTargetInStandings(standingsRows)) {
                    standingsRows = cclData.rows;
                    resolvedLeagueName = cclData.leagueName;
                    cclUsedAsPrimaryStandings = true;
                } else {
                    for (const faRow of standingsRows) {
                        const cclRow = cclData.rows.find(cr =>
                            isUniversalClubMatch(cr.team_name, faRow.team_name)
                        );
                        if (!cclRow) continue;
                        if (
                            faRow.played === cclRow.played &&
                            faRow.goal_difference === cclRow.goal_difference
                        ) {
                            faRow.goals_for = cclRow.goals_for;
                            faRow.goals_against = cclRow.goals_against;
                        } else if (
                            Math.abs(faRow.played - cclRow.played) <= 2 &&
                            cclRow.goals_for > 0
                        ) {
                            const deltaGd = faRow.goal_difference - cclRow.goal_difference;
                            faRow.goals_for = cclRow.goals_for + Math.max(0, deltaGd);
                            faRow.goals_against = cclRow.goals_against + Math.max(0, -deltaGd);
                        }
                    }
                    if (!/north|south|division/i.test(resolvedLeagueName)) {
                        resolvedLeagueName = cclData.leagueName;
                    }
                }
            }
        }

        const matchedStandingForName = resolvedTeamName
            ? standingsRows.find(t => t.is_our_club || isUniversalClubMatch(t.team_name, resolvedTeamName))
            : null;
        if (matchedStandingForName) {
            resolvedTeamName = matchedStandingForName.team_name;
        }

        if (!resolvedTeamName) {
            return NextResponse.json(
                {
                    success: false,
                    error: 'Could not detect the team name from that link. Try pasting the FA Full-Time team or league table link.',
                },
                { status: 422 }
            );
        }

        // Extract fixtures & results for the target team
        let rawTeamMatches: UniversalClubFixture[] =
            mitooParsedMatches.length > 0 ? mitooParsedMatches : [];
        let teamResultsTabContent = '';
        if (rawTeamMatches.length === 0 && teamPageContent) {
            rawTeamMatches = extractUniversalClubFixtures(teamPageContent, resolvedTeamName);
        }

        // On FA Full-Time displayTeam.html, the overview tab often truncates to recent games;
        // fetch &tab=results when we have fewer completed games than their league games played!
        const completedRawCount = rawTeamMatches.filter(m => m.result !== 'Pending').length;
        if (
            isFaDomain &&
            resolvedTeamUrl &&
            completedRawCount < (matchedStandingForName?.played || 12) + 2
        ) {
            try {
                const resTabUrl = new URL(resolvedTeamUrl);
                resTabUrl.searchParams.set('tab', 'results');
                teamResultsTabContent = await fetchJinaMarkdown(resTabUrl.toString(), 4500);
                if (teamResultsTabContent) {
                    const fullResMatches = extractUniversalClubFixtures(
                        teamResultsTabContent,
                        resolvedTeamName
                    );
                    if (fullResMatches.length > 0) {
                        const byKey = new Map<string, UniversalClubFixture>();
                        for (const item of [...rawTeamMatches, ...fullResMatches]) {
                            const k = `${item.date}__${normalizeUniversalClubKey(item.opponent) || item.opponent.toLowerCase()}`;
                            const prev = byKey.get(k);
                            if (!prev || (!prev.scoreline && item.scoreline)) {
                                byKey.set(k, item);
                            }
                        }
                        rawTeamMatches = Array.from(byKey.values());
                    }
                }
            } catch {}
        }

        // Supplement from division results or Combined Counties official club results if needed
        if (rawTeamMatches.filter(m => m.result !== 'Pending').length === 0) {
            if (cclFallbackMatches.length > 0) {
                rawTeamMatches = cclFallbackMatches;
            } else if (tablePageContent) {
                const fromTable = extractUniversalClubFixtures(tablePageContent, resolvedTeamName);
                if (fromTable.length > 0) rawTeamMatches = fromTable;

                if (standingsRows.length > 0) {
                    const teamNames = standingsRows.map(t => t.team_name);
                    enrichStandingsFromResultsText(tablePageContent, standingsRows);
                    const divResults = sortUniversalResultsChronologically(
                        extractUniversalDivisionResults(tablePageContent, teamNames)
                    );
                    for (const dr of divResults) {
                        const isHome = isUniversalClubMatch(dr.homeTeam, resolvedTeamName);
                        const isAway = isUniversalClubMatch(dr.awayTeam, resolvedTeamName);
                        if (!isHome && !isAway) continue;
                        const gf = isHome ? dr.hs : dr.as;
                        const ga = isHome ? dr.as : dr.hs;
                        const res: 'Win' | 'Draw' | 'Loss' = gf > ga ? 'Win' : gf < ga ? 'Loss' : 'Draw';
                        rawTeamMatches.push({
                            date: dr.dateIso || '2026-09-01',
                            time: '15:00',
                            opponent: isHome ? dr.awayTeam : dr.homeTeam,
                            is_home: isHome,
                            competition: 'League',
                            notes: `[Location: ${isHome ? 'Home' : 'Away'}][Surface: 4G]`,
                            result: res,
                            scoreline: `${dr.hs}-${dr.as}`,
                        });
                    }
                }
            }
        }

        // Parse player stats (from Mitoo bottom tables, teamPageContent, or FA Full-Time &tab=players)
        let playerStats =
            mitooParsedPlayers.length > 0
                ? mitooParsedPlayers
                : parsePlayerStatsFromContent(teamPageContent);
        if (playerStats.length === 0 && isFaDomain && resolvedTeamUrl) {
            try {
                const playersTabUrl = new URL(resolvedTeamUrl);
                playersTabUrl.searchParams.set('tab', 'players');
                const playersContent = await fetchJinaMarkdown(playersTabUrl.toString());
                if (playersContent) {
                    playerStats = parsePlayerStatsFromContent(playersContent);
                }
            } catch {}
        }

        // Build completed match list chronologically
        const completedMatches: ScoutedRecentMatch[] = rawTeamMatches
            .filter(m => m.result !== 'Pending' && m.scoreline && /\d+\s*-\s*\d+/.test(m.scoreline))
            .sort((a, b) => String(a.date).localeCompare(String(b.date)))
            .map(m => {
                const parts = (m.scoreline || '0-0').split('-').map(n => parseInt(n.trim(), 10) || 0);
                const homeGoals = parts[0] ?? 0;
                const awayGoals = parts[1] ?? 0;
                const gf = m.is_home ? homeGoals : awayGoals;
                const ga = m.is_home ? awayGoals : homeGoals;
                const explicitOutcome: 'W' | 'D' | 'L' | null =
                    m.result === 'Win' ? 'W' : m.result === 'Loss' ? 'L' : m.result === 'Draw' ? 'D' : null;
                const outcome: 'W' | 'D' | 'L' =
                    explicitOutcome || (gf > ga ? 'W' : gf < ga ? 'L' : 'D');
                const isPenDecision = gf === ga && outcome !== 'D';
                const compLabelMatch = (m.notes || '').match(/\[CompLabel:\s*([^\]]+)\]/);
                return {
                    date: m.date,
                    opponent: m.opponent,
                    isHome: m.is_home,
                    goalsFor: gf,
                    goalsAgainst: ga,
                    outcome,
                    scoreLabel: isPenDecision ? `${gf}-${ga} (pens)` : `${gf}-${ga}`,
                    competition: m.competition || 'League',
                    ...(compLabelMatch ? { competitionLabel: compLabelMatch[1].trim() } : {}),
                };
            });

        // Separate strict League matches from Cup/Friendly ties so Cup results NEVER corrupt League points, GF/GA, or Home/Away PPG
        const isStrictLeagueMatch = (m: ScoutedRecentMatch): boolean => {
            if (/^(?:cup|friendly)$/i.test(m.competition || '')) return false;
            if (standingsRows.length >= 4) {
                return standingsRows.some(r => isUniversalClubMatch(r.team_name, m.opponent));
            }
            return true;
        };

        const leagueOnlyMatches = completedMatches.filter(isStrictLeagueMatch);
        const cupOnlyMatches = completedMatches.filter(
            m => !isStrictLeagueMatch(m) && !/^friendly$/i.test(m.competition || '')
        );
        const leagueSample = leagueOnlyMatches.length >= 3 ? leagueOnlyMatches : completedMatches;

        let cupSummary: CupCompetitionSummary | null = null;
        if (cupOnlyMatches.length > 0) {
            const cupComps = Array.from(
                new Set(
                    cupOnlyMatches
                        .map(m =>
                            (m.competitionLabel || '')
                                .replace(
                                    /\s*[-–]?\s*(?:Quarter[\s\-]*Finals?|Semi[\s\-]*Finals?|Final|Round\s+\d+|First\s+Round|Second\s+Round|Third\s+Round|Fourth\s+Round|Preliminary.*)$/i,
                                    ''
                                )
                                .trim()
                        )
                        .filter(Boolean)
                )
            );
            cupSummary = {
                played: cupOnlyMatches.length,
                won: cupOnlyMatches.filter(m => m.outcome === 'W').length,
                drawn: cupOnlyMatches.filter(m => m.outcome === 'D').length,
                lost: cupOnlyMatches.filter(m => m.outcome === 'L').length,
                goalsFor: cupOnlyMatches.reduce((s, m) => s + m.goalsFor, 0),
                goalsAgainst: cupOnlyMatches.reduce((s, m) => s + m.goalsAgainst, 0),
                competitions: cupComps,
                recentMatches: [...cupOnlyMatches].reverse(),
            };
        }

        const todayIso = new Date().toISOString().slice(0, 10);
        const upcomingFixtures = rawTeamMatches
            .filter(m => m.result === 'Pending' && m.date >= todayIso)
            .sort((a, b) => String(a.date).localeCompare(String(b.date)));

        const nextFixture = upcomingFixtures[0]
            ? {
                  date: upcomingFixtures[0].date,
                  opponent: upcomingFixtures[0].opponent,
                  isHome: upcomingFixtures[0].is_home,
                  time: upcomingFixtures[0].time,
              }
            : null;

        let homeRecord = buildSplitRecord(leagueSample.filter(m => m.isHome));
        let awayRecord = buildSplitRecord(leagueSample.filter(m => !m.isHome));
        if (mitooTableSplits.length > 0 && resolvedTeamName) {
            const matchedMitooSplit =
                mitooTableSplits.find(
                    s =>
                        normalizeUniversalClubKey(s.teamName) ===
                        normalizeUniversalClubKey(resolvedTeamName)
                ) ||
                mitooTableSplits.find(s => isUniversalClubMatch(s.teamName, resolvedTeamName));
            if (matchedMitooSplit) {
                if (homeRecord.played === 0) {
                    homeRecord = matchedMitooSplit.home;
                } else if (homeRecord.played === matchedMitooSplit.home.played) {
                    homeRecord = {
                        ...matchedMitooSplit.home,
                        cleanSheets: homeRecord.cleanSheets,
                    };
                }
                if (awayRecord.played === 0) {
                    awayRecord = matchedMitooSplit.away;
                } else if (awayRecord.played === matchedMitooSplit.away.played) {
                    awayRecord = {
                        ...matchedMitooSplit.away,
                        cleanSheets: awayRecord.cleanSheets,
                    };
                }
            }
        }

        if (
            standingsRows.length >= 4 &&
            tablePageContent &&
            standingsRows.every(t => t.goals_for === 0 && t.goals_against === 0)
        ) {
            enrichStandingsFromResultsText(tablePageContent, standingsRows);
        }

        const standingRow = standingsRows.find(
            t => t.is_our_club || isUniversalClubMatch(t.team_name, resolvedTeamName)
        );

        // If Combined Counties official web table lags by 1-2 midweek fixtures behind live FA Full-Time displayTeam.html results,
        // apply those newer completed league games onto standingRow & their opponent row and re-sort standings!
        if (
            cclUsedAsPrimaryStandings &&
            standingRow &&
            teamPageContent &&
            leagueOnlyMatches.length > standingRow.played &&
            leagueOnlyMatches.length - standingRow.played <= 3
        ) {
            const baseSlice = leagueOnlyMatches.slice(0, standingRow.played);
            const baseW = baseSlice.filter(m => m.outcome === 'W').length;
            const baseD = baseSlice.filter(m => m.outcome === 'D').length;
            const baseL = baseSlice.filter(m => m.outcome === 'L').length;
            if (
                baseW === standingRow.won &&
                baseD === standingRow.drawn &&
                baseL === standingRow.lost
            ) {
                for (const newer of leagueOnlyMatches.slice(standingRow.played)) {
                    standingRow.played += 1;
                    standingRow.goals_for += newer.goalsFor;
                    standingRow.goals_against += newer.goalsAgainst;
                    standingRow.goal_difference += newer.goalsFor - newer.goalsAgainst;
                    if (newer.outcome === 'W') {
                        standingRow.won += 1;
                        standingRow.points += 3;
                    } else if (newer.outcome === 'D') {
                        standingRow.drawn += 1;
                        standingRow.points += 1;
                    } else {
                        standingRow.lost += 1;
                    }

                    const oppRow = standingsRows.find(
                        r => r !== standingRow && isUniversalClubMatch(r.team_name, newer.opponent)
                    );
                    if (oppRow) {
                        oppRow.played += 1;
                        oppRow.goals_for += newer.goalsAgainst;
                        oppRow.goals_against += newer.goalsFor;
                        oppRow.goal_difference += newer.goalsAgainst - newer.goalsFor;
                        if (newer.outcome === 'L') {
                            oppRow.won += 1;
                            oppRow.points += 3;
                        } else if (newer.outcome === 'D') {
                            oppRow.drawn += 1;
                            oppRow.points += 1;
                        } else {
                            oppRow.lost += 1;
                        }
                    }
                }
                standingsRows.sort(
                    (a, b) =>
                        b.points - a.points ||
                        b.goal_difference - a.goal_difference ||
                        b.goals_for - a.goals_for
                );
                standingsRows.forEach((r, idx) => {
                    r.position = idx + 1;
                });
            }
        }

        if (standingRow && leagueSample.length === standingRow.played && standingRow.played > 0) {
            const sampleGf = leagueSample.reduce((s, m) => s + m.goalsFor, 0);
            const sampleGa = leagueSample.reduce((s, m) => s + m.goalsAgainst, 0);
            if (sampleGf - sampleGa === standingRow.goal_difference) {
                standingRow.goals_for = sampleGf;
                standingRow.goals_against = sampleGa;
            }
        }
        const position = standingRow
            ? standingRow.position || standingsRows.indexOf(standingRow) + 1
            : null;
        const totalTeams = standingsRows.length > 0 ? standingsRows.length : null;

        // #2 — Division PPG Rank, Attack Rank & Defence Rank
        let ppgRank: number | null = null;
        let attackRank: number | null = null;
        let defenceRank: number | null = null;
        const activeStandings = standingsRows.filter(t => t.played > 0);
        if (standingRow && standingRow.played > 0 && activeStandings.length >= 2) {
            const ppgRanksMap = buildPpgRankLookup(standingsRows);
            const normStandingKey =
                normalizeUniversalClubKey(standingRow.team_name) ||
                standingRow.team_name.toLowerCase();
            ppgRank = ppgRanksMap.get(normStandingKey) ?? null;
        }
        const rankableStandings = activeStandings.filter(t => t.goals_for > 0 || t.goals_against > 0);
        if (
            standingRow &&
            (standingRow.goals_for > 0 || standingRow.goals_against > 0) &&
            activeStandings.length >= 4 &&
            rankableStandings.length >= Math.ceil(activeStandings.length * 0.85)
        ) {
            const byAttack = [...rankableStandings].sort(
                (a, b) =>
                    b.goals_for - a.goals_for ||
                    b.goals_for / Math.max(1, b.played) - a.goals_for / Math.max(1, a.played)
            );
            const attIdx = byAttack.findIndex(
                t => t === standingRow || isUniversalClubMatch(t.team_name, resolvedTeamName)
            );
            if (attIdx >= 0) attackRank = attIdx + 1;

            const byDefence = [...rankableStandings].sort(
                (a, b) =>
                    a.goals_against - b.goals_against ||
                    a.goals_against / Math.max(1, a.played) - b.goals_against / Math.max(1, b.played)
            );
            const defIdx = byDefence.findIndex(
                t => t === standingRow || isUniversalClubMatch(t.team_name, resolvedTeamName)
            );
            if (defIdx >= 0) defenceRank = defIdx + 1;
        }

        // #1 — Record vs Top-Half vs Bottom-Half Teams (strictly League fixtures)
        let vsTopHalf: SplitRecord | null = null;
        let vsBottomHalf: SplitRecord | null = null;
        if (standingsRows.length >= 4 && leagueSample.length > 0) {
            const halfCutoff = Math.ceil(standingsRows.length / 2);
            const topHalfMatches: ScoutedRecentMatch[] = [];
            const bottomHalfMatches: ScoutedRecentMatch[] = [];
            for (const m of leagueSample) {
                const oppIdx = standingsRows.findIndex(r =>
                    isUniversalClubMatch(r.team_name, m.opponent)
                );
                if (oppIdx < 0) continue;
                const oppPos = standingsRows[oppIdx].position || oppIdx + 1;
                if (oppPos <= halfCutoff) {
                    topHalfMatches.push(m);
                } else {
                    bottomHalfMatches.push(m);
                }
            }
            if (topHalfMatches.length > 0 || bottomHalfMatches.length > 0) {
                vsTopHalf = buildSplitRecord(topHalfMatches);
                vsBottomHalf = buildSplitRecord(bottomHalfMatches);
            }
        }

        // #8 — Midweek / Rest-Days Fatigue Alert
        // Only surface an alert when there is genuine short rest (<= 2 days since last game),
        // a recent midweek fixture (Mon-Thu within <= 5 days), or a 14+ day match layoff — never flag a standard Saturday game 3-6 days ago.
        let restAlert: RestDaysAlert | null = null;
        const hasSyntheticDates = rawTeamMatches.some(m =>
            /\[SyntheticDate\]/.test(m.notes || '')
        );
        if (completedMatches.length > 0 && !hasSyntheticDates) {
            const latestMatch = completedMatches[completedMatches.length - 1];
            const lastMs = Date.parse(`${latestMatch.date}T12:00:00Z`);
            const todayMs = Date.parse(`${todayIso}T12:00:00Z`);
            if (!Number.isNaN(lastMs) && !Number.isNaN(todayMs) && todayMs >= lastMs) {
                const daysSince = Math.round((todayMs - lastMs) / 86400000);
                if (daysSince <= 90) {
                    const dow = new Date(lastMs).getUTCDay(); // 0=Sun..6=Sat
                    const wasMidweek = dow >= 1 && dow <= 4;
                    const isShortTurnaround = daysSince <= 2 || (wasMidweek && daysSince <= 5);
                    let label = '';
                    if (daysSince === 0) {
                        label = `Played today vs ${latestMatch.opponent}`;
                    } else if (daysSince === 1) {
                        label = `Played yesterday${wasMidweek ? ' (Midweek)' : ''} vs ${latestMatch.opponent}`;
                    } else if (daysSince === 2) {
                        label = `Short rest: played 2 days ago${wasMidweek ? ' (Midweek)' : ''} vs ${latestMatch.opponent}`;
                    } else if (wasMidweek && daysSince <= 5) {
                        label = `Midweek game ${daysSince} days ago vs ${latestMatch.opponent}`;
                    } else if (daysSince >= 14) {
                        label = `${daysSince} days without a match (last vs ${latestMatch.opponent})`;
                    }

                    if (label) {
                        restAlert = {
                            daysSinceLastMatch: daysSince,
                            wasMidweek,
                            lastOpponent: latestMatch.opponent,
                            lastDate: latestMatch.date,
                            isShortTurnaround,
                            label,
                        };
                    }
                }
            }
        }

        // Never return a bogus 0-played / 0-points empty report if the upstream site failed to return standings and results
        if (!standingRow && standingsRows.length === 0 && completedMatches.length === 0) {
            return NextResponse.json(
                {
                    success: false,
                    error: `Could not load live standings or match results for ${resolvedTeamName} right now. Please try again in a moment.`,
                },
                { status: 502 }
            );
        }

        const played = standingRow?.played ?? leagueSample.length;
        const won = standingRow?.won ?? leagueSample.filter(m => m.outcome === 'W').length;
        const drawn = standingRow?.drawn ?? leagueSample.filter(m => m.outcome === 'D').length;
        const lost = standingRow?.lost ?? leagueSample.filter(m => m.outcome === 'L').length;

        const hasTableGoals = Boolean(
            standingRow && (standingRow.goals_for > 0 || standingRow.goals_against > 0)
        );
        const calcGfFromMatches = leagueSample.reduce((acc, m) => acc + m.goalsFor, 0);
        const calcGaFromMatches = leagueSample.reduce((acc, m) => acc + m.goalsAgainst, 0);

        const goalsFor = hasTableGoals ? standingRow!.goals_for : calcGfFromMatches;
        const goalsAgainst = hasTableGoals ? standingRow!.goals_against : calcGaFromMatches;
        const goalSampleGames = hasTableGoals ? played : leagueSample.length || played;

        const goalDifference =
            standingRow && typeof standingRow.goal_difference === 'number'
                ? standingRow.goal_difference
                : goalsFor - goalsAgainst;
        const points = standingRow?.points ?? won * 3 + drawn;
        const ppg = played > 0 ? Math.round((points / played) * 100) / 100 : 0;

        const goalsPerGame =
            goalSampleGames > 0 ? Math.round((goalsFor / goalSampleGames) * 100) / 100 : 0;
        const concededPerGame =
            goalSampleGames > 0 ? Math.round((goalsAgainst / goalSampleGames) * 100) / 100 : 0;

        const matchSampleCount = leagueSample.length;
        const cleanSheets = leagueSample.filter(m => m.goalsAgainst === 0).length;
        const cleanSheetPct = matchSampleCount > 0 ? Math.round((cleanSheets / matchSampleCount) * 100) : 0;
        const failedToScore = leagueSample.filter(m => m.goalsFor === 0).length;
        const failedToScorePct = matchSampleCount > 0 ? Math.round((failedToScore / matchSampleCount) * 100) : 0;
        const bttsCount = leagueSample.filter(m => m.goalsFor > 0 && m.goalsAgainst > 0).length;
        const bttsPct = matchSampleCount > 0 ? Math.round((bttsCount / matchSampleCount) * 100) : 0;
        const over25Count = leagueSample.filter(m => m.goalsFor + m.goalsAgainst >= 3).length;
        const over25Pct = matchSampleCount > 0 ? Math.round((over25Count / matchSampleCount) * 100) : 0;

        const fullSeasonForm: ('W' | 'D' | 'L')[] =
            leagueSample.length > 0
                ? leagueSample.map(m => m.outcome)
                : standingRow?.form || [];

        const last5: ('W' | 'D' | 'L')[] = fullSeasonForm.slice(-5);

        // Compute streak across the FULL chronological season so unbeaten/winning runs are never capped at 5 games!
        const streakLabel = computeStreakLabel(fullSeasonForm);

        // FA Safeguarding & ICO Children's Code: for U7-U18 / Youth divisions or teams, return team-level stats only (never expose named individual U18 players)
        const isYouthSafeguarded =
            isYouthU18CompetitionOrSquad(resolvedLeagueName) ||
            isYouthU18CompetitionOrSquad(resolvedTeamName);
        if (isYouthSafeguarded) {
            playerStats = [];
        }

        // Total team goals across All Competitions (so All-Comps player goals aren't divided by League-only team goals)
        const allCompsTeamGoals = Math.max(
            goalsFor,
            completedMatches.reduce((sum, m) => sum + m.goalsFor, 0),
            playerStats.reduce((sum, p) => sum + p.goals, 0)
        );

        // Sort top goalscorers (strictly players with >= 1 goal) & most booked player
        const dangerPlayers = [...playerStats]
            .filter(p => p.goals > 0)
            .sort((a, b) => b.goals - a.goals || b.goalsPerGame - a.goalsPerGame || b.appearances - a.appearances)
            .slice(0, 3)
            .map((p, idx) => {
                const sharePct =
                    allCompsTeamGoals > 0 && p.goals > 0
                        ? Math.round((p.goals / allCompsTeamGoals) * 100)
                        : 0;
                const cardNote =
                    p.yellowCards > 0 || p.redCards > 0
                        ? `${p.yellowCards > 0 ? `${p.yellowCards}Y` : ''}${p.yellowCards > 0 && p.redCards > 0 ? ' ' : ''}${p.redCards > 0 ? `${p.redCards}R` : ''}`
                        : '';
                const parts: string[] = [];
                if (p.goals > 0) {
                    if (p.appearances > 0 && p.goalsPerGame > 0) {
                        parts.push(`${p.goalsPerGame.toFixed(2)} goals/game`);
                    }
                    if (sharePct > 0 && sharePct <= 100) {
                        parts.push(`${sharePct}% of team goals`);
                    }
                } else if (p.appearances > 0) {
                    parts.push(`${p.appearances} appearance${p.appearances === 1 ? '' : 's'}`);
                }
                if (cardNote) {
                    parts.push(cardNote);
                }
                return {
                    ...p,
                    roleTag: idx === 0 && p.goals > 0 ? 'Top Scorer' : p.goals > 0 ? 'Goalscorer' : 'Regular',
                    tacticalNote: parts.join(' • '),
                };
            });

        const cardLeaders = [...playerStats]
            .filter(p => p.redCards > 0 || p.yellowCards >= 2)
            .sort((a, b) => b.redCards * 3 + b.yellowCards - (a.redCards * 3 + a.yellowCards));
        const disciplineTarget = cardLeaders[0] || null;

        // #15, #16, #18 — Squad Rotation, Ever-Present Spine & Team Discipline Totals
        let squadIntel: SquadIntelSummary | null = null;
        if (playerStats.length > 0 && playerStats.some(p => p.appearances > 0)) {
            const totalPlayersUsed = playerStats.length;
            const rotationLabel =
                totalPlayersUsed >= 28
                    ? 'High weekly rotation'
                    : totalPlayersUsed <= 19 && played >= 6
                      ? 'Tight, settled squad'
                      : 'Standard squad size';
            // Only show Ever-Present Spine once a team is at least 3 league games into the season
            const everPresents: EverPresentPlayer[] =
                played >= 3
                    ? [...playerStats]
                          .filter(p => p.appearances >= 2)
                          .sort((a, b) => b.appearances - a.appearances || b.goals - a.goals)
                          .slice(0, 3)
                          .map(p => ({ name: p.name, appearances: p.appearances }))
                    : [];
            const totalYellows = playerStats.reduce((sum, p) => sum + p.yellowCards, 0);
            const totalReds = playerStats.reduce((sum, p) => sum + p.redCards, 0);
            const maxPlayerApps = playerStats.reduce((max, p) => Math.max(max, p.appearances), 0);
            const allCompsGames = Math.max(played, completedMatches.length, maxPlayerApps);
            const cardsPerGame =
                allCompsGames > 0
                    ? Math.round(((totalYellows + totalReds) / allCompsGames) * 100) / 100
                    : 0;
            const hasCardData = !isMitooDomain || totalYellows + totalReds > 0;

            squadIntel = {
                totalPlayersUsed,
                rotationLabel,
                everPresents,
                totalYellows,
                totalReds,
                cardsPerGame,
                hasCardData,
            };
        }

        // #20 — Recent Top-Scorer Absence Check (checks latest 1-2 FA Full-Time match sheets)
        let topScorerAvailability: TopScorerAvailability | null = null;
        if (
            isFaDomain &&
            dangerPlayers[0] &&
            dangerPlayers[0].goals >= 2 &&
            playerStats.length >= 7 &&
            completedMatches.length > 0
        ) {
            try {
                const recentDesc = [...completedMatches].reverse();
                let fixtureLinks = extractFaFixtureUrlsForRecentMatches(teamPageContent, recentDesc);
                if (fixtureLinks.length === 0 && teamResultsTabContent) {
                    fixtureLinks = extractFaFixtureUrlsForRecentMatches(teamResultsTabContent, recentDesc);
                }
                if (fixtureLinks.length === 0 && resolvedTeamUrl && !teamResultsTabContent) {
                    const resultsTabUrl = new URL(resolvedTeamUrl);
                    resultsTabUrl.searchParams.set('tab', 'results');
                    const resultsMd = await fetchJinaMarkdown(resultsTabUrl.toString(), 3500);
                    if (resultsMd) {
                        fixtureLinks = extractFaFixtureUrlsForRecentMatches(resultsMd, recentDesc);
                    }
                }
                if (fixtureLinks.length > 0) {
                    topScorerAvailability = await checkTopScorerAvailability(
                        dangerPlayers[0],
                        playerStats,
                        fixtureLinks
                    );
                }
            } catch {}
        }

        // Season Rating (1-96) & Tier
        const rawScore = Math.round(
            42 +
                ppg * 16 +
                Math.min(12, goalsPerGame * 3.5) -
                Math.min(12, concededPerGame * 3) +
                (position && totalTeams ? ((totalTeams - position) / Math.max(1, totalTeams - 1)) * 12 : 4)
        );
        const threatScore = Math.max(35, Math.min(96, rawScore));

        const threatTier: ScoutOppositionReportData['threatTier'] = (() => {
            if (!position || !totalTeams || totalTeams < 4) {
                return 'LEAGUE RECORD';
            }
            if (position === 1) {
                return 'TOP OF THE TABLE';
            }
            if (totalTeams >= 8 && position <= 3) {
                return 'TOP 3';
            }
            if (position <= Math.ceil(totalTeams * 0.35)) {
                return 'TOP HALF';
            }
            if (position <= Math.ceil(totalTeams * 0.65)) {
                return 'MID-TABLE';
            }
            return 'BOTTOM HALF';
        })();

        // Early-season sample guard: never extrapolate strengths or drop-points weaknesses from fewer than 5 league games
        const isEarlySeasonSample = played < 5;

        // Build clean, 100% factual strengths & genuine where-they-drop-points bullets (never pad fake weaknesses!)
        const strengths: string[] = [];
        const weaknesses: string[] = [];

        if (!isEarlySeasonSample) {
            // --- KEY STRENGTHS (Strict genuine strength thresholds — NEVER invent or pad fake strengths for struggling teams!) ---
            const isTopThirdAttack = Boolean(
                attackRank && totalTeams && attackRank <= Math.ceil(totalTeams * 0.3)
            );
            if (
                played >= 5 &&
                (goalsPerGame >= 1.85 || (isTopThirdAttack && goalsPerGame >= 1.55))
            ) {
                strengths.push(
                    `Average ${goalsPerGame.toFixed(2)} goals scored per game (${goalsFor} goals in ${played} league matches).`
                );
            }
            if (concededPerGame <= 1.15 && played >= 5) {
                strengths.push(
                    `Tight defence conceding ${concededPerGame.toFixed(2)} goals per game (${cleanSheets} clean sheet${cleanSheets === 1 ? '' : 's'} in ${matchSampleCount || played} league games).`
                );
            }

            if (dangerPlayers.length >= 2 && dangerPlayers[0].goals >= 5 && dangerPlayers[1].goals >= 4) {
                const topTwoGoals = dangerPlayers[0].goals + dangerPlayers[1].goals;
                const sharePct =
                    allCompsTeamGoals > 0 ? Math.round((topTwoGoals / allCompsTeamGoals) * 100) : 0;
                strengths.push(
                    `Top two scorers (${dangerPlayers[0].name} ${dangerPlayers[0].goals}G, ${dangerPlayers[1].name} ${dangerPlayers[1].goals}G) account for ${topTwoGoals} goals${sharePct > 0 && sharePct <= 100 ? ` (${sharePct}% of all-comps total)` : ''}.`
                );
            } else if (dangerPlayers[0] && dangerPlayers[0].goals >= 5) {
                const top = dangerPlayers[0];
                const sharePct =
                    allCompsTeamGoals > 0 ? Math.round((top.goals / allCompsTeamGoals) * 100) : 0;
                strengths.push(
                    `Leading scorer ${top.name} has ${top.goals} goals${top.appearances > 0 ? ` in ${top.appearances} appearances` : ''}${sharePct >= 20 && sharePct <= 100 ? ` (${sharePct}% of team goals)` : ''}.`
                );
            } else if (
                matchSampleCount >= 5 &&
                failedToScorePct <= 15 &&
                (ppg >= 1.4 || goalsPerGame >= 1.75) &&
                strengths.length < 3
            ) {
                strengths.push(
                    `Scored in ${matchSampleCount - failedToScore} of ${matchSampleCount} league games (${100 - failedToScorePct}%).`
                );
            }

            if (strengths.length < 3) {
                if (homeRecord.played >= 3 && homeRecord.ppg >= awayRecord.ppg && homeRecord.ppg >= 1.8) {
                    strengths.push(
                        `Home record: ${homeRecord.won}W-${homeRecord.drawn}D-${homeRecord.lost}L (${homeRecord.ppg.toFixed(2)} PPG, ${homeRecord.goalsPerGame.toFixed(2)} goals/game).`
                    );
                } else if (awayRecord.played >= 3 && awayRecord.ppg > homeRecord.ppg && awayRecord.ppg >= 1.8) {
                    strengths.push(
                        `Away record: ${awayRecord.won}W-${awayRecord.drawn}D-${awayRecord.lost}L (${awayRecord.ppg.toFixed(2)} PPG on the road).`
                    );
                } else if (vsTopHalf && vsTopHalf.played >= 3 && vsTopHalf.ppg >= 1.9) {
                    strengths.push(
                        `Strong vs top-half sides: ${vsTopHalf.won}W-${vsTopHalf.drawn}D-${vsTopHalf.lost}L (${vsTopHalf.ppg.toFixed(2)} PPG).`
                    );
                }
            }

            // --- WHERE THEY DROP POINTS (Strict vulnerability thresholds — NEVER invent or pad fake weaknesses!) ---
            // 1. Meaningful Home vs Away drop-off (>= 0.50 PPG drop AND weaker venue <= 1.85 PPG)
            if (
                homeRecord.played >= 3 &&
                awayRecord.played >= 3 &&
                homeRecord.ppg - awayRecord.ppg >= 0.5 &&
                awayRecord.ppg <= 1.85
            ) {
                weaknesses.push(
                    `Drop from ${homeRecord.ppg.toFixed(2)} PPG at home to ${awayRecord.ppg.toFixed(2)} PPG away (${awayRecord.won}W-${awayRecord.drawn}D-${awayRecord.lost}L on the road).`
                );
            } else if (
                homeRecord.played >= 3 &&
                awayRecord.played >= 3 &&
                awayRecord.ppg - homeRecord.ppg >= 0.5 &&
                homeRecord.ppg <= 1.85
            ) {
                weaknesses.push(
                    `Lower return at home (${homeRecord.ppg.toFixed(2)} PPG, ${homeRecord.won}W-${homeRecord.drawn}D-${homeRecord.lost}L) compared to ${awayRecord.ppg.toFixed(2)} PPG away.`
                );
            }

            // 2. Struggle against Top-Half opposition
            if (vsTopHalf && vsTopHalf.played >= 3 && vsTopHalf.ppg <= 1.25) {
                weaknesses.push(
                    `Only ${vsTopHalf.ppg.toFixed(2)} PPG against top-half sides (${vsTopHalf.won}W-${vsTopHalf.drawn}D-${vsTopHalf.lost}L).`
                );
            }

            // 3. Genuine Defensive Vulnerability (only when conceding >= 1.65/game, away leak >= 1.75/game, or <= 20% CS with >= 1.35 GA/g)
            if (concededPerGame >= 1.65 && played >= 5) {
                weaknesses.push(
                    `Concede ${concededPerGame.toFixed(2)} goals per league game (${goalsAgainst} conceded in ${played} matches).`
                );
            } else if (
                awayRecord.played >= 3 &&
                awayRecord.concededPerGame >= 1.75 &&
                awayRecord.concededPerGame >= homeRecord.concededPerGame + 0.45
            ) {
                weaknesses.push(
                    `Concede ${awayRecord.concededPerGame.toFixed(2)} goals per away game (${awayRecord.goalsAgainst} conceded in ${awayRecord.played} away trips).`
                );
            } else if (matchSampleCount >= 5 && cleanSheetPct <= 20 && concededPerGame >= 1.35) {
                weaknesses.push(
                    `Only ${cleanSheets} clean sheet${cleanSheets === 1 ? '' : 's'} in ${matchSampleCount} league games (${concededPerGame.toFixed(2)} conceded/game).`
                );
            }

            // 4. Genuine Attacking Drought / Firing Blanks
            if (matchSampleCount >= 5 && failedToScore >= 3 && failedToScorePct >= 28) {
                weaknesses.push(
                    `Failed to score in ${failedToScore} of ${matchSampleCount} league games (${failedToScorePct}%).`
                );
            } else if (played >= 5 && goalsPerGame <= 1.15) {
                weaknesses.push(
                    `Low scoring output: ${goalsPerGame.toFixed(2)} goals per league game (${goalsFor} in ${played} matches).`
                );
            }

            // 5. Heavy single-player goal dependency (>= 42% of all team goals from one scorer)
            if (
                weaknesses.length < 3 &&
                dangerPlayers[0] &&
                allCompsTeamGoals >= 12 &&
                dangerPlayers[0].goals / allCompsTeamGoals >= 0.42
            ) {
                const pct = Math.round((dangerPlayers[0].goals / allCompsTeamGoals) * 100);
                weaknesses.push(
                    `Heavy reliance on ${dangerPlayers[0].name} (${dangerPlayers[0].goals}G — ${pct}% of all team goals).`
                );
            }

            // 6. Recent Form Dip (<= 1.0 PPG over last 5 league games)
            if (weaknesses.length < 3 && last5.length >= 5) {
                const l5W = last5.filter(r => r === 'W').length;
                const l5D = last5.filter(r => r === 'D').length;
                const l5L = last5.filter(r => r === 'L').length;
                const l5Ppg = (l5W * 3 + l5D) / last5.length;
                if (l5Ppg <= 1.0 && l5L >= 2) {
                    weaknesses.push(
                        `Recent form dip: ${l5W}W-${l5D}D-${l5L}L across their last ${last5.length} league games.`
                    );
                }
            }

            // 7. Genuine Card Flashpoint (red card or 5+ yellows — never flag 2 yellows)
            if (
                weaknesses.length < 3 &&
                disciplineTarget &&
                (disciplineTarget.redCards >= 1 || disciplineTarget.yellowCards >= 5)
            ) {
                weaknesses.push(
                    `Discipline risk: ${disciplineTarget.name} (${disciplineTarget.yellowCards}Y${disciplineTarget.redCards > 0 ? `, ${disciplineTarget.redCards}R` : ''}).`
                );
            }
        }

        // Clean, Plain-English Season Summary
        let headlineVerdict = '';
        if (
            homeRecord.played >= 3 &&
            awayRecord.played >= 3 &&
            homeRecord.ppg >= awayRecord.ppg + 0.55 &&
            awayRecord.ppg <= 1.9
        ) {
            headlineVerdict = `Stronger at home (${homeRecord.ppg.toFixed(2)} PPG) than away (${awayRecord.ppg.toFixed(2)} PPG), conceding ${awayRecord.concededPerGame.toFixed(2)} goals per away game.`;
        } else if (
            homeRecord.played >= 3 &&
            awayRecord.played >= 3 &&
            awayRecord.ppg >= homeRecord.ppg + 0.55 &&
            homeRecord.ppg <= 1.9
        ) {
            headlineVerdict = `Stronger away (${awayRecord.ppg.toFixed(2)} PPG) than at home (${homeRecord.ppg.toFixed(2)} PPG), averaging ${goalsPerGame.toFixed(2)} goals scored per game.`;
        } else if (goalsPerGame >= 2.1 && concededPerGame >= 1.8) {
            headlineVerdict = `High-scoring games at both ends: averaging ${goalsPerGame.toFixed(2)} scored and ${concededPerGame.toFixed(2)} conceded across ${played} league matches.`;
        } else {
            headlineVerdict = `${position ? `Currently #${position}${totalTeams ? ` of ${totalTeams}` : ''}` : 'League record'} on ${points} points (${ppg.toFixed(2)} PPG), averaging ${goalsPerGame.toFixed(2)} scored and ${concededPerGame.toFixed(2)} conceded per game.`;
        }

        const combinedBadges = new Map<string, string>([
            ...Array.from(
                extractTeamBadgeUrlsFromContent(
                    tablePageContent,
                    resolvedTableUrl || inputUrl
                ).entries()
            ),
            ...Array.from(
                extractTeamBadgeUrlsFromContent(
                    teamPageContent,
                    resolvedTeamUrl || inputUrl
                ).entries()
            ),
        ]);
        const normReportTeamKey =
            normalizeUniversalClubKey(resolvedTeamName) || resolvedTeamName.toLowerCase();
        const detectedBadgeUrl = combinedBadges.get(normReportTeamKey) || null;

        const fullLeagueDisplayName =
            expandFullLeagueAndDivisionName(resolvedLeagueName) || 'League Competition';

        const report: ScoutOppositionReportData = {
            teamName: resolvedTeamName,
            leagueName: fullLeagueDisplayName,
            sourceUrl: resolvedTeamUrl || inputUrl,
            badgeUrl: detectedBadgeUrl,
            position,
            totalTeams,
            ppgRank,
            attackRank,
            defenceRank,
            played,
            won,
            drawn,
            lost,
            goalsFor,
            goalsAgainst,
            goalDifference,
            points,
            ppg,
            goalsPerGame,
            concededPerGame,
            cleanSheets,
            cleanSheetPct,
            failedToScore,
            failedToScorePct,
            bttsPct,
            over25Pct,
            last5,
            streakLabel,
            homeRecord,
            awayRecord,
            vsTopHalf,
            vsBottomHalf,
            restAlert,
            squadIntel,
            topScorerAvailability,
            recentMatches: leagueSample.slice(-5).reverse(),
            cupSummary,
            nextFixture,
            isYouthSafeguarded,
            dangerPlayers,
            disciplineTarget,
            threatTier,
            threatScore,
            isEarlySeasonSample,
            headlineVerdict,
            strengths: strengths.slice(0, 3),
            weaknesses: weaknesses.slice(0, 3),
        };

        const reportDivisionLinks =
            mitooTableLinks.length > 0
                ? mitooTableLinks
                : isFaDomain && tablePageContent
                  ? extractFaDisplayTeamLinks(tablePageContent)
                  : [];
        const divisionTeams: ScoutDivisionTeamItem[] | undefined =
            standingsRows.length > 1
                ? buildDivisionTeamRoster(standingsRows, reportDivisionLinks, combinedBadges)
                : undefined;

        return NextResponse.json({
            success: true,
            mode: 'report',
            report,
            ...(divisionTeams
                ? {
                      division: {
                          leagueName: fullLeagueDisplayName,
                          sourceUrl: resolvedTableUrl || inputUrl,
                          teams: divisionTeams,
                      },
                  }
                : {}),
        });
    } catch (err: any) {
        console.error('Scout Opposition Error:', err);
        return NextResponse.json(
            {
                success: false,
                error: err?.message || 'Unexpected error while scouting opposition link.',
            },
            { status: 500 }
        );
    }
}
