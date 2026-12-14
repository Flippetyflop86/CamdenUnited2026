export type FormLetter = 'W' | 'D' | 'L';

export type UniversalStandingRow = {
    position: number;
    team_name: string;
    played: number;
    won: number;
    drawn: number;
    lost: number;
    goals_for: number;
    goals_against: number;
    goal_difference: number;
    points: number;
    form: FormLetter[];
    is_our_club: boolean;
};

export type UniversalDivisionResult = {
    dateIso: string | null;
    homeTeam: string;
    awayTeam: string;
    hs: number;
    as: number;
    seq: number;
};

export function decodeAndCleanText(raw: string): string {
    return String(raw || '')
        .replace(/&amp;/gi, '&')
        .replace(/&nbsp;/gi, ' ')
        .replace(/&#39;|&apos;/gi, "'")
        .replace(/&quot;/gi, '"')
        .replace(/\u00a0/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

export function normalizeUniversalClubKey(raw: string): string {
    return decodeAndCleanText(raw)
        .toLowerCase()
        .replace(/\butd\.?\b/gi, 'united')
        .replace(/\bst\.?\b/gi, 'saint')
        .replace(/\band\b/gi, ' ')
        .replace(/\b(football\s+club|fc|afc|sc|cf|1st\s*xi|first\s*xi|1st\s*team|first\s*team|first|1st|xi|mens|men)\b/gi, ' ')
        .replace(/[^a-z0-9]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

export function isUniversalClubMatch(candidate: string, clubName: string): boolean {
    const c = decodeAndCleanText(candidate).toLowerCase();
    const target = decodeAndCleanText(clubName).toLowerCase();
    if (!c || !target) return false;
    if (c === target) return true;

    const cCore = normalizeUniversalClubKey(candidate);
    const targetCore = normalizeUniversalClubKey(clubName);
    if (targetCore.length >= 3 && cCore === targetCore) return true;

    if (targetCore.length >= 4 && (cCore.startsWith(`${targetCore} `) || targetCore.startsWith(`${cCore} `))) {
        const hasReserveOrYouth =
            /\b(res|reserves|2nds|3rds|b\s*team|dev|development|u\d{2}s?)\b/i.test(candidate) &&
            !/\b(res|reserves|2nds|3rds|b\s*team|dev|development|u\d{2}s?)\b/i.test(clubName);
        if (!hasReserveOrYouth) return true;
    }
    return c.includes(target);
}

export function findMatchingUniversalTeam(rawCandidate: string, teamNames: string[]): string | undefined {
    const cleaned = decodeAndCleanText(rawCandidate).replace(/\*+$/, '').trim();
    if (!cleaned) return undefined;
    const lower = cleaned.toLowerCase();
    const exact = teamNames.find(t => decodeAndCleanText(t).toLowerCase() === lower);
    if (exact) return exact;

    const candKey = normalizeUniversalClubKey(cleaned);
    if (!candKey || candKey.length < 3) return undefined;

    for (const t of teamNames) {
        const tKey = normalizeUniversalClubKey(t);
        if (tKey === candKey) return t;
    }

    // Handle fixed-width <PRE> column truncations (e.g. "WALLINGFORD & CROWMARS" -> "Wallingford & Crowmarsh")
    if (candKey.length >= 14) {
        for (const t of teamNames) {
            const tKey = normalizeUniversalClubKey(t);
            if (tKey.length >= 14 && (tKey.startsWith(candKey) || candKey.startsWith(tKey))) {
                return t;
            }
        }
    }

    const sorted = [...teamNames].sort((a, b) => b.length - a.length);
    for (const t of sorted) {
        if (isUniversalClubMatch(cleaned, t) && isUniversalClubMatch(t, cleaned)) {
            return t;
        }
    }
    return undefined;
}

export function parseUniversalDateKey(raw: string): string | null {
    const longMatch = raw.match(
        /\b(?:(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*,?\s+)?(\d{1,2})(?:st|nd|rd|th)?\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+(\d{4}|\d{2})\b/i
    );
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

export function parseFormTokenList(raw: string): FormLetter[] {
    const trimmed = decodeAndCleanText(raw);
    if (!trimmed) return [];
    // Single word form badges (e.g. "Win", "Draw", "Loss" on stacked mobile widgets)
    if (/^(win|won)$/i.test(trimmed)) return ['W'];
    if (/^(draw|drawn)$/i.test(trimmed)) return ['D'];
    if (/^(loss|lost|defeat)$/i.test(trimmed)) return ['L'];

    // Compact or space/comma/hyphen separated W/D/L tokens (e.g. "W", "W W D L W", "WwWWdw")
    if (/^[WDLwdl][\s,\-|WDLwdl]*$/.test(trimmed)) {
        const letters = trimmed.toUpperCase().replace(/[^WDL]/g, '');
        // Guard against Roman numerals or random single-letter headers when length > 12
        if (letters.length >= 1 && letters.length <= 15) {
            // Single letter 'D' or 'W' or 'L' is valid as a standalone stacked badge
            return letters.split('') as FormLetter[];
        }
    }
    return [];
}

function isHeaderOrNoiseLine(text: string): boolean {
    const t = text.trim();
    if (!t) return true;
    if (/^[\-:|\s=*~]+$/.test(t)) return true;
    if (
        /^(pos|position|rank|#|team|club|squad|played|pl|p|mp|w|d|l|gf|ga|f|a|gd|diff|\+\/\-|pts|points|ppg|form|last\s*\d+|recent\s*form|next|overall|home|away|total|notes?|legend|key)$/i.test(
            t
        )
    ) {
        return true;
    }
    if (
        /^(?:pos|position|rank|#)?\s*(?:team|club)?\s*(?:p|pl|mp|played)\s+(?:w|won)\s+(?:d|drawn)\s+(?:l|lost)\b/i.test(
            t
        )
    ) {
        return true;
    }
    if (/^(?:fa full[\-\s]?time|standings|league table|last updated|date last updated|key:\s*w)/i.test(t)) {
        return true;
    }
    return false;
}

/**
 * Unpacks a numeric stat array (3 to 16+ columns) into standard football standings fields,
 * automatically handling both (GD, PTS) and (PTS, GD) column orderings as well as 13-col Home/Away splits.
 */
export function unpackStatNumbers(
    nums: number[],
    lastTokenHadExplicitSign = false
): {
    played: number;
    won: number;
    drawn: number;
    lost: number;
    goals_for: number;
    goals_against: number;
    goal_difference: number;
    points: number;
} | null {
    if (nums.length < 3) return null;
    let played = 0,
        won = 0,
        drawn = 0,
        lost = 0,
        goals_for = 0,
        goals_against = 0,
        goal_difference = 0,
        points = 0;

    if (nums.length >= 13) {
        const tail8 = nums.slice(-8);
        const head8 = nums.slice(0, 8);
        const slice13 = nums.slice(-13);
        if (
            nums.length >= 16 &&
            tail8[0] === tail8[1] + tail8[2] + tail8[3] &&
            tail8[4] - tail8[5] === tail8[6]
        ) {
            [played, won, drawn, lost, goals_for, goals_against, goal_difference, points] = tail8;
        } else if (
            slice13[0] === slice13[1] + slice13[6] + (slice13[2] + slice13[7]) + (slice13[3] + slice13[8])
        ) {
            played = slice13[0];
            won = slice13[1] + slice13[6];
            drawn = slice13[2] + slice13[7];
            lost = slice13[3] + slice13[8];
            goals_for = slice13[4] + slice13[9];
            goals_against = slice13[5] + slice13[10];
            // Check whether slice13[11] is GD and slice13[12] is PTS, or vice-versa (e.g. ccleague home/away table)
            const expectedGd = goals_for - goals_against;
            if (slice13[12] === expectedGd && slice13[11] !== expectedGd) {
                points = slice13[11];
                goal_difference = slice13[12];
            } else {
                goal_difference = slice13[11];
                points = slice13[12];
            }
        } else if (head8[0] === head8[1] + head8[2] + head8[3] && head8[4] - head8[5] === head8[6]) {
            [played, won, drawn, lost, goals_for, goals_against, goal_difference, points] = head8;
        } else {
            played = slice13[0];
            won = slice13[1] + slice13[6];
            drawn = slice13[2] + slice13[7];
            lost = slice13[3] + slice13[8];
            goals_for = slice13[4] + slice13[9];
            goals_against = slice13[5] + slice13[10];
            goal_difference = slice13[11];
            points = slice13[12];
        }
    } else if (nums.length === 11) {
        played = nums[0];
        won = nums[1] + nums[4];
        drawn = nums[2] + nums[5];
        lost = nums[3] + nums[6];
        goals_for = nums[7];
        goals_against = nums[8];
        goal_difference = nums[9];
        points = nums[10];
    } else if (nums.length >= 8) {
        const s = nums.slice(0, 8);
        played = s[0];
        won = s[1];
        drawn = s[2];
        lost = s[3];
        goals_for = s[4];
        goals_against = s[5];
        const expectedGd = goals_for - goals_against;
        const expectedPts = won * 3 + drawn;
        // Auto-detect (P W D L F A Pts GD) vs standard (P W D L F A GD Pts)
        if (
            (lastTokenHadExplicitSign && s[7] === expectedGd && s[6] !== expectedGd) ||
            (s[7] === expectedGd && Math.abs(s[6] - expectedPts) <= 3 && s[6] !== expectedGd)
        ) {
            points = s[6];
            goal_difference = s[7];
        } else {
            goal_difference = s[6];
            points = s[7];
        }
    } else if (nums.length === 7) {
        played = nums[0];
        won = nums[1];
        drawn = nums[2];
        lost = nums[3];
        goals_for = nums[4];
        goals_against = nums[5];
        goal_difference = goals_for - goals_against;
        points = nums[6];
    } else if (nums.length === 6) {
        played = nums[0];
        won = nums[1];
        drawn = nums[2];
        lost = nums[3];
        const expectedPts = won * 3 + drawn;
        if (lastTokenHadExplicitSign && Math.abs(nums[4] - expectedPts) <= 3 && nums[5] !== expectedPts) {
            points = nums[4];
            goal_difference = nums[5];
        } else {
            goal_difference = nums[4];
            points = nums[5];
        }
    } else if (nums.length === 5) {
        played = nums[0];
        won = nums[1];
        drawn = nums[2];
        lost = nums[3];
        points = nums[4];
    } else if (nums.length === 4) {
        played = nums[0];
        goals_for = nums[1];
        goals_against = nums[2];
        goal_difference = goals_for - goals_against;
        points = nums[3];
    } else if (nums.length === 3) {
        played = nums[0];
        goal_difference = nums[1];
        points = nums[2];
    }

    if (played < 0 || played > 70) return null;
    if (nums.length >= 5 && Math.abs(played - (won + drawn + lost)) > 3) return null;
    return { played, won, drawn, lost, goals_for, goals_against, goal_difference, points };
}

function mergeOrPushStandingRow(
    rows: UniversalStandingRow[],
    candidate: Omit<UniversalStandingRow, 'position' | 'is_our_club'> & { explicitPos?: number },
    clubName: string
) {
    const cleanName = candidate.team_name.replace(/\*+$/, '').trim();
    if (!cleanName || cleanName.length < 2) return;
    if (/^\d+$/.test(cleanName)) return;
    if (isHeaderOrNoiseLine(cleanName)) return;

    const existing = rows.find(
        r =>
            r.team_name.toLowerCase() === cleanName.toLowerCase() ||
            normalizeUniversalClubKey(r.team_name) === normalizeUniversalClubKey(cleanName)
    );

    if (existing) {
        // Merge second detail table (e.g. Home/Away GF & GA table below Summary table)
        if (
            existing.goals_for === 0 &&
            existing.goals_against === 0 &&
            (candidate.goals_for > 0 || candidate.goals_against > 0) &&
            Math.abs(candidate.goals_for - candidate.goals_against - existing.goal_difference) <= 1
        ) {
            existing.goals_for = candidate.goals_for;
            existing.goals_against = candidate.goals_against;
        }
        if (
            existing.won === 0 &&
            existing.drawn === 0 &&
            existing.lost === 0 &&
            candidate.won + candidate.drawn + candidate.lost > 0
        ) {
            existing.won = candidate.won;
            existing.drawn = candidate.drawn;
            existing.lost = candidate.lost;
        }
        if (candidate.form.length > existing.form.length) {
            existing.form = candidate.form;
        }
        return;
    }

    const pos = rows.length + 1;
    rows.push({
        position: pos,
        team_name: cleanName,
        played: candidate.played,
        won: candidate.won,
        drawn: candidate.drawn,
        lost: candidate.lost,
        goals_for: candidate.goals_for,
        goals_against: candidate.goals_against,
        goal_difference: candidate.goal_difference,
        points: candidate.points,
        form: candidate.form,
        is_our_club: Boolean(clubName && isUniversalClubMatch(cleanName, clubName)),
    });
}

/**
 * Universal Multi-Line & Single-Line Standings Reader:
 * Parses pipe-delimited Markdown tables, single-line tab/space/<PRE> tables, AND multi-line
 * stacked div/mobile tables (where Pos, Team Name, Stats, and W/D/L Form badges sit on separate lines),
 * plus automatically extracts any multi-line match results on the same page/paste to populate LAST 5 form.
 */
export function parseUniversalStandings(rawInput: string, clubName = ''): UniversalStandingRow[] {
    if (!rawInput || !rawInput.trim()) return [];
    const rows: UniversalStandingRow[] = [];
    const rawLines = rawInput.split(/\r?\n/);

    // Track whether single-line rows leave trailing multi-line form badges directly underneath them
    let lastCreatedRow: UniversalStandingRow | null = null;

    // Pass 1: Pipe-delimited Markdown rows & single-line tab/space/<PRE> rows (with trailing multi-line W/D/L absorption!)
    const unconsumedLines: string[] = [];

    for (const rawLine of rawLines) {
        const trimmed = rawLine.trim();
        if (!trimmed) continue;

        const strippedMd = decodeAndCleanText(
            trimmed
                .replace(/!\[[^\]]*\]\([^)]+\)/g, ' ')
                .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
        );
        if (!strippedMd) continue;

        // Check if this line is pure W/D/L form badge(s) belonging to the immediately preceding single-line team row
        if (lastCreatedRow && !trimmed.startsWith('|')) {
            const pureForm = parseFormTokenList(strippedMd);
            if (pureForm.length > 0 && lastCreatedRow.form.length < 10) {
                lastCreatedRow.form.push(...pureForm);
                continue;
            }
        }

        // 1A. Pipe-delimited Markdown table row
        if (trimmed.startsWith('|') && trimmed.endsWith('|')) {
            const cells = trimmed
                .slice(1, -1)
                .split('|')
                .map(c =>
                    decodeAndCleanText(
                        c.replace(/!\[[^\]]*\]\([^)]+\)/g, ' ').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
                    )
                )
                .filter(Boolean);

            if (cells.length >= 4 && !cells.every(c => /^[\-:]+$/.test(c))) {
                let inlineForm: FormLetter[] = [];
                let endIdx = cells.length - 1;
                while (endIdx >= 2) {
                    const cand = cells[endIdx].replace(/^\+/, '').replace(/\*+$/, '').trim();
                    if (/^-?\d+$/.test(cand)) break;
                    const fToks = parseFormTokenList(cells[endIdx]);
                    // Require >=2 form tokens when inline in a single pipe cell, or header said Form, so a single 'W'/'D'/'L' club initial isn't misread
                    if (fToks.length >= 2 || (fToks.length === 1 && cells.length >= 9)) {
                        inlineForm = [...fToks, ...inlineForm];
                        endIdx--;
                        continue;
                    }
                    if (/^-?\d+\.\d+$/.test(cand) || /^[\*\-–—]+$/.test(cand)) {
                        endIdx--;
                        continue;
                    }
                    break;
                }

                const numericTail: number[] = [];
                let lastHadSign = false;
                let idx = endIdx;
                while (idx >= 0) {
                    const rawCell = cells[idx].replace(/\*+$/, '').trim();
                    if (/^\d+\s*[\-:]\s*\d+$/.test(rawCell)) {
                        const [f, a] = rawCell.split(/[\-:]/).map(s => parseInt(s.trim(), 10));
                        numericTail.unshift(f, a);
                        idx--;
                        continue;
                    }
                    const compactSigned = rawCell.replace(/^([+\-])\s+(\d+)$/, '$1$2');
                    if (idx === endIdx && /^[+\-]\d+$/.test(compactSigned)) {
                        lastHadSign = true;
                    }
                    const cleanNum = compactSigned.replace(/^\+/, '');
                    if (/^-?\d+$/.test(cleanNum)) {
                        numericTail.unshift(parseInt(cleanNum, 10));
                        idx--;
                    } else {
                        break;
                    }
                }

                const unpacked = unpackStatNumbers(numericTail, lastHadSign);
                const headCells = cells.slice(0, idx + 1);
                if (unpacked && headCells.length >= 1 && headCells.length <= 3) {
                    const teamName = headCells[headCells.length - 1].replace(/^\d+[\.\)]\s*/, '').trim();
                    const beforeLen = rows.length;
                    mergeOrPushStandingRow(rows, { team_name: teamName, ...unpacked, form: inlineForm }, clubName);
                    if (rows.length > beforeLen) {
                        lastCreatedRow = rows[rows.length - 1];
                    }
                    continue;
                }
            }
        }

        // 1B. Single-line tab / space / <PRE> standings row (e.g. "1. NORTH GREENFORD UTD 19 14 3 2 54 21 45 +33" or pasted row)
        // Normalize spaced signs like "+ 5" or "- 9" before tokenizing
        const signNormalized = strippedMd.replace(/([+\-])\s+(\d{1,3})(?=\s|$)/g, '$1$2');
        const tokens = signNormalized.split(/\t+|\s+/).filter(Boolean);
        if (tokens.length >= 5) {
            const nums: number[] = [];
            const inlineForm: FormLetter[] = [];
            let lastHadSign = false;
            let idx = tokens.length - 1;

            while (idx >= 0) {
                const rawTok = tokens[idx].replace(/\*+$/, '');
                if (/^\d+[\-:]\d+$/.test(rawTok) && nums.length > 0) {
                    const [f, a] = rawTok.split(/[\-:]/).map(Number);
                    nums.unshift(f, a);
                    idx--;
                    continue;
                }
                if (nums.length === 0 && /^-?\d+\.\d+$/.test(rawTok)) {
                    // Trailing PPG decimal column
                    idx--;
                    continue;
                }
                if (nums.length === 0 && /^[\-–—]+$/.test(rawTok)) {
                    // Trailing empty form dash "—"
                    idx--;
                    continue;
                }
                if (nums.length === 0) {
                    const fToks = parseFormTokenList(rawTok);
                    if (fToks.length > 0) {
                        inlineForm.unshift(...fToks);
                        idx--;
                        continue;
                    }
                }
                if (/^[+\-]?\d+$/.test(rawTok)) {
                    if (nums.length === 0 && /^[+\-]\d+$/.test(rawTok)) {
                        lastHadSign = true;
                    }
                    nums.unshift(parseInt(rawTok.replace(/^\+/, ''), 10));
                    idx--;
                } else {
                    break;
                }
            }

            if (nums.length >= 3) {
                const leftTokens = tokens.slice(0, idx + 1);
                let nameTokens = leftTokens;
                if (leftTokens.length > 1 && /^#?\d+[\.\)]?$/.test(leftTokens[0])) {
                    nameTokens = leftTokens.slice(1);
                }
                // Drop movement arrows / dashes right after position number (e.g. "1 - North Greenford")
                while (nameTokens.length > 1 && /^[\-–—▲▼↑↓]+$/.test(nameTokens[0])) {
                    nameTokens = nameTokens.slice(1);
                }
                const candidateName = nameTokens.join(' ').replace(/^#?\d+[\.\)]\s*/, '').trim();
                const unpacked = unpackStatNumbers(nums, lastHadSign);
                if (unpacked && candidateName && /[A-Za-z]{2,}/.test(candidateName)) {
                    const beforeLen = rows.length;
                    mergeOrPushStandingRow(
                        rows,
                        { team_name: candidateName, ...unpacked, form: inlineForm },
                        clubName
                    );
                    if (rows.length > beforeLen) {
                        lastCreatedRow = rows[rows.length - 1];
                    }
                    continue;
                }
            }
        }

        lastCreatedRow = null;
        unconsumedLines.push(strippedMd);
    }

    // Pass 2: Multi-Line Block Reader for div-grid / mobile / stacked tables!
    // Handles blocks like:
    //   1
    //   North Greenford United
    //   [optional short code: NGU]
    //   19 14 3 2 54 21 +33 45   (OR vertical one-number-per-line: 19 \n 14 \n 3 \n 2 \n 54 \n 21 \n +33 \n 45)
    //   W \n W \n W \n D \n W
    if (unconsumedLines.length >= 4) {
        let pendingTeamName = '';
        let pendingNums: number[] = [];
        let pendingLastSign = false;
        let pendingForm: FormLetter[] = [];

        const flushPendingBlock = () => {
            if (pendingTeamName && pendingNums.length >= 3) {
                const unpacked = unpackStatNumbers(pendingNums, pendingLastSign);
                if (unpacked) {
                    mergeOrPushStandingRow(
                        rows,
                        { team_name: pendingTeamName, ...unpacked, form: pendingForm },
                        clubName
                    );
                }
            }
            pendingTeamName = '';
            pendingNums = [];
            pendingLastSign = false;
            pendingForm = [];
        };

        for (let i = 0; i < unconsumedLines.length; i++) {
            const line = unconsumedLines[i].trim();
            if (!line) continue;

            // Pure form badge line ("W", "D", "L", "W W D L W", "Win") AFTER a team + stats block
            // Must run before isHeaderOrNoiseLine so single-letter "W"/"D"/"L" badges aren't skipped as column headers!
            if (pendingTeamName && pendingNums.length >= 3) {
                const formToks = parseFormTokenList(line);
                if (formToks.length > 0) {
                    pendingForm.push(...formToks);
                    continue;
                }
            }

            if (isHeaderOrNoiseLine(line)) continue;
            // Skip match fixture/result lines (e.g. "05/12/26", "15:00", "NEXT UP • 12 DEC (H)") so they don't pollute stat numbers
            if (parseUniversalDateKey(line) || /\b\d{1,2}:\d{2}\b/.test(line) || /\bnext\s+up\b/i.test(line)) {
                continue;
            }
            if (/^(?:promotion|play[\-\s]?offs?|relegation)\b/i.test(line)) {
                continue;
            }

            // Pure numeric line (either a standalone rank BEFORE a team name, or 1..13 stat numbers AFTER a team name)
            const signNorm = line.replace(/([+\-])\s+(\d{1,3})(?=\s|$)/g, '$1$2');
            const numTokens = signNorm.split(/\t+|\s+/).filter(Boolean);
            const allNumericOrPpg =
                numTokens.length >= 1 &&
                numTokens.every(
                    t => /^[+\-]?\d+\.?$/.test(t) || /^-?\d+\.\d+$/.test(t) || /^\d+[\-:]\d+$/.test(t)
                );

            if (allNumericOrPpg) {
                // If we already have a complete block (team + >=6 stats, or team + >=3 stats + form) and hit a single rank integer ("2" or "2.") followed by a text line, flush and start next team!
                const nextLine = i + 1 < unconsumedLines.length ? unconsumedLines[i + 1].trim() : '';
                const isSingleRankBeforeText =
                    numTokens.length === 1 &&
                    /^\d{1,2}\.?$/.test(numTokens[0]) &&
                    Boolean(nextLine && /[A-Za-z]{2,}/.test(nextLine) && !isHeaderOrNoiseLine(nextLine) && parseFormTokenList(nextLine).length === 0);

                if (isSingleRankBeforeText && (pendingNums.length >= 3 || !pendingTeamName)) {
                    if (pendingTeamName && pendingNums.length >= 3) {
                        flushPendingBlock();
                    }
                    // Skip the rank token itself; the very next line is the new team name
                    continue;
                }

                if (pendingTeamName) {
                    for (const nt of numTokens) {
                        if (/^-?\d+\.\d+$/.test(nt)) continue; // Skip PPG decimal
                        if (/^\d+[\-:]\d+$/.test(nt)) {
                            const [f, a] = nt.split(/[\-:]/).map(Number);
                            pendingNums.push(f, a);
                            pendingLastSign = false;
                            continue;
                        }
                        const cleanInt = nt.replace(/\.$/, '');
                        if (/^[+\-]?\d+$/.test(cleanInt)) {
                            pendingLastSign = /^[+\-]\d+$/.test(cleanInt);
                            pendingNums.push(parseInt(cleanInt.replace(/^\+/, ''), 10));
                        }
                    }
                }
                continue;
            }

            // Text line (potential Club Name)
            if (/[A-Za-z]{2,}/.test(line) && !/^[\-–—▲▼↑↓]+$/.test(line)) {
                const cleanedName = line.replace(/^#?\d+[\.\)]\s+/, '').trim();
                if (!cleanedName || isHeaderOrNoiseLine(cleanedName)) continue;

                // Ignore 2-4 uppercase letter short-code lines right after a full club name (e.g. "North Greenford United" -> "NGU")
                if (
                    pendingTeamName &&
                    pendingNums.length === 0 &&
                    (/^[A-Z]{2,4}$/.test(cleanedName) ||
                        pendingTeamName.toLowerCase().includes(cleanedName.toLowerCase()))
                ) {
                    continue;
                }

                if (pendingTeamName && pendingNums.length >= 3) {
                    flushPendingBlock();
                }
                pendingTeamName = cleanedName;
                pendingNums = [];
                pendingLastSign = false;
                pendingForm = [];
            }
        }

        flushPendingBlock();
    }

    // Pass 3: Enrich form & missing GF/GA from any single-line or multi-line match results present in the same input!
    if (rows.length > 0) {
        enrichStandingsFromResultsText(rawInput, rows);
    }

    return rows;
}

/**
 * Universal Single-Line & Multi-Line Match Result Block Reader:
 * Extracts division results whether formatted as FA Full-Time links, pipe tables, single-line
 * "Home 2 - 1 Away" strings, OR multi-line blocks where Date, Home Team, Score (or stacked HomeScore / AwayScore),
 * and Away Team sit on separate lines.
 */
export function extractUniversalDivisionResults(
    rawInput: string,
    teamNames: string[]
): UniversalDivisionResult[] {
    if (!rawInput || teamNames.length === 0) return [];
    const results: UniversalDivisionResult[] = [];
    const seenKeys = new Set<string>();
    let seq = 0;

    const pushResult = (
        dateIso: string | null,
        homeRaw: string,
        hs: number,
        as: number,
        awayRaw: string
    ) => {
        if (isNaN(hs) || isNaN(as) || hs < 0 || as < 0 || hs > 40 || as > 40) return;
        const homeTeam = findMatchingUniversalTeam(homeRaw, teamNames);
        const awayTeam = findMatchingUniversalTeam(awayRaw, teamNames);
        if (!homeTeam || !awayTeam || homeTeam === awayTeam) return;
        const dedupeKey = `${dateIso || 'nodate'}__${homeTeam}__${hs}-${as}__${awayTeam}`;
        if (seenKeys.has(dedupeKey)) return;
        seenKeys.add(dedupeKey);
        results.push({ dateIso, homeTeam, awayTeam, hs, as, seq: seq++ });
    };

    const lines = rawInput.split(/\r?\n/);
    let currentDateIso: string | null = null;

    // 1. Single-line link, pipe, and inline "Home 2 - 1 Away" scan
    for (const rawLine of lines) {
        const trimmed = rawLine.trim();
        if (!trimmed) continue;

        const plainForDate = decodeAndCleanText(
            trimmed
                .replace(/!\[[^\]]*\]\([^)]+\)/g, ' ')
                .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
        );
        const lineDate = parseUniversalDateKey(plainForDate);
        if (
            lineDate &&
            plainForDate.length < 48 &&
            !/\d+\s*[\-–]\s*\d+/.test(plainForDate.replace(/\b\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4}\b/g, ''))
        ) {
            currentDateIso = lineDate;
            continue;
        }
        const effectiveDate = lineDate || currentDateIso;

        const linkRegex =
            /\[([^\]]+)\]\([^)]*(?:displayFixture|displayTeam)[^)]*\)[^\n\[]*?\[(\d{1,2})\s*[\-–]\s*(\d{1,2})(?:\s*\([^)]*\))?\]\([^)]*displayFixture[^)]*\)[^\n\[]*?\[([^\]]+)\]\([^)]*(?:displayFixture|displayTeam)[^)]*\)/gi;
        let lMatch: RegExpExecArray | null;
        let matchedViaLinks = false;
        while ((lMatch = linkRegex.exec(trimmed)) !== null) {
            pushResult(effectiveDate, lMatch[1], parseInt(lMatch[2], 10), parseInt(lMatch[3], 10), lMatch[4]);
            matchedViaLinks = true;
        }
        if (matchedViaLinks) continue;

        if (trimmed.includes('|')) {
            const pipeCells = trimmed
                .replace(/^\|/, '')
                .replace(/\|$/, '')
                .split('|')
                .map(c =>
                    decodeAndCleanText(
                        c.replace(/!\[[^\]]*\]\([^)]+\)/g, ' ').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
                    )
                )
                .filter(Boolean);

            for (let i = 0; i < pipeCells.length; i++) {
                const scoreOnly = pipeCells[i].match(/^(\d{1,2})\s*[\-–:]\s*(\d{1,2})(?:\s*(?:AET|HT|FT|pens?.*))?$/i);
                if (scoreOnly && i >= 1 && i + 1 < pipeCells.length) {
                    pushResult(
                        effectiveDate,
                        pipeCells[i - 1],
                        parseInt(scoreOnly[1], 10),
                        parseInt(scoreOnly[2], 10),
                        pipeCells[i + 1]
                    );
                }
            }
        }

        const strippedMeta = plainForDate
            .replace(/\b\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4}\b/g, ' ')
            .replace(
                /\b(?:(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*,?\s+)?\d{1,2}(?:st|nd|rd|th)?\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+(?:\d{4}|\d{2})\b/gi,
                ' '
            )
            .replace(/\b\d{1,2}:\d{2}\b/g, ' ')
            .replace(/^(?:L|Cup|CCFL|League|FT|AET)\s+/i, '')
            .replace(/\s+/g, ' ')
            .trim();

        const inlineScore = strippedMeta.match(
            /^([A-Za-z0-9&'().\-\s]{2,48}?)\s+(\d{1,2})\s*[\-–]\s*(\d{1,2})\s+([A-Za-z0-9&'().\-\s]{2,48})$/
        );
        if (inlineScore) {
            pushResult(
                effectiveDate,
                inlineScore[1],
                parseInt(inlineScore[2], 10),
                parseInt(inlineScore[3], 10),
                inlineScore[4]
            );
        }
    }

    // 2. Multi-line link blocks across newlines (FA Full-Time / Pitchero / LeagueRepublic markdown)
    const multiLineLinkRegex =
        /\[([^\]]+)\]\([^)]*(?:displayFixture|displayTeam|team|club|match|fixture)[^)]*\)(?:[\s\r\n]|!\[[^\]]*\]\([^)]*\)){0,8}\[(\d{1,2})\s*[\-–]\s*(\d{1,2})(?:\s*\([^)]*\))?\]\([^)]*\)(?:[\s\r\n]|!\[[^\]]*\]\([^)]*\)){0,8}\[([^\]]+)\]\([^)]*(?:displayFixture|displayTeam|team|club|match|fixture)[^)]*\)/gi;
    let mlMatch: RegExpExecArray | null;
    while ((mlMatch = multiLineLinkRegex.exec(rawInput)) !== null) {
        const precedingWindow = rawInput.slice(Math.max(0, mlMatch.index - 220), mlMatch.index);
        const plainWindow = decodeAndCleanText(precedingWindow.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1'));
        const windowDates = [
            ...plainWindow.matchAll(
                /\b(?:\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4}|\d{1,2}(?:st|nd|rd|th)?\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+(?:\d{4}|\d{2}))\b/gi
            ),
        ];
        const nearestDateRaw = windowDates.length > 0 ? windowDates[windowDates.length - 1][0] : '';
        const nearestDate = nearestDateRaw ? parseUniversalDateKey(nearestDateRaw) : null;
        pushResult(nearestDate, mlMatch[1], parseInt(mlMatch[2], 10), parseInt(mlMatch[3], 10), mlMatch[4]);
    }

    // 3. Universal Sequential Multi-Line Block Scanner:
    // Handles both:
    //   Pattern A: HomeTeam \n "2 - 1" \n AwayTeam
    //   Pattern B: HomeTeam \n "2" \n "1" \n AwayTeam  (or HomeTeam \n AwayTeam \n "2" \n "1" on Flashscore/SofaScore/Pitchero!)
    const cleanedTokens: { text: string; dateIso: string | null }[] = [];
    let rollingDate: string | null = null;
    for (const rawLine of lines) {
        const plain = decodeAndCleanText(
            rawLine
                .replace(/!\[[^\]]*\]\([^)]+\)/g, ' ')
                .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
        );
        if (!plain) continue;
        if (/^(?:ft|full[\-\s]?time|ht|aet|result|match\s*centre|details|report)$/i.test(plain)) continue;
        const d = parseUniversalDateKey(plain);
        if (d) rollingDate = d;
        cleanedTokens.push({ text: plain, dateIso: d || rollingDate });
    }

    for (let i = 0; i < cleanedTokens.length; i++) {
        const tok = cleanedTokens[i].text;
        if (/\d{1,2}[\/]\d{1,2}[\/]\d{2,4}/.test(tok)) continue;

        // Pattern A: Standalone "2 - 1" score line
        const standaloneScore = tok.match(
            /^(\d{1,2})\s*[\-–:]\s*(\d{1,2})(?:\s*(?:\([^)]*\)|HT.*|AET.*|FT.*|pens?.*))?$/i
        );
        if (standaloneScore && i >= 1 && i + 1 < cleanedTokens.length) {
            const hs = parseInt(standaloneScore[1], 10);
            const as = parseInt(standaloneScore[2], 10);
            const matchedHome =
                findMatchingUniversalTeam(cleanedTokens[i - 1].text, teamNames) ||
                (i >= 2 ? findMatchingUniversalTeam(cleanedTokens[i - 2].text, teamNames) : undefined);
            const matchedAway =
                findMatchingUniversalTeam(cleanedTokens[i + 1].text, teamNames) ||
                (i + 2 < cleanedTokens.length ? findMatchingUniversalTeam(cleanedTokens[i + 2].text, teamNames) : undefined);
            if (matchedHome && matchedAway && matchedHome !== matchedAway) {
                pushResult(cleanedTokens[i].dateIso, matchedHome, hs, as, matchedAway);
                continue;
            }
        }

        // Pattern B: Stacked single-number score lines ("2" on line i, "1" on line i+1)
        if (
            /^\d{1,2}$/.test(tok) &&
            i + 1 < cleanedTokens.length &&
            /^\d{1,2}$/.test(cleanedTokens[i + 1].text)
        ) {
            // Guard against standings stat columns (where 3+ consecutive numbers appear in a row!)
            const prevIsNum = i >= 1 && /^[+\-]?\d+$/.test(cleanedTokens[i - 1].text);
            const next2IsNum = i + 2 < cleanedTokens.length && /^[+\-]?\d+$/.test(cleanedTokens[i + 2].text);
            if (prevIsNum || next2IsNum) continue;

            const hs = parseInt(tok, 10);
            const as = parseInt(cleanedTokens[i + 1].text, 10);

            // Sub-case B1: HomeTeam \n 2 \n 1 \n AwayTeam
            if (i >= 1 && i + 2 < cleanedTokens.length) {
                const homeB1 = findMatchingUniversalTeam(cleanedTokens[i - 1].text, teamNames);
                const awayB1 = findMatchingUniversalTeam(cleanedTokens[i + 2].text, teamNames);
                if (homeB1 && awayB1 && homeB1 !== awayB1) {
                    pushResult(cleanedTokens[i].dateIso, homeB1, hs, as, awayB1);
                    i += 2;
                    continue;
                }
            }

            // Sub-case B2: HomeTeam \n AwayTeam \n 2 \n 1
            if (i >= 2) {
                const homeB2 = findMatchingUniversalTeam(cleanedTokens[i - 2].text, teamNames);
                const awayB2 = findMatchingUniversalTeam(cleanedTokens[i - 1].text, teamNames);
                if (homeB2 && awayB2 && homeB2 !== awayB2) {
                    pushResult(cleanedTokens[i].dateIso, homeB2, hs, as, awayB2);
                    i += 1;
                    continue;
                }
            }
        }
    }

    return results;
}

