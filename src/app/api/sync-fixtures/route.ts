import { NextResponse } from 'next/server';
import * as cheerio from 'cheerio';
import { checkRateLimit, getClientIdentifier } from '@/lib/rate-limit';
import { validateExternalLeagueUrl } from '@/lib/safe-url';
import { getDefaultKickoffTime, resolveFixtureSurface } from '@/lib/whatsapp-utils';
import {
    extractUniversalClubFixtures,
    isUniversalClubMatch,
    normalizeUniversalClubKey,
    UniversalClubFixture,
} from '@/lib/universal-league-parser';

const BROWSER_HEADERS = {
    'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'Accept-Language': 'en-GB,en;q=0.9',
};

function mergeFixtureLists(...lists: Array<any[] | undefined | null>): UniversalClubFixture[] {
    const map = new Map<string, UniversalClubFixture>();
    for (const list of lists) {
        if (!Array.isArray(list)) continue;
        for (const item of list) {
            if (!item?.date || !item?.opponent) continue;
            const key = `${item.date}__${normalizeUniversalClubKey(item.opponent) || String(item.opponent).toLowerCase().trim()}`;
            const existing = map.get(key);
            if (!existing || (!existing.scoreline && item.scoreline)) {
                map.set(key, item);
            }
        }
    }
    return Array.from(map.values()).sort((a, b) => String(a.date).localeCompare(String(b.date)));
}

async function fetchCombinedCountiesClubFixtures(clubName: string): Promise<UniversalClubFixture[]> {
    try {
        const res = await fetch('http://www.ccleague.co.uk/26_7fix.htm', {
            headers: BROWSER_HEADERS,
            cache: 'no-store',
        });
        if (!res.ok) return [];
        const html = await res.text();
        return extractUniversalClubFixtures(html, clubName, {
            resolveKickoff: dateIso => getDefaultKickoffTime(dateIso),
            resolveSurface: (opponent, isHome) => resolveFixtureSurface({ opponent, isHome }),
        });
    } catch {
        return [];
    }
}

function parseDateToken(raw: string): string | null {
    // 1. Long date e.g. "Saturday, 31 October 2026"
    const longMatch = raw.match(/\b(?:(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*,?\s+)?(\d{1,2})(?:st|nd|rd|th)?\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+(\d{4}|\d{2})\b/i);
    if (longMatch) {
        const day = longMatch[1].padStart(2, '0');
        const monthMap: Record<string, string> = {
            jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06',
            jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12'
        };
        const month = monthMap[longMatch[2].toLowerCase().slice(0, 3)] || '01';
        const year = longMatch[3].length === 2 ? `20${longMatch[3]}` : longMatch[3];
        return `${year}-${month}-${day}`;
    }

    // 2. Short date DD/MM/YYYY or DD/MM/YY
    const shortMatch = raw.match(/\b(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})\b/);
    if (shortMatch) {
        const day = shortMatch[1].padStart(2, '0');
        const month = shortMatch[2].padStart(2, '0');
        const year = shortMatch[3].length === 2 ? `20${shortMatch[3]}` : shortMatch[3];
        return `${year}-${month}-${day}`;
    }

    return null;
}

