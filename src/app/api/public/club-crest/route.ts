import { NextResponse } from 'next/server';
import { isUniversalClubMatch, normalizeUniversalClubKey } from '@/lib/universal-league-parser';

const crestMemoryCache = new Map<string, string | null>();

function cleanParentClubSearchName(raw: string): string {
    return String(raw || '')
        .replace(/\([^)]*\)/g, ' ')
        .replace(/'[a-zA-Z]'/g, ' ')
        .replace(
            /\b(?:1st|2nd|3rd|4th|first|second|third|reserves?|res|originals?|blues?|youth|mens?|men|ladies|women|xi|b\s+team|a\s+team|u\d{2}|development|dev|seniors?|vets|veterans|lfs)\b/gi,
            ' '
        )
        .replace(/\b(?:f\.?c\.?|a\.?f\.?c\.?)\b/gi, ' ')
        .replace(/\s+\b[mM]\b\s*$/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

function isDisallowedThumb(url: string): boolean {
    if (!url) return true;
    return /(?:flag_of|coat_of_arms|locator|map|stadium|ground|pitch|kit_body|kit_left|kit_right|kit_shorts|soccerball|football_iu|question_book|ambox|commons-logo|red_pog|blue_pog)/i.test(
        url
    );
}

function isVerifiedUkFootballArticle(title: string, extract: string, targetClub: string): boolean {
    const cleanArticleClub = String(title || '')
        .replace(/\s*\((?:football\s+club| English\s+football\s+club|soccer)\)\s*/gi, '')
        .replace(/\s+(?:F\.?C\.?|A\.?F\.?C\.?|Football\s+Club)\s*$/i, '')
        .trim();

    if (!cleanArticleClub) return false;
    if (!isUniversalClubMatch(cleanArticleClub, targetClub)) {
        // Check exact prefix for parent clubs like "Hayes & Yeading" -> "Hayes & Yeading United"
        const normArt = normalizeUniversalClubKey(cleanArticleClub);
        const normTarget = normalizeUniversalClubKey(targetClub);
        if (!normArt || !normTarget) return false;
        if (!normArt.startsWith(normTarget) && !normTarget.startsWith(normArt)) {
            return false;
        }
    }

    const blob = `${title} ${extract}`;
    if (!/\b(?:football\s+club|f\.c\.|a\.f\.c\.|football\s+team|non-league\s+football)\b/i.test(blob)) {
        return false;
    }
    if (
        /\b(?:australian\s+rules|gaelic|rugby|american\s+football|canadian|nigeria|ghana|south\s+africa|india\s+super|major\s+league\s+soccer|brazil|argentina)\b/i.test(
            blob
        )
    ) {
        return false;
    }
    return true;
}

async function searchWikipediaUkClubCrest(cleanedParent: string): Promise<string | null> {
    // MediaWiki Action API with `pilicense=any` returns official non-free & free infobox crests
    // for virtually every English football club from Premier League down to Step 8-10!
    try {
        const searchQuery = `"${cleanedParent}" F.C. football club`;
        const apiUrl =
            `https://en.wikipedia.org/w/api.php?action=query` +
            `&generator=search&gsrsearch=${encodeURIComponent(searchQuery)}&gsrlimit=4` +
            `&prop=pageimages|extracts&piprop=thumbnail&pithumbsize=240&pilicense=any` +
            `&exintro=1&explaintext=1&exsentences=2&format=json`;

        const res = await fetch(apiUrl, {
            headers: {
                'User-Agent': 'ClubFlowOppositionScout/1.0 (https://clubflow.org.uk)',
                Accept: 'application/json',
            },
            next: { revalidate: 86400 },
            signal: AbortSignal.timeout(2800),
        });
        if (!res.ok) return null;
        const data = await res.json();
        const pagesObj = data?.query?.pages;
        if (!pagesObj || typeof pagesObj !== 'object') return null;

        const pages = Object.values(pagesObj) as Array<any>;
        pages.sort((a, b) => (a?.index ?? 99) - (b?.index ?? 99));

        for (const page of pages) {
            const title = String(page?.title || '');
            const extract = String(page?.extract || '');
            const thumb = String(page?.thumbnail?.source || '');
            if (!thumb || isDisallowedThumb(thumb)) continue;
            if (isVerifiedUkFootballArticle(title, extract, cleanedParent)) {
                return thumb;
            }
        }
    } catch {}
    return null;
}

async function lookupSingleUkClubCrest(teamName: string): Promise<string | null> {
    const key = normalizeUniversalClubKey(teamName) || teamName.toLowerCase().trim();
    if (!key) return null;
    if (crestMemoryCache.has(key)) {
        return crestMemoryCache.get(key) ?? null;
    }

    const cleanedParent = cleanParentClubSearchName(teamName);
    if (!cleanedParent || cleanedParent.length < 3) {
        crestMemoryCache.set(key, null);
        return null;
    }

    // 1. Primary: Wikipedia MediaWiki Action API (`pilicense=any`) — covers Step 1 to Step 10 English non-league clubs!
    const wikiCrest = await searchWikipediaUkClubCrest(cleanedParent);
    if (wikiCrest) {
        crestMemoryCache.set(key, wikiCrest);
        return wikiCrest;
    }

    // 2. Fallback: TheSportsDB free Soccer team search (strictly England / UK Soccer clubs)
    const searchCandidates = Array.from(
        new Set([cleanedParent, `${cleanedParent} FC`, teamName.trim()].filter(Boolean))
    ).slice(0, 2);

    for (const candidate of searchCandidates) {
        try {
            const url = `https://www.thesportsdb.com/api/v1/json/3/searchteams.php?t=${encodeURIComponent(candidate)}`;
            const res = await fetch(url, {
                headers: {
                    'User-Agent': 'ClubFlowOppositionScout/1.0',
                    Accept: 'application/json',
                },
                next: { revalidate: 86400 },
                signal: AbortSignal.timeout(2400),
            });
            if (res.ok) {
                const json = await res.json();
                const teams = Array.isArray(json?.teams) ? json.teams : [];
                const match = teams.find((t: any) => {
                    const sport = String(t?.strSport || '').toLowerCase();
                    const country = String(t?.strCountry || '').toLowerCase();
                    const foundName = String(t?.strTeam || '').trim();
                    const badge = t?.strBadge || t?.strTeamBadge || '';
                    if (sport !== 'soccer' || !badge) return false;
                    if (
                        country &&
                        !/^(?:england|united kingdom|uk|wales|scotland|northern ireland|guernsey|jersey|isle of man)$/i.test(
                            country
                        )
                    ) {
                        return false;
                    }
                    return (
                        isUniversalClubMatch(foundName, cleanedParent) ||
                        isUniversalClubMatch(foundName, teamName)
                    );
                });
                const badgeUrl = match?.strBadge || match?.strTeamBadge || null;
                if (badgeUrl) {
                    crestMemoryCache.set(key, String(badgeUrl));
                    return String(badgeUrl);
                }
            }
        } catch {}
    }

    crestMemoryCache.set(key, null);
    return null;
}

export async function POST(req: Request) {
    try {
        const body = await req.json().catch(() => ({}));
        const rawTeams: string[] = Array.isArray(body?.teams)
            ? body.teams
                  .map((t: any) => String(t || '').trim())
                  .filter(Boolean)
                  .slice(0, 28)
            : [];

        if (rawTeams.length === 0) {
            return NextResponse.json({ success: true, badges: {} });
        }

        const badges: Record<string, string> = {};
        const CONCURRENCY = 6;
        for (let i = 0; i < rawTeams.length; i += CONCURRENCY) {
            const chunk = rawTeams.slice(i, i + CONCURRENCY);
            const results = await Promise.all(
                chunk.map(async name => {
                    const url = await lookupSingleUkClubCrest(name);
                    return { name, url };
                })
            );
            for (const item of results) {
                if (item.url) {
                    const norm = normalizeUniversalClubKey(item.name) || item.name.toLowerCase();
                    badges[norm] = item.url;
                }
            }
        }

        return NextResponse.json({ success: true, badges });
    } catch {
        return NextResponse.json({ success: true, badges: {} });
    }
}