export function sortUniversalResultsChronologically(
    results: UniversalDivisionResult[]
): UniversalDivisionResult[] {
    if (results.length <= 1) return results;
    let firstDated: string | null = null;
    let lastDated: string | null = null;
    for (const r of results) {
        if (r.dateIso) {
            if (!firstDated) firstDated = r.dateIso;
            lastDated = r.dateIso;
        }
    }
    const sourceIsNewestFirst = !firstDated || !lastDated || firstDated >= lastDated;

    return [...results].sort((a, b) => {
        if (a.dateIso && b.dateIso && a.dateIso !== b.dateIso) {
            return a.dateIso.localeCompare(b.dateIso);
        }
        return sourceIsNewestFirst ? b.seq - a.seq : a.seq - b.seq;
    });
}

export function enrichStandingsFromResultsText(
    resultsText: string,
    teams: {
        team_name: string;
        played: number;
        goals_for: number;
        goals_against: number;
        goal_difference: number;
        form?: FormLetter[];
    }[]
): number {
    if (!resultsText || teams.length === 0) return 0;
    const teamNames = teams.map(t => t.team_name);
    const extracted = extractUniversalDivisionResults(resultsText, teamNames);
    if (extracted.length === 0) return 0;

    const chronological = sortUniversalResultsChronologically(extracted);
    const formMap: Record<string, FormLetter[]> = {};
    const gfMap: Record<string, number> = {};
    const gaMap: Record<string, number> = {};
    const gamesMap: Record<string, number> = {};
    for (const n of teamNames) {
        formMap[n] = [];
        gfMap[n] = 0;
        gaMap[n] = 0;
        gamesMap[n] = 0;
    }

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

    const allMissingGoals = teams.every(t => (t.goals_for || 0) === 0 && (t.goals_against || 0) === 0);

    for (const t of teams) {
        const computedForm = formMap[t.team_name] || [];
        if (computedForm.length > (t.form?.length || 0)) {
            t.form = computedForm;
        }
        if (allMissingGoals && gamesMap[t.team_name] > 0) {
            if (
                gamesMap[t.team_name] === t.played ||
                gfMap[t.team_name] - gaMap[t.team_name] === t.goal_difference
            ) {
                t.goals_for = gfMap[t.team_name];
                t.goals_against = gaMap[t.team_name];
            }
        }
    }

    return extracted.length;
}

