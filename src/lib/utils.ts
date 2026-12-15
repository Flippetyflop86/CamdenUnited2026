import { type ClassValue, clsx } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
    return twMerge(clsx(inputs))
}

export function formatPlayerName(player: any): string {
    if (!player) return "";
    const useNickname = player.useNickname ?? player.use_nickname ?? false;
    const nickname = player.nickname ?? player.nickname ?? "";
    if (useNickname && nickname.trim().length > 0) {
        return nickname.trim();
    }
    const first = player.firstName ?? player.first_name ?? "";
    const last = player.lastName ?? player.last_name ?? "";
    return `${first} ${last}`.trim() || "Unknown Player";
}

export const DEPARTURE_REASONS = [
    "Returned to parent club",
    "Transferred to another club",
    "Released",
    "Left club",
    "Retired",
    "Other",
] as const;

export type DepartureReasonOption = (typeof DEPARTURE_REASONS)[number];

export interface ParsedPlayerDeparture {
    isFormer: boolean;
    departureStatus: "Active" | DepartureReasonOption;
    departureReason?: string;
    departureDate?: string;
    departureNotes?: string;
}

export function parsePlayerDeparture(player: any): ParsedPlayerDeparture {
    if (!player) {
        return { isFormer: false, departureStatus: "Active" };
    }

    // 1. Check already-parsed camelCase fields on mapped Player object
    if (player.departureStatus && player.departureStatus !== "Active") {
        return {
            isFormer: true,
            departureStatus: player.departureStatus,
            departureReason: player.departureReason || player.departureStatus,
            departureDate: player.departureDate,
            departureNotes: player.departureNotes,
        };
    }

    // 2. Check direct database columns (if migration is applied)
    const dbStatus = player.club_status;
    if (dbStatus && dbStatus !== "Active") {
        const reason = player.departure_reason || dbStatus;
        return {
            isFormer: true,
            departureStatus: (DEPARTURE_REASONS.includes(reason as any) ? reason : "Left club") as DepartureReasonOption,
            departureReason: reason,
            departureDate: player.departure_date || undefined,
            departureNotes: player.departure_notes || undefined,
        };
    }

    // 3. Check structured tags in notes column
    const rawNotes: string = typeof player === "string" ? player : (player.notes || "");
    const statusMatch = rawNotes.match(/\[LEFT_STATUS:([^\]]+)\]/);
    if (statusMatch && statusMatch[1] && statusMatch[1] !== "Active") {
        const rawReason = statusMatch[1].trim();
        const dateMatch = rawNotes.match(/\[LEFT_DATE:([^\]]+)\]/);
        const noteMatch = rawNotes.match(/\[LEFT_NOTE:([^\]]+)\]/);
        return {
            isFormer: true,
            departureStatus: (DEPARTURE_REASONS.includes(rawReason as any) ? rawReason : "Left club") as DepartureReasonOption,
            departureReason: rawReason,
            departureDate: dateMatch?.[1]?.trim() || undefined,
            departureNotes: noteMatch?.[1]?.trim() || undefined,
        };
    }

    return { isFormer: false, departureStatus: "Active" };
}

export function isFormerPlayer(player: any): boolean {
    return parsePlayerDeparture(player).isFormer || isPendingPlayerRegistration(player);
}

export function isPendingPlayerRegistration(player: any): boolean {
    if (!player) return false;
    if (typeof player === "object" && player.status === "Pending Approval") return true;
    const rawNotes: string = typeof player === "string" ? player : (player.notes || "");
    return /\[PENDING_REG:1\]/.test(rawNotes);
}

export function normalizeSquadKey(squad?: string | null): string {
    const clean = (squad || "").trim().toLowerCase().replace(/[\s-_]+/g, "");
    if (clean === "firstteam") return "firstteam";
    if (clean === "midweek" || clean === "midweekteam") return "midweek";
    if (clean === "youth" || clean === "youthteam") return "youth";
    return clean;
}

export function findMatchingActiveSquad(
    playerSquadRaw: string | undefined | null,
    activeSquads: string[] | undefined | null
): string | null {
    if (!playerSquadRaw || !activeSquads || activeSquads.length === 0) return null;
    const playerSquadParts = playerSquadRaw
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
    for (const part of playerSquadParts) {
        const partKey = normalizeSquadKey(part);
        const match = activeSquads.find((active) => normalizeSquadKey(active) === partKey);
        if (match) return match;
    }
    return null;
}

