import { NextResponse } from 'next/server';
import * as cheerio from 'cheerio';
import { checkRateLimit, getClientIdentifier } from '@/lib/rate-limit';
import { validateExternalLeagueUrl } from '@/lib/safe-url';
import {
    parseUniversalStandings,
    extractUniversalClubFixtures,
    extractUniversalDivisionResults,
    sortUniversalResultsChronologically,
    enrichStandingsFromResultsText,
    isUniversalClubMatch,
    normalizeUniversalClubKey,
    UniversalClubFixture,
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

export interface ScoutOppositionReportData {
    teamName: string;
    leagueName: string;
    sourceUrl: string;
    position: number | null;
    totalTeams: number | null;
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
    recentMatches: ScoutedRecentMatch[];
    nextFixture: { date: string; opponent: string; isHome: boolean; time?: string } | null;
    dangerPlayers: ScoutedPlayerStat[];
    disciplineTarget: ScoutedPlayerStat | null;
    threatTier: 'TITLE CONTENDER' | 'HIGH-POWERED ATTACK' | 'BALANCED / STREAKY' | 'VULNERABLE TARGET';
    threatScore: number; // 1-99 rating
    headlineVerdict: string;
    strengths: string[];
    weaknesses: string[];
    gameplanCues: {
        restDefenceShape: string;
        outOfPossession: string;
        keyExploit: string;
    };
}

function decodeClean(raw: string): string {
    return String(raw || '')
        .replace(/&amp;/gi, '&')
        .replace(/&#39;|&apos;/gi, "'")
        .replace(/&quot;/gi, '"')
        .replace(/\s+/g, ' ')
        .trim();
}

function isBlockedJina(txt: string): boolean {
    return !txt || /Title:\s*(Just a moment|Attention Required|Performing security verification)/i.test(txt);
}

async function fetchJinaMarkdown(targetUrl: string): Promise<string> {
    try {
        const res = await fetch(`https://r.jina.ai/${targetUrl}`, {
            headers: {
                'User-Agent': BROWSER_HEADERS['User-Agent'],
            },
            cache: 'no-store',
        });
        if (res.ok) {
            const txt = await res.text();
            if (!isBlockedJina(txt)) return txt;
        }
    } catch {}

    // Direct HTML fallback if Jina is rate-limited or unavailable
    try {
        const directRes = await fetch(targetUrl, {
            headers: BROWSER_HEADERS,
            cache: 'no-store',
        });
        if (directRes.ok) {
            return await directRes.text();
        }
    } catch {}

    return '';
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

    return { teamName, leagueName };
}

function extractFaDivisionTableUrl(markdownOrHtml: string, currentUrl: string): string | null {
    // Look for index.html or table.html links containing selectedSeason & selectedDivision
    const linkMatch = markdownOrHtml.match(
        /https?:\/\/fulltime\.thefa\.com\/(?:index|table)\.html\?[^)\s"'<>]*selectedSeason=\d+[^)\s"'<>]*/i
    );
    if (linkMatch) {
        return linkMatch[0].replace(/&amp;/gi, '&').replace(/\/index\.html/i, '/table.html');
    }

    // Check relative links e.g. (index.html?selectedSeason=...)
    const relMatch = markdownOrHtml.match(
        /(?:\/|^|\()((?:index|table)\.html\?[^)\s"'<>]*selectedSeason=\d+[^)\s"'<>]*)/i
    );
    if (relMatch) {
        return `https://fulltime.thefa.com/${relMatch[1].replace(/^\//, '').replace(/&amp;/gi, '&').replace(/^index\.html/i, 'table.html')}`;
    }

    // If currentUrl itself has selectedSeason and selectedDivision
    try {
        const u = new URL(currentUrl);
        if (/fulltime\.thefa\.com/i.test(u.hostname) && u.searchParams.get('selectedSeason')) {
            const tUrl = new URL('https://fulltime.thefa.com/table.html');
            const season = u.searchParams.get('selectedSeason');
            const div = u.searchParams.get('selectedDivision') || u.searchParams.get('divisionseason');
            const league = u.searchParams.get('league');
            if (season) tUrl.searchParams.set('selectedSeason', season);
            if (div) tUrl.searchParams.set('selectedDivision', div);
            if (league) tUrl.searchParams.set('league', league);
            return tUrl.toString();
        }
    } catch {}

    return null;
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
        let roleTag = 'Key Starter';
        let tacticalNote = `${p.apps} appearances logged this campaign.`;
        if (p.goals >= 8 || (p.goals >= 4 && gpg >= 0.65)) {
            roleTag = 'Primary Goal Threat';
            tacticalNote = `${p.goals} goals in ${p.apps || '?'} games (${gpg.toFixed(2)}/game) — deny space in the box & cut supply early.`;
        } else if (p.goals >= 3) {
            roleTag = 'Secondary Scorer';
            tacticalNote = `${p.goals} goals (${p.apps || '?'} apps) — dangerous arriving on second balls & transitions.`;
        } else if (p.reds > 0 || p.yellows >= 3) {
            roleTag = 'Discipline Risk';
            tacticalNote = `${p.yellows} yellows${p.reds > 0 ? ` & ${p.reds} red` : ''} — isolate 1v1 and draw fouls in dangerous zones.`;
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

function computeStreakLabel(last5: ('W' | 'D' | 'L')[]): string {
    if (last5.length === 0) return 'Season underway';
    const latest = last5[last5.length - 1];
    let run = 0;
    for (let i = last5.length - 1; i >= 0; i--) {
        if (last5[i] === latest) run++;
        else break;
    }
    if (latest === 'W' && run >= 2) return `${run}-Game Win Streak`;
    if (latest === 'L' && run >= 2) return `Lost ${run} Straight`;

    let unbeaten = 0;
    for (let i = last5.length - 1; i >= 0; i--) {
        if (last5[i] !== 'L') unbeaten++;
        else break;
    }
    if (unbeaten >= 3) return `${unbeaten} Unbeaten`;

    let winless = 0;
    for (let i = last5.length - 1; i >= 0; i--) {
        if (last5[i] !== 'W') winless++;
        else break;
    }
    if (winless >= 3) return `Winless in ${winless}`;

    const winsIn5 = last5.filter(r => r === 'W').length;
    return `${winsIn5}W from Last ${last5.length}`;
}

export async function POST(request: Request) {
    try {
        const body = await request.json();
        const rawUrl = String(body?.url || '').trim();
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

        const inputUrl = urlCheck.url;
        const isFaTeamPage = /fulltime\.thefa\.com\/displayTeam\.html/i.test(inputUrl);
        const isFaDomain = /fulltime\.thefa\.com/i.test(inputUrl);

        let teamPageContent = '';
        let tablePageContent = '';
        let resolvedTeamName = requestedTeamName;
        let resolvedLeagueName = '';
        let resolvedTeamUrl = isFaTeamPage ? inputUrl : '';
        let resolvedTableUrl = !isFaTeamPage ? inputUrl : '';

        if (isFaTeamPage) {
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
            if (!resolvedTeamName && meta.teamName) resolvedTeamName = meta.teamName;
            if (meta.leagueName) resolvedLeagueName = meta.leagueName;

            const foundTableUrl = extractFaDivisionTableUrl(teamPageContent, inputUrl);
            if (foundTableUrl) {
                resolvedTableUrl = foundTableUrl;
                tablePageContent = await fetchJinaMarkdown(foundTableUrl);
            }
        } else {
            // User pasted a division / league table / results URL
            const normalizedTableInput = isFaDomain
                ? inputUrl.replace(/\/(index|results|fixtures)\.html/i, '/table.html')
                : inputUrl;
            resolvedTableUrl = normalizedTableInput;
            tablePageContent = await fetchJinaMarkdown(normalizedTableInput);

            if (!tablePageContent) {
                return NextResponse.json(
                    {
                        success: false,
                        error: 'Could not read that league page. Try pasting the team or division table URL directly.',
                    },
                    { status: 502 }
                );
            }

            const meta = extractTeamAndLeagueTitleFromPage(tablePageContent);
            if (meta.leagueName) resolvedLeagueName = meta.leagueName;

            const parsedDivisionRows = parseUniversalStandings(tablePageContent, resolvedTeamName);

            const teamLinks = isFaDomain ? extractFaDisplayTeamLinks(tablePageContent) : [];

            // If user pasted a division URL without specifying which team to scout, return the instant team picker!
            if (!resolvedTeamName) {
                const candidateTeams =
                    parsedDivisionRows.length > 0
                        ? parsedDivisionRows.map((t, idx) => {
                              const matchedLink = teamLinks.find(l => isUniversalClubMatch(l.name, t.team_name));
                              return {
                                  position: t.position || idx + 1,
                                  teamName: t.team_name,
                                  played: t.played,
                                  points: t.points,
                                  goalDifference: t.goal_difference,
                                  teamUrl: matchedLink?.url || null,
                              };
                          })
                        : teamLinks.map((l, idx) => ({
                              position: idx + 1,
                              teamName: l.name,
                              played: 0,
                              points: 0,
                              goalDifference: 0,
                              teamUrl: l.url,
                          }));

                if (candidateTeams.length > 1) {
                    return NextResponse.json({
                        success: true,
                        mode: 'pick_team',
                        leagueName: resolvedLeagueName || 'League Division',
                        sourceUrl: inputUrl,
                        teams: candidateTeams,
                    });
                } else if (candidateTeams.length === 1) {
                    resolvedTeamName = candidateTeams[0].teamName;
                    if (candidateTeams[0].teamUrl) resolvedTeamUrl = candidateTeams[0].teamUrl;
                }
            }

            if (resolvedTeamName && isFaDomain && !resolvedTeamUrl) {
                const matchedLink = teamLinks.find(l => isUniversalClubMatch(l.name, resolvedTeamName));
                if (matchedLink) {
                    resolvedTeamUrl = matchedLink.url;
                }
            }

            if (resolvedTeamUrl) {
                teamPageContent = await fetchJinaMarkdown(resolvedTeamUrl);
            }
        }

        // Parse standings if we have a division table page
        let standingsRows = tablePageContent
            ? parseUniversalStandings(tablePageContent, resolvedTeamName)
            : [];

        // If FA Full-Time standard table lacked GF/GA columns, check &tab=detail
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
                const detailMd = await fetchJinaMarkdown(detailUrl.toString());
                if (detailMd) {
                    const detailParsed = parseUniversalStandings(detailMd, resolvedTeamName);
                    if (detailParsed.some(t => t.goals_for > 0 || t.goals_against > 0)) {
                        standingsRows = detailParsed;
                    }
                }
            } catch {}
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
        let rawTeamMatches: UniversalClubFixture[] = [];
        if (teamPageContent) {
            rawTeamMatches = extractUniversalClubFixtures(teamPageContent, resolvedTeamName);
        }

        // Supplement from division results if needed
        if (rawTeamMatches.filter(m => m.result !== 'Pending').length === 0 && tablePageContent) {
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

        // Parse player stats (from teamPageContent or FA Full-Time &tab=players)
        let playerStats = parsePlayerStatsFromContent(teamPageContent);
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
                const outcome: 'W' | 'D' | 'L' = gf > ga ? 'W' : gf < ga ? 'L' : 'D';
                return {
                    date: m.date,
                    opponent: m.opponent,
                    isHome: m.is_home,
                    goalsFor: gf,
                    goalsAgainst: ga,
                    outcome,
                    scoreLabel: `${gf}-${ga}`,
                    competition: m.competition || 'League',
                };
            });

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

        const homeRecord = buildSplitRecord(completedMatches.filter(m => m.isHome));
        const awayRecord = buildSplitRecord(completedMatches.filter(m => !m.isHome));

        const standingRow = standingsRows.find(t => t.is_our_club || isUniversalClubMatch(t.team_name, resolvedTeamName));
        const position = standingRow
            ? standingRow.position || standingsRows.indexOf(standingRow) + 1
            : null;
        const totalTeams = standingsRows.length > 0 ? standingsRows.length : null;

        const played = standingRow?.played ?? completedMatches.length;
        const won = standingRow?.won ?? completedMatches.filter(m => m.outcome === 'W').length;
        const drawn = standingRow?.drawn ?? completedMatches.filter(m => m.outcome === 'D').length;
        const lost = standingRow?.lost ?? completedMatches.filter(m => m.outcome === 'L').length;

        const calcGfFromMatches = completedMatches.reduce((acc, m) => acc + m.goalsFor, 0);
        const calcGaFromMatches = completedMatches.reduce((acc, m) => acc + m.goalsAgainst, 0);

        const goalsFor =
            standingRow && (standingRow.goals_for > 0 || standingRow.goals_against > 0)
                ? standingRow.goals_for
                : calcGfFromMatches;
        const goalsAgainst =
            standingRow && (standingRow.goals_for > 0 || standingRow.goals_against > 0)
                ? standingRow.goals_against
                : calcGaFromMatches;
        const goalDifference =
            standingRow && typeof standingRow.goal_difference === 'number'
                ? standingRow.goal_difference
                : goalsFor - goalsAgainst;
        const points = standingRow?.points ?? won * 3 + drawn;
        const ppg = played > 0 ? Math.round((points / played) * 100) / 100 : 0;

        const goalsPerGame = played > 0 ? Math.round((goalsFor / played) * 100) / 100 : 0;
        const concededPerGame = played > 0 ? Math.round((goalsAgainst / played) * 100) / 100 : 0;

        const matchSampleCount = completedMatches.length;
        const cleanSheets = completedMatches.filter(m => m.goalsAgainst === 0).length;
        const cleanSheetPct = matchSampleCount > 0 ? Math.round((cleanSheets / matchSampleCount) * 100) : 0;
        const failedToScore = completedMatches.filter(m => m.goalsFor === 0).length;
        const failedToScorePct = matchSampleCount > 0 ? Math.round((failedToScore / matchSampleCount) * 100) : 0;
        const bttsCount = completedMatches.filter(m => m.goalsFor > 0 && m.goalsAgainst > 0).length;
        const bttsPct = matchSampleCount > 0 ? Math.round((bttsCount / matchSampleCount) * 100) : 0;
        const over25Count = completedMatches.filter(m => m.goalsFor + m.goalsAgainst >= 3).length;
        const over25Pct = matchSampleCount > 0 ? Math.round((over25Count / matchSampleCount) * 100) : 0;

        const last5: ('W' | 'D' | 'L')[] =
            completedMatches.length > 0
                ? completedMatches.slice(-5).map(m => m.outcome)
                : (standingRow?.form || []).slice(-5);

        const streakLabel = computeStreakLabel(last5);

        // Sort top goal threats & discipline target
        const dangerPlayers = [...playerStats]
            .filter(p => p.goals > 0 || p.appearances > 0)
            .sort((a, b) => b.goals - a.goals || b.goalsPerGame - a.goalsPerGame || b.appearances - a.appearances)
            .slice(0, 3);

        const cardLeaders = [...playerStats]
            .filter(p => p.redCards > 0 || p.yellowCards >= 2)
            .sort((a, b) => b.redCards * 3 + b.yellowCards - (a.redCards * 3 + a.yellowCards));
        const disciplineTarget = cardLeaders[0] || null;

        // Threat Score (1-99) & Tier
        const rawScore = Math.round(
            42 +
                ppg * 16 +
                Math.min(12, goalsPerGame * 3.5) -
                Math.min(12, concededPerGame * 3) +
                (position && totalTeams ? ((totalTeams - position) / Math.max(1, totalTeams - 1)) * 12 : 4)
        );
        const threatScore = Math.max(35, Math.min(96, rawScore));

        const threatTier: ScoutOppositionReportData['threatTier'] =
            ppg >= 2.05 || (position !== null && position <= 3)
                ? 'TITLE CONTENDER'
                : goalsPerGame >= 2.3
                  ? 'HIGH-POWERED ATTACK'
                  : ppg < 1.15 || concededPerGame >= 2.35
                    ? 'VULNERABLE TARGET'
                    : 'BALANCED / STREAKY';

        // Build sharp, data-driven strengths, weaknesses & gameplan cues
        const strengths: string[] = [];
        const weaknesses: string[] = [];

        if (goalsPerGame >= 2.2) {
            strengths.push(`High-volume attack averaging ${goalsPerGame.toFixed(2)} goals per game (${goalsFor} scored).`);
        } else if (goalsPerGame >= 1.5) {
            strengths.push(`Consistent scoring threat (${goalsPerGame.toFixed(2)} goals/game across ${played} matches).`);
        }

        if (dangerPlayers[0] && dangerPlayers[0].goals >= 3) {
            const top = dangerPlayers[0];
            const sharePct = goalsFor > 0 ? Math.round((top.goals / goalsFor) * 100) : 0;
            strengths.push(
                `Focal threat ${top.name} has ${top.goals} goals in ${top.appearances || '?'} apps${sharePct >= 22 && sharePct <= 95 ? ` (${sharePct}% of team output)` : ''}.`
            );
        }

        if (homeRecord.played >= 3 && homeRecord.ppg >= awayRecord.ppg + 0.55) {
            strengths.push(
                `Strong home comfort (${homeRecord.won}W-${homeRecord.drawn}D-${homeRecord.lost}L, ${homeRecord.ppg.toFixed(2)} PPG at home).`
            );
        } else if (awayRecord.played >= 3 && awayRecord.ppg >= 1.8) {
            strengths.push(
                `Dangerous travellers (${awayRecord.won}W-${awayRecord.drawn}D-${awayRecord.lost}L, ${awayRecord.ppg.toFixed(2)} PPG away).`
            );
        }

        if (concededPerGame <= 1.15 && played >= 4) {
            strengths.push(
                `Compact defensive unit conceding just ${concededPerGame.toFixed(2)}/game${cleanSheets > 0 ? ` (${cleanSheets} clean sheets)` : ''}.`
            );
        }
        if (strengths.length === 0) {
            strengths.push(
                `${streakLabel} (${won}W-${drawn}D-${lost}L overall, ${ppg.toFixed(2)} PPG).`
            );
        }

        // Weaknesses / Exploits
        if (concededPerGame >= 2.0) {
            weaknesses.push(
                `Leaky back line conceding ${concededPerGame.toFixed(2)} goals/game (${goalsAgainst} conceded in ${played}).`
            );
        } else if (matchSampleCount >= 4 && cleanSheetPct <= 20) {
            weaknesses.push(
                `Rarely keep clean sheets (${cleanSheets} in ${matchSampleCount} tracked games — ${100 - cleanSheetPct}% concede rate).`
            );
        }

        if (awayRecord.played >= 3 && awayRecord.ppg <= 1.2) {
            weaknesses.push(
                `Travel poorly away from home (${awayRecord.won}W-${awayRecord.drawn}D-${awayRecord.lost}L, conceding ${awayRecord.concededPerGame.toFixed(1)}/game on the road).`
            );
        } else if (homeRecord.played >= 3 && homeRecord.concededPerGame >= 1.9) {
            weaknesses.push(
                `Exposed on transitions even at home (conceding ${homeRecord.concededPerGame.toFixed(1)} goals/game on home turf).`
            );
        }

        if (dangerPlayers[0] && goalsFor > 0 && dangerPlayers[0].goals / goalsFor >= 0.35) {
            weaknesses.push(
                `Heavy reliance on ${dangerPlayers[0].name} — lock off service into their primary finisher to blunt their attack.`
            );
        } else if (failedToScorePct >= 30 && matchSampleCount >= 4) {
            weaknesses.push(
                `Shut out in ${failedToScorePct}% of tracked matches (${failedToScore}/${matchSampleCount}) when denied early rhythm.`
            );
        }

        if (disciplineTarget) {
            weaknesses.push(
                `Discipline flashpoint: ${disciplineTarget.name} (${disciplineTarget.yellowCards}Y${disciplineTarget.redCards > 0 ? ` / ${disciplineTarget.redCards}R` : ''}) — drive 1v1 at them early.`
            );
        }

        if (weaknesses.length === 0) {
            weaknesses.push(
                over25Pct >= 60
                    ? `Games turn stretched & open (${over25Pct}% hit 3+ total goals) — punish disorganized rest-defence transitions.`
                    : `Force play wide and attack second balls quickly before their midfield block resets.`
            );
        }

        // Headline Verdict
        let headlineVerdict = '';
        if (homeRecord.played >= 3 && awayRecord.played >= 3 && homeRecord.ppg >= awayRecord.ppg + 0.75) {
            headlineVerdict = `Strong at home (${homeRecord.ppg.toFixed(2)} PPG) — but drop to ${awayRecord.ppg.toFixed(2)} PPG away, conceding ${awayRecord.concededPerGame.toFixed(1)} goals/game.`;
        } else if (goalsPerGame >= 2.2 && concededPerGame >= 1.9) {
            headlineVerdict = `Front-foot chaos team: score ${goalsPerGame.toFixed(1)}/game but leave the back door wide open (${concededPerGame.toFixed(1)} conceded/game).`;
        } else if (ppg >= 2.1) {
            headlineVerdict = `High-momentum outfit (${ppg.toFixed(2)} PPG${position ? `, #${position} in division` : ''}) — stay compact centrally and hit half-spaces on turnovers.`;
        } else if (concededPerGame >= 2.2) {
            headlineVerdict = `Fragile defensively (${concededPerGame.toFixed(1)} goals conceded/game, ${streakLabel}) — press high from minute 1.`;
        } else {
            headlineVerdict = `${position ? `Currently #${position}${totalTeams ? ` of ${totalTeams}` : ''}` : 'Competitive side'} (${ppg.toFixed(2)} PPG • ${streakLabel}) averaging ${goalsPerGame.toFixed(1)} GF / ${concededPerGame.toFixed(1)} GA.`;
        }

        // Actionable Gameplan Cues connecting directly to ClubFlow's Rest-Defence shapes!
        const restDefenceShape =
            goalsPerGame >= 2.2
                ? '3-2 Rest-Defence (RB/LB tucks) — keep 5 screening Centre + Half-Spaces against fast counters'
                : concededPerGame >= 2.0
                  ? '2-3-5 or 2-2-6 Box — pin their back line with 5–6 attackers and counterpress Final-3rd clearances'
                  : '2-3-5 Rest-Defence — control second balls at the Final-3rd edge while isolating wingers 1v1';

        const outOfPossession =
            dangerPlayers[0] && dangerPlayers[0].goals >= 4
                ? `Screen passes into ${dangerPlayers[0].name} (${dangerPlayers[0].goals}G) — force buildup toward touchlines`
                : goalsPerGame >= 2.0
                  ? 'Mid-block compact through the middle; deny early balls in behind your high line'
                  : 'Aggressive front-foot press on first backwards/sideways pass to force rushed clearances';

        const keyExploit =
            awayRecord.played >= 3 && awayRecord.concededPerGame >= 2.0
                ? `Attack early — they concede ${awayRecord.concededPerGame.toFixed(1)}/game away with ${awayRecord.cleanSheets} clean sheets`
                : bttsPct >= 65
                  ? `${bttsPct}% of their games see both teams score — stay ruthless on counter-attacks right after turnovers`
                  : `Overload Half-Spaces and test their box early on set pieces (${concededPerGame.toFixed(1)} GA/game)`;

        const report: ScoutOppositionReportData = {
            teamName: resolvedTeamName,
            leagueName: resolvedLeagueName || 'League Competition',
            sourceUrl: resolvedTeamUrl || inputUrl,
            position,
            totalTeams,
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
            recentMatches: completedMatches.slice(-5).reverse(),
            nextFixture,
            dangerPlayers,
            disciplineTarget,
            threatTier,
            threatScore,
            headlineVerdict,
            strengths: strengths.slice(0, 3),
            weaknesses: weaknesses.slice(0, 3),
            gameplanCues: {
                restDefenceShape,
                outOfPossession,
                keyExploit,
            },
        };

        return NextResponse.json({
            success: true,
            mode: 'report',
            report,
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