export type UniversalClubFixture = {
    date: string;
    time: string;
    opponent: string;
    is_home: boolean;
    result: 'Win' | 'Draw' | 'Loss' | 'Pending';
    scoreline: string | null;
    competition: string;
    notes: string;
};

export function inferSeasonStartYear(rawInput?: string): number {
    if (rawInput) {
        const seasonMatch = rawInput.match(/\b(20\d{2})\s*[\/\-]\s*(?:20)?(\d{2})\b/);
        if (seasonMatch) {
            const startYr = parseInt(seasonMatch[1], 10);
            const endSuffix = parseInt(seasonMatch[2], 10);
            if (endSuffix === (startYr + 1) % 100) {
                return startYr;
            }
        }
    }
    const now = new Date();
    const m = now.getMonth() + 1;
    return m >= 7 ? now.getFullYear() : now.getFullYear() - 1;
}

export function parseSeasonAwareDateKey(raw: string, seasonStartYear: number): string | null {
    const withYear = parseUniversalDateKey(raw);
    if (withYear) return withYear;

    const yearlessMatch = raw.match(
        /\b(?:(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*,?\s+)?(\d{1,2})(?:st|nd|rd|th)?\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/i
    );
    if (yearlessMatch) {
        const dayNum = parseInt(yearlessMatch[1], 10);
        if (dayNum < 1 || dayNum > 31) return null;
        const day = String(dayNum).padStart(2, '0');
        const monthAbbr = yearlessMatch[2].toLowerCase().slice(0, 3);
        const monthMap: Record<string, number> = {
            jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
            jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
        };
        const monthNum = monthMap[monthAbbr];
        if (!monthNum) return null;
        const year = monthNum >= 7 ? seasonStartYear : seasonStartYear + 1;
        return `${year}-${String(monthNum).padStart(2, '0')}-${day}`;
    }
    return null;
}

function defaultKickoffForDateIso(dateIso: string): string {
    try {
        const dt = new Date(`${dateIso}T12:00:00Z`);
        const dow = dt.getUTCDay();
        // Saturday (6) or Sunday (0) -> 15:00; Monday-Friday -> 19:45
        return dow === 0 || dow === 6 ? '15:00' : '19:45';
    } catch {
        return '15:00';
    }
}

function classifyCompetitionLabel(compContext: string): string {
    if (
        /\b(cup|trophy|vase|shield|plate|bowl|memorial|challenge|fa\s+cup|fav|fac|fat|fayc|pcc|msc|hsc|bsc|ssc|quarter[\s\-]*finals?|semi[\s\-]*finals?|round\s+\d+|first\s+round|second\s+round|third\s+round|fourth\s+round|preliminary)\b/i.test(
            compContext
        )
    ) {
        return 'Cup';
    }
    if (/\b(friendly|pre[\-\s]?season|trial)\b/i.test(compContext)) {
        return 'Friendly';
    }
    return 'League';
}

function cleanFixtureTeamToken(raw: string): string {
    return decodeAndCleanText(raw)
        .replace(/^(?:L|Cup|CCFL|League|FT|AET)\s+/i, '')
        .replace(/\(\s*\d{1,2}:\d{2}\s*\)/g, '')
        .replace(/\b\d{1,2}:\d{2}\b/g, '')
        .replace(/\*+$/g, '')
        .replace(/\bUtd\.?\b/g, 'United')
        .replace(/\s+/g, ' ')
        .trim();
}

/**
 * Universal Single-Line & Multi-Line Club Fixture + Result Extractor:
 * Extracts both completed season results AND upcoming scheduled fixtures for `clubName`
 * from FA Full-Time markdown, Combined Counties <PRE> feeds, Mitoo HTML, or generic league tables/div blocks.
 */
export function extractUniversalClubFixtures(
    rawInput: string,
    clubName: string,
    options?: {
        resolveKickoff?: (dateIso: string) => string;
        resolveSurface?: (opponent: string, isHome: boolean) => string;
    }
): UniversalClubFixture[] {
    if (!rawInput || !clubName || !clubName.trim()) return [];

    const seasonStartYear = inferSeasonStartYear(rawInput);
    const fixtureMap = new Map<string, UniversalClubFixture>();

    const recordMatch = (
        dateIso: string | null,
        explicitTime: string | null,
        homeRaw: string,
        awayRaw: string,
        scoreTuple: { h: number; a: number } | null,
        compContext: string
    ) => {
        if (!dateIso) return;
        const homeTeam = cleanFixtureTeamToken(homeRaw);
        const awayTeam = cleanFixtureTeamToken(awayRaw);
        if (!homeTeam || !awayTeam || homeTeam.length < 2 || awayTeam.length < 2) return;
        if (
            /^(?:home|away|team|club|date|time|venue|competition|status|postponed|abandoned|void|tbc|tba|fixtures?|results?)$/i.test(
                homeTeam
            ) ||
            /^(?:home|away|team|club|date|time|venue|competition|status|postponed|abandoned|void|tbc|tba|fixtures?|results?)$/i.test(
                awayTeam
            )
        ) {
            return;
        }
        if (parseSeasonAwareDateKey(homeTeam, seasonStartYear) || parseSeasonAwareDateKey(awayTeam, seasonStartYear)) {
            return;
        }

        const weAreHome = isUniversalClubMatch(homeTeam, clubName);
        const weAreAway = isUniversalClubMatch(awayTeam, clubName);
        if (!weAreHome && !weAreAway) return;
        if (weAreHome && weAreAway) return;

        const opponent = weAreHome ? awayTeam : homeTeam;
        if (!opponent || opponent.length < 2 || isUniversalClubMatch(opponent, clubName)) return;

        let scoreline: string | null = null;
        let result: 'Win' | 'Draw' | 'Loss' | 'Pending' = 'Pending';
        if (
            scoreTuple &&
            !isNaN(scoreTuple.h) &&
            !isNaN(scoreTuple.a) &&
            scoreTuple.h >= 0 &&
            scoreTuple.a >= 0 &&
            scoreTuple.h <= 40 &&
            scoreTuple.a <= 40
        ) {
            scoreline = `${scoreTuple.h} - ${scoreTuple.a}`;
            result = weAreHome
                ? scoreTuple.h > scoreTuple.a
                    ? 'Win'
                    : scoreTuple.h < scoreTuple.a
                      ? 'Loss'
                      : 'Draw'
                : scoreTuple.a > scoreTuple.h
                  ? 'Win'
                  : scoreTuple.a < scoreTuple.h
                    ? 'Loss'
                    : 'Draw';
        }

        const koTime =
            explicitTime ||
            (options?.resolveKickoff ? options.resolveKickoff(dateIso) : defaultKickoffForDateIso(dateIso));
        const surface = options?.resolveSurface ? options.resolveSurface(opponent, weAreHome) : '4G';
        const competition = classifyCompetitionLabel(compContext);

        const entry: UniversalClubFixture = {
            date: dateIso,
            time: koTime,
            opponent,
            is_home: weAreHome,
            result,
            scoreline,
            competition,
            notes: `[Location: ${weAreHome ? 'Home' : 'Away'}][Surface: ${surface}]`,
        };

        const dedupeKey = `${dateIso}__${normalizeUniversalClubKey(opponent) || opponent.toLowerCase()}`;
        const existing = fixtureMap.get(dedupeKey);
        if (!existing || (!existing.scoreline && entry.scoreline)) {
            fixtureMap.set(dedupeKey, entry);
        }
    };

    // Convert raw HTML tags (like <TD>, <TH>, <TR>, <DIV>, <BR>) to clean pipe/line rows while preserving multi-space <PRE> columns
    const preCleaned = rawInput
        .replace(/<!--[\s\S]*?-->/g, '\n')
        .replace(/<(?:script|style|noscript|svg)\b[\s\S]*?<\/(?:script|style|noscript|svg)>/gi, '\n')
        .replace(/<\/(?:td|th)>/gi, ' | ')
        .replace(/<\/?(?:tr|div|p|li|h[1-6]|pre|br|hr)\b[^>]*>/gi, '\n');

    const lines = preCleaned.split(/\r?\n/);
    let currentDateIso: string | null = null;
    let currentCompHeader = 'League';
    const isMetaTimestampLine = (s: string) =>
        /\b(updated|generated|printed|accessed|compiled|as\s+at|as\s+of|current\s+date|report\s+date)\b/i.test(s);

    for (const rawLine of lines) {
        const noHtmlLine = rawLine.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/gi, ' ').replace(/&amp;/gi, '&');
        // Strip fixed-width trailing attendance column (2+ spaces followed by 1-5 digits at end of line) BEFORE collapsing spaces
        const noTrailingAttendance = noHtmlLine.replace(/\s{2,}\d{1,5}\s*$/, '');
        const trimmed = noTrailingAttendance.trim();
        if (!trimmed) continue;

        const plainLine = decodeAndCleanText(
            trimmed
                .replace(/!\[[^\]]*\]\([^)]+\)/g, ' ')
                .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
        );
        if (!plainLine) continue;
        if (isMetaTimestampLine(plainLine) && !isUniversalClubMatch(plainLine, clubName)) continue;

        // Postponed / abandoned / void match rows — skip so P-P never pollutes fixtures
        if (/\b(postponed|abandoned|void|walkover)\b|\bP\s*[\-–]\s*P\b|\bA\s*[\-–]\s*A\b/i.test(plainLine)) {
            const dOnly = parseSeasonAwareDateKey(plainLine, seasonStartYear);
            if (dOnly && plainLine.length < 44 && !isMetaTimestampLine(plainLine)) currentDateIso = dOnly;
            continue;
        }

        const lineDate = parseSeasonAwareDateKey(plainLine, seasonStartYear);
        const plainNoDateOrTime = plainLine
            .replace(/\b\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4}\b/g, ' ')
            .replace(
                /\b(?:(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*,?\s+)?\d{1,2}(?:st|nd|rd|th)?\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*(?:\s+\d{2,4})?\b/gi,
                ' '
            )
            .replace(/\(?\b\d{1,2}:\d{2}\b\)?/g, ' ')
            .replace(/\|/g, ' ')
            .trim();

        // Standalone date header (e.g. "Tuesday 1st December" or "Saturday, 12 December 2026")
        if (
            lineDate &&
            !isMetaTimestampLine(plainLine) &&
            (!plainNoDateOrTime || (!/\b(vs?)\b|\d+\s*[\-–]\s*\d+/i.test(plainNoDateOrTime) && plainLine.length < 48))
        ) {
            currentDateIso = lineDate;
            continue;
        }

        // Competition / Division sub-header (e.g. "Premier Division North", "F.A. Vase - Third Round")
        if (
            !lineDate &&
            plainLine.length < 68 &&
            !/\d+\s*[\-–]\s*\d+/.test(plainLine) &&
            !/\s+(?:v|vs\.?)\s+/i.test(plainLine) &&
            /\b(division|premier|league|cup|vase|trophy|shield|plate|challenge|memorial|combination|round|final)\b/i.test(
                plainLine
            ) &&
            !isUniversalClubMatch(plainLine, clubName)
        ) {
            currentCompHeader = plainLine;
            continue;
        }

        const effectiveDate = lineDate || currentDateIso;
        if (!effectiveDate) continue;

        const timeMatch = plainLine.match(/\(?\b([01]?\d|2[0-3]):([0-5]\d)\b\)?/);
        const explicitTime = timeMatch ? `${timeMatch[1].padStart(2, '0')}:${timeMatch[2]}` : null;
        const compCtx = `${currentCompHeader} ${plainLine}`;

        // 1. Markdown Link-based FA Full-Time rows
        const linkScoreRe =
            /\[([^\]]+)\]\([^)]*(?:displayFixture|displayTeam)[^)]*\)[^\n\[]*?\[(\d{1,2})\s*[\-–]\s*(\d{1,2})(?:\s*\([^)]*\))?\]\([^)]*displayFixture[^)]*\)[^\n\[]*?\[([^\]]+)\]\([^)]*(?:displayFixture|displayTeam)[^)]*\)/i;
        const lScore = trimmed.match(linkScoreRe);
        if (lScore) {
            recordMatch(
                effectiveDate,
                explicitTime,
                lScore[1],
                lScore[4],
                { h: parseInt(lScore[2], 10), a: parseInt(lScore[3], 10) },
                compCtx
            );
            continue;
        }

        const linkVsRe =
            /\[([^\]]+)\]\([^)]*(?:displayFixture|displayTeam)[^)]*\)[^\n\[]*?(?:\[(?:vs?|tbc|\d{1,2}:\d{2}|[\-\s]+)\]\([^)]*displayFixture[^)]*\)|\b(?:vs?|V|VS|\d{1,2}:\d{2})\b)[^\n\[]*?\[([^\]]+)\]\([^)]*(?:displayFixture|displayTeam)[^)]*\)/i;
        const lVs = trimmed.match(linkVsRe);
        if (lVs) {
            recordMatch(effectiveDate, explicitTime, lVs[1], lVs[2], null, compCtx);
            continue;
        }

        // 2. Pipe-delimited Markdown / table rows
        if (trimmed.includes('|')) {
            const cells = trimmed
                .replace(/^\|/, '')
                .replace(/\|$/, '')
                .split('|')
                .map(c =>
                    decodeAndCleanText(
                        c.replace(/!\[[^\]]*\]\([^)]+\)/g, ' ').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
                    )
                )
                .filter(Boolean);

            let handledPipe = false;
            for (let i = 0; i < cells.length; i++) {
                const cScore = cells[i].match(/^(\d{1,2})\s*[\-–]\s*(\d{1,2})(?:\s*(?:AET|HT|FT|pens?.*))?$/i);
                if (cScore && i >= 1 && i + 1 < cells.length) {
                    recordMatch(
                        effectiveDate,
                        explicitTime,
                        cells[i - 1],
                        cells[i + 1],
                        { h: parseInt(cScore[1], 10), a: parseInt(cScore[2], 10) },
                        `${currentCompHeader} ${cells.join(' ')}`
                    );
                    handledPipe = true;
                    break;
                }
                // Two-cell score format (e.g. Mitoo HTML/Markdown: | HomeTeam | 5 | 0 | AwayTeam | Date |)
                if (
                    /^\d{1,2}$/.test(cells[i]) &&
                    i >= 1 &&
                    i + 2 < cells.length &&
                    /^\d{1,2}$/.test(cells[i + 1]) &&
                    !/^[+\-]?\d+$/.test(cells[i - 1]) &&
                    !/^[+\-]?\d+$/.test(cells[i + 2]) &&
                    !parseSeasonAwareDateKey(cells[i - 1], seasonStartYear) &&
                    !parseSeasonAwareDateKey(cells[i + 2], seasonStartYear)
                ) {
                    recordMatch(
                        effectiveDate,
                        explicitTime,
                        cells[i - 1],
                        cells[i + 2],
                        { h: parseInt(cells[i], 10), a: parseInt(cells[i + 1], 10) },
                        `${currentCompHeader} ${cells.join(' ')}`
                    );
                    handledPipe = true;
                    break;
                }
                const cVs = cells[i].match(/^(?:v|vs\.?|tbc|\-|–|\d{1,2}:\d{2})$/i);
                if (cVs && i >= 1 && i + 1 < cells.length && !parseSeasonAwareDateKey(cells[i - 1], seasonStartYear)) {
                    recordMatch(
                        effectiveDate,
                        explicitTime,
                        cells[i - 1],
                        cells[i + 1],
                        null,
                        `${currentCompHeader} ${cells.join(' ')}`
                    );
                    handledPipe = true;
                    break;
                }
            }
            if (!handledPipe) {
                const ourIdx = cells.findIndex(c => isUniversalClubMatch(c, clubName));
                if (ourIdx !== -1) {
                    const prevC = ourIdx > 0 ? cells[ourIdx - 1] : '';
                    const nextC = ourIdx + 1 < cells.length ? cells[ourIdx + 1] : '';
                    const isMeta = (val: string) =>
                        !val ||
                        Boolean(parseSeasonAwareDateKey(val, seasonStartYear)) ||
                        /^\d{1,2}:\d{2}$/.test(val) ||
                        /^(?:l|cup|league|ccfl|f|tbc|w|d)$/i.test(val) ||
                        /\b(division|premier|cup|trophy|vase|shield)\b/i.test(val);
                    if (!isMeta(nextC)) {
                        recordMatch(effectiveDate, explicitTime, cells[ourIdx], nextC, null, `${currentCompHeader} ${cells.join(' ')}`);
                        handledPipe = true;
                    } else if (!isMeta(prevC)) {
                        recordMatch(effectiveDate, explicitTime, prevC, cells[ourIdx], null, `${currentCompHeader} ${cells.join(' ')}`);
                        handledPipe = true;
                    }
                }
            }
            if (handledPipe) continue;
        }

        // 3. Single-line plain text scored or upcoming ("Rayners Lane 2-1 Amersham Town" or "Rayners Lane v Burnham (15:00)")
        const candidateMatchStr = plainNoDateOrTime
            .replace(/^(?:L|Cup|CCFL|League)\s+/i, '')
            .replace(/\s+/g, ' ')
            .trim();

        const inlineScore = candidateMatchStr.match(
            /^([A-Za-z0-9&'().\-\s]{2,48}?)\s+(\d{1,2})\s*[\-–]\s*(\d{1,2})\s+([A-Za-z0-9&'().\-\s]{2,48})$/
        );
        if (inlineScore) {
            recordMatch(
                effectiveDate,
                explicitTime,
                inlineScore[1],
                inlineScore[4],
                { h: parseInt(inlineScore[2], 10), a: parseInt(inlineScore[3], 10) },
                compCtx
            );
            continue;
        }

        const inlineVs = candidateMatchStr.match(
            /^([A-Za-z0-9&'().\-\s]{2,48}?)\s+(?:v|vs\.?)\s+([A-Za-z0-9&'().\-\s]{2,48})$/i
        );
        if (inlineVs) {
            recordMatch(effectiveDate, explicitTime, inlineVs[1], inlineVs[2], null, compCtx);
            continue;
        }
    }

    // 4. Multi-Line Sequential Block Scanner (handles div/mobile stacked layouts: Home \n 2-1/vs/15:00 \n Away, or Home \n 2 \n 1 \n Away)
    const seqTokens: { text: string; dateIso: string | null; comp: string; time: string | null }[] = [];
    let rollingDate: string | null = null;
    let rollingComp = 'League';

    for (const rawLine of lines) {
        const plain = decodeAndCleanText(
            rawLine
                .replace(/<[^>]+>/g, ' ')
                .replace(/!\[[^\]]*\]\([^)]+\)/g, ' ')
                .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
        );
        if (!plain) continue;
        if (isMetaTimestampLine(plain) && !isUniversalClubMatch(plain, clubName)) continue;
        if (/^(?:ft|full[\-\s]?time|ht|aet|result|match\s*centre|details|report)$/i.test(plain)) continue;
        if (/\b(postponed|abandoned|void)\b|\bP\s*[\-–]\s*P\b/i.test(plain)) continue;

        const d = parseSeasonAwareDateKey(plain, seasonStartYear);
        if (
            d &&
            !isMetaTimestampLine(plain) &&
            plain.length < 48 &&
            !/\d+\s*[\-–]\s*\d+/.test(plain.replace(/\b\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4}\b/g, ''))
        ) {
            rollingDate = d;
            continue;
        }
        if (
            !d &&
            plain.length < 68 &&
            !/\d+\s*[\-–]\s*\d+/.test(plain) &&
            !/\s+(?:v|vs\.?)\s+/i.test(plain) &&
            /\b(division|premier|league|cup|vase|trophy|shield|plate|challenge|memorial|round|final)\b/i.test(plain) &&
            !isUniversalClubMatch(plain, clubName)
        ) {
            rollingComp = plain;
            continue;
        }
        const tm = plain.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/);
        seqTokens.push({
            text: plain,
            dateIso: d || rollingDate,
            comp: rollingComp,
            time: tm ? `${tm[1].padStart(2, '0')}:${tm[2]}` : null,
        });
    }

    for (let i = 0; i < seqTokens.length; i++) {
        const tok = seqTokens[i].text;
        const dIso = seqTokens[i].dateIso;
        if (!dIso) continue;

        // 4A. Standalone middle separator: "2 - 1", "v", "vs", or kick-off time "15:00"
        const midScore = tok.match(/^(\d{1,2})\s*[\-–:]\s*(\d{1,2})(?:\s*(?:\([^)]*\)|AET|HT|FT))?$/i);
        if (midScore && !tok.includes(':') && i >= 1 && i + 1 < seqTokens.length) {
            recordMatch(
                dIso,
                seqTokens[i - 1].time || seqTokens[i + 1].time,
                seqTokens[i - 1].text,
                seqTokens[i + 1].text,
                { h: parseInt(midScore[1], 10), a: parseInt(midScore[2], 10) },
                seqTokens[i].comp
            );
            continue;
        }

        const midVsOrTime = tok.match(/^(?:v|vs\.?|\(?\d{1,2}:\d{2}\)?)$/i);
        if (midVsOrTime && i >= 1 && i + 1 < seqTokens.length) {
            const ko = tok.includes(':') ? seqTokens[i].time : seqTokens[i - 1].time || seqTokens[i + 1].time;
            recordMatch(dIso, ko, seqTokens[i - 1].text, seqTokens[i + 1].text, null, seqTokens[i].comp);
            continue;
        }

        // 4B. Stacked single-number scores: Home \n 2 \n 1 \n Away
        if (/^\d{1,2}$/.test(tok) && i + 1 < seqTokens.length && /^\d{1,2}$/.test(seqTokens[i + 1].text)) {
            const prevIsNum = i >= 1 && /^[+\-]?\d+$/.test(seqTokens[i - 1].text);
            const next2IsNum = i + 2 < seqTokens.length && /^[+\-]?\d+$/.test(seqTokens[i + 2].text);
            if (prevIsNum || next2IsNum) continue;

            const hs = parseInt(tok, 10);
            const as = parseInt(seqTokens[i + 1].text, 10);
            if (i >= 1 && i + 2 < seqTokens.length) {
                recordMatch(
                    dIso,
                    seqTokens[i - 1].time,
                    seqTokens[i - 1].text,
                    seqTokens[i + 2].text,
                    { h: hs, a: as },
                    seqTokens[i].comp
                );
            }
        }
    }

    return Array.from(fixtureMap.values()).sort((a, b) => a.date.localeCompare(b.date));
}