export function isPlayerInDeletedSquad(
    playerSquadRaw: string | undefined | null,
    activeSquads: string[] | undefined | null
): boolean {
    if (!playerSquadRaw || !playerSquadRaw.trim()) return false;
    if (!activeSquads || activeSquads.length === 0) return false;
    const trimmed = playerSquadRaw.trim().toLowerCase();
    if (trimmed === "trialist" || trimmed === "all") return false;
    return findMatchingActiveSquad(playerSquadRaw, activeSquads) === null;
}

export function stripDepartureTags(notes?: string): string {
    if (!notes) return "";
    return notes
        .replace(/\[LEFT_STATUS:[^\]]*\]\s*/g, "")
        .replace(/\[LEFT_DATE:[^\]]*\]\s*/g, "")
        .replace(/\[LEFT_NOTE:[^\]]*\]\s*/g, "")
        .trim();
}

export function serializeDepartureToNotes(
    existingNotes: string | undefined,
    departure: { reason: string; date?: string; notes?: string } | null
): string {
    const cleaned = stripDepartureTags(existingNotes);
    if (!departure || !departure.reason || departure.reason === "Active") {
        return cleaned;
    }
    const safeReason = departure.reason.replace(/[\[\]]/g, "").trim();
    const safeDate = (departure.date || "").replace(/[\[\]]/g, "").trim();
    const safeNote = (departure.notes || "").replace(/[\[\]]/g, "").trim();

    let tags = `[LEFT_STATUS:${safeReason}]`;
    if (safeDate) tags += ` [LEFT_DATE:${safeDate}]`;
    if (safeNote) tags += ` [LEFT_NOTE:${safeNote}]`;

    return `${tags} ${cleaned}`.trim();
}

export function getLoanExpiryStatus(loanEndDate?: string): {
    status: "none" | "active" | "expiring_soon" | "expired";
    daysRemaining: number | null;
    label: string;
} {
    if (!loanEndDate) {
        return { status: "none", daysRemaining: null, label: "" };
    }
    const end = new Date(loanEndDate + "T23:59:59");
    if (isNaN(end.getTime())) {
        return { status: "none", daysRemaining: null, label: loanEndDate };
    }
    const now = new Date();
    const diffMs = end.getTime() - now.getTime();
    const diffDays = Math.ceil(diffMs / (1000 * 60 * 60 * 24));
    const formattedDate = end.toLocaleDateString("en-GB", { day: "numeric", month: "short" });

    if (diffDays < 0) {
        return {
            status: "expired",
            daysRemaining: diffDays,
            label: `Loan expired (${formattedDate})`,
        };
    }
    if (diffDays <= 14) {
        return {
            status: "expiring_soon",
            daysRemaining: diffDays,
            label: diffDays === 0 ? `Ends today (${formattedDate})` : `Ends in ${diffDays}d (${formattedDate})`,
        };
    }
    return {
        status: "active",
        daysRemaining: diffDays,
        label: `Until ${formattedDate}`,
    };
}

export function stripInternalPlayerNoteTags(notes?: string): string {
    if (!notes) return "";
    return stripDepartureTags(notes)
        .replace(/\[PIN:\d{4}\]/g, "")
        .replace(/\[FOOT:(Left|Right|Both)\]/g, "")
        .replace(/\[REG:(Standard|Dual|LoanParent|LoanSub)\]/g, "")
        .replace(/\[LOAN_CLUB:[^\]]*\]/g, "")
        .replace(/\[LOAN_END:[^\]]*\]/g, "")
        .replace(/\[INJURY:[^\]]*\]/g, "")
        .replace(/\[OUT_DURATION:[^\]]*\]/g, "")
        .replace(/\[RETURN_DATE:[^\]]*\]/g, "")
        .replace(/\[SUSPENSION_REASON:[^\]]*\]/g, "")
        .replace(/\[SUSPENSION_DURATION:[^\]]*\]/g, "")
        .replace(/\[SUSPENSION_START:[^\]]*\]/g, "")
        .replace(/\[NOTE_DATE:[^\]]*\]/g, "")
        .replace(/\[PENDING_REG:[^\]]*\]/g, "")
        .replace(/\[REG_NONCE:[^\]]*\]/g, "")
        .replace(/\[PHONE:[^\]]*\]/g, "")
        .replace(/\[U18:[01]\]/g, "")
        .replace(/\[GUARDIAN_NAME:[^\]]*\]/g, "")
        .replace(/\[GUARDIAN_EMAIL:[^\]]*\]/g, "")
        .replace(/\[GUARDIAN_PHONE:[^\]]*\]/g, "")
        .trim();
}