export async function POST(request: Request) {
    try {
        const body = await request.json();
        let { url, clubName, clubId, teamPageUrl, divisionHint } = body;

        const clientId = getClientIdentifier(request, clubId || clubName);
        const rateLimit = checkRateLimit('sync-fixtures', clientId, 40);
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
        let fetchUrl = urlCheck.url;

        // Direct Combined Counties official site support
        if (/ccleague\.co\.uk/i.test(fetchUrl)) {
            const cclMatches = await fetchCombinedCountiesClubFixtures(clubName);
            return NextResponse.json({
                success: true,
                matches: cclMatches,
                fixtures: cclMatches,
            });
        }

        const isFaFullTime = /fulltime\.thefa\.com/i.test(fetchUrl);

        // For FA Full-Time URLs, read full-season team & division fixtures/results via Jina Reader markdown
        if (isFaFullTime) {
            const decodeClean = (s: string) =>
                String(s || '')
                    .replace(/&amp;/gi, '&')
                    .replace(/&#39;|&apos;/gi, "'")
                    .replace(/&quot;/gi, '"')
                    .replace(/\s+/g, ' ')
                    .trim();

            const normalizeFaKey = (s: string) =>
                decodeClean(s)
                    .toLowerCase()
                    .replace(/\b(football\s+club|fc|afc|1st\s*xi|first\s*xi|1st\s*team|first\s*team|first|1st|xi|mens|men)\b/gi, ' ')
                    .replace(/[^a-z0-9]+/g, ' ')
                    .trim();

            const clubLowerFa = decodeClean(clubName).toLowerCase();
            const clubCoreFa = normalizeFaKey(clubName);

            const matchesOurFaClub = (candidate: string): boolean => {
                const c = decodeClean(candidate).toLowerCase();
                if (!c) return false;
                if (c === clubLowerFa) return true;
                const cCore = normalizeFaKey(candidate);
                if (clubCoreFa.length >= 3 && cCore === clubCoreFa) return true;
                if (clubCoreFa.length >= 4 && (cCore.startsWith(`${clubCoreFa} `) || clubCoreFa.startsWith(`${cCore} `))) {
                    const isResOrYouth =
                        /\b(res|reserves|2nds|3rds|b\s*team|dev|development|u\d{2}s?)\b/i.test(candidate) &&
                        !/\b(res|reserves|2nds|3rds|b\s*team|dev|development|u\d{2}s?)\b/i.test(clubName);
                    if (!isResOrYouth) return true;
                }
                return false;
            };

            const isBlockedJina = (txt: string) =>
                !txt || /Title:\s*(Just a moment|Attention Required|Performing security verification)/i.test(txt);

            const fetchJinaPage = async (target: string): Promise<string> => {
                try {
                    const r = await fetch(`https://r.jina.ai/${target}`, {
                        headers: {
                            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
                        },
                        cache: 'no-store',
                    });
                    if (r.ok) return await r.text();
                } catch {}
                return '';
            };

            const extractDisplayTeamUrl = (md: string): string | null => {
                const re = /\[([^\]]+)\]\((https?:\/\/fulltime\.thefa\.com\/displayTeam\.html\?[^)\s]+)\)/gi;
                let m: RegExpExecArray | null;
                while ((m = re.exec(md)) !== null) {
                    if (matchesOurFaClub(m[1])) {
                        return m[2].replace(/&amp;/gi, '&').trim();
                    }
                }
                return null;
            };

            let resolvedTeamUrl: string | null = null;
            if (teamPageUrl && typeof teamPageUrl === 'string') {
                const tpCheck = validateExternalLeagueUrl(teamPageUrl);
                if (tpCheck.ok && /fulltime\.thefa\.com\/displayTeam\.html/i.test(tpCheck.url)) {
                    resolvedTeamUrl = tpCheck.url;
                }
            }
            if (!resolvedTeamUrl && /\/displayTeam\.html/i.test(fetchUrl)) {
                resolvedTeamUrl = fetchUrl;
            }

            let baseDivisionUrl = fetchUrl;

            // If we don't have our club's direct displayTeam.html page yet, check table.html (and multi-division links if needed)
            if (!resolvedTeamUrl) {
                const tableProbeUrl = fetchUrl.replace(/\/(index|table|results|fixtures)\.html/i, '/table.html');
                const tableMd = await fetchJinaPage(tableProbeUrl);
                if (!isBlockedJina(tableMd)) {
                    resolvedTeamUrl = extractDisplayTeamUrl(tableMd);
                    if (!resolvedTeamUrl && !/selectedDivision=/i.test(tableProbeUrl)) {
                        const divRe = /\[([^\]]+)\]\((https?:\/\/fulltime\.thefa\.com\/[^)\s]*selectedDivision=\d+[^)\s]*)\)/gi;
                        const seenDivs = new Set<string>();
                        const divUrls: string[] = [];
                        let dm: RegExpExecArray | null;
                        while ((dm = divRe.exec(tableMd)) !== null) {
                            const du = dm[2].replace(/&amp;/gi, '&').replace(/\/(index|results|fixtures)\.html/i, '/table.html');
                            const dk = du.match(/selectedDivision=(\d+)/i)?.[1] || du;
                            if (!seenDivs.has(dk)) {
                                seenDivs.add(dk);
                                divUrls.push(du);
                            }
                        }
                        for (const du of divUrls.slice(0, 4)) {
                            const dMd = await fetchJinaPage(du);
                            if (isBlockedJina(dMd)) continue;
                            const foundTp = extractDisplayTeamUrl(dMd);
                            if (foundTp) {
                                resolvedTeamUrl = foundTp;
                                baseDivisionUrl = du;
                                break;
                            }
                        }
                    }
                }
            }

            const buildFullSeasonFaUrl = (endpoint: 'fixtures.html' | 'results.html', page = 1): string => {
                const cleanBase = baseDivisionUrl.replace(/\/(index|table|results|fixtures|displayTeam)\.html/i, `/${endpoint}`);
                try {
                    const u = new URL(cleanBase);
                    u.searchParams.delete('tab');
                    u.searchParams.set('selectedDateCode', 'all');
                    u.searchParams.set('itemsPerPage', '100');
                    if (page > 1) u.searchParams.set('page', String(page));
                    return u.toString();
                } catch {
                    return cleanBase;
                }
            };

            // Fetch our club's full-season displayTeam.html page FIRST by itself (1 single Jina request covers all League & Cup past results + upcoming fixtures, avoiding Jina/Cloudflare burst 403s!)
            const jinaPages: string[] = [];
            let teamPageSucceeded = false;

            if (resolvedTeamUrl) {
                const tpMd = await fetchJinaPage(resolvedTeamUrl);
                if (!isBlockedJina(tpMd)) {
                    jinaPages.push(tpMd);
                    if ((tpMd.match(/displayFixture|displayTeam|\b\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4}\b/gi) || []).length >= 4) {
                        teamPageSucceeded = true;
                    }
                }
            }

            if (!teamPageSucceeded && !/\/displayTeam\.html/i.test(baseDivisionUrl)) {
                const divisionTargets = [
                    buildFullSeasonFaUrl('fixtures.html', 1),
                    buildFullSeasonFaUrl('results.html', 1),
                ];
                const divPages = await Promise.all(divisionTargets.map(u => fetchJinaPage(u)));
                jinaPages.push(...divPages);

                const extraTargets: string[] = [];
                divPages.forEach((md, idx) => {
                    const u = divisionTargets[idx];
                    if (!isBlockedJina(md) && (md.match(/displayFixture/gi) || []).length >= 70) {
                        if (/\/fixtures\.html/i.test(u)) extraTargets.push(buildFullSeasonFaUrl('fixtures.html', 2));
                        if (/\/results\.html/i.test(u)) extraTargets.push(buildFullSeasonFaUrl('results.html', 2));
                    }
                });
                if (extraTargets.length > 0) {
                    const extraPages = await Promise.all(extraTargets.map(u => fetchJinaPage(u)));
                    jinaPages.push(...extraPages);
                }
            }

            // Optional ScraperAPI fallback if Jina pages were temporarily blocked
            if (jinaPages.every(md => isBlockedJina(md)) && process.env.SCRAPER_API_KEY) {
                const fallbackTarget = resolvedTeamUrl || buildFullSeasonFaUrl('fixtures.html', 1);
                try {
                    const scraperUrl = `https://api.scraperapi.com/?api_key=${encodeURIComponent(process.env.SCRAPER_API_KEY)}&url=${encodeURIComponent(fallbackTarget)}&country_code=gb`;
                    const proxyRes = await fetch(scraperUrl, { cache: 'no-store' });
                    if (proxyRes.ok) {
                        const proxyHtml = await proxyRes.text();
                        if (!/<title>\s*(Just a moment|Attention Required)/i.test(proxyHtml)) {
                            jinaPages.push(proxyHtml);
                        }
                    }
                } catch {}
            }

            const validPages = jinaPages.filter(md => !isBlockedJina(md));

            const faMatchMap = new Map<string, any>();

            const recordFaMatch = (
                dateIso: string,
                koTime: string,
                homeRaw: string,
                awayRaw: string,
                scoreTuple: { h: number; a: number } | null,
                compContext: string
            ) => {
                const homeTeam = decodeClean(homeRaw).replace(/^(?:L|Cup|CCFL|League)\s+/i, '').trim();
                const awayTeam = decodeClean(awayRaw).trim();
                if (!homeTeam || !awayTeam) return;
                if (/^(?:home|away|team|date|time|venue|competition|status|postponed|tbc)$/i.test(homeTeam)) return;
                if (/^(?:home|away|team|date|time|venue|competition|status|postponed|tbc)$/i.test(awayTeam)) return;

                const weAreHome = matchesOurFaClub(homeTeam);
                const weAreAway = matchesOurFaClub(awayTeam);
                if (!weAreHome && !weAreAway) return;

                const opponent = (weAreHome ? awayTeam : homeTeam).replace(/\*+$/, '').trim();
                if (!opponent || matchesOurFaClub(opponent) || opponent.length < 2) return;

                let scoreline: string | null = null;
                let result = 'Pending';
                if (scoreTuple && !isNaN(scoreTuple.h) && !isNaN(scoreTuple.a)) {
                    scoreline = `${scoreTuple.h} - ${scoreTuple.a}`;
                    result = weAreHome
                        ? (scoreTuple.h > scoreTuple.a ? 'Win' : scoreTuple.h < scoreTuple.a ? 'Loss' : 'Draw')
                        : (scoreTuple.a > scoreTuple.h ? 'Win' : scoreTuple.a < scoreTuple.h ? 'Loss' : 'Draw');
                }

                const competition = /\b(cup|trophy|vase|shield|plate|bowl|memorial|challenge|fa\s+cup|quarter[\s\-]*finals?|semi[\s\-]*finals?)\b/i.test(compContext)
                    ? 'Cup'
                    : /\b(friendly|pre[\-\s]?season)\b/i.test(compContext)
                        ? 'Friendly'
                        : 'League';

                const resolvedSurface = resolveFixtureSurface({ opponent, isHome: weAreHome });
                const entry = {
                    date: dateIso,
                    time: koTime,
                    opponent,
                    is_home: weAreHome,
                    result,
                    scoreline,
                    competition,
                    notes: `[Location: ${weAreHome ? 'Home' : 'Away'}][Surface: ${resolvedSurface}]`,
                };

                const dedupeKey = `${dateIso}__${normalizeFaKey(opponent) || opponent.toLowerCase()}`;
                const existing = faMatchMap.get(dedupeKey);
                // Prefer completed scoreline over Pending if the same fixture appears on multiple pages
                if (!existing || (!existing.scoreline && entry.scoreline)) {
                    faMatchMap.set(dedupeKey, entry);
                }
            };

            for (const md of validPages) {
                const lines = md.split(/\r?\n/);
                let currentDateIso: string | null = null;

                for (const rawLine of lines) {
                    const trimmed = rawLine.trim();
                    if (!trimmed) continue;

                    const plainLine = decodeClean(
                        trimmed
                            .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
                            .replace(/!\[[^\]]*\]\([^)]+\)/g, '')
                    );
                    if (!plainLine) continue;

                    // Skip postponed / abandoned rows so postponed dates don't pollute live schedule as fake 0-0s
                    if (/\b(postponed|abandoned|void)\b|^P\s*[\-–]\s*P$/i.test(plainLine)) {
                        const maybeDateOnly = parseDateToken(plainLine);
                        if (maybeDateOnly && plainLine.length < 40) currentDateIso = maybeDateOnly;
                        continue;
                    }

                    const foundDate = parseDateToken(plainLine);
                    const plainWithoutDates = plainLine
                        .replace(/\b\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4}\b/g, '')
                        .replace(/\b\d{1,2}:\d{2}\b/g, '');
                    if (foundDate && plainLine.length < 46 && !/\b(vs?)\b|\d+\s*[\-–]\s*\d+/i.test(plainWithoutDates)) {
                        currentDateIso = foundDate;
                        continue;
                    }

                    const dateForRow = foundDate || currentDateIso;
                    if (!dateForRow) continue;

                    const timeMatch = plainLine.match(/\b(\d{2}:\d{2})\b/);
                    const koTime = timeMatch ? timeMatch[1] : getDefaultKickoffTime(dateForRow);

                    // 1. Link-based FA Full-Time rows ([Home](...displayTeam|displayFixture...) ... [Score/VS/Time](...displayFixture...) ... [Away](...))
                    const linkScoreRe = /\[([^\]]+)\]\([^)]*(?:displayFixture|displayTeam)[^)]*\)[^\n\[]*?\[(\d{1,2})\s*[\-–]\s*(\d{1,2})(?:\s*\([^)]*\))?\]\([^)]*displayFixture[^)]*\)[^\n\[]*?\[([^\]]+)\]\([^)]*(?:displayFixture|displayTeam)[^)]*\)/i;
                    const lScore = trimmed.match(linkScoreRe);
                    if (lScore) {
                        recordFaMatch(
                            dateForRow,
                            koTime,
                            lScore[1],
                            lScore[4],
                            { h: parseInt(lScore[2], 10), a: parseInt(lScore[3], 10) },
                            plainLine
                        );
                        continue;
                    }

                    const linkVsRe = /\[([^\]]+)\]\([^)]*(?:displayFixture|displayTeam)[^)]*\)[^\n\[]*?(?:\[(?:vs?|tbc|\d{1,2}:\d{2}|[\-\s]+)\]\([^)]*displayFixture[^)]*\)|\b(?:vs?|V|VS|\d{1,2}:\d{2})\b)[^\n\[]*?\[([^\]]+)\]\([^)]*(?:displayFixture|displayTeam)[^)]*\)/i;
                    const lVs = trimmed.match(linkVsRe);
                    if (lVs) {
                        recordFaMatch(dateForRow, koTime, lVs[1], lVs[2], null, plainLine);
                        continue;
                    }

                    // 2. Pipe-delimited Markdown table rows (| Type | Date/Time | Home | 2 - 1 or VS | Away | Venue | Competition |)
                    if (trimmed.includes('|')) {
                        const cells = trimmed
                            .replace(/^\|/, '')
                            .replace(/\|$/, '')
                            .split('|')
                            .map(c => decodeClean(c.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/!\[[^\]]*\]\([^)]+\)/g, '')))
                            .filter(Boolean);

                        let handledPipe = false;
                        for (let i = 0; i < cells.length; i++) {
                            const cScore = cells[i].match(/^(\d{1,2})\s*[\-–]\s*(\d{1,2})(?:\s*(?:AET|HT|pens?.*))?$/i);
                            if (cScore && i >= 1 && i + 1 < cells.length) {
                                recordFaMatch(
                                    dateForRow,
                                    koTime,
                                    cells[i - 1],
                                    cells[i + 1],
                                    { h: parseInt(cScore[1], 10), a: parseInt(cScore[2], 10) },
                                    cells.join(' ')
                                );
                                handledPipe = true;
                                break;
                            }
                            const cVs = cells[i].match(/^(?:v|vs|tbc|\-|–|\d{1,2}:\d{2})$/i);
                            if (cVs && i >= 1 && i + 1 < cells.length && !parseDateToken(cells[i - 1])) {
                                if (matchesOurFaClub(cells[i - 1]) || matchesOurFaClub(cells[i + 1])) {
                                    recordFaMatch(dateForRow, koTime, cells[i - 1], cells[i + 1], null, cells.join(' '));
                                    handledPipe = true;
                                    break;
                                }
                            }
                        }
                        if (!handledPipe) {
                            // Sometimes FA Full-Time upcoming fixture tables have adjacent | Home | Away | Venue | without a middle VS column
                            const ourCellIdx = cells.findIndex(c => matchesOurFaClub(c));
                            if (ourCellIdx !== -1) {
                                const prevCell = ourCellIdx > 0 ? cells[ourCellIdx - 1] : '';
                                const nextCell = ourCellIdx + 1 < cells.length ? cells[ourCellIdx + 1] : '';
                                const isMetaCell = (val: string) =>
                                    !val ||
                                    Boolean(parseDateToken(val)) ||
                                    /^\d{1,2}:\d{2}$/.test(val) ||
                                    /^(?:l|cup|league|ccfl|f|tbc)$/i.test(val) ||
                                    /\b(division|premier|cup|trophy|vase|shield)\b/i.test(val);
                                if (!isMetaCell(nextCell)) {
                                    recordFaMatch(dateForRow, koTime, cells[ourCellIdx], nextCell, null, cells.join(' '));
                                    handledPipe = true;
                                } else if (!isMetaCell(prevCell)) {
                                    recordFaMatch(dateForRow, koTime, prevCell, cells[ourCellIdx], null, cells.join(' '));
                                    handledPipe = true;
                                }
                            }
                        }
                        if (handledPipe) continue;
                    }

                    // 3. Plain-text fallback line
                    const strippedDateLine = plainLine
                        .replace(/\b(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})\b/g, ' ')
                        .replace(/\b(?:(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*,?\s+)?(\d{1,2})(?:st|nd|rd|th)?\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+(?:\d{4}|\d{2})\b/gi, ' ')
                        .replace(/\b\d{1,2}:\d{2}\b/g, ' ')
                        .replace(/^(?:L|Cup|CCFL|League)\s+/i, '')
                        .replace(/\s+/g, ' ')
                        .trim();

                    const scoreMatch = strippedDateLine.match(/^([A-Za-z0-9&'().\-\s]{2,45}?)\s+(\d{1,2})\s*[\-–]\s*(\d{1,2})\s+([A-Za-z0-9&'().\-\s]{2,45})$/);
                    const vsMatch = !scoreMatch
                        ? strippedDateLine.match(/^([A-Za-z0-9&'().\-\s]{2,45}?)\s+(?:v|vs|V|VS)\s+([A-Za-z0-9&'().\-\s]{2,45})$/)
                        : null;

                    if (scoreMatch) {
                        recordFaMatch(
                            dateForRow,
                            koTime,
                            scoreMatch[1],
                            scoreMatch[4],
                            { h: parseInt(scoreMatch[2], 10), a: parseInt(scoreMatch[3], 10) },
                            plainLine
                        );
                    } else if (vsMatch) {
                        recordFaMatch(dateForRow, koTime, vsMatch[1], vsMatch[2], null, plainLine);
                    }
                }

                // 4. Multi-line FA Full-Time div-layout blocks (Home, Score/VS, Away on adjacent lines)
                const mlScoreRe = /\[([^\]]+)\]\([^)]*(?:displayFixture|displayTeam)[^)]*\)(?:[\s\r\n]|!\[[^\]]*\]\([^)]*\)){0,8}\[(\d{1,2})\s*[\-–]\s*(\d{1,2})(?:\s*\([^)]*\))?\]\([^)]*displayFixture[^)]*\)(?:[\s\r\n]|!\[[^\]]*\]\([^)]*\)){0,8}\[([^\]]+)\]\([^)]*(?:displayFixture|displayTeam)[^)]*\)/gi;
                let mls: RegExpExecArray | null;
                while ((mls = mlScoreRe.exec(md)) !== null) {
                    const winText = decodeClean(md.slice(Math.max(0, mls.index - 220), mls.index).replace(/\[([^\]]+)\]\([^)]+\)/g, '$1'));
                    const dateMatches = [...winText.matchAll(/\b(?:\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4}|\d{1,2}(?:st|nd|rd|th)?\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+(?:\d{4}|\d{2}))\b/gi)];
                    const dRaw = dateMatches.length > 0 ? dateMatches[dateMatches.length - 1][0] : '';
                    const dIso = dRaw ? parseDateToken(dRaw) : null;
                    if (!dIso) continue;
                    const tMatch = winText.match(/\b(\d{2}:\d{2})\b/);
                    recordFaMatch(
                        dIso,
                        tMatch ? tMatch[1] : getDefaultKickoffTime(dIso),
                        mls[1],
                        mls[4],
                        { h: parseInt(mls[2], 10), a: parseInt(mls[3], 10) },
                        winText
                    );
                }

                const mlVsRe = /\[([^\]]+)\]\([^)]*(?:displayFixture|displayTeam)[^)]*\)(?:[\s\r\n]|!\[[^\]]*\]\([^)]*\)){0,8}(?:\[(?:vs?|tbc|\d{1,2}:\d{2}|[\-\s]+)\]\([^)]*displayFixture[^)]*\)|\b(?:vs?|VS|\d{1,2}:\d{2})\b)(?:[\s\r\n]|!\[[^\]]*\]\([^)]*\)){0,8}\[([^\]]+)\]\([^)]*(?:displayFixture|displayTeam)[^)]*\)/gi;
                let mlv: RegExpExecArray | null;
                while ((mlv = mlVsRe.exec(md)) !== null) {
                    const winText = decodeClean(md.slice(Math.max(0, mlv.index - 220), mlv.index).replace(/\[([^\]]+)\]\([^)]+\)/g, '$1'));
                    if (/\b(postponed|abandoned|void)\b/i.test(winText.slice(-80))) continue;
                    const dateMatches = [...winText.matchAll(/\b(?:\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4}|\d{1,2}(?:st|nd|rd|th)?\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+(?:\d{4}|\d{2}))\b/gi)];
                    const dRaw = dateMatches.length > 0 ? dateMatches[dateMatches.length - 1][0] : '';
                    const dIso = dRaw ? parseDateToken(dRaw) : null;
                    if (!dIso) continue;
                    const tMatch = winText.match(/\b(\d{2}:\d{2})\b/);
                    recordFaMatch(
                        dIso,
                        tMatch ? tMatch[1] : getDefaultKickoffTime(dIso),
                        mlv[1],
                        mlv[2],
                        null,
                        winText
                    );
                }
            }

            const universalFromFa = validPages.flatMap(md =>
                extractUniversalClubFixtures(md, clubName, {
                    resolveKickoff: dateIso => getDefaultKickoffTime(dateIso),
                    resolveSurface: (opponent, isHome) => resolveFixtureSurface({ opponent, isHome }),
                })
            );

            let uniqueFa = mergeFixtureLists(Array.from(faMatchMap.values()), universalFromFa);

            // Official Combined Counties League live fixture feed fallback/enrichment (covers all 60 CCL clubs across Premier North, Premier South & Div 1 even when FA Full-Time puts up a temporary security screen)
            const mayBeCombinedCounties =
                /league=3956158|combined\s+counties/i.test(`${fetchUrl} ${divisionHint || ''}`) ||
                uniqueFa.length === 0;
            if (mayBeCombinedCounties) {
                const hasUpcoming = uniqueFa.some(m => m.result === 'Pending');
                if (uniqueFa.length === 0 || !hasUpcoming) {
                    const cclMatches = await fetchCombinedCountiesClubFixtures(clubName);
                    if (cclMatches.length > 0) {
                        uniqueFa = mergeFixtureLists(uniqueFa, cclMatches);
                    }
                }
            }

            if (uniqueFa.length === 0 && validPages.length === 0) {
                return NextResponse.json({
                    success: false,
                    errorType: 'BLOCKED',
                    error: 'FA Full-Time presented a temporary browser security check on automated fixture requests. You can paste your copied fixtures list directly into Match Schedule Import.',
                }, { status: 403 });
            }

            return NextResponse.json({
                success: true,
                matches: uniqueFa,
                fixtures: uniqueFa,
            });
        }

        // For Mitoo URLs, upgrade TeamHist.cfm -> TeamHistAll.cfm (which includes both League and Cup fixtures) and MDX2025 -> MDX2026
        const isMitoo = /mitoofootball\.com|football\.mitoo\.co\.uk/i.test(fetchUrl);
        if (isMitoo) {
            fetchUrl = fetchUrl
                .replace(/football\.mitoo\.co\.uk/i, 'mitoofootball.com')
                .replace(/LeagueCode=MDX2025/i, 'LeagueCode=MDX2026');
            if (/TeamHist\.cfm/i.test(fetchUrl)) {
                fetchUrl = fetchUrl.replace(/TeamHist\.cfm/i, 'TeamHistAll.cfm');
            } else if (/LeagueTab\.cfm/i.test(fetchUrl)) {
                // Fetch LeagueTab to find our club's TeamHist link using fuzzy club matching (handles "Camden United FC" vs "Camden United")
                try {
                    const tabRes = await fetch(fetchUrl, {
                        headers: BROWSER_HEADERS,
                        cache: 'no-store',
                    });
                    if (tabRes.ok) {
                        const tabHtml = await tabRes.text();
                        const $tab = cheerio.load(tabHtml);
                        let teamHref = '';
                        $tab('a').each((_, a) => {
                            const txt = $tab(a).text().trim();
                            const href = $tab(a).attr('href') || '';
                            if (/TeamHist/i.test(href) && isUniversalClubMatch(txt, clubName)) {
                                teamHref = href;
                            }
                        });
                        if (teamHref) {
                            const base = new URL(fetchUrl);
                            fetchUrl = `${base.origin}/${teamHref.replace(/^\//, '').replace(/TeamHist\.cfm/i, 'TeamHistAll.cfm')}`;
                        }
                    }
                } catch {}
            }
        }

        const response = await fetch(fetchUrl, {
            headers: {
                'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
                'Accept-Language': 'en-GB,en;q=0.9',
            },
            cache: 'no-store'
        });

        if (!response.ok) {
            return NextResponse.json({
                success: false,
                error: `Failed to access the league website (HTTP ${response.status}).`
            }, { status: 400 });
        }

        const html = await response.text();
        if (/<title>\s*(Just a moment|Attention Required)/i.test(html)) {
            return NextResponse.json({
                success: false,
                error: `The league website requires a browser CAPTCHA challenge.`
            }, { status: 403 });
        }

        const $ = cheerio.load(html);
        const matches: any[] = [];
        const clubLower = clubName.toLowerCase().trim();
        const clubCore = clubLower.replace(/\bfc\b/g, '').trim();

        const stripBracketNotes = (rawName: string): { clean: string; note: string } => {
            const notes: string[] = [];
            const clean = String(rawName || '')
                .replace(/\[([^\]]+)\]/g, (_m, inner) => {
                    notes.push(String(inner || '').trim());
                    return ' ';
                })
                .replace(/\s+/g, ' ')
                .trim();
            return { clean, note: notes.join(' | ') };
        };

        const isOurClub = (name: string): boolean => {
            const n = stripBracketNotes(name).clean.toLowerCase().trim();
            if (!n) return false;
            if (n === clubLower || (clubCore.length >= 4 && n === clubCore)) return true;
            // Avoid matching "Camden & Islington United" for "Camden United"
            return n.includes(clubLower);
        };

        $('table tr').each((_, row) => {
            const rawCells = $(row).find('td').map((__, td) => $(td).text().trim().replace(/\s+/g, ' ')).get();
            if (rawCells.length < 5 || rawCells.length > 10) return;

            // Skip void matches
            if (rawCells.some(c => /\[\s*void\s*\]|^v$/i.test(c))) return;

            // Check if any cell has a valid date
            let dateIso: string | null = null;
            for (const c of rawCells) {
                const parsed = parseDateToken(c);
                if (parsed) {
                    dateIso = parsed;
                    break;
                }
            }
            if (!dateIso) return;

            // Mitoo TeamHistAll 7-column format:
            // [0] Result ('W'|'D'|'L'|''), [1] Competition ('Premier Division' | 'Middlesex County FA Premier Cup Quarter Final'), [2] HomeTeam, [3] HomeScore, [4] AwayScore, [5] AwayTeam, [6] Date
            // Mitoo TeamHist 6-column format:
            // [0] Result, [1] HomeTeam, [2] HomeScore, [3] AwayScore, [4] AwayTeam, [5] Date
            let compCell = '';
            let homeTeam = '';
            let homeScore = '';
            let awayScore = '';
            let awayTeam = '';

            if (rawCells.length >= 7 && parseDateToken(rawCells[6])) {
                compCell = rawCells[1];
                homeTeam = rawCells[2];
                homeScore = rawCells[3];
                awayScore = rawCells[4];
                awayTeam = rawCells[5];
            } else if (rawCells.length >= 6 && parseDateToken(rawCells[5])) {
                homeTeam = rawCells[1];
                homeScore = rawCells[2];
                awayScore = rawCells[3];
                awayTeam = rawCells[4];
            } else {
                // Fallback generic row
                const clubIdx = rawCells.findIndex(c => isOurClub(c));
                if (clubIdx === -1) return;
                compCell = rawCells.join(' ');
                homeTeam = rawCells[clubIdx];
                const otherTeam = rawCells.find((c, idx) => idx !== clubIdx && c.length > 2 && !parseDateToken(c) && !/^\d+$/.test(c) && !/^(w|d|l|vs?)$/i.test(c) && !/\b(division|cup|trophy|shield)\b/i.test(c));
                if (!otherTeam) return;
                const otherIdx = rawCells.indexOf(otherTeam);
                if (clubIdx < otherIdx) {
                    homeTeam = rawCells[clubIdx];
                    awayTeam = otherTeam;
                } else {
                    homeTeam = otherTeam;
                    awayTeam = rawCells[clubIdx];
                }
            }

            const outcomeCell = /^[WDL]$/i.test((rawCells[0] || '').trim())
                ? rawCells[0].trim().toUpperCase()
                : '';
            const parsedHome = stripBracketNotes(homeTeam);
            const parsedAway = stripBracketNotes(awayTeam);
            const bracketNote = [parsedHome.note, parsedAway.note].filter(Boolean).join(' | ');
            homeTeam = parsedHome.clean;
            awayTeam = parsedAway.clean;

            const weAreHome = isOurClub(homeTeam);
            const weAreAway = isOurClub(awayTeam);
            if (!weAreHome && !weAreAway) return;

            const opponent = (weAreHome ? awayTeam : homeTeam).trim();
            if (!opponent || isOurClub(opponent)) return;

            const competition = /\b(cup|trophy|shield|plate|vase|quarter[\s\-]*finals?|semi[\s\-]*finals?|round\s+\d+)\b/i.test(compCell)
                ? "Cup"
                : (/\b(friendly|pre-season)\b/i.test(compCell) ? "Friendly" : "League");

            let scoreline: string | null = null;
            let result = "Pending";
            if (/^\d+$/.test(homeScore) && /^\d+$/.test(awayScore)) {
                const h = parseInt(homeScore, 10);
                const a = parseInt(awayScore, 10);
                scoreline = `${h} - ${a}`;
                const gf = weAreHome ? h : a;
                const ga = weAreHome ? a : h;
                if (gf > ga) {
                    result = "Win";
                } else if (gf < ga) {
                    result = "Loss";
                } else if (outcomeCell === "W") {
                    result = "Win";
                } else if (outcomeCell === "L") {
                    result = "Loss";
                } else if (/home\s+win\b/i.test(bracketNote)) {
                    result = weAreHome ? "Win" : "Loss";
                } else if (/away\s+win\b/i.test(bracketNote)) {
                    result = weAreAway ? "Win" : "Loss";
                } else {
                    result = "Draw";
                }
            }

            const resolvedSurface = resolveFixtureSurface({
                opponent,
                isHome: weAreHome,
            });

            matches.push({
                date: dateIso,
                time: getDefaultKickoffTime(dateIso),
                opponent,
                is_home: weAreHome,
                result,
                scoreline,
                competition,
                notes: `[Location: ${weAreHome ? "Home" : "Away"}][Surface: ${resolvedSurface}]`
            });
        });

        // Also run Universal Multi-Line & Single-Line Fixture Extractor on this page
        const universalOnPage = extractUniversalClubFixtures(html, clubName, {
            resolveKickoff: dateIso => getDefaultKickoffTime(dateIso),
            resolveSurface: (opponent, isHome) => resolveFixtureSurface({ opponent, isHome }),
        });

        let combinedMatches = mergeFixtureLists(matches, universalOnPage);

        // If the user pasted a League Standings / Table URL that doesn't list fixtures directly on the same page,
        // automatically follow same-site "Fixtures", "Results", or "Fixtures & Results" navigation links!
        if (combinedMatches.length < 3) {
            try {
                const baseOrigin = new URL(fetchUrl).origin;
                const candidateLinks: { url: string; priority: number }[] = [];
                const seenUrls = new Set<string>([fetchUrl]);

                $('a[href]').each((_, el) => {
                    const href = ($(el).attr('href') || '').trim();
                    const label = $(el).text().replace(/\s+/g, ' ').trim();
                    if (!href || href.startsWith('#') || href.startsWith('javascript:') || href.startsWith('mailto:')) {
                        return;
                    }
                    const combinedText = `${label} ${href}`;
                    if (!/\b(fixtures?|results?|schedule|calendar|match[\-\s_]*list)\b/i.test(combinedText)) {
                        return;
                    }
                    try {
                        const resolved = new URL(href, fetchUrl).toString();
                        if (seenUrls.has(resolved)) return;
                        if (new URL(resolved).origin !== baseOrigin) return;
                        const safe = validateExternalLeagueUrl(resolved);
                        if (!safe.ok) return;
                        seenUrls.add(safe.url);
                        const priority = /\bfixtures[\-\s_&/]*results\b/i.test(combinedText)
                            ? 25
                            : /\bfixtures?\b/i.test(label)
                              ? 20
                              : /\bresults?\b/i.test(label)
                                ? 15
                                : 10;
                        candidateLinks.push({ url: safe.url, priority });
                    } catch {}
                });

                candidateLinks.sort((a, b) => b.priority - a.priority);
                const subTargets = candidateLinks.slice(0, 3);
                if (subTargets.length > 0) {
                    const subPages = await Promise.all(
                        subTargets.map(async item => {
                            try {
                                const r = await fetch(item.url, { headers: BROWSER_HEADERS, cache: 'no-store' });
                                if (!r.ok) return '';
                                const t = await r.text();
                                if (/<title>\s*(Just a moment|Attention Required)/i.test(t)) return '';
                                return t;
                            } catch {
                                return '';
                            }
                        })
                    );
                    const discoveredMatches = subPages
                        .filter(Boolean)
                        .flatMap(subHtml =>
                            extractUniversalClubFixtures(subHtml, clubName, {
                                resolveKickoff: dateIso => getDefaultKickoffTime(dateIso),
                                resolveSurface: (opponent, isHome) => resolveFixtureSurface({ opponent, isHome }),
                            })
                        );
                    combinedMatches = mergeFixtureLists(combinedMatches, discoveredMatches);
                }
            } catch {}
        }

        return NextResponse.json({
            success: true,
            matches: combinedMatches,
            fixtures: combinedMatches
        });

    } catch (error: any) {
        return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }
}