export interface PitchingInSplitStat {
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

export interface PitchingInTeamMeta {
    teamName: string;
    teamId: string;
    teamUrl: string | null;
    home: PitchingInSplitStat;
    away: PitchingInSplitStat;
}

export interface PitchingInParsedLeague {
    tenantId: string;
    apiUrl: string;
    leagueName: string;
    divisionName: string;
    tableUrl: string;
    detectedClubName: string | null;
    rows: UniversalStandingRow[];
    teamLinks: Array<{ name: string; url: string }>;
    teamMeta: PitchingInTeamMeta[];
}

export interface PitchingInPlayerAggregate {
    name: string;
    appearances: number;
    goals: number;
    yellowCards: number;
    redCards: number;
    goalsPerGame: number;
}

function buildPitchingInSplit(raw: any): PitchingInSplitStat {
    const played = Number(raw?.played) || 0;
    const won = Number(raw?.wins) || 0;
    const drawn = Number(raw?.draws) || 0;
    const lost = Number(raw?.losses) || 0;
    const goalsFor = Number(raw?.scored) || 0;
    const goalsAgainst = Number(raw?.conceded) || 0;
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
        cleanSheets: 0,
    };
}

/**
 * Parses SSR `window.__REACT_QUERY_STATE__` embedded on Pitching In / Trident League websites
 * (e.g. `isthmian.co.uk`, `thenpl.co.uk`, `southern-football-league.co.uk`), extracting exact
 * division standings, Last 5 chronological form (`W`/`D`/`L`), Home & Away splits, and club IDs.
 */