export function isYouthU18CompetitionOrSquad(label?: string | null): boolean {
    if (!label) return false;
    // Matches U7-U18, Under 7-Under 18, Youth, Junior, Colts, Minors, Schoolboys/girls (excludes U21/U23 adult dev squads)
    return /\b(?:u[\-\s]?(?:7|8|9|10|11|12|13|14|15|16|17|18)s?|under[\-\s]?(?:7|8|9|10|11|12|13|14|15|16|17|18)s?|youth|juniors?|colts|minors|schoolboys|schoolgirls)\b/i.test(
        label
    );
}

export function computeAgeFromDob(dob?: string | null): number | null {
    if (!dob) return null;
    const birth = new Date(`${String(dob).slice(0, 10)}T00:00:00`);
    if (isNaN(birth.getTime())) return null;
    const today = new Date();
    let age = today.getFullYear() - birth.getFullYear();
    const m = today.getMonth() - birth.getMonth();
    if (m < 0 || (m === 0 && today.getDate() < birth.getDate())) {
        age--;
    }
    return age >= 0 && age <= 100 ? age : null;
}

export function parsePlayerU18Safeguarding(
    player: any,
    clubMode?: "adult" | "youth" | null
): {
    isUnder18: boolean;
    explicitFlag: boolean | null;
    guardianName?: string;
    guardianEmail?: string;
    guardianPhone?: string;
} {
    if (!player) {
        return { isUnder18: clubMode === "youth", explicitFlag: null };
    }
    const rawNotes: string = typeof player === "string" ? player : player.notes || "";
    const tagMatch = rawNotes.match(/\[U18:([01])\]/);
    const explicitFlag = tagMatch ? tagMatch[1] === "1" : null;
    const guardianName =
        (typeof player === "object" && player.guardianName) ||
        rawNotes.match(/\[GUARDIAN_NAME:([^\]]+)\]/)?.[1]?.trim() ||
        undefined;
    const guardianEmail =
        (typeof player === "object" && player.guardianEmail) ||
        rawNotes.match(/\[GUARDIAN_EMAIL:([^\]]+)\]/)?.[1]?.trim() ||
        undefined;
    const guardianPhone =
        (typeof player === "object" && player.guardianPhone) ||
        rawNotes.match(/\[GUARDIAN_PHONE:([^\]]+)\]/)?.[1]?.trim() ||
        undefined;

    const dob = typeof player === "object" ? player.dateOfBirth || player.date_of_birth : null;
    const dobAge = computeAgeFromDob(dob);
    const squadStr = typeof player === "object" ? player.squad || "" : "";

    let isUnder18 = false;
    if (typeof player === "object" && typeof player.isUnder18 === "boolean") {
        isUnder18 = player.isUnder18;
    } else if (dobAge !== null && dobAge < 18) {
        isUnder18 = true;
    } else if (explicitFlag !== null) {
        isUnder18 = explicitFlag;
    } else if (dobAge !== null && dobAge >= 18) {
        isUnder18 = false;
    } else if (isYouthU18CompetitionOrSquad(squadStr) || clubMode === "youth") {
        isUnder18 = true;
    }

    return {
        isUnder18,
        explicitFlag,
        guardianName,
        guardianEmail,
        guardianPhone,
    };
}

export function isPlayerUnder18(
    player: any,
    clubMode?: "adult" | "youth" | null
): boolean {
    return parsePlayerU18Safeguarding(player, clubMode).isUnder18;
}