export function parsePitchingInReactQueryHtml(
    html: string,
    pageUrl: string,
    clubName = ''
): PitchingInParsedLeague | null {
    if (!html || !html.includes('__REACT_QUERY_STATE__')) return null;
    const marker = 'window.__REACT_QUERY_STATE__=';
    const startIdx = html.indexOf(marker);
    if (startIdx < 0) return null;

    const jsonStart = startIdx + marker.length;
    const scriptEnd = html.indexOf('</script>', jsonStart);
    if (scriptEnd < 0) return null;

    const rawJson = html
        .slice(jsonStart, scriptEnd)
        .trim()
        .replace(/;\s*$/, '');

    let rq: any = null;
    try {
        rq = JSON.parse(rawJson);
    } catch {
        return null;
    }

    const queries: any[] = Array.isArray(rq?.queries) ? rq.queries : [];
    if (queries.length === 0) return null;

    const tenantConfig = queries.find(q => Array.isArray(q?.queryKey) && q.queryKey[0] === 'tenant-config')?.state?.data;
    const clubPageData = queries.find(q => Array.isArray(q?.queryKey) && q.queryKey[0] === 'club')?.state?.data;
    const tableQuery = queries.find(
        q =>
            Array.isArray(q?.queryKey) &&
            q.queryKey[0] === 'league-table' &&
            Array.isArray(q?.state?.data?.data) &&
            q.state.data.data.length >= 4
    );
    if (!tableQuery) return null;

    const tableState = tableQuery.state.data;
    const tenantId = String(tenantConfig?.tenantId || '').trim();
    const apiUrl = String(tenantConfig?.env?.apiUrl || '').trim().replace(/\/+$/, '');
    const orgName = String(tenantConfig?.name || '').trim();
    const divisionName = String(
        tableState?.competition?.name || tableState?.competition?.shortName || ''
    ).trim();

    let leagueName = orgName && divisionName
        ? orgName.toLowerCase().includes(divisionName.toLowerCase())
            ? orgName
            : `${orgName} — ${divisionName}`
        : divisionName || orgName || 'League Division';

    let origin = 'https://www.isthmian.co.uk';
    try {
        origin = new URL(pageUrl).origin;
    } catch {}

    const compSlug = String(tableState?.competition?.slug || '').trim();
    const tableUrl = compSlug.startsWith('/') ? `${origin}${compSlug}` : pageUrl;
    const detectedClubName = clubPageData?.fullName ? String(clubPageData.fullName).trim() : null;
    const targetForFlag = clubName || detectedClubName || '';

    const rows: UniversalStandingRow[] = [];
    const teamLinks: Array<{ name: string; url: string }> = [];
    const teamMeta: PitchingInTeamMeta[] = [];

    for (let i = 0; i < tableState.data.length; i++) {
        const entry = tableState.data[i];
        const rawTeamName = String(
            entry?.team?.fullName ||
                entry?.team?.club?.fullName ||
                entry?.team?.shortName ||
                ''
        )
            .replace(/\*+$/, '')
            .trim();
        if (!rawTeamName) continue;

        const pos = Number(entry?.position) || i + 1;
        const tot = entry?.total || {};
        const played = Number(tot.played) || 0;
        const won = Number(tot.wins) || 0;
        const drawn = Number(tot.draws) || 0;
        const lost = Number(tot.losses) || 0;
        const goalsFor = Number(tot.scored) || 0;
        const goalsAgainst = Number(tot.conceded) || 0;
        const goalDiff =
            typeof tot.goalDifference === 'number' ? tot.goalDifference : goalsFor - goalsAgainst;
        const points = typeof entry?.points === 'number' ? entry.points : won * 3 + drawn;

        // `entry.form` is ordered newest -> oldest on Pitching In; reverse to chronological oldest -> newest
        const rawFormArr: any[] = Array.isArray(entry?.form) ? entry.form : [];
        const chronForm: FormLetter[] = [...rawFormArr]
            .reverse()
            .map(f => String(f?.result || '').toUpperCase().trim())
            .filter((ch): ch is FormLetter => ch === 'W' || ch === 'D' || ch === 'L');

        const isOur = Boolean(targetForFlag && isUniversalClubMatch(rawTeamName, targetForFlag));

        rows.push({
            position: pos,
            team_name: rawTeamName,
            played,
            won,
            drawn,
            lost,
            goals_for: goalsFor,
            goals_against: goalsAgainst,
            goal_difference: goalDiff,
            points,
            form: chronForm,
            is_our_club: isOur,
        });

        const clubSlug = String(entry?.team?.club?.slug || '').trim();
        const teamUrl = clubSlug ? `${origin}/clubs/${clubSlug}` : null;
        if (teamUrl) {
            teamLinks.push({ name: rawTeamName, url: teamUrl });
        }

        const teamId = String(entry?.team?.id || entry?.team?._id || '').trim();
        if (teamId) {
            teamMeta.push({
                teamName: rawTeamName,
                teamId,
                teamUrl,
                home: buildPitchingInSplit(entry?.home),
                away: buildPitchingInSplit(entry?.away),
            });
        }
    }

    if (rows.length < 4) return null;

    return {
        tenantId,
        apiUrl,
        leagueName,
        divisionName,
        tableUrl,
        detectedClubName,
        rows,
        teamLinks,
        teamMeta,
    };
}

/**
 * Fetches full-season completed results, upcoming fixtures, and aggregated goalscorers/bookings
 * directly from a Pitching In league's public JSON API (`api.isthmian.co.uk`, `api.thenpl.co.uk`, etc.).
 */
export async function fetchPitchingInTeamSeasonData(
    apiUrl: string,
    tenantId: string,
    teamId: string,
    targetTeamName: string
): Promise<{
    matches: UniversalClubFixture[];
    players: PitchingInPlayerAggregate[];
}> {
    if (!apiUrl || !tenantId || !teamId) {
        return { matches: [], players: [] };
    }

    const fetchJson = async (url: string) => {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 6000);
        try {
            const res = await fetch(url, {
                signal: controller.signal,
                cache: 'no-store',
                headers: {
                    'User-Agent':
                        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
                    Accept: 'application/json',
                    'X-TENANT-ID': tenantId,
                },
            });
            if (!res.ok) return null;
            return await res.json();
        } catch {
            return null;
        } finally {
            clearTimeout(timer);
        }
    };

    const now = new Date();
    const nowYear = now.getUTCFullYear();
    const nowMonth = now.getUTCMonth() + 1; // 1..12
    const seasonStartYear = nowMonth >= 7 ? nowYear : nowYear - 1;
    const seasonStartIso = `${seasonStartYear}-07-01`;
    const daysSinceSeasonStart = Math.max(
        30,
        Math.min(350, Math.ceil((now.getTime() - Date.parse(`${seasonStartIso}T00:00:00Z`)) / 86400000) + 5)
    );

    const [resultsJson, fixturesJson] = await Promise.all([
        fetchJson(
            `${apiUrl}/matches?teamId=${encodeURIComponent(teamId)}&status=result&limit=70&sort=desc&period=Days&periodLimit=-${daysSinceSeasonStart}`
        ),
        fetchJson(
            `${apiUrl}/matches?teamId=${encodeURIComponent(teamId)}&status=fixture&limit=25&period=Days&periodLimit=180`
        ),
    ]);

    const matches: UniversalClubFixture[] = [];
    const seenMatchIds = new Set<string>();
    const playerMap = new Map<
        string,
        { name: string; goals: number; yellowCards: number; redCards: number }
    >();

    const bumpPlayer = (
        rawName: any,
        field: 'goals' | 'yellowCards' | 'redCards'
    ) => {
        const clean = String(rawName || '').replace(/\s+/g, ' ').trim();
        if (!clean || clean.length < 2) return;
        const key = clean.toLowerCase();
        const existing = playerMap.get(key) || {
            name: clean,
            goals: 0,
            yellowCards: 0,
            redCards: 0,
        };
        existing[field] += 1;
        playerMap.set(key, existing);
    };

    const processItem = (item: any, isResult: boolean) => {
        const id = String(item?.id || item?._id || '');
        if (id && seenMatchIds.has(id)) return;
        if (id) seenMatchIds.add(id);

        const dateStr = String(
            item?.date || (typeof item?.dateTime === 'string' ? item.dateTime.slice(0, 10) : '')
        ).trim();
        if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return;
        if (isResult && dateStr < seasonStartIso) return;

        const homeId = String(item?.homeTeam?.id || '');
        const awayId = String(item?.awayTeam?.id || '');
        const homeName = String(
            item?.homeTeam?.fullName || item?.homeTeamName || item?.homeTeam?.club?.fullName || ''
        ).trim();
        const awayName = String(
            item?.awayTeam?.fullName || item?.awayTeamName || item?.awayTeam?.club?.fullName || ''
        ).trim();
        if (!homeName || !awayName) return;

        const isHome =
            homeId === teamId
                ? true
                : awayId === teamId
                  ? false
                  : isUniversalClubMatch(homeName, targetTeamName);
        const opponent = isHome ? awayName : homeName;
        const timeStr = String(item?.time || '15:00').slice(0, 5);
        const compTypeRaw = String(item?.competition?.type || '').toLowerCase();
        const compName = String(item?.competition?.name || item?.competition?.shortName || '').trim();
        const isCup =
            compTypeRaw === 'cup' ||
            (compTypeRaw !== 'league' &&
                /\b(cup|trophy|vase|shield|plate|play[\-\s]?off)\b/i.test(compName));
        const competition = isCup ? 'Cup' : 'League';
        const compTag = compName ? `[CompLabel: ${compName}]` : '';

        if (isResult) {
            const hs = Number(item?.score?.current?.home);
            const as = Number(item?.score?.current?.away);
            if (Number.isNaN(hs) || Number.isNaN(as)) return;
            const gf = isHome ? hs : as;
            const ga = isHome ? as : hs;
            const outcome: 'Win' | 'Draw' | 'Loss' =
                gf > ga ? 'Win' : gf < ga ? 'Loss' : 'Draw';

            matches.push({
                date: dateStr,
                time: timeStr,
                opponent,
                is_home: isHome,
                competition,
                notes: `[Location: ${isHome ? 'Home' : 'Away'}][Surface: Grass]${compTag}`,
                result: outcome,
                scoreline: `${hs}-${as}`,
            });

            const ourTeamSide = isHome ? item?.homeTeam : item?.awayTeam;
            if (Array.isArray(ourTeamSide?.goals)) {
                for (const g of ourTeamSide.goals) {
                    const gType = String(g?.goalType || '').toLowerCase();
                    if (gType.includes('own')) continue;
                    bumpPlayer(g?.player?.name, 'goals');
                }
            }
            if (Array.isArray(ourTeamSide?.yellowCards)) {
                for (const yc of ourTeamSide.yellowCards) {
                    bumpPlayer(yc?.player?.name, 'yellowCards');
                }
            }
            if (Array.isArray(ourTeamSide?.redCards)) {
                for (const rc of ourTeamSide.redCards) {
                    bumpPlayer(rc?.player?.name, 'redCards');
                }
            }
        } else {
            matches.push({
                date: dateStr,
                time: timeStr,
                opponent,
                is_home: isHome,
                competition,
                notes: `[Location: ${isHome ? 'Home' : 'Away'}][Surface: Grass]${compTag}`,
                result: 'Pending',
                scoreline: null,
            });
        }
    };

    for (const item of Array.isArray(resultsJson?.items) ? resultsJson.items : []) {
        processItem(item, true);
    }
    for (const item of Array.isArray(fixturesJson?.items) ? fixturesJson.items : []) {
        processItem(item, false);
    }

    matches.sort((a, b) => a.date.localeCompare(b.date));

    const players: PitchingInPlayerAggregate[] = Array.from(playerMap.values()).map(p => ({
        name: p.name,
        appearances: 0,
        goals: p.goals,
        yellowCards: p.yellowCards,
        redCards: p.redCards,
        goalsPerGame: 0,
    }));

    return { matches, players };
}