export function evaluatePlayerAutoReturn(params: {
    medicalStatus?: string | null;
    notes?: string | null;
    holidayEnd?: string | null;
    todayIso: string;
    completedCompetitiveMatchDates?: string[];
}): {
    shouldAutoClear: boolean;
    cleanedNotes: string;
    suspensionProgressLabel?: string;
} {
    const rawNotes = params.notes || "";
    const status = params.medicalStatus || "Available";
    const todayIso = params.todayIso;

    if (status === "Injured" || status === "Doubtful") {
        const retMatch = rawNotes.match(/\[RETURN_DATE:([^\]]+)\]/);
        const retDate = retMatch?.[1]?.trim();
        if (retDate && retDate <= todayIso) {
            return {
                shouldAutoClear: true,
                cleanedNotes: rawNotes
                    .replace(/\[RETURN_DATE:[^\]]*\]\s*/g, "")
                    .replace(/\[INJURY:[^\]]*\]\s*/g, "")
                    .replace(/\[OUT_DURATION:[^\]]*\]\s*/g, "")
                    .trim(),
            };
        }
        return { shouldAutoClear: false, cleanedNotes: rawNotes };
    }

    if (status === "Holiday") {
        if (params.holidayEnd && String(params.holidayEnd).slice(0, 10) < todayIso) {
            return { shouldAutoClear: true, cleanedNotes: rawNotes };
        }
        return { shouldAutoClear: false, cleanedNotes: rawNotes };
    }

    if (status === "Suspended") {
        const retMatch = rawNotes.match(/\[RETURN_DATE:([^\]]+)\]/);
        const retDate = retMatch?.[1]?.trim();
        if (retDate && retDate <= todayIso) {
            return {
                shouldAutoClear: true,
                cleanedNotes: rawNotes
                    .replace(/\[RETURN_DATE:[^\]]*\]\s*/g, "")
                    .replace(/\[SUSPENSION_REASON:[^\]]*\]\s*/g, "")
                    .replace(/\[SUSPENSION_DURATION:[^\]]*\]\s*/g, "")
                    .replace(/\[SUSPENSION_START:[^\]]*\]\s*/g, "")
                    .trim(),
            };
        }

        const durMatch = rawNotes.match(/\[SUSPENSION_DURATION:([^\]]+)\]/);
        const startMatch = rawNotes.match(/\[SUSPENSION_START:([^\]]+)\]/);
        const durStr = durMatch?.[1]?.trim() || "";
        const startIso = startMatch?.[1]?.trim() || "";

        if (durStr) {
            const daysMatch = durStr.match(/(\d+)\s*(day|week)/i);
            if (daysMatch && startIso) {
                const qty = parseInt(daysMatch[1], 10);
                const mult = daysMatch[2].toLowerCase().startsWith("week") ? 7 : 1;
                const d = new Date(`${startIso}T12:00:00Z`);
                if (!isNaN(d.getTime()) && qty > 0) {
                    d.setUTCDate(d.getUTCDate() + qty * mult);
                    const endIso = d.toISOString().split("T")[0];
                    if (endIso <= todayIso) {
                        return {
                            shouldAutoClear: true,
                            cleanedNotes: rawNotes
                                .replace(/\[SUSPENSION_REASON:[^\]]*\]\s*/g, "")
                                .replace(/\[SUSPENSION_DURATION:[^\]]*\]\s*/g, "")
                                .replace(/\[SUSPENSION_START:[^\]]*\]\s*/g, "")
                                .trim(),
                        };
                    }
                }
            } else {
                const gamesMatch = durStr.match(/(\d+)/);
                const totalGames = gamesMatch ? parseInt(gamesMatch[1], 10) : 0;
                if (totalGames > 0 && totalGames <= 20 && startIso) {
                    const dates = params.completedCompetitiveMatchDates || [];
                    const served = dates.filter((d) => d > startIso && d <= todayIso).length;
                    if (served >= totalGames) {
                        return {
                            shouldAutoClear: true,
                            cleanedNotes: rawNotes
                                .replace(/\[SUSPENSION_REASON:[^\]]*\]\s*/g, "")
                                .replace(/\[SUSPENSION_DURATION:[^\]]*\]\s*/g, "")
                                .replace(/\[SUSPENSION_START:[^\]]*\]\s*/g, "")
                                .trim(),
                        };
                    }
                    const left = totalGames - served;
                    return {
                        shouldAutoClear: false,
                        cleanedNotes: rawNotes,
                        suspensionProgressLabel: `${served}/${totalGames} served (${left} ${left === 1 ? "game" : "games"} left)`,
                    };
                }
            }
        }
    }

    return { shouldAutoClear: false, cleanedNotes: rawNotes };
}

export function parsePlayerNoteDate(notes?: string): string | undefined {
    if (!notes) return undefined;
    const match = notes.match(/\[NOTE_DATE:([^\]]+)\]/);
    return match?.[1]?.trim() || undefined;
}

export function formatPlayerNoteDate(rawDate?: string): string {
    if (!rawDate) return "";
    const trimmed = rawDate.trim();
    const parsed = /^\d{4}-\d{2}-\d{2}$/.test(trimmed)
        ? new Date(trimmed + "T00:00:00")
        : new Date(trimmed);
    if (isNaN(parsed.getTime())) return trimmed;
    return parsed.toLocaleDateString("en-GB", {
        day: "numeric",
        month: "short",
        year: "numeric",
    });
}


