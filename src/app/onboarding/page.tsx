"use client";

import React, { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Image from "next/image";
import Papa from "papaparse";
import imageCompression from "browser-image-compression";
import { useClub, getAccessibleClubPalette } from "@/context/club-context";
import { useAuth } from "@/context/auth-context";
import { supabase } from "@/lib/supabase";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
    trackAnalyticsEvent,
    startOnboardingStepTimer,
    getOnboardingStepDurationSeconds,
} from "@/lib/analytics";
import {
    FORMATIONS,
    FORMATIONS_BY_FORMAT,
    getDisplayPosition,
} from "@/lib/formations";
import {
    ArrowLeft,
    ArrowRight,
    BarChart3,
    Calendar,
    Check,
    CheckCircle2,
    ClipboardList,
    ClipboardPaste,
    Clock,
    Copy,
    FileSpreadsheet,
    Link2,
    Loader2,
    MapPin,
    Pencil,
    Plus,
    Shield,
    ShieldHalf,
    Shirt,
    Sparkles,
    Target,
    Trash2,
    Trophy,
    Upload,
    UserCheck,
    Users,
    X,
} from "lucide-react";

type OnboardingStepId = 1 | 2 | 3 | 4 | 5 | 6 | 7;
type SquadEntryMode = "manual" | "paste" | "csv";
type FormationCode = string;
type PositionGroupKey = "GK" | "DEF" | "MID" | "FWD" | "TBC";

interface OnboardingPlayerRow {
    id: string;
    firstName: string;
    lastName: string;
    position: string;
    squadNumber: number | null;
    squad: string;
}

interface ParsedSquadDraft {
    squadNumber: number | null;
    firstName: string;
    lastName: string;
    position: string;
    email?: string;
    dateOfBirth?: string;
    age?: number | null;
}

const ONBOARDING_ROLES = [
    {
        id: "First-team manager",
        label: "First-team manager",
        description: "Picking the team, running matchdays, leading training and driving results.",
        highlight: "Personalises matchday lineup & selection shortcuts",
    },
    {
        id: "Coach",
        label: "Coach",
        description: "Planning sessions, tracking attendance, developing players and matchday prep.",
        highlight: "Personalises training & pitch preparation tools",
    },
    {
        id: "Club secretary",
        label: "Club secretary",
        description: "Managing fixtures, competitions, player records and matchweek logistics.",
        highlight: "Personalises fixture schedule & squad admin",
    },
    {
        id: "Club administrator",
        label: "Club administrator",
        description: "Overseeing teams, club operations, staff access and wider club organisation.",
        highlight: "Personalises multi-squad & club overview tools",
    },
    {
        id: "Other",
        label: "Other",
        description: "Supporting the club as chairman, player-manager, analyst or volunteer.",
        highlight: "Full access to every ClubFlow feature",
    },
] as const;

const DEFAULT_PRIORITIES_BY_ROLE: Record<string, string[]> = {
    "First-team manager": ["starting_xi", "availability", "opposition"],
    Coach: ["training", "starting_xi", "performance"],
    "Club secretary": ["availability", "club_management", "performance"],
    "Club administrator": ["club_management", "availability", "training"],
    Other: ["starting_xi", "training"],
};

const ONBOARDING_PRIORITIES = [
    {
        id: "starting_xi",
        label: "Getting the starting XI right",
        description: "Build your formation, pick from available players and prepare clear team sheets.",
        incentive: "Replaces paper team sheets",
        icon: ShieldHalf,
    },
    {
        id: "availability",
        label: "Managing player availability",
        description: "Know who is fit, injured or away well before training night and kick-off.",
        incentive: "Ends Friday drop-out chaos",
        icon: UserCheck,
    },
    {
        id: "training",
        label: "Organising training",
        description: "Plan midweek sessions, take attendance in seconds and see commitment trends.",
        incentive: "10-second pitchside register",
        icon: Calendar,
    },
    {
        id: "performance",
        label: "Tracking player performance",
        description: "Keep appearances, goals, assists and Man of the Match records accurate all season.",
        incentive: "Live Golden Boot & MOTM tables",
        icon: Trophy,
    },
    {
        id: "opposition",
        label: "Preparing for opposition",
        description: "Log opposition formations, key threats and set-piece notes before matchday.",
        incentive: "Dressing-room scouting brief",
        icon: Target,
    },
    {
        id: "club_management",
        label: "Managing the wider club",
        description: "Keep squads, staff, kit inventory and club documents organised in one hub.",
        incentive: "One shared staff workspace",
        icon: ClipboardList,
    },
] as const;

const KIT_COLOR_PRESETS = [
    { hex: "#dc2626", name: "Crimson Red" },
    { hex: "#2563eb", name: "Royal Blue" },
    { hex: "#16a34a", name: "Pitch Green" },
    { hex: "#eab308", name: "Amber Gold" },
    { hex: "#7c2d12", name: "Claret" },
    { hex: "#0284c7", name: "Sky Blue" },
    { hex: "#0f172a", name: "Midnight Navy" },
    { hex: "#f8fafc", name: "Classic White" },
];

const TEAM_PRESETS = ["First Team", "Reserves", "Sunday XI", "U18s", "U16s", "U14s", "Women's First Team", "Vets"];
const ADULT_TEAM_PRESETS = ["First Team", "Reserves", "Sunday XI", "U23s", "Women's First Team", "Vets"];
const YOUTH_TEAM_PRESETS = ["U18s", "U16s", "U15s", "U14s", "U13s", "U12s", "U11s", "U10s", "U9s"];
const AWAY_KIT_PRESETS = ["#0f172a", "#f8fafc", "#eab308", "#0284c7", "#dc2626", "#16a34a"];
const GK_KIT_PRESETS = ["#10b981", "#eab308", "#f97316", "#8b5cf6", "#06b6d4", "#1e293b"];

const QUICK_POSITIONS = [
    { code: "GK", label: "GK", group: "GK" },
    { code: "CB", label: "CB", group: "DEF" },
    { code: "RB", label: "RB", group: "DEF" },
    { code: "LB", label: "LB", group: "DEF" },
    { code: "CDM", label: "CDM", group: "MID" },
    { code: "CM", label: "CM", group: "MID" },
    { code: "CAM", label: "CAM", group: "MID" },
    { code: "RW", label: "RW", group: "FWD" },
    { code: "LW", label: "LW", group: "FWD" },
    { code: "ST", label: "ST", group: "FWD" },
] as const;

const WEEK_DAYS_ORDERED = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] as const;
const TRAINING_DAYS = [...WEEK_DAYS_ORDERED, "Flexible"];
const TRAINING_TIME_PRESETS = ["18:30", "19:00", "19:30", "20:00", "20:30", "21:00"];
const MATCHDAY_OPTIONS = [
    { id: "Saturday", label: "Saturday", defaultKo: "15:00", sub: "Afternoon league & cup ties" },
    { id: "Sunday", label: "Sunday", defaultKo: "10:30", sub: "Sunday league & youth football" },
    { id: "Midweek", label: "Midweek", defaultKo: "19:45", sub: "Evening floodlit fixtures" },
];

const KICKOFF_TIME_PRESETS_BY_DAY: Record<string, string[]> = {
    Saturday: ["12:30", "13:00", "13:30", "14:00", "14:30", "15:00"],
    Sunday: ["09:30", "10:00", "10:30", "11:00", "13:00", "14:00"],
    Midweek: ["18:30", "19:00", "19:30", "19:45", "20:00"],
};

function computePreviewMeetTime(koTime: string, offsetMins: number): string {
    if (!koTime || !koTime.includes(":")) return "";
    const [h, m] = koTime.split(":").map((v) => parseInt(v, 10));
    if (isNaN(h) || isNaN(m)) return "";
    let total = h * 60 + m - Math.max(0, offsetMins || 0);
    if (total < 0) total = ((total % 1440) + 1440) % 1440;
    const nh = Math.floor(total / 60) % 24;
    const nm = total % 60;
    return `${String(nh).padStart(2, "0")}:${String(nm).padStart(2, "0")}`;
}

const WORKSPACE_STEPS: { step: OnboardingStepId; shortLabel: string; required: boolean }[] = [
    { step: 2, shortLabel: "Your Club", required: true },
    { step: 3, shortLabel: "Your Role", required: true },
    { step: 4, shortLabel: "Squad", required: false },
    { step: 5, shortLabel: "7-Day Flow", required: false },
    { step: 6, shortLabel: "Priorities", required: false },
    { step: 7, shortLabel: "Ready", required: true },
];

function getClubInitials(name?: string | null): string {
    if (!name) return "CF";
    const words = name
        .replace(/\b(fc|afc|sc|cf|1st|first|xi)\b/gi, "")
        .trim()
        .split(/\s+/)
        .filter(Boolean);
    if (words.length === 0) return name.slice(0, 2).toUpperCase();
    if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
    return (words[0][0] + words[1][0]).toUpperCase();
}

function getPositionGroup(pos?: string): PositionGroupKey {
    const up = (pos || "").toUpperCase().trim();
    if (!up || ["TBC", "UNASSIGNED", "UNKNOWN", "NONE", "-", "?"].includes(up)) return "TBC";
    if (up === "GK" || up.includes("KEEP") || up.includes("GOAL")) return "GK";
    if (
        ["CB", "LCB", "RCB", "RB", "LB", "RWB", "LWB", "DEF"].includes(up) ||
        up.includes("BACK") ||
        up.includes("DEF")
    ) {
        return "DEF";
    }
    if (
        ["ST", "CF", "RW", "LW", "FWD", "ATT", "SS"].includes(up) ||
        up.includes("STRIK") ||
        up.includes("WING") ||
        up.includes("FORW")
    ) {
        return "FWD";
    }
    if (
        ["CDM", "DM", "CM", "CAM", "AM", "RM", "LM", "MID", "MIDFIELDER"].includes(up) ||
        up.includes("MID")
    ) {
        return "MID";
    }
    return "TBC";
}

function normalizePositionString(raw?: string): string {
    const up = (raw || "").trim().toUpperCase();
    if (!up || ["TBC", "UNASSIGNED", "UNKNOWN", "NONE", "-", "?"].includes(up)) return "TBC";
    if (up === "GK" || up.includes("GOALKEEPER") || up.includes("KEEPER")) return "GK";
    if (up === "RWB" || up.includes("RIGHT WING BACK") || up.includes("RIGHT WING-BACK")) return "RWB";
    if (up === "LWB" || up.includes("LEFT WING BACK") || up.includes("LEFT WING-BACK")) return "LWB";
    if (up === "RB" || up.includes("RIGHT BACK") || up.includes("RIGHT-BACK")) return "RB";
    if (up === "LB" || up.includes("LEFT BACK") || up.includes("LEFT-BACK")) return "LB";
    if (up === "CB" || up === "LCB" || up === "RCB" || up === "DEF" || up.includes("CENTRE BACK") || up.includes("CENTER BACK") || up.includes("DEFENDER")) return "CB";
    if (up === "CDM" || up === "DM" || up.includes("DEFENSIVE MID") || up.includes("HOLDING")) return "CDM";
    if (up === "CAM" || up === "AM" || up.includes("ATTACKING MID")) return "CAM";
    if (up === "RM" || up.includes("RIGHT MID")) return "RM";
    if (up === "LM" || up.includes("LEFT MID")) return "LM";
    if (up === "RW" || up.includes("RIGHT WING")) return "RW";
    if (up === "LW" || up.includes("LEFT WING") || up === "WINGER") return "LW";
    if (up === "ST" || up === "CF" || up === "FWD" || up.includes("STRIKER") || up.includes("FORWARD")) return "ST";
    if (["CM", "MID", "MIDFIELDER"].includes(up) || up.includes("MID")) return "CM";
    return "TBC";
}

function buildOnboardingPitchSlots(
    formationName: string
): Array<{ x: number; y: number; role: string; group: "GK" | "DEF" | "MID" | "FWD" }> {
    const rawSlots = FORMATIONS[formationName] || FORMATIONS["4-3-3"] || [];
    return rawSlots.map((pos) => {
        const displayRole = getDisplayPosition(pos.label);
        const grpRaw = getPositionGroup(displayRole);
        const group: "GK" | "DEF" | "MID" | "FWD" = grpRaw === "TBC" ? "MID" : grpRaw;
        // FORMATIONS in src/lib/formations.ts attacks downwards (y=6 GK, y=85 ST).
        // Flip 180deg so GK sits at bottom goal (y~88), RB/RW sit on viewer's right, LB/LW on viewer's left, ST at top.
        const flippedX = Math.max(11, Math.min(89, 100 - pos.x));
        const flippedY = pos.label === "GK" ? 87 : Math.max(14, Math.min(84, 100 - pos.y));
        return {
            x: flippedX,
            y: flippedY,
            role: displayRole,
            group,
        };
    });
}

function computeAgeFromDobStr(dobRaw?: string): { iso?: string; age?: number } {
    if (!dobRaw) return {};
    const trimmed = dobRaw.trim();
    let iso = "";
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
        iso = trimmed;
    } else {
        const ukMatch = trimmed.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/);
        if (ukMatch) {
            const d = ukMatch[1].padStart(2, "0");
            const m = ukMatch[2].padStart(2, "0");
            const y =
                ukMatch[3].length === 2
                    ? Number(ukMatch[3]) > 35
                        ? `19${ukMatch[3]}`
                        : `20${ukMatch[3]}`
                    : ukMatch[3];
            iso = `${y}-${m}-${d}`;
        }
    }
    if (!iso) return {};
    const [y, m, d] = iso.split("-").map(Number);
    if (!y || !m || !d) return {};
    const today = new Date();
    let age = today.getFullYear() - y;
    const md = today.getMonth() + 1 - m;
    if (md < 0 || (md === 0 && today.getDate() < d)) age--;
    if (age < 4 || age > 99) return {};
    return { iso, age };
}

const NOISE_LINE_REGEX =
    /^(players?|squad|team\s*sheet|appearances|goals|assists|position|status|active|registered|search|filter|total|name|first\s*name|last\s*name|surname|no\.?|#|date\s*of\s*birth|dob|actions|edit|select|page\s+\d+|\d{1,2}:\d{2})$/i;

function parseSquadPasteText(raw: string): ParsedSquadDraft[] {
    if (!raw.trim()) return [];
    const lines = raw
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);

    const parsed: ParsedSquadDraft[] = [];
    const posRegex =
        /\b(GK|GOALKEEPER|CB|RB|LB|RWB|LWB|DEF|DEFENDER|CDM|CM|CAM|RM|LM|MID|MIDFIELDER|RW|LW|ST|CF|FWD|FORWARD|WINGER|STRIKER)\b/i;

    for (const line of lines) {
        let cleaned = line
            .replace(/^[•\-*✓✔☑️]+\s*/, "")
            .replace(/\b\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4}\b/g, "")
            .trim();
        if (!cleaned || NOISE_LINE_REGEX.test(cleaned)) continue;

        let squadNumber: number | null = null;
        const numMatch = cleaned.match(/^#?(\d{1,2})[\s.\-:)]+(.*)$/);
        if (numMatch) {
            squadNumber = parseInt(numMatch[1], 10);
            cleaned = numMatch[2].trim();
        }

        let position = "TBC";
        const posMatch = cleaned.match(posRegex);
        if (posMatch) {
            position = normalizePositionString(posMatch[1]);
            cleaned = cleaned
                .replace(
                    /\(\s*(GK|GOALKEEPER|CB|RB|LB|RWB|LWB|DEF|DEFENDER|CDM|CM|CAM|RM|LM|MID|MIDFIELDER|RW|LW|ST|CF|FWD|FORWARD|WINGER|STRIKER)\s*\)/i,
                    ""
                )
                .replace(
                    /[-–—|,:]\s*(GK|GOALKEEPER|CB|RB|LB|RWB|LWB|DEF|DEFENDER|CDM|CM|CAM|RM|LM|MID|MIDFIELDER|RW|LW|ST|CF|FWD|FORWARD|WINGER|STRIKER)\b/i,
                    ""
                )
                .replace(posRegex, "")
                .trim();
        }

        cleaned = cleaned
            .replace(/\s+\d+(\s+\d+)*$/, "")
            .replace(/[-–—|,:()]+$/g, "")
            .replace(/\s+/g, " ")
            .trim();

        if (!cleaned || cleaned.length < 2 || NOISE_LINE_REGEX.test(cleaned)) continue;
        if (!/[a-zA-Z]{2,}/.test(cleaned)) continue;

        let firstName = "";
        let lastName = "";
        if (cleaned.includes(",")) {
            const [left, right] = cleaned.split(",").map((s) => s.trim());
            if (left && right) {
                firstName = right;
                lastName = left;
            }
        }
        if (!firstName) {
            const nameParts = cleaned.split(/\s+/);
            firstName = nameParts[0] || "Player";
            lastName = nameParts.length > 1 ? nameParts.slice(1).join(" ") : "";
        }

        parsed.push({
            squadNumber,
            firstName,
            lastName,
            position,
        });
    }

    return parsed;
}

function getHexLuminance(hex: string): number {
    const clean = (hex || "").replace("#", "").trim();
    const full =
        clean.length === 3
            ? clean
                  .split("")
                  .map((c) => c + c)
                  .join("")
            : clean;
    if (full.length !== 6) return 0;
    const r = parseInt(full.slice(0, 2), 16);
    const g = parseInt(full.slice(2, 4), 16);
    const b = parseInt(full.slice(4, 6), 16);
    if (isNaN(r) || isNaN(g) || isNaN(b)) return 0;
    return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

function getSafeBrandAccent(hex?: string | null): string {
    if (!hex || !/^#[0-9A-Fa-f]{6}$/.test(hex)) return "#e11d48";
    return getHexLuminance(hex) > 0.78 ? "#e11d48" : hex;
}

/**
 * Builds pitch slots for the chosen formation WITHOUT falsely assuming starters or forcing "CM" onto GK/DEF/FWD pegs.
 * Only players explicitly pinned to a slot (or strictly matched when `pinnedSlotPlayers` maps them) appear on pegs,
 * and every peg ALWAYS displays its true tactical formation role (GK, LB, CB, RB, DM, CM, CAM, LW, ST, RW).
 */
function assignPlayersToPitchSlots(
    players: OnboardingPlayerRow[],
    formation: FormationCode,
    pinnedSlotPlayers?: Record<number, string>
): Array<{
    x: number;
    y: number;
    role: string;
    group: "GK" | "DEF" | "MID" | "FWD";
    player: OnboardingPlayerRow | null;
}> {
    const baseSlots = buildOnboardingPitchSlots(formation);
    const byId = new Map(players.map((p) => [p.id, p]));
    return baseSlots.map((s, idx) => {
        const pinnedId = pinnedSlotPlayers?.[idx];
        const pinnedPlayer = pinnedId ? byId.get(pinnedId) || null : null;
        return {
            ...s,
            player: pinnedPlayer,
        };
    });
}

/**
 * Realistic tactical formation pitch preview showing the club's true formation shape,
 * GK & Home Kit shirt colours, and optional click-to-assign starter pegs.
 */
function LiveTacticsPitchPreview({
    players,
    formation,
    shirtHex,
    gkShirtHex = "#10b981",
    compact = false,
    pinnedSlotPlayers,
    activeSlotIndex = null,
    onSelectSlot,
}: {
    players: OnboardingPlayerRow[];
    formation: FormationCode;
    shirtHex: string;
    gkShirtHex?: string;
    compact?: boolean;
    pinnedSlotPlayers?: Record<number, string>;
    activeSlotIndex?: number | null;
    onSelectSlot?: (slotIdx: number) => void;
}) {
    const slots = useMemo(
        () => assignPlayersToPitchSlots(players, formation, pinnedSlotPlayers),
        [players, formation, pinnedSlotPlayers]
    );
    const isLightShirt = getHexLuminance(shirtHex) > 0.62;
    const shirtTextHex = isLightShirt ? "#0f172a" : "#ffffff";
    const isLightGkShirt = getHexLuminance(gkShirtHex) > 0.62;
    const gkTextHex = isLightGkShirt ? "#0f172a" : "#ffffff";

    return (
        <div
            className={`relative w-full rounded-2xl overflow-hidden border border-emerald-900/40 bg-gradient-to-b from-[#14532d] via-[#166534] to-[#14532d] select-none shadow-inner ${
                compact ? "h-48" : "h-64 sm:h-68"
            }`}
        >
            {/* Subtle grass mowing stripes */}
            <div
                className="pointer-events-none absolute inset-0 opacity-20"
                style={{
                    backgroundImage:
                        "repeating-linear-gradient(0deg, rgba(255,255,255,0.09) 0px, rgba(255,255,255,0.09) 22px, transparent 22px, transparent 44px)",
                }}
            />
            {/* Pitch markings */}
            <div className="pointer-events-none absolute inset-2.5 border border-white/25 rounded-xl" />
            <div className="pointer-events-none absolute inset-x-2.5 top-1/2 h-px bg-white/25" />
            <div className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 h-14 w-14 rounded-full border border-white/25" />
            <div className="pointer-events-none absolute left-1/2 bottom-2.5 -translate-x-1/2 w-28 h-9 border-t border-x border-white/25" />
            <div className="pointer-events-none absolute left-1/2 top-2.5 -translate-x-1/2 w-28 h-7 border-b border-x border-white/25" />

            {/* Tactical Slot Tokens — ALWAYS displays true slot role (GK, LB, CB, RB, DM, CM, CAM, LW, ST, RW) */}
            {slots.map((slot, idx) => {
                const filled = Boolean(slot.player);
                const isSelectedSlot = activeSlotIndex === idx;
                const isGk = slot.group === "GK";
                const tokenBg = isGk ? gkShirtHex : shirtHex;
                const tokenFg = isGk ? gkTextHex : shirtTextHex;
                const bottomLabel = slot.player
                    ? (slot.player.lastName || slot.player.firstName).slice(0, 11)
                    : slot.role;
                const circleLabel =
                    slot.player && slot.player.squadNumber !== null
                        ? String(slot.player.squadNumber)
                        : slot.role;

                const WrapperTag = onSelectSlot ? "button" : "div";

                return (
                    <WrapperTag
                        key={`${formation}-${idx}`}
                        {...(onSelectSlot
                            ? {
                                  type: "button" as const,
                                  onClick: () => onSelectSlot(idx),
                                  title: slot.player
                                      ? `${slot.role}: ${slot.player.firstName} ${slot.player.lastName} (tap to change)`
                                      : `Tap to assign a ${slot.role} (optional)`,
                              }
                            : {})}
                        className={`absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center transition-all duration-300 ${
                            onSelectSlot ? "cursor-pointer group" : ""
                        }`}
                        style={{ left: `${slot.x}%`, top: `${slot.y}%` }}
                    >
                        <div
                            className={`rounded-full flex items-center justify-center font-black transition-transform ${
                                compact ? "h-6 w-6 text-[8px]" : "h-7 w-7 sm:h-8 sm:w-8 text-[9px] sm:text-[10px]"
                            } ${
                                isSelectedSlot
                                    ? "ring-3 ring-amber-300 scale-115 shadow-lg"
                                    : filled
                                      ? "shadow-md ring-2 ring-white scale-105"
                                      : "shadow-sm ring-1 ring-white/75 opacity-95 group-hover:scale-108"
                            }`}
                            style={{ backgroundColor: tokenBg, color: tokenFg }}
                        >
                            {circleLabel}
                        </div>
                        {!compact && (
                            <span
                                className={`mt-0.5 px-1.5 py-0 rounded text-[9px] font-bold leading-tight max-w-[74px] truncate ${
                                    filled
                                        ? "bg-zinc-950/90 text-amber-200 border border-amber-300/30"
                                        : "bg-zinc-950/65 text-white/95"
                                }`}
                            >
                                {bottomLabel}
                            </span>
                        )}
                    </WrapperTag>
                );
            })}
        </div>
    );
}

/**
 * Dynamic 7-Day ClubFlow chart — visualises the club's real training days (1, 2, 3+ nights),
 * customisable selection day, matchday, and post-match stats across Mon–Sun.
 */
function MatchweekRhythmChart({
    trainingDays,
    trainingTime,
    matchday,
    selectionDay,
    accentHex,
    compact = false,
}: {
    trainingDays: string[];
    trainingTime: string;
    matchday: string;
    selectionDay?: string;
    accentHex: string;
    compact?: boolean;
}) {
    const resolvedMatchDayName =
        matchday === "Sunday" ? "Sunday" : matchday === "Midweek" ? "Wednesday" : "Saturday";
    const matchDayIdx = WEEK_DAYS_ORDERED.indexOf(resolvedMatchDayName as (typeof WEEK_DAYS_ORDERED)[number]);
    const defaultSelIdx = (matchDayIdx - 2 + 7) % 7;
    const customSelIdx = selectionDay
        ? WEEK_DAYS_ORDERED.indexOf(selectionDay as (typeof WEEK_DAYS_ORDERED)[number])
        : -1;
    const selectionDayIdx = customSelIdx >= 0 ? customSelIdx : defaultSelIdx;
    const reviewDayIdx = (matchDayIdx + 1) % 7;

    const activeTrainingSet = new Set(
        (trainingDays || []).filter((d) => d && d !== "Flexible")
    );

    const bars = WEEK_DAYS_ORDERED.map((dayName, idx) => {
        const isMatch = dayName === resolvedMatchDayName;
        const isTraining = activeTrainingSet.has(dayName);
        const isSelection = idx === selectionDayIdx && !isMatch;
        const isReview = idx === reviewDayIdx && !isMatch && !isTraining && !isSelection;

        if (isMatch) {
            return {
                short: dayName.slice(0, 3),
                heightPct: 100,
                tag: compact ? "Match" : "Matchday",
                detail: "Starting XI & Result",
                color: accentHex,
                active: true,
            };
        }
        if (isTraining && isSelection) {
            return {
                short: dayName.slice(0, 3),
                heightPct: 84,
                tag: compact ? "Train+XI" : "Train + XI",
                detail: "Session & Selection",
                color: "#10b981",
                active: true,
            };
        }
        if (isTraining) {
            return {
                short: dayName.slice(0, 3),
                heightPct: 76,
                tag: compact ? "Train" : "Training",
                detail: trainingTime || "Session",
                color: "#10b981",
                active: true,
            };
        }
        if (isSelection) {
            return {
                short: dayName.slice(0, 3),
                heightPct: 54,
                tag: compact ? "XI" : "Selection",
                detail: "Availability & XI",
                color: "#0ea5e9",
                active: true,
            };
        }
        if (isReview) {
            return {
                short: dayName.slice(0, 3),
                heightPct: 38,
                tag: "Review",
                detail: "Post-match review",
                color: "#f59e0b",
                active: true,
            };
        }
        return {
            short: dayName.slice(0, 3),
            heightPct: 18,
            tag: "Rest",
            detail: "",
            color: "#e4e4e7",
            active: false,
        };
    });

    return (
        <div className="rounded-xl bg-zinc-50 border border-zinc-200/90 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-1.5 text-xs font-extrabold text-zinc-900">
                    <BarChart3
                        className="h-3.5 w-3.5"
                        style={{ color: getAccessibleClubPalette(accentHex).textOnLightHex }}
                    />
                    <span>Your 7-Day ClubFlow</span>
                </div>
                <span className="text-[11px] font-semibold text-zinc-500">
                    {activeTrainingSet.size > 0
                        ? `${activeTrainingSet.size} training ${activeTrainingSet.size === 1 ? "day" : "days"} • ${resolvedMatchDayName} matchday`
                        : `${resolvedMatchDayName} matchday`}
                </span>
            </div>

            <div className={`grid grid-cols-7 gap-1.5 sm:gap-2 items-end pt-2 ${compact ? "h-22" : "h-28"}`}>
                {bars.map((b) => (
                    <div key={b.short} className="flex flex-col items-center justify-end h-full gap-1 min-w-0">
                        {b.active && (
                            <span className="text-[9px] font-extrabold text-zinc-700 truncate max-w-full">
                                {b.tag}
                            </span>
                        )}
                        <div className="w-full flex-1 flex items-end">
                            <div
                                className="w-full rounded-t-lg transition-all duration-300"
                                style={{
                                    height: `${b.heightPct}%`,
                                    backgroundColor: b.color,
                                }}
                            />
                        </div>
                        <span
                            className={`text-[10px] font-bold ${
                                b.active ? "text-zinc-900" : "text-zinc-400"
                            }`}
                        >
                            {b.short}
                        </span>
                    </div>
                ))}
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1 border-t border-zinc-200/70 text-[11px] text-zinc-600">
                <span className="inline-flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-emerald-500" />
                    Training attendance
                </span>
                <span className="inline-flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-sky-500" />
                    Pre-match selection
                </span>
                <span className="inline-flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full" style={{ backgroundColor: accentHex }} />
                    Matchday XI
                </span>
                <span className="inline-flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-amber-500" />
                    Post-match review
                </span>
            </div>
        </div>
    );
}

function fireClubConfettiBurst(rawColors: string[]) {
    if (typeof window === "undefined" || typeof document === "undefined") return;
    const palette = Array.from(
        new Set(
            rawColors
                .map((c) => (c || "").trim())
                .filter((c) => /^#[0-9a-fA-F]{6}$/.test(c))
        )
    );
    if (palette.length === 0) palette.push("#e11d48", "#fbbf24", "#ffffff");
    if (!palette.includes("#fbbf24")) palette.push("#fbbf24");

    const canvas = document.createElement("canvas");
    canvas.style.position = "fixed";
    canvas.style.inset = "0";
    canvas.style.width = "100vw";
    canvas.style.height = "100vh";
    canvas.style.pointerEvents = "none";
    canvas.style.zIndex = "9999";
    document.body.appendChild(canvas);

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = window.innerWidth;
    const height = window.innerHeight;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    const ctx = canvas.getContext("2d");
    if (!ctx) {
        canvas.remove();
        return;
    }
    ctx.scale(dpr, dpr);

    interface Particle {
        x: number;
        y: number;
        vx: number;
        vy: number;
        w: number;
        h: number;
        color: string;
        rot: number;
        vRot: number;
        circle: boolean;
        opacity: number;
    }

    const particles: Particle[] = [];
    const spawnCannon = (originX: number, originY: number, angleBase: number, spread: number, count: number) => {
        for (let i = 0; i < count; i++) {
            const angle = angleBase + (Math.random() - 0.5) * spread;
            const speed = 9 + Math.random() * 14;
            particles.push({
                x: originX,
                y: originY,
                vx: Math.cos(angle) * speed,
                vy: Math.sin(angle) * speed,
                w: 6 + Math.random() * 6,
                h: 4 + Math.random() * 4,
                color: palette[i % palette.length],
                rot: Math.random() * Math.PI * 2,
                vRot: (Math.random() - 0.5) * 0.28,
                circle: i % 5 === 0,
                opacity: 1,
            });
        }
    };

    // Twin bottom tunnel cannons + central kick-off burst
    spawnCannon(width * 0.12, height * 0.92, -Math.PI * 0.36, 0.55, 48);
    spawnCannon(width * 0.88, height * 0.92, -Math.PI * 0.64, 0.55, 48);
    spawnCannon(width * 0.5, height * 0.45, -Math.PI * 0.5, Math.PI * 1.4, 42);

    const start = performance.now();
    const durationMs = 2400;

    const tick = (now: number) => {
        const elapsed = now - start;
        ctx.clearRect(0, 0, width, height);

        let alive = 0;
        for (const p of particles) {
            p.x += p.vx;
            p.y += p.vy;
            p.vy += 0.32; // gravity
            p.vx *= 0.985; // air drag
            p.rot += p.vRot;
            if (elapsed > durationMs * 0.6) {
                p.opacity = Math.max(0, 1 - (elapsed - durationMs * 0.6) / (durationMs * 0.4));
            }
            if (p.opacity <= 0 || p.y > height + 40) continue;
            alive++;

            ctx.save();
            ctx.globalAlpha = p.opacity;
            ctx.translate(p.x, p.y);
            ctx.rotate(p.rot);
            ctx.fillStyle = p.color;
            if (p.circle) {
                ctx.beginPath();
                ctx.arc(0, 0, p.w * 0.45, 0, Math.PI * 2);
                ctx.fill();
            } else {
                ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
            }
            ctx.restore();
        }

        if (elapsed < durationMs && alive > 0) {
            requestAnimationFrame(tick);
        } else {
            canvas.remove();
        }
    };

    requestAnimationFrame(tick);
}

function OnboardingFlowInner() {
    const router = useRouter();
    const searchParams = useSearchParams();
    const isRerun = searchParams.get("rerun") === "1";
    const stepParamRaw = Number(searchParams.get("step") || "0");

    const { settings, isLoaded, updateSettings } = useClub();
    const { user, clubId, isLoading: authLoading } = useAuth();

    const [step, setStep] = useState<OnboardingStepId>(1);
    const [hasHydratedFromServer, setHasHydratedFromServer] = useState(false);
    const [returnToSummary, setReturnToSummary] = useState(false);
    const [isSaving, setIsSaving] = useState(false);
    const [stepError, setStepError] = useState<string | null>(null);

    // Step 2: About Your Club & Kit Customisation
    const [clubName, setClubName] = useState("");
    const [logoPreview, setLogoPreview] = useState<string | null>(null);
    const [primaryColor, setPrimaryColor] = useState("#e11d48");
    const [homeKitShirt, setHomeKitShirt] = useState("#dc2626");
    const [awayKitShirt, setAwayKitShirt] = useState("#0f172a");
    const [gkKitColor, setGkKitColor] = useState("#10b981");
    const [clubMode, setClubMode] = useState<"adult" | "youth">("adult");
    const [paysPlayersOrStaff, setPaysPlayersOrStaff] = useState<boolean>(false);
    const [leagueUrlInput, setLeagueUrlInput] = useState("");
    const [isSyncingLeagueUrl, setIsSyncingLeagueUrl] = useState(false);
    const [leagueSyncSummary, setLeagueSyncSummary] = useState<{
        type: "success" | "error";
        text: string;
    } | null>(null);
    const [showLeaguePasteBox, setShowLeaguePasteBox] = useState(false);
    const [rawLeagueTablePaste, setRawLeagueTablePaste] = useState("");
    const [extractedSwatches, setExtractedSwatches] = useState<string[]>([]);
    const [location, setLocation] = useState("");
    const [competition, setCompetition] = useState("");
    const [teamName, setTeamName] = useState("First Team");
    const [isUploadingBadge, setIsUploadingBadge] = useState(false);

    // Step 3: Your Role
    const [selectedRole, setSelectedRole] = useState<string>("First-team manager");
    const [customRoleLabel, setCustomRoleLabel] = useState<string>("");

    // Step 4: Build Your Squad + Formation Tactics Preview
    const [preferredFormation, setPreferredFormation] = useState<FormationCode>("4-3-3");
    const [showAllFormations, setShowAllFormations] = useState<boolean>(false);
    const [squadEntryMode, setSquadEntryMode] = useState<SquadEntryMode>("manual");
    const [existingPlayers, setExistingPlayers] = useState<OnboardingPlayerRow[]>([]);
    const [isLoadingPlayers, setIsLoadingPlayers] = useState(false);
    const [manualPlayerName, setManualPlayerName] = useState("");
    const [manualPosition, setManualPosition] = useState("TBC");
    const [rosterPositionFilter, setRosterPositionFilter] = useState<string>("ALL");
    const [pinnedSlotPlayers, setPinnedSlotPlayers] = useState<Record<number, string>>({});
    const [activePitchSlotIdx, setActivePitchSlotIdx] = useState<number | null>(null);
    const [confirmDeleteAllSquad, setConfirmDeleteAllSquad] = useState<boolean>(false);
    const [isDeletingAllSquad, setIsDeletingAllSquad] = useState<boolean>(false);
    const [manualSquadNumber, setManualSquadNumber] = useState("");
    const [isAddingSinglePlayer, setIsAddingSinglePlayer] = useState(false);
    const [deletingPlayerId, setDeletingPlayerId] = useState<string | null>(null);

    const [rawSquadPaste, setRawSquadPaste] = useState("");
    const [csvStagedPlayers, setCsvStagedPlayers] = useState<ParsedSquadDraft[]>([]);
    const [isBulkImporting, setIsBulkImporting] = useState(false);
    const [squadFeedback, setSquadFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);

    // Step 5: Your 7-Day ClubFlow & Matchday Rules
    const [normalTrainingDays, setNormalTrainingDays] = useState<string[]>([]);
    const [normalTrainingTime, setNormalTrainingTime] = useState<string>("19:30");
    const [normalMatchday, setNormalMatchday] = useState<string>("Saturday");
    const [normalKickOffTime, setNormalKickOffTime] = useState<string>("15:00");
    const [hasCustomKickOffTime, setHasCustomKickOffTime] = useState<boolean>(false);
    const [detectedLeagueKickOff, setDetectedLeagueKickOff] = useState<string | null>(null);
    const [normalSelectionDay, setNormalSelectionDay] = useState<string>("Thursday");
    const [hasCustomSelectionDay, setHasCustomSelectionDay] = useState<boolean>(false);
    const [autoCreateWeeklyTraining, setAutoCreateWeeklyTraining] = useState<boolean>(false);
    const [homeMeetOffsetMinutes, setHomeMeetOffsetMinutes] = useState<number>(60);
    const [awayMeetOffsetMinutes, setAwayMeetOffsetMinutes] = useState<number>(75);
    const [matchdayRulesNote, setMatchdayRulesNote] = useState<string>("");

    // Step 6: Your Priorities
    const [selectedPriorities, setSelectedPriorities] = useState<string[]>([]);
    const [hasCustomizedPriorities, setHasCustomizedPriorities] = useState(false);

    // Step 7: Final Workspace Review & Launch
    const [isWalkingOut, setIsWalkingOut] = useState(false);

    const badgeInputRef = useRef<HTMLInputElement>(null);
    const csvInputRef = useRef<HTMLInputElement>(null);
    const manualNameInputRef = useRef<HTMLInputElement>(null);
    const onboardingFlowStartRef = useRef<number>(Date.now());

    const clubPalette = useMemo(() => getAccessibleClubPalette(primaryColor), [primaryColor]);
    const accentHex = clubPalette.buttonBgHex;
    const accentFgHex = clubPalette.buttonTextHex;
    const accentTextHex = clubPalette.textOnLightHex;
    const accentFillStyle: React.CSSProperties = {
        backgroundColor: accentHex,
        color: accentFgHex,
        ...(clubPalette.useDarkForeground
            ? { boxShadow: "inset 0 0 0 1px rgba(15, 23, 42, 0.16)" }
            : {}),
    };

    // Redirect unauthenticated visitors to signup, and already-onboarded users (unless rerunning or walking out) to dashboard
    useEffect(() => {
        if (authLoading || !isLoaded) return;
        if (!user) {
            router.replace("/signup");
            return;
        }
        if (settings.isOnboarded && !isRerun && !isWalkingOut) {
            router.replace("/dashboard");
        }
    }, [authLoading, isLoaded, user, settings.isOnboarded, isRerun, isWalkingOut, router]);

    // Hydrate form state and saved onboarding step from server-backed ClubContext once loaded
    useEffect(() => {
        if (authLoading || !isLoaded || !user || hasHydratedFromServer) return;

        const initialName =
            settings.name && settings.name !== "My Club"
                ? settings.name
                : (user.user_metadata?.club_name as string) || "";
        setClubName(initialName);
        setLogoPreview(settings.logo || null);
        setPrimaryColor(settings.primaryColor || "#e11d48");
        setHomeKitShirt(
            settings.homeKitShirt && settings.homeKitShirt !== "#ffffff"
                ? settings.homeKitShirt
                : settings.primaryColor || "#dc2626"
        );
        if (settings.awayKitShirt) {
            setAwayKitShirt(settings.awayKitShirt);
        }
        if (settings.gkKitColor) {
            setGkKitColor(settings.gkKitColor);
        }
        if (settings.clubMode === "youth" || settings.clubMode === "adult") {
            setClubMode(settings.clubMode);
        } else if ((settings.enabledMatchFormats || []).length > 1) {
            setClubMode("youth");
        }
        setPaysPlayersOrStaff(Boolean(settings.contractsEnabled));
        if (settings.leagueUrl) {
            setLeagueUrlInput(settings.leagueUrl);
        }
        setLocation(settings.location || settings.homeGround || "");
        setCompetition(
            settings.defaultCompetition && settings.defaultCompetition !== "League"
                ? settings.defaultCompetition
                : ""
        );
        setTeamName(settings.squads && settings.squads.length > 0 ? settings.squads[0] : "First Team");

        if (typeof window !== "undefined" && clubId) {
            const savedFormation = localStorage.getItem(`clubflow_default_formation_${clubId}`);
            if (savedFormation && FORMATIONS[savedFormation]) {
                setPreferredFormation(savedFormation);
            }
        }

        let hydratedRoleKey = "First-team manager";
        if (settings.onboardingRole) {
            const matchesStandard = ONBOARDING_ROLES.some((r) => r.id === settings.onboardingRole);
            if (matchesStandard) {
                setSelectedRole(settings.onboardingRole);
                hydratedRoleKey = settings.onboardingRole;
            } else {
                setSelectedRole("Other");
                setCustomRoleLabel(settings.onboardingRole);
                hydratedRoleKey = "Other";
            }
        }

        if (Array.isArray(settings.normalTrainingDays) && settings.normalTrainingDays.length > 0) {
            setNormalTrainingDays(settings.normalTrainingDays);
        } else if (settings.normalTrainingDay) {
            setNormalTrainingDays(
                settings.normalTrainingDay
                    .split(",")
                    .map((s) => s.trim())
                    .filter(Boolean)
            );
        }
        if (settings.normalTrainingTime) {
            setNormalTrainingTime(settings.normalTrainingTime);
        }
        if (settings.normalMatchday) {
            setNormalMatchday(settings.normalMatchday);
        }
        if (settings.defaultHomeKickOff && /^\d{2}:\d{2}$/.test(settings.defaultHomeKickOff.trim())) {
            setNormalKickOffTime(settings.defaultHomeKickOff.trim());
            if (settings.isOnboarded) {
                setHasCustomKickOffTime(true);
            }
        } else if (settings.normalMatchday) {
            const matchedDay = MATCHDAY_OPTIONS.find((m) => m.id === settings.normalMatchday);
            if (matchedDay) {
                setNormalKickOffTime(matchedDay.defaultKo);
            }
        }
        if (settings.normalSelectionDay) {
            setNormalSelectionDay(settings.normalSelectionDay);
            setHasCustomSelectionDay(true);
        } else if (settings.normalMatchday) {
            setNormalSelectionDay(
                settings.normalMatchday === "Sunday"
                    ? "Friday"
                    : settings.normalMatchday === "Midweek"
                      ? "Monday"
                      : "Thursday"
            );
        }
        if (typeof settings.autoCreateWeeklyTraining === "boolean") {
            setAutoCreateWeeklyTraining(settings.autoCreateWeeklyTraining);
        }
        if (typeof settings.homeMeetOffsetMinutes === "number") {
            setHomeMeetOffsetMinutes(settings.homeMeetOffsetMinutes);
        }
        if (typeof settings.awayMeetOffsetMinutes === "number") {
            setAwayMeetOffsetMinutes(settings.awayMeetOffsetMinutes);
        }
        if (settings.matchdayRulesNote) {
            setMatchdayRulesNote(settings.matchdayRulesNote);
        } else if (settings.matchdayConfirmDefaults?.pollAdditionalNotes) {
            setMatchdayRulesNote(settings.matchdayConfirmDefaults.pollAdditionalNotes);
        }
        if (Array.isArray(settings.selectedPriorities) && settings.selectedPriorities.length > 0) {
            setSelectedPriorities(settings.selectedPriorities);
        } else {
            setSelectedPriorities(
                DEFAULT_PRIORITIES_BY_ROLE[hydratedRoleKey] ||
                    DEFAULT_PRIORITIES_BY_ROLE["First-team manager"]
            );
        }

        // Restore interrupted step
        let targetStep: OnboardingStepId = 1;
        if (stepParamRaw >= 1 && stepParamRaw <= 7) {
            targetStep = stepParamRaw as OnboardingStepId;
        } else if (isRerun) {
            targetStep = 2;
        } else if (settings.onboardingStep >= 1 && settings.onboardingStep <= 7) {
            targetStep = settings.onboardingStep as OnboardingStepId;
        }

        setStep(targetStep);
        setHasHydratedFromServer(true);

        // If user claimed a pre-built club preview link (/claim/[id]), auto-apply its colours, standings & fixtures
        if (typeof window !== "undefined" && !isRerun && clubId) {
            try {
                const claimedRaw = localStorage.getItem("clubflow_claimed_preview");
                if (claimedRaw) {
                    const claimed = JSON.parse(claimedRaw);
                    localStorage.removeItem("clubflow_claimed_preview");
                    if (claimed && claimed.clubName) {
                        setClubName(claimed.clubName);
                        if (claimed.primaryColor) {
                            setPrimaryColor(claimed.primaryColor);
                            setHomeKitShirt(claimed.primaryColor);
                        }
                        if (claimed.awayColor) {
                            setAwayKitShirt(claimed.awayColor);
                        }
                        if (claimed.logoUrl) {
                            setLogoPreview(claimed.logoUrl);
                        }
                        if (claimed.competition) {
                            setCompetition(claimed.competition);
                        }
                        if (claimed.location) {
                            setLocation(claimed.location);
                        }
                        if (claimed.leagueUrl) {
                            setLeagueUrlInput(claimed.leagueUrl);
                        }
                        setStep(2);

                        const claimedStandings = Array.isArray(claimed.standings) ? claimed.standings : [];
                        const claimedFixtures = Array.isArray(claimed.fixtures) ? claimed.fixtures : [];

                        (async () => {
                            try {
                                if (claimedStandings.length > 0) {
                                    localStorage.setItem(
                                        `clubflow_league_table_${clubId}`,
                                        JSON.stringify(claimedStandings)
                                    );
                                    const cachePayload = JSON.stringify({
                                        teams: claimedStandings,
                                        connectedUrl: claimed.leagueUrl || undefined,
                                        updatedAt: new Date().toISOString(),
                                    });
                                    await supabase.from("documents").insert({
                                        club_id: clubId,
                                        name: "League Standings Cache",
                                        type: "JSON",
                                        category: "LEAGUE_TABLE_CACHE",
                                        url: cachePayload,
                                    });
                                    const teamInserts = claimedStandings
                                        .map((r: any) => String(r.team_name || "").trim())
                                        .filter(Boolean)
                                        .map((name: string) => ({ club_id: clubId, name }));
                                    if (teamInserts.length > 0) {
                                        await supabase.from("league_teams").insert(teamInserts);
                                    }
                                }
                                if (claimedFixtures.length > 0) {
                                    const compFallback = claimed.competition || "League";
                                    const matchRows = claimedFixtures.map((m: any) => ({
                                        club_id: clubId,
                                        date: m.date,
                                        time: m.time || "15:00",
                                        opponent: m.opponent,
                                        is_home: Boolean(m.is_home),
                                        result: m.result || "Pending",
                                        scoreline: m.scoreline || null,
                                        competition: m.competition || compFallback,
                                        notes: m.notes || null,
                                    }));
                                    await supabase.from("matches").insert(matchRows);
                                }
                                await updateSettings({
                                    name: claimed.clubName,
                                    primaryColor: claimed.primaryColor || "#dc2626",
                                    homeKitShirt: claimed.primaryColor || "#dc2626",
                                    awayKitShirt: claimed.awayColor || "#1e293b",
                                    ...(claimed.logoUrl ? { logo: claimed.logoUrl } : {}),
                                    ...(claimed.leagueUrl ? { leagueUrl: claimed.leagueUrl } : {}),
                                    ...(claimed.leaguePosition ? { leaguePosition: claimed.leaguePosition } : {}),
                                    ...(claimed.competition ? { defaultCompetition: claimed.competition } : {}),
                                    ...(claimed.location ? { location: claimed.location, homeGround: claimed.location } : {}),
                                    ...(claimedStandings.length > 0
                                        ? {
                                              lastImportHistory: {
                                                  leagueTable: claimedStandings,
                                                  updatedAt: new Date().toISOString(),
                                              },
                                          }
                                        : {}),
                                });
                                setLeagueSyncSummary({
                                    type: "success",
                                    text: `Pre-loaded ${claimed.clubName}'s settings${claimedStandings.length > 0 ? `, ${claimedStandings.length}-team league table` : ""}${claimedFixtures.length > 0 ? ` & ${claimedFixtures.length} fixtures` : ""} from your claimed preview!`,
                                });
                            } catch {}
                        })();
                    }
                }
            } catch {}
        }
    }, [authLoading, isLoaded, user, clubId, settings, isRerun, stepParamRaw, hasHydratedFromServer]);

    // Load live players from `public.players` for this club so Step 4 & Step 7 always reflect genuine DB records
    useEffect(() => {
        if (!clubId) return;
        let cancelled = false;

        async function loadClubPlayers() {
            setIsLoadingPlayers(true);
            try {
                const { data, error } = await supabase
                    .from("players")
                    .select("id, first_name, last_name, position, squad_number, squad, club_status")
                    .eq("club_id", clubId)
                    .order("created_at", { ascending: true });

                if (!cancelled && !error && data) {
                    const activeRows: OnboardingPlayerRow[] = data
                        .filter((p: any) => p.club_status !== "Former")
                        .map((p: any) => ({
                            id: p.id,
                            firstName: p.first_name || "Player",
                            lastName: p.last_name || "",
                            position: p.position || "TBC",
                            squadNumber: typeof p.squad_number === "number" ? p.squad_number : null,
                            squad: p.squad || "First Team",
                        }));
                    setExistingPlayers(activeRows);
                }
            } catch {
                // Non-fatal
            } finally {
                if (!cancelled) setIsLoadingPlayers(false);
            }
        }

        loadClubPlayers();
        return () => {
            cancelled = true;
        };
    }, [clubId]);

    // Start step duration timer and fire step view / squad_setup_started analytics when `step` changes
    useEffect(() => {
        if (!hasHydratedFromServer || !user) return;
        const stepKey = `step_${step}`;
        startOnboardingStepTimer(stepKey);

        trackAnalyticsEvent("onboarding_step_viewed", {
            clubId,
            userId: user.id,
            onceKey: `view_step_${step}_${clubId || user.id}`,
            onceScope: "session",
            properties: {
                step_number: step,
                is_rerun: isRerun,
            },
        });

        if (step === 4) {
            trackAnalyticsEvent("squad_setup_started", {
                clubId,
                userId: user.id,
                onceKey: `squad_setup_started_${clubId || user.id}`,
                onceScope: "session",
                properties: {
                    existing_players_count: existingPlayers.length,
                },
            });
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [step, hasHydratedFromServer, clubId, user?.id]);

    const extractColorsFromImage = (dataUrl: string) => {
        if (typeof window === "undefined") return;
        const img = new window.Image();
        img.crossOrigin = "Anonymous";
        img.onload = () => {
            try {
                const canvas = document.createElement("canvas");
                const ctx = canvas.getContext("2d");
                if (!ctx) return;
                canvas.width = 48;
                canvas.height = 48;
                ctx.drawImage(img, 0, 0, 48, 48);
                const data = ctx.getImageData(0, 0, 48, 48).data;
                const buckets: Record<string, { count: number; hex: string }> = {};

                for (let i = 0; i < data.length; i += 16) {
                    const r = data[i];
                    const g = data[i + 1];
                    const b = data[i + 2];
                    const a = data[i + 3];
                    if (a < 128) continue;
                    const brightness = (r + g + b) / 3;
                    if (brightness < 24 || brightness > 238) continue;

                    const qr = Math.round(r / 32) * 32;
                    const qg = Math.round(g / 32) * 32;
                    const qb = Math.round(b / 32) * 32;
                    const key = `${qr},${qg},${qb}`;
                    const hex = `#${[r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
                    if (!buckets[key]) {
                        buckets[key] = { count: 0, hex };
                    }
                    buckets[key].count += 1;
                }

                const topColors = Object.values(buckets)
                    .sort((a, b) => b.count - a.count)
                    .slice(0, 5)
                    .map((b) => b.hex);

                if (topColors.length > 0) {
                    setExtractedSwatches(topColors);
                    setPrimaryColor(topColors[0]);
                    setHomeKitShirt(topColors[0]);
                }
            } catch {}
        };
        img.src = dataUrl;
    };

    const handleBadgeUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const allowedBadgeTypes = ["image/png", "image/jpeg", "image/webp", "image/gif"];
        if (!allowedBadgeTypes.includes(file.type)) {
            setStepError("Please upload a PNG, JPG, WEBP, or GIF badge image (SVG files are blocked for security).");
            e.target.value = "";
            return;
        }
        if (file.size > 5 * 1024 * 1024) {
            setStepError("Badge image is too large (max 5MB). Please choose a smaller image.");
            e.target.value = "";
            return;
        }
        setIsUploadingBadge(true);
        setStepError(null);
        try {
            let processedFile: File | Blob = file;
            if (file.size > 120 * 1024) {
                try {
                    processedFile = await imageCompression(file, {
                        maxSizeMB: 0.25,
                        maxWidthOrHeight: 512,
                        useWebWorker: true,
                    });
                } catch {
                    processedFile = file;
                }
            }

            const dataUrl = await new Promise<string>((resolve, reject) => {
                const reader = new FileReader();
                reader.onloadend = () => resolve(String(reader.result || ""));
                reader.onerror = () => reject(new Error("Could not read image file"));
                reader.readAsDataURL(processedFile);
            });

            if (dataUrl) {
                setLogoPreview(dataUrl);
                extractColorsFromImage(dataUrl);
            }
        } catch (err: any) {
            setStepError(err?.message || "Could not upload club badge. Please try a PNG or JPG image.");
        } finally {
            setIsUploadingBadge(false);
            e.target.value = "";
        }
    };

    const buildMergedSquadsList = (primaryTeam: string): string[] => {
        const cleanPrimary = primaryTeam.trim() || "First Team";
        const others = (settings.squads || []).filter(
            (sq) => sq && sq.toLowerCase() !== cleanPrimary.toLowerCase()
        );
        return [cleanPrimary, ...others];
    };

    // STEP 1 -> STEP 2
    const handleStartBuildingClub = async () => {
        setIsSaving(true);
        setStepError(null);
        try {
            trackAnalyticsEvent("onboarding_started", {
                clubId,
                userId: user?.id,
                onceKey: `onboarding_started_${clubId || user?.id || "anon"}`,
                onceScope: "persistent",
                properties: {
                    is_rerun: isRerun,
                    step_duration_seconds: getOnboardingStepDurationSeconds("step_1"),
                },
            });

            if (!isRerun) {
                await updateSettings({ onboardingStep: 2 });
            }
            setStep(2);
            window.scrollTo({ top: 0, behavior: "smooth" });
        } catch {
            setStep(2);
        } finally {
            setIsSaving(false);
        }
    };

    // #1 FA Full-Time / League URL Zero-Admin Auto-Setup inside Onboarding Step 2
    const handleOnboardingLeagueSync = async () => {
        const cleanUrl = leagueUrlInput.trim();
        const targetClub = clubName.trim() || settings.name || "";
        if (!cleanUrl) {
            setLeagueSyncSummary({
                type: "error",
                text: "Paste your FA Full-Time or league table URL first.",
            });
            return;
        }
        if (!targetClub || targetClub === "My Club") {
            setLeagueSyncSummary({
                type: "error",
                text: "Enter your club name above first so we can match your team in the table.",
            });
            return;
        }

        setIsSyncingLeagueUrl(true);
        setLeagueSyncSummary(null);
        try {
            const leagueData = await fetch("/api/sync-league", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    url: cleanUrl,
                    clubName: targetClub,
                    clubId,
                    divisionHint: competition.trim(),
                }),
            })
                .then((r) => r.json())
                .catch(() => null);

            const effectiveFixturesUrl = String(leagueData?.resolvedUrl || cleanUrl).trim();
            const fixturesData = await fetch("/api/sync-fixtures", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    url: effectiveFixturesUrl,
                    teamPageUrl: leagueData?.teamPageUrl || undefined,
                    divisionHint: String(leagueData?.leagueName || competition.trim() || "").trim() || undefined,
                    clubName: targetClub,
                    clubId,
                }),
            })
                .then((r) => r.json())
                .catch(() => null);

            let standingsRows: any[] = [];
            let importedTeamsCount = 0;
            let importedFixturesCount = 0;
            let detectedLeagueName = "";
            let detectedPos: number | null = null;
            const resolvedSaveUrl = effectiveFixturesUrl || cleanUrl;

            const incomingStandings =
                Array.isArray(leagueData?.teams) && leagueData.teams.length > 0
                    ? leagueData.teams
                    : Array.isArray(leagueData?.standings) && leagueData.standings.length > 0
                      ? leagueData.standings
                      : [];

            if (leagueData?.success && incomingStandings.length > 0) {
                standingsRows = incomingStandings;
                importedTeamsCount = standingsRows.length;
                detectedPos = leagueData.position || null;
                detectedLeagueName = String(leagueData.leagueName || "").trim();

                if (resolvedSaveUrl && resolvedSaveUrl !== cleanUrl) {
                    setLeagueUrlInput(resolvedSaveUrl);
                }

                if (detectedLeagueName && !competition.trim()) {
                    setCompetition(detectedLeagueName);
                }

                if (typeof window !== "undefined" && clubId) {
                    localStorage.setItem(
                        `clubflow_league_table_${clubId}`,
                        JSON.stringify(standingsRows)
                    );
                }

                if (clubId) {
                    const { data: existingTeams } = await supabase
                        .from("league_teams")
                        .select("name")
                        .eq("club_id", clubId);
                    const existingNames = new Set(
                        (existingTeams || []).map((t: any) => String(t.name || "").toLowerCase().trim())
                    );
                    const newTeams = standingsRows
                        .map((row: any) => String(row.team_name || row.team || "").trim())
                        .filter((n: string) => n && !existingNames.has(n.toLowerCase()))
                        .map((name: string) => ({ club_id: clubId, name }));
                    if (newTeams.length > 0) {
                        await supabase.from("league_teams").insert(newTeams);
                    }

                    // Sync cross-device LEAGUE_TABLE_CACHE document so Dashboard & League page show standings immediately
                    try {
                        const cachePayload = JSON.stringify({
                            teams: standingsRows,
                            connectedUrl: resolvedSaveUrl,
                            updatedAt: new Date().toISOString(),
                        });
                        const { data: existingCache } = await supabase
                            .from("documents")
                            .select("id")
                            .eq("club_id", clubId)
                            .eq("category", "LEAGUE_TABLE_CACHE")
                            .maybeSingle();
                        if (existingCache?.id) {
                            await supabase
                                .from("documents")
                                .update({ url: cachePayload, name: "League Standings Cache" })
                                .eq("id", existingCache.id);
                        } else {
                            await supabase.from("documents").insert({
                                club_id: clubId,
                                name: "League Standings Cache",
                                type: "JSON",
                                category: "LEAGUE_TABLE_CACHE",
                                url: cachePayload,
                            });
                        }
                    } catch {}
                }
            }

            const mergedIncomingFixtures = [
                ...(Array.isArray(fixturesData?.matches) ? fixturesData.matches : []),
                ...(Array.isArray(leagueData?.matches) ? leagueData.matches : []),
            ];

            if (mergedIncomingFixtures.length > 0) {
                // Auto-detect typical matchday & league kick-off time from synced fixtures
                const dayCounts = { Saturday: 0, Sunday: 0, Midweek: 0 };
                const koCounts = new Map<string, number>();
                for (const m of mergedIncomingFixtures) {
                    if (m?.date) {
                        const d = new Date(`${String(m.date).slice(0, 10)}T12:00:00`);
                        if (!isNaN(d.getTime())) {
                            const dow = d.getDay();
                            if (dow === 6) dayCounts.Saturday++;
                            else if (dow === 0) dayCounts.Sunday++;
                            else dayCounts.Midweek++;
                        }
                    }
                    const cleanT = typeof m?.time === "string" ? m.time.trim().slice(0, 5) : "";
                    if (/^\d{2}:\d{2}$/.test(cleanT)) {
                        koCounts.set(cleanT, (koCounts.get(cleanT) || 0) + 1);
                    }
                }
                const dominantDay =
                    dayCounts.Sunday > dayCounts.Saturday && dayCounts.Sunday >= dayCounts.Midweek
                        ? "Sunday"
                        : dayCounts.Midweek > dayCounts.Saturday && dayCounts.Midweek > dayCounts.Sunday
                          ? "Midweek"
                          : "Saturday";
                setNormalMatchday(dominantDay);
                if (!hasCustomSelectionDay) {
                    setNormalSelectionDay(
                        dominantDay === "Sunday" ? "Friday" : dominantDay === "Midweek" ? "Monday" : "Thursday"
                    );
                }
                let bestKo: string | null = null;
                let bestCount = 0;
                koCounts.forEach((cnt, t) => {
                    if (cnt > bestCount) {
                        bestCount = cnt;
                        bestKo = t;
                    }
                });
                if (bestKo && !hasCustomKickOffTime) {
                    setNormalKickOffTime(bestKo);
                    setDetectedLeagueKickOff(bestKo);
                } else if (!hasCustomKickOffTime && dominantDay === "Sunday" && normalKickOffTime === "15:00") {
                    setNormalKickOffTime("10:30");
                }
            }

            if (mergedIncomingFixtures.length > 0 && clubId) {
                const { data: existingMatches } = await supabase
                    .from("matches")
                    .select("date, opponent")
                    .eq("club_id", clubId);
                const existingKeySet = new Set(
                    (existingMatches || []).map(
                        (m: any) => `${m.date}__${String(m.opponent || "").toLowerCase().trim()}`
                    )
                );
                const compFallback = competition.trim() || detectedLeagueName || "League";
                const newFixtures = mergedIncomingFixtures
                    .filter((m: any) => {
                        const key = `${m.date}__${String(m.opponent || "").toLowerCase().trim()}`;
                        if (!m.date || !m.opponent || existingKeySet.has(key)) return false;
                        existingKeySet.add(key);
                        return true;
                    })
                    .map((m: any) => ({
                        club_id: clubId,
                        date: m.date,
                        time: m.time || normalKickOffTime || "15:00",
                        opponent: m.opponent,
                        is_home: Boolean(m.is_home),
                        result: m.result || "Pending",
                        scoreline: m.scoreline || null,
                        competition: m.competition === "League" && compFallback ? compFallback : (m.competition || compFallback),
                        notes: m.notes || null,
                    }));

                if (newFixtures.length > 0) {
                    const { error: insErr } = await supabase.from("matches").insert(newFixtures);
                    if (!insErr) {
                        importedFixturesCount = newFixtures.length;
                    }
                }
            }

            if (importedTeamsCount === 0 && importedFixturesCount === 0) {
                const errText =
                    leagueData?.error ||
                    fixturesData?.error ||
                    "Could not auto-read standings from that URL. You can paste your copied table rows right below in 1 tap.";
                await updateSettings({ leagueUrl: cleanUrl }).catch(() => {});
                setShowLeaguePasteBox(true);
                setLeagueSyncSummary({ type: "error", text: errText });
                return;
            }

            await updateSettings({
                leagueUrl: resolvedSaveUrl,
                ...(detectedPos ? { leaguePosition: detectedPos } : {}),
                ...(detectedLeagueName && !competition.trim()
                    ? { defaultCompetition: detectedLeagueName }
                    : {}),
                ...(standingsRows.length > 0
                    ? {
                          lastImportHistory: {
                              ...(settings.lastImportHistory || {}),
                              leagueTable: standingsRows,
                              updatedAt: new Date().toISOString(),
                              leagueTableSyncedAt: new Date().toISOString(),
                          },
                      }
                    : {}),
            });

            setShowLeaguePasteBox(false);
            const parts: string[] = [];
            if (importedTeamsCount > 0) {
                parts.push(
                    `${importedTeamsCount} division teams${detectedPos ? ` (currently #${detectedPos})` : ""}`
                );
            }
            if (importedFixturesCount > 0) {
                parts.push(`${importedFixturesCount} fixtures`);
            }
            setLeagueSyncSummary({
                type: "success",
                text: `Synced ${parts.join(" & ")} into your ClubFlow workspace!`,
            });
        } catch (err: any) {
            setLeagueSyncSummary({
                type: "error",
                text: err?.message || "Could not sync league URL right now.",
            });
        } finally {
            setIsSyncingLeagueUrl(false);
        }
    };

    const handleOnboardingLeaguePasteImport = async () => {
        const raw = rawLeagueTablePaste.trim();
        if (!raw) return;
        const targetClub = (clubName.trim() || settings.name || "").toLowerCase();
        const targetCore = targetClub.replace(/\b(fc|afc|1st|first|xi)\b/gi, "").trim();
        const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
        const parsedRows: any[] = [];
        let foundPos: number | null = null;

        for (const line of lines) {
            const tokens = line.split(/\t|\s{2,}/).map((t) => t.trim()).filter(Boolean);
            const parts = tokens.length >= 4 ? tokens : line.split(/\s+/);
            const nums: number[] = [];
            let i = parts.length - 1;
            while (i >= 0) {
                const tok = parts[i].replace(/^\+/, "").replace(/\*+$/, "");
                if (/^[WDL,\-\s]+$/i.test(tok) && /[WDL]/i.test(tok) && !/^\d+$/.test(tok)) {
                    i--;
                    continue;
                }
                if (/^-?\d+\.\d+$/.test(tok)) {
                    i--;
                    continue;
                }
                if (/^-?\d+$/.test(tok)) {
                    nums.unshift(parseInt(tok, 10));
                    i--;
                } else {
                    break;
                }
            }
            if (nums.length < 3) continue;
            let head = parts.slice(0, i + 1).join(" ").replace(/^\d+[\.\)]?\s+/, "").trim();
            if (!head || /^(pos|position|team|club|played)$/i.test(head)) continue;

            let played = 0, won = 0, drawn = 0, lost = 0, gf = 0, ga = 0, gd = 0, pts = 0;
            if (nums.length >= 8) {
                [played, won, drawn, lost, gf, ga, gd, pts] = nums.slice(0, 8);
            } else if (nums.length === 7) {
                [played, won, drawn, lost, gf, ga, pts] = nums;
                gd = gf - ga;
            } else if (nums.length === 6) {
                [played, won, drawn, lost, gd, pts] = nums;
            } else if (nums.length === 3) {
                [played, gd, pts] = nums;
            } else {
                played = nums[0];
                pts = nums[nums.length - 1];
            }
            const pos = parsedRows.length + 1;
            const headLower = head.toLowerCase();
            const isOurs =
                Boolean(targetClub) &&
                (headLower === targetClub ||
                    (targetCore.length >= 3 && headLower.includes(targetCore)));
            if (isOurs && foundPos === null) foundPos = pos;
            parsedRows.push({
                position: pos,
                team_name: head,
                played,
                won,
                drawn,
                lost,
                goals_for: gf,
                goals_against: ga,
                goal_difference: gd,
                points: pts,
                is_our_club: isOurs,
            });
        }

        if (parsedRows.length === 0) {
            setLeagueSyncSummary({
                type: "error",
                text: "Could not detect standings rows from that paste. Highlight the table rows on FA Full-Time (Ctrl+C) and paste here.",
            });
            return;
        }

        setIsSyncingLeagueUrl(true);
        try {
            if (typeof window !== "undefined" && clubId) {
                localStorage.setItem(`clubflow_league_table_${clubId}`, JSON.stringify(parsedRows));
            }
            if (clubId) {
                const { data: existingTeams } = await supabase
                    .from("league_teams")
                    .select("name")
                    .eq("club_id", clubId);
                const existingNames = new Set(
                    (existingTeams || []).map((t: any) => String(t.name || "").toLowerCase().trim())
                );
                const newTeams = parsedRows
                    .map((r) => r.team_name)
                    .filter((n: string) => n && !existingNames.has(n.toLowerCase()))
                    .map((name: string) => ({ club_id: clubId, name }));
                if (newTeams.length > 0) {
                    await supabase.from("league_teams").insert(newTeams);
                }
            }
            await updateSettings({
                ...(leagueUrlInput.trim() ? { leagueUrl: leagueUrlInput.trim() } : {}),
                ...(foundPos ? { leaguePosition: foundPos } : {}),
                lastImportHistory: {
                    ...(settings.lastImportHistory || {}),
                    leagueTable: parsedRows,
                    updatedAt: new Date().toISOString(),
                },
            });
            setRawLeagueTablePaste("");
            setShowLeaguePasteBox(false);
            setLeagueSyncSummary({
                type: "success",
                text: `Imported ${parsedRows.length} division teams${foundPos ? ` (currently #${foundPos})` : ""} from your pasted table!`,
            });
        } finally {
            setIsSyncingLeagueUrl(false);
        }
    };

    // STEP 2 -> STEP 3 (or Summary)
    const handleSaveClubProfile = async (e?: React.FormEvent) => {
        if (e) e.preventDefault();
        const trimmedClub = clubName.trim();
        if (!trimmedClub) {
            setStepError("Please enter your club name so we can personalise your workspace.");
            return;
        }
        const trimmedTeam = teamName.trim() || (clubMode === "youth" ? "U14s" : "First Team");
        const trimmedLoc = location.trim();
        const trimmedComp = competition.trim();
        const nextStep: OnboardingStepId = returnToSummary ? 7 : 3;

        setIsSaving(true);
        setStepError(null);
        try {
            await updateSettings({
                name: trimmedClub,
                logo: logoPreview,
                primaryColor,
                homeKitShirt,
                homeKitSocks: homeKitShirt,
                awayKitShirt,
                awayKitSocks: awayKitShirt,
                gkKitColor,
                clubMode,
                contractsEnabled: paysPlayersOrStaff,
                enabledMatchFormats:
                    clubMode === "youth" ? ["5v5", "7v7", "9v9", "11v11"] : ["11v11"],
                equalPlayTimeEnabled: clubMode === "youth",
                leagueUrl: leagueUrlInput.trim() || settings.leagueUrl || null,
                location: trimmedLoc || null,
                homeGround: settings.homeGround || trimmedLoc || null,
                defaultCompetition: trimmedComp || "League",
                squads: buildMergedSquadsList(trimmedTeam),
                ...(!isRerun ? { onboardingStep: nextStep } : {}),
            });

            trackAnalyticsEvent("club_profile_completed", {
                clubId,
                userId: user?.id,
                properties: {
                    has_badge: Boolean(logoPreview),
                    has_location: Boolean(trimmedLoc),
                    has_competition: Boolean(trimmedComp),
                    step_duration_seconds: getOnboardingStepDurationSeconds("step_2"),
                },
            });

            setReturnToSummary(false);
            setStep(nextStep);
            window.scrollTo({ top: 0, behavior: "smooth" });
        } catch (err: any) {
            setStepError(err?.message || "Could not save your club details. Please try again.");
        } finally {
            setIsSaving(false);
        }
    };

    const handleSelectRoleOption = (roleId: string) => {
        setSelectedRole(roleId);
        if (!hasCustomizedPriorities) {
            setSelectedPriorities(
                DEFAULT_PRIORITIES_BY_ROLE[roleId] ||
                    DEFAULT_PRIORITIES_BY_ROLE["First-team manager"]
            );
        }
    };

    // STEP 3 -> STEP 4 (or Summary)
    const handleSaveRole = async () => {
        const effectiveRole =
            selectedRole === "Other" && customRoleLabel.trim()
                ? customRoleLabel.trim()
                : selectedRole || "First-team manager";
        const nextStep: OnboardingStepId = returnToSummary ? 7 : 4;
        const nextPriorities =
            selectedPriorities.length > 0
                ? selectedPriorities
                : DEFAULT_PRIORITIES_BY_ROLE[selectedRole] ||
                  DEFAULT_PRIORITIES_BY_ROLE["First-team manager"];

        setIsSaving(true);
        setStepError(null);
        try {
            await updateSettings({
                onboardingRole: effectiveRole,
                ...(!hasCustomizedPriorities ? { selectedPriorities: nextPriorities } : {}),
                ...(!isRerun ? { onboardingStep: nextStep } : {}),
            });

            trackAnalyticsEvent("role_selected", {
                clubId,
                userId: user?.id,
                properties: {
                    selected_role: selectedRole,
                    is_custom_role: selectedRole === "Other" && Boolean(customRoleLabel.trim()),
                    step_duration_seconds: getOnboardingStepDurationSeconds("step_3"),
                },
            });

            setReturnToSummary(false);
            setStep(nextStep);
            window.scrollTo({ top: 0, behavior: "smooth" });
        } catch (err: any) {
            setStepError(err?.message || "Could not save your role. Please try again.");
        } finally {
            setIsSaving(false);
        }
    };

    // STEP 4: Add single player directly to `public.players`
    const handleAddSinglePlayer = async (e: React.FormEvent) => {
        e.preventDefault();
        const raw = manualPlayerName.trim();
        if (!raw || !clubId) return;

        setIsAddingSinglePlayer(true);
        setSquadFeedback(null);
        try {
            const parts = raw.split(/\s+/);
            const firstName = parts[0] || "Player";
            const lastName = parts.length > 1 ? parts.slice(1).join(" ") : "";
            const parsedNum = manualSquadNumber.trim() ? parseInt(manualSquadNumber.trim(), 10) : NaN;
            const squadNumber = !isNaN(parsedNum) && parsedNum > 0 && parsedNum <= 99 ? parsedNum : null;
            const activeSquad = teamName.trim() || "First Team";

            const { data, error } = await supabase
                .from("players")
                .insert([
                    {
                        club_id: clubId,
                        first_name: firstName,
                        last_name: lastName,
                        position: manualPosition,
                        squad_number: squadNumber,
                        squad: activeSquad,
                        status: "Active",
                        medical_status: "Available",
                        availability: true,
                        is_in_training_squad: true,
                    },
                ])
                .select("id, first_name, last_name, position, squad_number, squad")
                .single();

            if (error) throw error;

            if (data) {
                setExistingPlayers((prev) => [
                    ...prev,
                    {
                        id: data.id,
                        firstName: data.first_name,
                        lastName: data.last_name || "",
                        position: data.position || manualPosition,
                        squadNumber: typeof data.squad_number === "number" ? data.squad_number : null,
                        squad: data.squad || activeSquad,
                    },
                ]);
            }

            trackAnalyticsEvent("player_added", {
                clubId,
                userId: user?.id,
                properties: {
                    method: "manual",
                    batch_count: 1,
                    position_group: getPositionGroup(manualPosition),
                    has_squad_number: squadNumber !== null,
                },
            });

            setManualPlayerName("");
            setManualSquadNumber("");
            manualNameInputRef.current?.focus();
        } catch (err: any) {
            setSquadFeedback({
                type: "error",
                text: err?.message || "Could not add player. Please try again.",
            });
        } finally {
            setIsAddingSinglePlayer(false);
        }
    };

    const handleRemoveOnboardingPlayer = async (playerId: string) => {
        if (!clubId || deletingPlayerId) return;
        setDeletingPlayerId(playerId);
        try {
            const { error } = await supabase.from("players").delete().eq("id", playerId).eq("club_id", clubId);
            if (!error) {
                setExistingPlayers((prev) => prev.filter((p) => p.id !== playerId));
                setPinnedSlotPlayers((prev) => {
                    const next = { ...prev };
                    Object.keys(next).forEach((k) => {
                        if (next[Number(k)] === playerId) delete next[Number(k)];
                    });
                    return next;
                });
            }
        } catch {
            // Ignore
        } finally {
            setDeletingPlayerId(null);
        }
    };

    const handleDeleteAllOnboardingPlayers = async () => {
        if (!clubId || existingPlayers.length === 0 || isDeletingAllSquad) return;
        setIsDeletingAllSquad(true);
        setSquadFeedback(null);
        try {
            const idsToDelete = existingPlayers.map((p) => p.id).filter(Boolean);
            const { error } = await supabase
                .from("players")
                .delete()
                .eq("club_id", clubId)
                .in("id", idsToDelete);
            if (error) throw error;
            setExistingPlayers([]);
            setPinnedSlotPlayers({});
            setActivePitchSlotIdx(null);
            setConfirmDeleteAllSquad(false);
            setRosterPositionFilter("ALL");
            setSquadFeedback({
                type: "success",
                text: `Deleted all ${idsToDelete.length} players from your squad roster.`,
            });
        } catch (err: any) {
            setSquadFeedback({
                type: "error",
                text: err?.message || "Could not delete squad players.",
            });
        } finally {
            setIsDeletingAllSquad(false);
        }
    };

    const handleUpdateOnboardingPlayerPosition = async (playerId: string, newPosition: string) => {
        if (!clubId) return;
        const cleanPos = newPosition || "TBC";
        setExistingPlayers((prev) =>
            prev.map((p) => (p.id === playerId ? { ...p, position: cleanPos } : p))
        );
        try {
            await supabase
                .from("players")
                .update({ position: cleanPos })
                .eq("id", playerId)
                .eq("club_id", clubId);
        } catch {}
    };

    const textPasteDrafts = useMemo(() => parseSquadPasteText(rawSquadPaste), [rawSquadPaste]);
    const combinedBulkDrafts = useMemo(
        () => [...csvStagedPlayers, ...textPasteDrafts],
        [csvStagedPlayers, textPasteDrafts]
    );

    const handleCsvFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        setSquadFeedback(null);

        Papa.parse(file, {
            header: true,
            skipEmptyLines: true,
            complete: (results) => {
                const rows = (results.data || []) as Record<string, unknown>[];
                const parsedCsv: ParsedSquadDraft[] = [];

                for (const rawRow of rows) {
                    const lowerMap: Record<string, string> = {};
                    Object.entries(rawRow || {}).forEach(([k, v]) => {
                        if (k && v !== undefined && v !== null) {
                            lowerMap[k.trim().toLowerCase().replace(/[\s_-]+/g, "")] = String(v).trim();
                        }
                    });

                    const fullName =
                        lowerMap["fullname"] || lowerMap["playername"] || lowerMap["player"] || lowerMap["name"] || "";
                    let firstName = lowerMap["firstname"] || lowerMap["forename"] || "";
                    let lastName = lowerMap["lastname"] || lowerMap["surname"] || lowerMap["familyname"] || "";

                    if (!firstName && fullName) {
                        if (fullName.includes(",")) {
                            const [s, f] = fullName.split(",").map((x) => x.trim());
                            firstName = f || s;
                            lastName = f ? s : "";
                        } else {
                            const parts = fullName.split(/\s+/);
                            firstName = parts[0] || "";
                            lastName = parts.slice(1).join(" ");
                        }
                    } else if (firstName && !lastName && firstName.includes(" ")) {
                        const parts = firstName.split(/\s+/);
                        firstName = parts[0] || "";
                        lastName = parts.slice(1).join(" ");
                    }

                    if (!firstName && !lastName) continue;

                    const posRaw =
                        lowerMap["position"] || lowerMap["pos"] || lowerMap["role"] || lowerMap["primaryposition"] || "TBC";
                    const numRaw =
                        lowerMap["squadnumber"] ||
                        lowerMap["number"] ||
                        lowerMap["shirt"] ||
                        lowerMap["shirtnumber"] ||
                        lowerMap["no"] ||
                        "";
                    const parsedNum = parseInt(numRaw, 10);
                    const emailRaw = lowerMap["email"] || lowerMap["emailaddress"] || "";
                    const dobRaw = lowerMap["dateofbirth"] || lowerMap["dob"] || lowerMap["birthdate"] || "";
                    const { iso: dobIso, age } = computeAgeFromDobStr(dobRaw);

                    parsedCsv.push({
                        squadNumber: !isNaN(parsedNum) && parsedNum > 0 ? parsedNum : null,
                        firstName: firstName || "Player",
                        lastName,
                        position: normalizePositionString(posRaw),
                        email: emailRaw || undefined,
                        dateOfBirth: dobIso,
                        age: age ?? null,
                    });
                }

                if (parsedCsv.length === 0) {
                    setSquadFeedback({
                        type: "error",
                        text: "No player rows found in that CSV. Include columns like Name (or First Name & Surname) and Position.",
                    });
                } else {
                    setCsvStagedPlayers(parsedCsv);
                    setSquadFeedback({
                        type: "success",
                        text: `Ready to import ${parsedCsv.length} players from CSV — review below and tap Import.`,
                    });
                }
                e.target.value = "";
            },
            error: () => {
                setSquadFeedback({ type: "error", text: "Could not read that CSV file." });
                e.target.value = "";
            },
        });
    };

    const handleImportBulkDrafts = async (sourceMethod: "paste" | "csv") => {
        if (combinedBulkDrafts.length === 0 || !clubId) return;
        setIsBulkImporting(true);
        setSquadFeedback(null);
        try {
            const activeSquad = teamName.trim() || "First Team";
            const rowsToInsert = combinedBulkDrafts.map((p) => ({
                club_id: clubId,
                first_name: p.firstName,
                last_name: p.lastName || "",
                position: p.position,
                squad_number: p.squadNumber,
                ...(p.email ? { email: p.email } : {}),
                ...(p.dateOfBirth ? { date_of_birth: p.dateOfBirth } : {}),
                ...(p.age ? { age: p.age } : {}),
                squad: activeSquad,
                status: "Active",
                medical_status: "Available",
                availability: true,
                is_in_training_squad: true,
            }));

            const { data, error } = await supabase
                .from("players")
                .insert(rowsToInsert)
                .select("id, first_name, last_name, position, squad_number, squad");

            if (error) throw error;

            if (data) {
                const mapped: OnboardingPlayerRow[] = data.map((d: any) => ({
                    id: d.id,
                    firstName: d.first_name,
                    lastName: d.last_name || "",
                    position: d.position || "TBC",
                    squadNumber: typeof d.squad_number === "number" ? d.squad_number : null,
                    squad: d.squad || activeSquad,
                }));
                setExistingPlayers((prev) => [...prev, ...mapped]);
            }

            trackAnalyticsEvent("player_added", {
                clubId,
                userId: user?.id,
                properties: {
                    method: sourceMethod,
                    batch_count: rowsToInsert.length,
                },
            });

            setRawSquadPaste("");
            setCsvStagedPlayers([]);
            setSquadEntryMode("manual");
            setSquadFeedback({
                type: "success",
                text: `Added ${rowsToInsert.length} players to ${activeSquad}! Assign positions anytime in the roster below or on your Squad page.`,
            });
        } catch (err: any) {
            setSquadFeedback({
                type: "error",
                text: err?.message || "Could not import players.",
            });
        } finally {
            setIsBulkImporting(false);
        }
    };

    const handleSelectFormation = (fmt: FormationCode) => {
        setPreferredFormation(fmt);
        setActivePitchSlotIdx(null);
        setPinnedSlotPlayers({});
        if (typeof window !== "undefined" && clubId) {
            try {
                localStorage.setItem(`clubflow_default_formation_${clubId}`, fmt);
            } catch {}
        }
    };

    const handleContinueFromSquad = async (explicitSkip = false) => {
        const nextStep: OnboardingStepId = returnToSummary ? 7 : 5;
        setIsSaving(true);
        setStepError(null);
        try {
            if (typeof window !== "undefined" && clubId) {
                try {
                    localStorage.setItem(`clubflow_default_formation_${clubId}`, preferredFormation);
                } catch {}
            }

            if (!isRerun) {
                await updateSettings({ onboardingStep: nextStep });
            }

            const duration = getOnboardingStepDurationSeconds("step_4");
            if (explicitSkip || existingPlayers.length === 0) {
                trackAnalyticsEvent("onboarding_step_skipped", {
                    clubId,
                    userId: user?.id,
                    properties: {
                        step_number: 4,
                        step_name: "build_your_squad",
                        players_count: existingPlayers.length,
                        step_duration_seconds: duration,
                    },
                });
            } else {
                trackAnalyticsEvent("squad_setup_completed", {
                    clubId,
                    userId: user?.id,
                    properties: {
                        players_count: existingPlayers.length,
                        preferred_formation: preferredFormation,
                        step_duration_seconds: duration,
                    },
                });
            }

            setReturnToSummary(false);
            setStep(nextStep);
            window.scrollTo({ top: 0, behavior: "smooth" });
        } catch (err: any) {
            setStepError(err?.message || "Could not save progress.");
        } finally {
            setIsSaving(false);
        }
    };

    // STEP 5 -> STEP 6 (or Summary)
    const handleSaveFootballWeek = async (explicitSkip = false) => {
        const nextStep: OnboardingStepId = returnToSummary ? 7 : 6;
        setIsSaving(true);
        setStepError(null);
        try {
            const duration = getOnboardingStepDurationSeconds("step_5");

            if (explicitSkip) {
                if (!isRerun) {
                    await updateSettings({ onboardingStep: nextStep });
                }
                trackAnalyticsEvent("onboarding_step_skipped", {
                    clubId,
                    userId: user?.id,
                    properties: {
                        step_number: 5,
                        step_name: "football_week",
                        step_duration_seconds: duration,
                    },
                });
            } else {
                const matchdayObj = MATCHDAY_OPTIONS.find((m) => m.id === normalMatchday);
                const selectedKo =
                    normalKickOffTime && /^\d{2}:\d{2}$/.test(normalKickOffTime.trim())
                        ? normalKickOffTime.trim()
                        : matchdayObj?.defaultKo || settings.defaultHomeKickOff || "15:00";
                const activeWeekdays = normalTrainingDays.filter((d) => d !== "Flexible");
                const serializedTrainingDay = normalTrainingDays.includes("Flexible")
                    ? "Flexible"
                    : activeWeekdays.length > 0
                      ? activeWeekdays.join(", ")
                      : null;

                // Preferences ONLY — never creates fake training_sessions or matches rows
                await updateSettings({
                    normalTrainingDay: serializedTrainingDay,
                    normalTrainingDays,
                    normalTrainingTime: activeWeekdays.length > 0 ? normalTrainingTime || null : null,
                    normalMatchday: normalMatchday || null,
                    normalSelectionDay: normalSelectionDay || null,
                    autoCreateWeeklyTraining: Boolean(activeWeekdays.length > 0 && autoCreateWeeklyTraining),
                    homeMeetOffsetMinutes: Math.max(15, Math.min(240, Number(homeMeetOffsetMinutes) || 60)),
                    awayMeetOffsetMinutes: Math.max(15, Math.min(300, Number(awayMeetOffsetMinutes) || 75)),
                    matchdayRulesNote: matchdayRulesNote.trim(),
                    matchdayConfirmDefaults: {
                        ...(settings.matchdayConfirmDefaults || {}),
                        meetTimeOffset: String(Math.max(15, Math.min(240, Number(homeMeetOffsetMinutes) || 60))),
                        pollAdditionalNotes: matchdayRulesNote.trim(),
                    },
                    defaultCompetition: competition.trim() || settings.defaultCompetition || "League",
                    defaultHomeKickOff: selectedKo,
                    ...(!isRerun ? { onboardingStep: nextStep } : {}),
                });

                // If fixtures were synced in Step 2 with the generic 15:00 fallback because the league table omitted KO times,
                // align pending weekend fixtures to the club's chosen typical league kick-off time.
                if (
                    clubId &&
                    !isRerun &&
                    selectedKo !== "15:00" &&
                    (!detectedLeagueKickOff || detectedLeagueKickOff === "15:00") &&
                    normalMatchday !== "Midweek"
                ) {
                    try {
                        const { data: pendingRows } = await supabase
                            .from("matches")
                            .select("id, date, time")
                            .eq("club_id", clubId)
                            .eq("result", "Pending");
                        const idsToAlign = (pendingRows || [])
                            .filter((r: any) => {
                                if ((r.time || "").trim().slice(0, 5) !== "15:00") return false;
                                const d = new Date(`${String(r.date).slice(0, 10)}T12:00:00`);
                                if (isNaN(d.getTime())) return false;
                                const dow = d.getDay();
                                return dow === 0 || dow === 6;
                            })
                            .map((r: any) => r.id);
                        if (idsToAlign.length > 0) {
                            await supabase
                                .from("matches")
                                .update({ time: selectedKo })
                                .in("id", idsToAlign);
                        }
                    } catch {}
                }

                trackAnalyticsEvent("weekly_schedule_completed", {
                    clubId,
                    userId: user?.id,
                    properties: {
                        has_training_day: normalTrainingDays.length > 0,
                        normal_training_day: serializedTrainingDay || "unset",
                        training_days_count: activeWeekdays.length,
                        normal_matchday: normalMatchday || "unset",
                        default_kickoff_time: selectedKo,
                        normal_selection_day: normalSelectionDay || "unset",
                        has_competition: Boolean(competition.trim()),
                        step_duration_seconds: duration,
                    },
                });
            }

            setReturnToSummary(false);
            setStep(nextStep);
            window.scrollTo({ top: 0, behavior: "smooth" });
        } catch (err: any) {
            setStepError(err?.message || "Could not save weekly preferences.");
        } finally {
            setIsSaving(false);
        }
    };

    // STEP 6 -> STEP 7
    const togglePriority = (id: string) => {
        setHasCustomizedPriorities(true);
        setSelectedPriorities((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
    };

    const handleSavePriorities = async (explicitSkip = false) => {
        setIsSaving(true);
        setStepError(null);
        try {
            const duration = getOnboardingStepDurationSeconds("step_6");

            if (explicitSkip || selectedPriorities.length === 0) {
                await updateSettings({
                    ...(explicitSkip ? {} : { selectedPriorities: [] }),
                    ...(!isRerun ? { onboardingStep: 7 } : {}),
                });
                trackAnalyticsEvent("onboarding_step_skipped", {
                    clubId,
                    userId: user?.id,
                    properties: {
                        step_number: 6,
                        step_name: "priorities",
                        step_duration_seconds: duration,
                    },
                });
            } else {
                await updateSettings({
                    selectedPriorities,
                    ...(!isRerun ? { onboardingStep: 7 } : {}),
                });
                trackAnalyticsEvent("priorities_selected", {
                    clubId,
                    userId: user?.id,
                    properties: {
                        selected_priorities: selectedPriorities,
                        priorities_count: selectedPriorities.length,
                        step_duration_seconds: duration,
                    },
                });
            }

            setReturnToSummary(false);
            setStep(7);
            window.scrollTo({ top: 0, behavior: "smooth" });
        } catch (err: any) {
            setStepError(err?.message || "Could not save your priorities.");
        } finally {
            setIsSaving(false);
        }
    };

    // STEP 7 -> STEP 8 (Tunnel Walkout, Club Confetti & Real ClubFlow Dashboard Reveal)
    const handleFinishOnboarding = async () => {
        setIsSaving(true);
        setIsWalkingOut(true);
        setStepError(null);

        // Fire twin stadium tunnel confetti cannons in exact Home, Away & GK club colours
        fireClubConfettiBurst([homeKitShirt, awayKitShirt, accentHex, gkKitColor, "#fbbf24", "#ffffff"]);

        try {
            const walkoutStartedAt = Date.now();
            const completedAtIso = settings.onboardingCompletedAt || new Date().toISOString();
            const effectiveClubName = clubName.trim() || settings.name || "My Football Club";
            const effectiveTeam = teamName.trim() || "First Team";
            const effectiveRole =
                selectedRole === "Other" && customRoleLabel.trim()
                    ? customRoleLabel.trim()
                    : selectedRole || "First-team manager";

            if (typeof window !== "undefined") {
                try {
                    if (clubId) {
                        localStorage.setItem(`clubflow_default_formation_${clubId}`, preferredFormation);
                    }
                    sessionStorage.setItem(
                        "clubflow_dugout_walkout_toast",
                        JSON.stringify({
                            clubName: effectiveClubName,
                            teamName: effectiveTeam,
                            role: effectiveRole,
                            primaryColor: accentHex,
                            homeColor: homeKitShirt,
                            awayColor: awayKitShirt,
                            logo: logoPreview,
                            ts: Date.now(),
                        })
                    );
                } catch {}
            }

            const activeWeekdays = normalTrainingDays.filter((d) => d !== "Flexible");
            const serializedTrainingDay = normalTrainingDays.includes("Flexible")
                ? "Flexible"
                : activeWeekdays.length > 0
                  ? activeWeekdays.join(", ")
                  : null;

            await updateSettings({
                name: effectiveClubName,
                logo: logoPreview,
                primaryColor,
                homeKitShirt,
                homeKitSocks: homeKitShirt,
                awayKitShirt,
                awayKitSocks: awayKitShirt,
                gkKitColor,
                clubMode,
                contractsEnabled: paysPlayersOrStaff,
                location: location.trim() || null,
                homeGround: settings.homeGround || location.trim() || null,
                defaultCompetition: competition.trim() || settings.defaultCompetition || "League",
                squads: buildMergedSquadsList(effectiveTeam),
                onboardingRole: effectiveRole,
                normalTrainingDay: serializedTrainingDay,
                normalTrainingDays,
                normalTrainingTime: activeWeekdays.length > 0 ? normalTrainingTime || null : null,
                normalMatchday: normalMatchday || null,
                normalSelectionDay: normalSelectionDay || null,
                autoCreateWeeklyTraining: Boolean(activeWeekdays.length > 0 && autoCreateWeeklyTraining),
                selectedPriorities,
                isOnboarded: true,
                onboardingStep: 8,
                onboardingCompletedAt: completedAtIso,
            });

            const totalSeconds = Math.max(
                1,
                Math.round((Date.now() - onboardingFlowStartRef.current) / 1000)
            );

            trackAnalyticsEvent("onboarding_completed", {
                clubId,
                userId: user?.id,
                onceKey: isRerun ? undefined : `onboarding_completed_${clubId || user?.id}`,
                onceScope: "persistent",
                properties: {
                    is_rerun: isRerun,
                    players_added_count: existingPlayers.length,
                    has_badge: Boolean(logoPreview),
                    has_weekly_schedule: Boolean(normalTrainingDays.length > 0 || normalMatchday),
                    priorities_count: selectedPriorities.length,
                    selected_priorities: selectedPriorities,
                    selected_role: selectedRole,
                    preferred_formation: preferredFormation,
                    step_duration_seconds: getOnboardingStepDurationSeconds("step_7"),
                    total_session_seconds: totalSeconds,
                },
            });

            // Give the tunnel confetti burst ~850ms of hang-time before sliding open the dashboard
            const elapsedWalkout = Date.now() - walkoutStartedAt;
            if (elapsedWalkout < 850) {
                await new Promise((resolve) => setTimeout(resolve, 850 - elapsedWalkout));
            }

            router.push(isRerun ? "/dashboard?walkout=1" : "/dashboard?welcome=1&walkout=1");
        } catch (err: any) {
            setStepError(err?.message || "Could not complete club setup. Please try again.");
            setIsSaving(false);
            setIsWalkingOut(false);
        }
    };

    const jumpToEditFromSummary = (target: OnboardingStepId) => {
        setReturnToSummary(true);
        setStepError(null);
        setStep(target);
        window.scrollTo({ top: 0, behavior: "smooth" });
    };

    const positionalCounts = useMemo(() => {
        const counts: Record<PositionGroupKey, number> = { GK: 0, DEF: 0, MID: 0, FWD: 0, TBC: 0 };
        existingPlayers.forEach((p) => {
            counts[getPositionGroup(p.position)] += 1;
        });
        return counts;
    }, [existingPlayers]);

    const availableFormationOptions = useMemo(() => {
        if (clubMode === "youth") {
            return [
                ...FORMATIONS_BY_FORMAT["11v11"],
                ...FORMATIONS_BY_FORMAT["9v9"],
                ...FORMATIONS_BY_FORMAT["7v7"],
                ...FORMATIONS_BY_FORMAT["5v5"],
            ];
        }
        return FORMATIONS_BY_FORMAT["11v11"];
    }, [clubMode]);

    const filteredRosterPlayers = useMemo(() => {
        if (!rosterPositionFilter || rosterPositionFilter === "ALL") return existingPlayers;
        const target = rosterPositionFilter.toUpperCase();
        if (["GK", "DEF", "MID", "FWD", "TBC"].includes(target)) {
            return existingPlayers.filter((p) => getPositionGroup(p.position) === target);
        }
        return existingPlayers.filter(
            (p) =>
                (p.position || "").toUpperCase() === target ||
                getPositionGroup(p.position) === getPositionGroup(target)
        );
    }, [existingPlayers, rosterPositionFilter]);

    const recommendedNextActionLabel = useMemo(() => {
        if (existingPlayers.length === 0) {
            return "Add players to squad";
        }
        const hasUnassignedPositions = existingPlayers.some(
            (p) => getPositionGroup(p.position) === "TBC"
        );
        if (hasUnassignedPositions) {
            return "Add player positions";
        }
        for (const p of selectedPriorities) {
            if (p === "starting_xi") return "Build your first starting XI";
            if (p === "training") return "Create your first training session";
            if (p === "opposition") return "Add your next fixture";
            if (p === "availability" || p === "performance" || p === "club_management") {
                return "Add your next fixture";
            }
        }
        return "Add your next fixture";
    }, [selectedPriorities, existingPlayers]);

    const workspaceReadinessItems = useMemo(
        () => [
            { label: "Club identity & kit", done: Boolean(clubName.trim()) },
            { label: "Manager role", done: Boolean(selectedRole) },
            { label: "Squad roster", done: existingPlayers.length > 0 },
            { label: "Your 7-Day ClubFlow", done: Boolean(normalTrainingDays.length > 0 || normalMatchday) },
            { label: "Priority focus areas", done: selectedPriorities.length > 0 },
        ],
        [clubName, selectedRole, existingPlayers.length, normalTrainingDays.length, normalMatchday, selectedPriorities.length]
    );

    // Loading gate while Auth & ClubSettings hydrate from server
    if (authLoading || !isLoaded || !hasHydratedFromServer) {
        return (
            <div className="min-h-screen bg-[#060911] flex items-center justify-center p-6">
                <div className="flex flex-col items-center gap-3.5 text-center">
                    <div className="h-9 w-9 rounded-full border-4 border-[#e11d48] border-t-transparent animate-spin" />
                    <p className="text-sm font-semibold text-slate-300">Loading your ClubFlow workspace...</p>
                </div>
            </div>
        );
    }

    const displayClubName = clubName.trim() || (settings.name !== "My Club" ? settings.name : "");

    // =========================================================================
    // STEP 1 — WELCOME SCREEN (Dark Navy / Emotional Pain -> Outcome Relief)
    // =========================================================================
    if (step === 1) {
        return (
            <div className="min-h-[100dvh] bg-[#060911] text-white relative overflow-hidden flex flex-col justify-between">
                {/* Authentic Stadium Backdrop + Vignette */}
                <div className="pointer-events-none absolute inset-0 z-0">
                    <Image
                        src="/stadium_hero_bg.png"
                        alt=""
                        fill
                        priority
                        className="object-cover object-center opacity-25"
                    />
                    <div className="absolute inset-0 bg-gradient-to-b from-[#060911]/85 via-[#060911]/80 to-[#060911]" />
                    <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(225,29,72,0.18),transparent_60%)]" />
                </div>

                {/* Top Minimal Brand Header */}
                <header className="relative z-10 max-w-5xl w-full mx-auto px-5 sm:px-8 pt-6 flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                        <div className="h-9 w-9 rounded-xl overflow-hidden border border-white/15 bg-[#0B101D] flex items-center justify-center shadow-md">
                            <Image
                                src="/clubflow-logo.png"
                                alt="ClubFlow"
                                width={36}
                                height={36}
                                className="w-full h-full object-cover"
                            />
                        </div>
                        <span className="font-black text-lg tracking-tight text-white">ClubFlow</span>
                    </div>
                </header>

                {/* Centre Emotional Hook & Outcome Value */}
                <main className="relative z-10 max-w-3xl w-full mx-auto px-5 sm:px-8 py-8 sm:py-14 flex flex-col items-center text-center">
                    <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#e11d48]/15 border border-[#e11d48]/35 text-[#fda4af] text-xs font-bold tracking-wide mb-5">
                        <Sparkles className="h-3.5 w-3.5 text-[#fb7185]" />
                        Built for Grassroots &amp; Non-League Managers
                    </div>

                    <h1 className="text-3xl sm:text-5xl md:text-[54px] font-black tracking-tight text-white leading-[1.1]">
                        Spend less time organising.{" "}
                        <span className="text-[#fb7185]">More time coaching.</span>
                    </h1>

                    <p className="mt-4 text-base sm:text-lg text-slate-300 max-w-xl leading-relaxed font-normal">
                        Your team, your players, your training and your matchday preparation — brought together in one place.
                    </p>

                    <div className="mt-7 w-full sm:w-auto flex flex-col items-center gap-2.5">
                        <Button
                            type="button"
                            onClick={handleStartBuildingClub}
                            disabled={isSaving}
                            className="w-full sm:w-auto min-w-[250px] h-14 px-8 rounded-2xl bg-[#e11d48] hover:bg-[#be123c] text-white font-extrabold text-base shadow-xl shadow-rose-950/50 transition-all active:scale-[0.99] cursor-pointer"
                        >
                            {isSaving ? (
                                <Loader2 className="h-5 w-5 animate-spin" />
                            ) : (
                                <>
                                    Build your club
                                    <ArrowRight className="ml-2.5 h-5 w-5" />
                                </>
                            )}
                        </Button>
                        <p className="text-xs text-slate-400">
                            90-second custom setup • 30-day free full access (no card needed)
                        </p>
                    </div>

                    {/* Emotional Pain-to-Relief Contrast Grid */}
                    <div className="mt-10 w-full grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-left">
                        <div className="rounded-2xl bg-white/[0.03] border border-white/10 p-4 sm:p-5">
                            <p className="text-[11px] font-extrabold uppercase tracking-wider text-rose-400 mb-2.5">
                                Leave behind the Friday-night scramble
                            </p>
                            <ul className="space-y-2 text-xs text-slate-400">
                                <li className="flex items-start gap-2">
                                    <X className="h-3.5 w-3.5 text-rose-400 shrink-0 mt-0.5" />
                                    <span>Chasing &ldquo;who&apos;s available?&rdquo; across buried WhatsApp chats</span>
                                </li>
                                <li className="flex items-start gap-2">
                                    <X className="h-3.5 w-3.5 text-rose-400 shrink-0 mt-0.5" />
                                    <span>Scribbling formations on paper after late Friday drop-outs</span>
                                </li>
                                <li className="flex items-start gap-2">
                                    <X className="h-3.5 w-3.5 text-rose-400 shrink-0 mt-0.5" />
                                    <span>Outdated spreadsheets for appearances, goals and training</span>
                                </li>
                            </ul>
                        </div>

                        <div className="rounded-2xl bg-emerald-500/[0.06] border border-emerald-500/25 p-4 sm:p-5">
                            <p className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-400 mb-2.5">
                                Walk into matchday feeling like a pro setup
                            </p>
                            <ul className="space-y-2 text-xs text-slate-200">
                                <li className="flex items-start gap-2">
                                    <Check className="h-3.5 w-3.5 text-emerald-400 shrink-0 mt-0.5" />
                                    <span>Tactics board branded in your actual club badge &amp; kit colours</span>
                                </li>
                                <li className="flex items-start gap-2">
                                    <Check className="h-3.5 w-3.5 text-emerald-400 shrink-0 mt-0.5" />
                                    <span>1-tap WhatsApp fixture &amp; training briefings ready in seconds</span>
                                </li>
                                <li className="flex items-start gap-2">
                                    <Check className="h-3.5 w-3.5 text-emerald-400 shrink-0 mt-0.5" />
                                    <span>Live attendance, Golden Boot &amp; MOTM leaderboards all season</span>
                                </li>
                            </ul>
                        </div>
                    </div>
                </main>

                <footer className="relative z-10 max-w-5xl w-full mx-auto px-5 sm:px-8 pb-6 text-center text-[11px] text-slate-500">
                    Your club workspace is strictly private to you and your coaching staff.
                </footer>
            </div>
        );
    }

    // =========================================================================
    // STEPS 2–7 — CLUBFLOW WORKSPACE EXTENSION (Dark Top Chrome + Crisp Light Canvas)
    // =========================================================================
    const currentWorkspaceIdx = WORKSPACE_STEPS.findIndex((s) => s.step === step);
    const progressPercent = Math.round(((currentWorkspaceIdx + 1) / WORKSPACE_STEPS.length) * 100);

    return (
        <div className="min-h-[100dvh] bg-[#FCFCFD] text-[#171717] flex flex-col overflow-x-hidden">
            {/* Dark `#171717` Club Identity Bar (matches real ClubFlow sidebar aesthetic) */}
            <header className="sticky top-0 z-30 bg-[#171717] text-white border-b border-white/10">
                <div className="max-w-3xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
                    {/* Live Club Identity Preview */}
                    <div className="flex items-center gap-3 min-w-0">
                        {logoPreview ? (
                            <div className="h-10 w-10 rounded-xl bg-white/10 border border-white/15 p-1 flex items-center justify-center shrink-0 overflow-hidden">
                                <img
                                    src={logoPreview}
                                    alt={displayClubName || "Club badge"}
                                    className="h-full w-full object-contain"
                                />
                            </div>
                        ) : (
                            <div
                                className="h-10 w-10 rounded-xl flex items-center justify-center font-black text-xs shrink-0 border border-white/15 shadow-xs"
                                style={accentFillStyle}
                            >
                                {getClubInitials(displayClubName)}
                            </div>
                        )}
                        <div className="min-w-0">
                            <div className="flex items-center gap-2">
                                <span className="font-bold text-sm sm:text-base text-zinc-100 truncate">
                                    {displayClubName || "Your Football Club"}
                                </span>
                                {existingPlayers.length > 0 && (
                                    <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-[10px] font-bold text-emerald-300 shrink-0">
                                        <Users className="h-2.5 w-2.5" />
                                        {existingPlayers.length} {existingPlayers.length === 1 ? "player" : "players"}
                                    </span>
                                )}
                            </div>
                            <p className="text-[11px] text-zinc-400 truncate">
                                {[teamName.trim() || "First Team", competition.trim()].filter(Boolean).join(" • ")}
                            </p>
                        </div>
                    </div>

                    {/* Step Counter & Rerun Exit */}
                    <div className="flex items-center gap-2.5 shrink-0">
                        <span className="text-xs font-semibold text-zinc-300 bg-white/5 border border-white/10 px-2.5 py-1 rounded-lg">
                            Step {currentWorkspaceIdx + 1} of {WORKSPACE_STEPS.length}
                        </span>
                        {isRerun && (
                            <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => router.push("/dashboard")}
                                className="h-8 px-2.5 text-xs text-zinc-300 hover:text-white hover:bg-white/10"
                            >
                                Exit
                            </Button>
                        )}
                    </div>
                </div>

                {/* Desktop Milestone Pills + Smooth Mobile Progress Track */}
                <div className="bg-[#1F1F22] border-t border-white/5">
                    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-2 hidden sm:grid sm:grid-cols-6 gap-1.5">
                        {WORKSPACE_STEPS.map((ws, idx) => {
                            const isCompleted = step > ws.step;
                            const isCurrent = step === ws.step;
                            const canJump = isCompleted || isRerun || returnToSummary;
                            return (
                                <button
                                    key={ws.step}
                                    type="button"
                                    disabled={!canJump}
                                    onClick={() => {
                                        if (canJump) {
                                            setStepError(null);
                                            setStep(ws.step);
                                        }
                                    }}
                                    className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition-all text-left truncate ${
                                        isCurrent
                                            ? "bg-white text-zinc-900 shadow-2xs"
                                            : isCompleted
                                              ? "bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25 cursor-pointer"
                                              : canJump
                                                ? "text-zinc-400 hover:text-zinc-200 cursor-pointer"
                                                : "text-zinc-500 cursor-default"
                                    }`}
                                >
                                    <span
                                        className={`h-4 w-4 rounded-full flex items-center justify-center text-[10px] font-extrabold shrink-0 ${
                                            isCompleted
                                                ? "bg-emerald-500 text-zinc-950"
                                                : isCurrent
                                                  ? ""
                                                  : "bg-white/10 text-zinc-400"
                                        }`}
                                        style={isCurrent ? accentFillStyle : undefined}
                                    >
                                        {isCompleted ? <Check className="h-2.5 w-2.5" /> : idx + 1}
                                    </span>
                                    <span className="truncate">{ws.shortLabel}</span>
                                </button>
                            );
                        })}
                    </div>

                    {/* Mobile Clean Progress Bar (No Horizontal Scroll) */}
                    <div className="sm:hidden h-1 w-full bg-white/10 overflow-hidden">
                        <div
                            className="h-full transition-all duration-300"
                            style={{ width: `${progressPercent}%`, backgroundColor: accentHex }}
                        />
                    </div>
                </div>
            </header>

            {/* Main Onboarding Content Canvas */}
            <main className="flex-1 max-w-2xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-10">
                {stepError && (
                    <div className="mb-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs sm:text-sm font-medium text-rose-700 flex items-center justify-between gap-3">
                        <span>{stepError}</span>
                        <button
                            type="button"
                            onClick={() => setStepError(null)}
                            className="text-rose-500 hover:text-rose-800 p-1"
                            aria-label="Dismiss error"
                        >
                            <X className="h-4 w-4" />
                        </button>
                    </div>
                )}

                {/* ========================================================= */}
                {/* STEP 2 — ABOUT YOUR CLUB & DRESSING ROOM CUSTOMISATION    */}
                {/* ========================================================= */}
                {step === 2 && (
                    <form onSubmit={handleSaveClubProfile} className="space-y-6">
                        <div>
                            <span
                                className="inline-block text-[11px] font-extrabold uppercase tracking-wider mb-1.5"
                                style={{ color: accentTextHex }}
                            >
                                Club Identity &amp; Colours
                            </span>
                            <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-zinc-900">
                                First, let&apos;s get to know your club.
                            </h1>
                            <p className="mt-1.5 text-sm text-zinc-600 leading-relaxed">
                                Your club badge, home shirt colour and division turn ClubFlow into your own digital dressing room — powering your tactics board and matchday graphics.
                            </p>
                        </div>

                        <div className="bg-white border border-zinc-200 rounded-2xl p-5 sm:p-6 shadow-xs space-y-6">
                            {/* Club Badge Upload + Live Shirt/Crest Identity Card */}
                            <div className="rounded-xl bg-zinc-50 border border-zinc-200/80 p-4 flex flex-col sm:flex-row items-center gap-4">
                                <button
                                    type="button"
                                    onClick={() => badgeInputRef.current?.click()}
                                    className="group relative h-20 w-20 rounded-2xl bg-white border-2 border-dashed border-zinc-300 hover:border-zinc-500 flex items-center justify-center overflow-hidden shrink-0 transition-all cursor-pointer shadow-2xs"
                                    aria-label="Upload club badge"
                                >
                                    {isUploadingBadge ? (
                                        <Loader2 className="h-6 w-6 text-zinc-400 animate-spin" />
                                    ) : logoPreview ? (
                                        <img
                                            src={logoPreview}
                                            alt="Club badge preview"
                                            className="h-16 w-16 object-contain"
                                        />
                                    ) : (
                                        <div className="flex flex-col items-center gap-1 text-zinc-400 group-hover:text-zinc-700">
                                            <Upload className="h-5 w-5" />
                                            <span className="text-[10px] font-bold">Badge</span>
                                        </div>
                                    )}
                                </button>
                                <input
                                    ref={badgeInputRef}
                                    type="file"
                                    accept="image/png,image/jpeg,image/webp,image/gif"
                                    onChange={handleBadgeUpload}
                                    className="hidden"
                                />

                                <div className="flex-1 text-center sm:text-left space-y-2">
                                    <div>
                                        <p className="text-sm font-bold text-zinc-900">
                                            {logoPreview ? "Looking sharp — your crest is live" : "Upload your club badge"}
                                        </p>
                                        <p className="text-xs text-zinc-500 mt-0.5">
                                            Displayed across your sidebar, matchday team sheets and player links. Optional — add anytime.
                                        </p>
                                    </div>
                                    <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                                        <Button
                                            type="button"
                                            variant="outline"
                                            size="sm"
                                            onClick={() => badgeInputRef.current?.click()}
                                            disabled={isUploadingBadge}
                                            className="h-9 px-3.5 text-xs font-bold border-zinc-300 bg-white text-zinc-800 hover:bg-zinc-100"
                                        >
                                            <Upload className="h-3.5 w-3.5 mr-1.5" />
                                            {logoPreview ? "Change badge" : "Choose image"}
                                        </Button>
                                        {logoPreview && (
                                            <Button
                                                type="button"
                                                variant="ghost"
                                                size="sm"
                                                onClick={() => setLogoPreview(null)}
                                                className="h-9 px-2.5 text-xs text-zinc-500 hover:text-rose-600"
                                            >
                                                Remove
                                            </Button>
                                        )}
                                    </div>
                                </div>

                                {/* Live Home Shirt Preview Token */}
                                <div className="hidden sm:flex flex-col items-center justify-center px-3 py-2 rounded-xl bg-white border border-zinc-200 shrink-0">
                                    <div
                                        className="h-10 w-10 rounded-xl flex items-center justify-center border border-black/10 shadow-2xs transition-colors"
                                        style={{
                                            backgroundColor: homeKitShirt,
                                            color: getHexLuminance(homeKitShirt) > 0.68 ? "#0f172a" : "#ffffff",
                                        }}
                                    >
                                        <Shirt className="h-5 w-5" />
                                    </div>
                                    <span className="text-[10px] font-bold text-zinc-500 mt-1">Home Kit</span>
                                </div>
                            </div>

                            {/* Home Kit & Brand Colour Customiser */}
                            <div className="space-y-2">
                                <div className="flex items-center justify-between">
                                    <span className="text-xs font-bold text-zinc-800">
                                        Home shirt &amp; club colour
                                    </span>
                                    <span className="text-[11px] text-zinc-500">
                                        Used on your Matchday Planner pitch
                                    </span>
                                </div>
                                <div className="flex flex-wrap items-center gap-2">
                                    {extractedSwatches.map((hex) => {
                                        const active = homeKitShirt.toLowerCase() === hex.toLowerCase();
                                        return (
                                            <button
                                                key={`ext-${hex}`}
                                                type="button"
                                                onClick={() => {
                                                    setPrimaryColor(hex);
                                                    setHomeKitShirt(hex);
                                                }}
                                                title="Matched from your badge"
                                                aria-label={`Select badge colour ${hex}`}
                                                className={`h-8 w-8 rounded-full border transition-transform cursor-pointer ${
                                                    active
                                                        ? "scale-110 ring-2 ring-zinc-900 ring-offset-2"
                                                        : "border-zinc-300 hover:scale-105"
                                                }`}
                                                style={{ backgroundColor: hex }}
                                            />
                                        );
                                    })}
                                    {KIT_COLOR_PRESETS.filter(
                                        (c) => !extractedSwatches.some((e) => e.toLowerCase() === c.hex.toLowerCase())
                                    ).map((preset) => {
                                        const active = homeKitShirt.toLowerCase() === preset.hex.toLowerCase();
                                        return (
                                            <button
                                                key={preset.hex}
                                                type="button"
                                                onClick={() => {
                                                    setHomeKitShirt(preset.hex);
                                                    setPrimaryColor(preset.hex);
                                                }}
                                                title={preset.name}
                                                aria-label={`Select ${preset.name}`}
                                                className={`h-8 w-8 rounded-full border transition-transform cursor-pointer ${
                                                    active
                                                        ? "scale-110 ring-2 ring-zinc-900 ring-offset-2"
                                                        : "border-zinc-300 hover:scale-105"
                                                }`}
                                                style={{ backgroundColor: preset.hex }}
                                            />
                                        );
                                    })}
                                    <label
                                        title="Pick custom hex colour"
                                        className="h-8 px-2.5 rounded-full border border-zinc-300 bg-zinc-50 hover:bg-zinc-100 text-[11px] font-bold text-zinc-700 inline-flex items-center gap-1.5 cursor-pointer"
                                    >
                                        <input
                                            type="color"
                                            value={homeKitShirt}
                                            onChange={(e) => {
                                                setHomeKitShirt(e.target.value);
                                                setPrimaryColor(e.target.value);
                                            }}
                                            className="h-4 w-4 rounded border-0 bg-transparent p-0 cursor-pointer"
                                        />
                                        Custom
                                    </label>
                                </div>

                                {/* #3 Away & GK Shirt Picker Strip */}
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                                    <div className="rounded-xl border border-zinc-200 bg-zinc-50/70 p-3 flex items-center justify-between gap-2.5">
                                        <div className="flex items-center gap-2.5 min-w-0">
                                            <div
                                                className="h-8 w-8 rounded-lg border border-black/15 flex items-center justify-center shrink-0 shadow-2xs"
                                                style={{
                                                    backgroundColor: awayKitShirt,
                                                    color: getHexLuminance(awayKitShirt) > 0.68 ? "#0f172a" : "#ffffff",
                                                }}
                                            >
                                                <Shirt className="h-4 w-4" />
                                            </div>
                                            <div className="min-w-0">
                                                <p className="text-xs font-bold text-zinc-800">Away shirt</p>
                                                <p className="text-[10px] text-zinc-500 truncate">Auto-used on away fixtures</p>
                                            </div>
                                        </div>
                                        <div className="flex items-center gap-1 shrink-0">
                                            {AWAY_KIT_PRESETS.slice(0, 4).map((hex) => (
                                                <button
                                                    key={`away-${hex}`}
                                                    type="button"
                                                    onClick={() => setAwayKitShirt(hex)}
                                                    className={`h-5 w-5 rounded-full border cursor-pointer ${
                                                        awayKitShirt.toLowerCase() === hex.toLowerCase()
                                                            ? "ring-2 ring-zinc-900 ring-offset-1"
                                                            : "border-zinc-300"
                                                    }`}
                                                    style={{ backgroundColor: hex }}
                                                    aria-label={`Away kit ${hex}`}
                                                />
                                            ))}
                                            <input
                                                type="color"
                                                value={awayKitShirt}
                                                onChange={(e) => setAwayKitShirt(e.target.value)}
                                                title="Custom Away Shirt Colour"
                                                className="h-5 w-5 rounded cursor-pointer border-0 bg-transparent p-0 ml-0.5"
                                            />
                                        </div>
                                    </div>

                                    <div className="rounded-xl border border-zinc-200 bg-zinc-50/70 p-3 flex items-center justify-between gap-2.5">
                                        <div className="flex items-center gap-2.5 min-w-0">
                                            <div
                                                className="h-8 w-8 rounded-lg border border-black/15 flex items-center justify-center shrink-0 shadow-2xs"
                                                style={{
                                                    backgroundColor: gkKitColor,
                                                    color: getHexLuminance(gkKitColor) > 0.68 ? "#0f172a" : "#ffffff",
                                                }}
                                            >
                                                <Shirt className="h-4 w-4" />
                                            </div>
                                            <div className="min-w-0">
                                                <p className="text-xs font-bold text-zinc-800">GK shirt</p>
                                                <p className="text-[10px] text-zinc-500 truncate">Goalkeeper #1 jersey</p>
                                            </div>
                                        </div>
                                        <div className="flex items-center gap-1 shrink-0">
                                            {GK_KIT_PRESETS.slice(0, 4).map((hex) => (
                                                <button
                                                    key={`gk-${hex}`}
                                                    type="button"
                                                    onClick={() => setGkKitColor(hex)}
                                                    className={`h-5 w-5 rounded-full border cursor-pointer ${
                                                        gkKitColor.toLowerCase() === hex.toLowerCase()
                                                            ? "ring-2 ring-zinc-900 ring-offset-1"
                                                            : "border-zinc-300"
                                                    }`}
                                                    style={{ backgroundColor: hex }}
                                                    aria-label={`GK kit ${hex}`}
                                                />
                                            ))}
                                            <input
                                                type="color"
                                                value={gkKitColor}
                                                onChange={(e) => setGkKitColor(e.target.value)}
                                                title="Custom GK Shirt Colour"
                                                className="h-5 w-5 rounded cursor-pointer border-0 bg-transparent p-0 ml-0.5"
                                            />
                                        </div>
                                    </div>
                                </div>
                            </div>

                            {/* #6 Adult Open-Age vs Youth / Junior Football Mode Switch */}
                            <div className="space-y-2">
                                <label className="block text-xs font-bold text-zinc-800">
                                    Club setup type
                                </label>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setClubMode("adult");
                                            if (YOUTH_TEAM_PRESETS.includes(teamName.trim()) && teamName.trim() !== "U18s") {
                                                setTeamName("First Team");
                                            }
                                        }}
                                        className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                                            clubMode === "adult"
                                                ? "bg-white border-zinc-900 ring-2 ring-zinc-900/10"
                                                : "bg-zinc-50 border-zinc-200 hover:bg-zinc-100"
                                        }`}
                                    >
                                        <div className="flex items-center justify-between">
                                            <span className="text-sm font-bold text-zinc-900">
                                                Adult / Open-Age Football
                                            </span>
                                            {clubMode === "adult" && (
                                                <Check className="h-4 w-4" style={{ color: accentTextHex }} />
                                            )}
                                        </div>
                                        <p className="text-[11px] text-zinc-500 mt-0.5">
                                            11v11 competitive setup, match subs &amp; full-season leaderboards.
                                        </p>
                                    </button>

                                    <button
                                        type="button"
                                        onClick={() => {
                                            setClubMode("youth");
                                            setPaysPlayersOrStaff(false);
                                            if (teamName.trim() === "First Team") {
                                                setTeamName("U14s");
                                            }
                                        }}
                                        className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                                            clubMode === "youth"
                                                ? "bg-white border-zinc-900 ring-2 ring-zinc-900/10"
                                                : "bg-zinc-50 border-zinc-200 hover:bg-zinc-100"
                                        }`}
                                    >
                                        <div className="flex items-center justify-between">
                                            <span className="text-sm font-bold text-zinc-900">
                                                Youth / Academy Football
                                            </span>
                                            {clubMode === "youth" && (
                                                <Check className="h-4 w-4" style={{ color: accentTextHex }} />
                                            )}
                                        </div>
                                        <p className="text-[11px] text-zinc-500 mt-0.5">
                                            Unlocks 5v5 / 7v7 / 9v9 / 11v11 formats, equal game-time &amp; parent-friendly sheets.
                                        </p>
                                    </button>
                                </div>
                            </div>

                            {/* Pay Players / Staff (Playing Budget Tab Toggle) */}
                            <div className="space-y-2">
                                <div className="flex items-center justify-between gap-2">
                                    <label className="block text-xs font-bold text-zinc-800">
                                        Do you pay players or staff?
                                    </label>
                                    <span className="text-[11px] text-zinc-500">
                                        Can be changed anytime in Settings
                                    </span>
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                    <button
                                        type="button"
                                        onClick={() => setPaysPlayersOrStaff(false)}
                                        className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                                            !paysPlayersOrStaff
                                                ? "bg-white border-zinc-900 ring-2 ring-zinc-900/10"
                                                : "bg-zinc-50 border-zinc-200 hover:bg-zinc-100"
                                        }`}
                                    >
                                        <div className="flex items-center justify-between">
                                            <span className="text-sm font-bold text-zinc-900">
                                                No — Unpaid / Volunteer
                                            </span>
                                            {!paysPlayersOrStaff && (
                                                <Check className="h-4 w-4" style={{ color: accentTextHex }} />
                                            )}
                                        </div>
                                        <p className="text-[11px] text-zinc-500 mt-0.5">
                                            Keeps your sidebar clean without a playing budget tab.
                                        </p>
                                    </button>

                                    <button
                                        type="button"
                                        onClick={() => setPaysPlayersOrStaff(true)}
                                        className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                                            paysPlayersOrStaff
                                                ? "bg-white border-zinc-900 ring-2 ring-zinc-900/10"
                                                : "bg-zinc-50 border-zinc-200 hover:bg-zinc-100"
                                        }`}
                                    >
                                        <div className="flex items-center justify-between">
                                            <span className="text-sm font-bold text-zinc-900">
                                                Yes — Track Playing Budget
                                            </span>
                                            {paysPlayersOrStaff && (
                                                <Check className="h-4 w-4" style={{ color: accentTextHex }} />
                                            )}
                                        </div>
                                        <p className="text-[11px] text-zinc-500 mt-0.5">
                                            Adds a Budget tab to track player/staff pay and remaining budget.
                                        </p>
                                    </button>
                                </div>
                            </div>

                            {/* Club Name */}
                            <div className="space-y-1.5">
                                <label htmlFor="cf-club-name" className="block text-xs font-bold text-zinc-800">
                                    Club name <span className="text-rose-600">*</span>
                                </label>
                                <Input
                                    id="cf-club-name"
                                    value={clubName}
                                    onChange={(e) => setClubName(e.target.value)}
                                    placeholder="e.g. Camden United FC"
                                    required
                                    className="h-12 rounded-xl bg-white border-zinc-300 text-zinc-900 text-sm font-semibold placeholder:text-zinc-400"
                                />
                            </div>

                            {/* Team Name + Mode-Aware Quick Chips */}
                            <div className="space-y-2">
                                <label htmlFor="cf-team-name" className="block text-xs font-bold text-zinc-800">
                                    Team name
                                </label>
                                <Input
                                    id="cf-team-name"
                                    value={teamName}
                                    onChange={(e) => setTeamName(e.target.value)}
                                    placeholder={
                                        clubMode === "youth"
                                            ? "e.g. U14 Reds, U12 Youth, U16 Academy"
                                            : "e.g. First Team, Reserves, Sunday XI"
                                    }
                                    className="h-12 rounded-xl bg-white border-zinc-300 text-zinc-900 text-sm font-medium placeholder:text-zinc-400"
                                />
                                <div className="flex flex-wrap gap-1.5 pt-0.5">
                                    {(clubMode === "youth" ? YOUTH_TEAM_PRESETS : ADULT_TEAM_PRESETS).map((preset) => {
                                        const active = teamName.trim().toLowerCase() === preset.toLowerCase();
                                        return (
                                            <button
                                                key={preset}
                                                type="button"
                                                onClick={() => setTeamName(preset)}
                                                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                                                    active
                                                        ? "bg-zinc-900 text-white border-zinc-900"
                                                        : "bg-zinc-50 text-zinc-700 border-zinc-200 hover:bg-zinc-100"
                                                }`}
                                            >
                                                {preset}
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>

                            {/* Competition & Location */}
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                <div className="space-y-1.5">
                                    <label htmlFor="cf-competition" className="block text-xs font-bold text-zinc-800">
                                        League or competition
                                    </label>
                                    <Input
                                        id="cf-competition"
                                        value={competition}
                                        onChange={(e) => setCompetition(e.target.value)}
                                        placeholder="e.g. Middlesex County League"
                                        className="h-12 rounded-xl bg-white border-zinc-300 text-zinc-900 text-sm placeholder:text-zinc-400"
                                    />
                                </div>

                                <div className="space-y-1.5">
                                    <label htmlFor="cf-location" className="block text-xs font-bold text-zinc-800">
                                        Location / home area
                                    </label>
                                    <Input
                                        id="cf-location"
                                        value={location}
                                        onChange={(e) => setLocation(e.target.value)}
                                        placeholder="e.g. North London"
                                        className="h-12 rounded-xl bg-white border-zinc-300 text-zinc-900 text-sm placeholder:text-zinc-400"
                                    />
                                </div>
                            </div>

                            {/* #1 FA Full-Time / League URL Zero-Admin Auto-Setup */}
                            <div className="rounded-xl bg-zinc-50 border border-zinc-200 p-4 space-y-2.5">
                                <div className="flex items-center justify-between gap-2 flex-wrap">
                                    <div>
                                        <p className="text-xs font-extrabold text-zinc-900 flex items-center gap-1.5">
                                            <Sparkles className="h-3.5 w-3.5" style={{ color: accentTextHex }} />
                                            Zero-Admin League &amp; Fixture Auto-Import (Optional)
                                        </p>
                                        <p className="text-[11px] text-zinc-500 mt-0.5">
                                            Paste your FA Full-Time or league table URL to pull in your division standings, opponents and fixtures automatically.
                                        </p>
                                    </div>
                                </div>
                                <div className="flex flex-col sm:flex-row gap-2">
                                    <Input
                                        type="url"
                                        value={leagueUrlInput}
                                        onChange={(e) => setLeagueUrlInput(e.target.value)}
                                        placeholder="https://fulltime.thefa.com/... or league table URL"
                                        className="h-10 rounded-xl bg-white border-zinc-300 text-zinc-900 text-xs flex-1"
                                    />
                                    <Button
                                        type="button"
                                        variant="outline"
                                        disabled={isSyncingLeagueUrl || !leagueUrlInput.trim()}
                                        onClick={handleOnboardingLeagueSync}
                                        className="h-10 px-4 rounded-xl border-zinc-300 bg-white text-zinc-900 hover:bg-zinc-100 font-bold text-xs shrink-0"
                                    >
                                        {isSyncingLeagueUrl ? (
                                            <>
                                                <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                                                Importing...
                                            </>
                                        ) : (
                                            <>
                                                <Trophy className="h-3.5 w-3.5 mr-1.5" style={{ color: accentTextHex }} />
                                                Auto-Import League
                                            </>
                                        )}
                                    </Button>
                                </div>
                                {leagueSyncSummary && (
                                    <div
                                        className={`rounded-lg px-3 py-2 text-xs font-semibold flex items-center gap-2 ${
                                            leagueSyncSummary.type === "success"
                                                ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                                                : "bg-amber-50 text-amber-800 border border-amber-200"
                                        }`}
                                    >
                                        {leagueSyncSummary.type === "success" ? (
                                            <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                                        ) : (
                                            <Clock className="h-4 w-4 text-amber-600 shrink-0" />
                                        )}
                                        <span>{leagueSyncSummary.text}</span>
                                    </div>
                                )}
                                <div className="flex items-center justify-between pt-0.5">
                                    <button
                                        type="button"
                                        onClick={() => setShowLeaguePasteBox((v) => !v)}
                                        className="text-[11px] font-bold text-zinc-500 hover:text-zinc-900 underline underline-offset-2 cursor-pointer"
                                    >
                                        {showLeaguePasteBox
                                            ? "Hide quick table paste"
                                            : "Or paste copied league table rows directly"}
                                    </button>
                                </div>
                                {showLeaguePasteBox && (
                                    <div className="space-y-2 pt-1">
                                        <textarea
                                            rows={4}
                                            value={rawLeagueTablePaste}
                                            onChange={(e) => setRawLeagueTablePaste(e.target.value)}
                                            placeholder="Highlight & copy your division table rows from FA Full-Time (Pos, Team, P, W, D, L, F, A, GD, PTS) and paste here..."
                                            className="w-full rounded-xl border border-zinc-300 bg-white p-2.5 text-xs text-zinc-900 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-zinc-900"
                                        />
                                        <Button
                                            type="button"
                                            size="sm"
                                            disabled={!rawLeagueTablePaste.trim() || isSyncingLeagueUrl}
                                            onClick={handleOnboardingLeaguePasteImport}
                                            className="h-8 px-3.5 rounded-lg font-bold text-xs cursor-pointer"
                                            style={accentFillStyle}
                                        >
                                            Import pasted standings
                                        </Button>
                                    </div>
                                )}
                            </div>
                        </div>

                        {/* Navigation Footer */}
                        <div className="flex items-center justify-between gap-3 pt-2">
                            {!isRerun && !returnToSummary ? (
                                <Button
                                    type="button"
                                    variant="ghost"
                                    onClick={() => setStep(1)}
                                    className="h-12 px-4 rounded-xl text-zinc-600 hover:text-zinc-900 hover:bg-zinc-100 font-semibold"
                                >
                                    <ArrowLeft className="h-4 w-4 mr-1.5" />
                                    Back
                                </Button>
                            ) : (
                                <div />
                            )}

                            <Button
                                type="submit"
                                disabled={isSaving}
                                className="h-12 px-7 rounded-xl font-bold text-sm shadow-sm cursor-pointer"
                                style={accentFillStyle}
                            >
                                {isSaving ? (
                                    <Loader2 className="h-4 w-4 animate-spin" />
                                ) : returnToSummary ? (
                                    <>
                                        Save &amp; back to summary <Check className="ml-2 h-4 w-4" />
                                    </>
                                ) : (
                                    <>
                                        Continue <ArrowRight className="ml-2 h-4 w-4" />
                                    </>
                                )}
                            </Button>
                        </div>
                    </form>
                )}

                {/* ========================================================= */}
                {/* STEP 3 — YOUR ROLE                                        */}
                {/* ========================================================= */}
                {step === 3 && (
                    <div className="space-y-6">
                        <div>
                            <span
                                className="inline-block text-[11px] font-extrabold uppercase tracking-wider mb-1.5"
                                style={{ color: accentTextHex }}
                            >
                                Personalisation
                            </span>
                            <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-zinc-900">
                                What do you do at your club?
                            </h1>
                            <p className="mt-1.5 text-sm text-zinc-600 leading-relaxed">
                                We&apos;ll highlight the most useful matchweek shortcuts for you — without locking away any part of ClubFlow.
                            </p>
                        </div>

                        <div className="space-y-2.5">
                            {ONBOARDING_ROLES.map((roleOption) => {
                                const isSelected = selectedRole === roleOption.id;
                                return (
                                    <button
                                        key={roleOption.id}
                                        type="button"
                                        onClick={() => handleSelectRoleOption(roleOption.id)}
                                        className={`w-full text-left rounded-2xl border p-4 sm:p-5 transition-all cursor-pointer flex items-start justify-between gap-4 ${
                                            isSelected
                                                ? "bg-white border-zinc-900 ring-2 ring-zinc-900/10 shadow-xs"
                                                : "bg-white border-zinc-200 hover:border-zinc-300"
                                        }`}
                                    >
                                        <div className="space-y-1 min-w-0">
                                            <div className="flex items-center gap-2 flex-wrap">
                                                <span className="text-base font-bold text-zinc-900">
                                                    {roleOption.label}
                                                </span>
                                            </div>
                                            <p className="text-xs sm:text-sm text-zinc-600 leading-relaxed">
                                                {roleOption.description}
                                            </p>
                                            <p className="text-[11px] font-semibold text-zinc-500 pt-0.5">
                                                {roleOption.highlight}
                                            </p>
                                        </div>

                                        <div
                                            className={`h-6 w-6 rounded-full border flex items-center justify-center shrink-0 mt-0.5 transition-colors ${
                                                isSelected ? "border-transparent text-white" : "border-zinc-300 bg-zinc-50"
                                            }`}
                                            style={isSelected ? accentFillStyle : undefined}
                                        >
                                            {isSelected && <Check className="h-3.5 w-3.5" />}
                                        </div>
                                    </button>
                                );
                            })}
                        </div>

                        {selectedRole === "Other" && (
                            <div className="bg-white border border-zinc-200 rounded-2xl p-4 space-y-1.5">
                                <label htmlFor="cf-custom-role" className="block text-xs font-bold text-zinc-800">
                                    How would you describe your role? (optional)
                                </label>
                                <Input
                                    id="cf-custom-role"
                                    value={customRoleLabel}
                                    onChange={(e) => setCustomRoleLabel(e.target.value)}
                                    placeholder="e.g. Player-Manager, Chairman, Head of Youth"
                                    className="h-11 rounded-xl bg-white border-zinc-300 text-zinc-900 text-sm"
                                />
                            </div>
                        )}

                        <div className="flex items-center justify-between gap-3 pt-2">
                            <Button
                                type="button"
                                variant="ghost"
                                onClick={() => setStep(returnToSummary ? 7 : 2)}
                                className="h-12 px-4 rounded-xl text-zinc-600 hover:text-zinc-900 hover:bg-zinc-100 font-semibold"
                            >
                                <ArrowLeft className="h-4 w-4 mr-1.5" />
                                Back
                            </Button>

                            <Button
                                type="button"
                                onClick={handleSaveRole}
                                disabled={isSaving}
                                className="h-12 px-7 rounded-xl font-bold text-sm shadow-sm cursor-pointer"
                                style={accentFillStyle}
                            >
                                {isSaving ? (
                                    <Loader2 className="h-4 w-4 animate-spin" />
                                ) : returnToSummary ? (
                                    <>
                                        Save &amp; back to summary <Check className="ml-2 h-4 w-4" />
                                    </>
                                ) : (
                                    <>
                                        Continue <ArrowRight className="ml-2 h-4 w-4" />
                                    </>
                                )}
                            </Button>
                        </div>
                    </div>
                )}

                {/* ========================================================= */}
                {/* STEP 4 — BUILD YOUR SQUAD + LIVE TACTICS PITCH & CHART    */}
                {/* ========================================================= */}
                {step === 4 && (() => {
                    const currentPitchSlots = buildOnboardingPitchSlots(preferredFormation);
                    const selectedPitchSlot =
                        activePitchSlotIdx !== null ? currentPitchSlots[activePitchSlotIdx] || null : null;
                    const alreadyPinnedIds = new Set(Object.values(pinnedSlotPlayers));

                    return (
                        <div className="space-y-6">
                            <div>
                                <div className="flex items-center justify-between gap-2 mb-1.5">
                                    <span
                                        className="text-[11px] font-extrabold uppercase tracking-wider"
                                        style={{ color: accentTextHex }}
                                    >
                                        Squad &amp; Tactics Board • Optional
                                    </span>
                                    <span className="text-xs font-semibold text-zinc-500">
                                        {teamName.trim() || "First Team"}
                                    </span>
                                </div>
                                <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-zinc-900">
                                    Let&apos;s get your squad together.
                                </h1>
                                <p className="mt-1.5 text-sm text-zinc-600 leading-relaxed">
                                    Pick your preferred matchday shape and add your squad list (or skip for later). Players pasted without positions are marked <strong>TBC</strong> — we never guess positions or assume your starting XI.
                                </p>
                            </div>

                            {/* Live Tactics Pitch + Full Formation Picker + Positional Filter Bar */}
                            <div className="bg-white border border-zinc-200 rounded-2xl p-4 sm:p-5 shadow-xs space-y-4">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex items-center gap-2.5">
                                        <div
                                            className="h-9 w-9 rounded-xl flex items-center justify-center font-black text-sm shrink-0"
                                            style={
                                                existingPlayers.length > 0
                                                    ? { backgroundColor: "#10b981", color: "#ffffff" }
                                                    : accentFillStyle
                                            }
                                        >
                                            {isLoadingPlayers ? (
                                                <Loader2 className="h-4 w-4 animate-spin" />
                                            ) : (
                                                existingPlayers.length
                                            )}
                                        </div>
                                        <div>
                                            <p className="text-sm font-extrabold text-zinc-900">
                                                {existingPlayers.length === 0
                                                    ? "No players added yet"
                                                    : `${existingPlayers.length} ${
                                                          existingPlayers.length === 1 ? "player" : "players"
                                                      } in ${teamName.trim() || "your squad"}`}
                                            </p>
                                            <p className="text-[11px] text-zinc-500">
                                                Preferred shape: <strong>{preferredFormation}</strong>
                                                {existingPlayers.length > 0 ? " • Tap any pitch peg to place a starter (optional)" : ""}
                                            </p>
                                        </div>
                                    </div>

                                    {Object.keys(pinnedSlotPlayers).length > 0 && (
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setPinnedSlotPlayers({});
                                                setActivePitchSlotIdx(null);
                                            }}
                                            className="text-[11px] font-bold text-zinc-500 hover:text-zinc-900 px-2 py-1 rounded-lg hover:bg-zinc-100 cursor-pointer"
                                        >
                                            Clear pitch pegs
                                        </button>
                                    )}
                                </div>

                                {/* Full Formation Selector (All 18 11v11 Formations + Small-Sided in Youth Mode) */}
                                <div className="space-y-1.5">
                                    <div className="flex items-center justify-between">
                                        <span className="text-[11px] font-extrabold uppercase tracking-wider text-zinc-500">
                                            Select Base Formation ({availableFormationOptions.length} shapes)
                                        </span>
                                        {availableFormationOptions.length > 8 && (
                                            <button
                                                type="button"
                                                onClick={() => setShowAllFormations((v) => !v)}
                                                className="text-[11px] font-bold text-zinc-600 hover:text-zinc-900 underline underline-offset-2 cursor-pointer"
                                            >
                                                {showAllFormations
                                                    ? "Show compact list"
                                                    : `View all ${availableFormationOptions.length} formations`}
                                            </button>
                                        )}
                                    </div>
                                    <div className="flex flex-wrap gap-1.5 rounded-xl bg-zinc-100/90 p-1.5 border border-zinc-200/90">
                                        {(showAllFormations
                                            ? availableFormationOptions
                                            : Array.from(
                                                  new Set([
                                                      "4-3-3",
                                                      "4-2-3-1",
                                                      "4-4-2",
                                                      "4-1-4-1",
                                                      "3-5-2",
                                                      "3-4-3",
                                                      "5-3-2",
                                                      "4-1-2-1-2",
                                                      preferredFormation,
                                                  ])
                                              ).filter((f) => availableFormationOptions.includes(f))
                                        ).map((fmt) => {
                                            const active = preferredFormation === fmt;
                                            return (
                                                <button
                                                    key={fmt}
                                                    type="button"
                                                    onClick={() => handleSelectFormation(fmt)}
                                                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-extrabold transition-all cursor-pointer ${
                                                        active
                                                            ? "bg-zinc-900 text-white shadow-2xs"
                                                            : "bg-white/70 text-zinc-700 hover:bg-white hover:text-zinc-900 border border-zinc-200/70"
                                                    }`}
                                                >
                                                    {fmt}
                                                </button>
                                            );
                                        })}
                                        {!showAllFormations && availableFormationOptions.length > 8 && (
                                            <button
                                                type="button"
                                                onClick={() => setShowAllFormations(true)}
                                                className="px-2.5 py-1.5 rounded-lg text-[11px] font-extrabold bg-white text-zinc-800 hover:bg-zinc-50 border border-dashed border-zinc-300 cursor-pointer"
                                            >
                                                +{availableFormationOptions.length - 8} more…
                                            </button>
                                        )}
                                    </div>
                                </div>

                                {/* Physical-to-Digital Live Tactics Pitch (True Formation Roles, Optional Click-to-Assign) */}
                                <LiveTacticsPitchPreview
                                    players={existingPlayers}
                                    formation={preferredFormation}
                                    shirtHex={homeKitShirt}
                                    gkShirtHex={gkKitColor}
                                    pinnedSlotPlayers={pinnedSlotPlayers}
                                    activeSlotIndex={activePitchSlotIdx}
                                    onSelectSlot={
                                        existingPlayers.length > 0
                                            ? (slotIdx) =>
                                                  setActivePitchSlotIdx((prev) => (prev === slotIdx ? null : slotIdx))
                                            : undefined
                                    }
                                />

                                {/* Optional Inline Pitch Peg Assignment Picker */}
                                {selectedPitchSlot && activePitchSlotIdx !== null && existingPlayers.length > 0 && (
                                    <div className="rounded-xl bg-zinc-900 text-white p-3 space-y-2">
                                        <div className="flex items-center justify-between gap-2">
                                            <span className="text-xs font-extrabold">
                                                Place player in <span className="text-amber-300">{selectedPitchSlot.role}</span> peg
                                            </span>
                                            <div className="flex items-center gap-1.5">
                                                {pinnedSlotPlayers[activePitchSlotIdx] && (
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            setPinnedSlotPlayers((prev) => {
                                                                const next = { ...prev };
                                                                delete next[activePitchSlotIdx];
                                                                return next;
                                                            });
                                                            setActivePitchSlotIdx(null);
                                                        }}
                                                        className="text-[11px] font-bold px-2 py-0.5 rounded bg-rose-500/20 text-rose-200 hover:bg-rose-500/30 cursor-pointer"
                                                    >
                                                        Clear peg
                                                    </button>
                                                )}
                                                <button
                                                    type="button"
                                                    onClick={() => setActivePitchSlotIdx(null)}
                                                    className="p-1 text-zinc-400 hover:text-white cursor-pointer"
                                                >
                                                    <X className="h-3.5 w-3.5" />
                                                </button>
                                            </div>
                                        </div>
                                        <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                                            {[...existingPlayers]
                                                .sort((a, b) => {
                                                    const aExact = a.position.toUpperCase() === selectedPitchSlot.role ? 0 : getPositionGroup(a.position) === selectedPitchSlot.group ? 1 : getPositionGroup(a.position) === "TBC" ? 2 : 3;
                                                    const bExact = b.position.toUpperCase() === selectedPitchSlot.role ? 0 : getPositionGroup(b.position) === selectedPitchSlot.group ? 1 : getPositionGroup(b.position) === "TBC" ? 2 : 3;
                                                    return aExact - bExact;
                                                })
                                                .map((pl) => {
                                                    const isCurrent = pinnedSlotPlayers[activePitchSlotIdx] === pl.id;
                                                    const usedElsewhere = !isCurrent && alreadyPinnedIds.has(pl.id);
                                                    return (
                                                        <button
                                                            key={pl.id}
                                                            type="button"
                                                            disabled={usedElsewhere}
                                                            onClick={() => {
                                                                setPinnedSlotPlayers((prev) => ({
                                                                    ...prev,
                                                                    [activePitchSlotIdx]: pl.id,
                                                                }));
                                                                setActivePitchSlotIdx(null);
                                                            }}
                                                            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-all ${
                                                                isCurrent
                                                                    ? "bg-amber-400 text-zinc-950 border-amber-300 cursor-pointer"
                                                                    : usedElsewhere
                                                                      ? "bg-white/5 text-zinc-500 border-white/5 cursor-not-allowed"
                                                                      : "bg-white/10 text-white border-white/15 hover:bg-white/20 cursor-pointer"
                                                            }`}
                                                        >
                                                            {[pl.firstName, pl.lastName].filter(Boolean).join(" ")}{" "}
                                                            <span className="opacity-70">({pl.position})</span>
                                                        </button>
                                                    );
                                                })}
                                        </div>
                                    </div>
                                )}

                                {/* Clickable Positional Depth & Roster Filter Cards */}
                                <div className={`grid gap-2 pt-1 ${positionalCounts.TBC > 0 ? "grid-cols-5" : "grid-cols-4"}`}>
                                    {[
                                        { key: "GK", label: "GK", count: positionalCounts.GK, refMax: 2, color: "bg-amber-500" },
                                        { key: "DEF", label: "DEF", count: positionalCounts.DEF, refMax: 6, color: "bg-sky-500" },
                                        { key: "MID", label: "MID", count: positionalCounts.MID, refMax: 6, color: "bg-emerald-500" },
                                        { key: "FWD", label: "FWD", count: positionalCounts.FWD, refMax: 5, color: "bg-rose-500" },
                                        ...(positionalCounts.TBC > 0
                                            ? [{ key: "TBC", label: "TBC", count: positionalCounts.TBC, refMax: 12, color: "bg-zinc-400" }]
                                            : []),
                                    ].map((grp) => {
                                        const pct =
                                            grp.count === 0
                                                ? 0
                                                : Math.min(100, Math.max(18, Math.round((grp.count / grp.refMax) * 100)));
                                        const isFiltered = rosterPositionFilter.toUpperCase() === grp.key;
                                        return (
                                            <button
                                                key={grp.key}
                                                type="button"
                                                onClick={() =>
                                                    setRosterPositionFilter((prev) =>
                                                        prev.toUpperCase() === grp.key ? "ALL" : grp.key
                                                    )
                                                }
                                                title={`Filter squad list by ${grp.label}`}
                                                className={`rounded-xl border px-2.5 py-2 space-y-1.5 text-left transition-all cursor-pointer ${
                                                    isFiltered
                                                        ? "bg-white border-zinc-900 ring-2 ring-zinc-900/15 shadow-2xs"
                                                        : "bg-zinc-50 border-zinc-200/80 hover:border-zinc-300"
                                                }`}
                                            >
                                                <div className="flex items-center justify-between text-[11px] font-extrabold">
                                                    <span className={isFiltered ? "text-zinc-900" : "text-zinc-600"}>
                                                        {grp.label}
                                                    </span>
                                                    <span className="text-zinc-900">{grp.count}</span>
                                                </div>
                                                <div className="h-1.5 w-full rounded-full bg-zinc-200 overflow-hidden">
                                                    <div
                                                        className={`h-full rounded-full transition-all duration-300 ${grp.color}`}
                                                        style={{ width: `${pct}%` }}
                                                    />
                                                </div>
                                            </button>
                                        );
                                    })}
                                </div>

                                {/* Entry Method Switcher (Player Link excluded during onboarding — post-onboarding only) */}
                                <div className="pt-2 border-t border-zinc-100 grid grid-cols-3 gap-1.5">
                                    {[
                                        { id: "manual" as const, label: "Quick Add", icon: Plus },
                                        { id: "paste" as const, label: "Paste List", icon: ClipboardPaste },
                                        { id: "csv" as const, label: "Upload CSV", icon: FileSpreadsheet },
                                    ].map((tab) => {
                                        const active = squadEntryMode === tab.id;
                                        const Icon = tab.icon;
                                        return (
                                            <button
                                                key={tab.id}
                                                type="button"
                                                onClick={() => {
                                                    setSquadEntryMode(tab.id);
                                                    setSquadFeedback(null);
                                                }}
                                                style={
                                                    active
                                                        ? {
                                                              backgroundColor: "#18181b",
                                                              color: "#ffffff",
                                                              borderColor: "#18181b",
                                                          }
                                                        : {
                                                              backgroundColor: "#f8fafc",
                                                              color: "#3f3f46",
                                                              borderColor: "#e4e4e7",
                                                          }
                                                }
                                                className="flex items-center justify-center gap-1.5 h-10 px-2.5 rounded-xl text-xs font-bold border transition-all cursor-pointer"
                                            >
                                                <Icon className="h-3.5 w-3.5 shrink-0" />
                                                <span className="truncate">{tab.label}</span>
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>

                            {squadFeedback && (
                                <div
                                    className={`rounded-xl border px-4 py-3 text-xs font-semibold flex items-center justify-between gap-2 ${
                                        squadFeedback.type === "success"
                                            ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                                            : "bg-rose-50 border-rose-200 text-rose-800"
                                    }`}
                                >
                                    <span>{squadFeedback.text}</span>
                                    <button
                                        type="button"
                                        onClick={() => setSquadFeedback(null)}
                                        className="opacity-60 hover:opacity-100"
                                    >
                                        <X className="h-3.5 w-3.5" />
                                    </button>
                                </div>
                            )}

                            {/* MODE 1: Rapid Mobile-Friendly Individual Entry */}
                            {squadEntryMode === "manual" && (
                                <form
                                    onSubmit={handleAddSinglePlayer}
                                    className="bg-white border border-zinc-200 rounded-2xl p-4 sm:p-5 shadow-xs space-y-4"
                                >
                                    <div className="grid grid-cols-1 sm:grid-cols-[1fr_104px] gap-3">
                                        <div className="space-y-1.5">
                                            <label htmlFor="cf-player-name" className="block text-xs font-bold text-zinc-800">
                                                Player name
                                            </label>
                                            <Input
                                                ref={manualNameInputRef}
                                                id="cf-player-name"
                                                value={manualPlayerName}
                                                onChange={(e) => setManualPlayerName(e.target.value)}
                                                placeholder="Enter player name"
                                                className="h-12 rounded-xl bg-white border-zinc-300 text-zinc-900 text-sm font-medium placeholder:text-zinc-400"
                                            />
                                        </div>
                                        <div className="space-y-1.5">
                                            <label htmlFor="cf-squad-num" className="block text-xs font-bold text-zinc-800">
                                                No. <span className="text-zinc-400 font-normal">(opt)</span>
                                            </label>
                                            <Input
                                                id="cf-squad-num"
                                                type="number"
                                                inputMode="numeric"
                                                min={1}
                                                max={99}
                                                value={manualSquadNumber}
                                                onChange={(e) => setManualSquadNumber(e.target.value)}
                                                placeholder="#"
                                                className="h-12 rounded-xl bg-white border-zinc-300 text-zinc-900 text-sm text-center placeholder:text-zinc-400"
                                            />
                                        </div>
                                    </div>

                                    <div className="space-y-1.5">
                                        <div className="flex items-center justify-between">
                                            <span className="block text-xs font-bold text-zinc-800">
                                                Position <span className="text-zinc-400 font-normal">(optional)</span>
                                            </span>
                                            {manualPosition !== "TBC" && (
                                                <button
                                                    type="button"
                                                    onClick={() => setManualPosition("TBC")}
                                                    className="text-[11px] font-bold text-zinc-500 hover:text-zinc-900 cursor-pointer"
                                                >
                                                    Clear ({manualPosition})
                                                </button>
                                            )}
                                        </div>
                                        <div className="grid grid-cols-5 sm:grid-cols-10 gap-1.5">
                                            {QUICK_POSITIONS.map((pos) => {
                                                const active = manualPosition === pos.code;
                                                return (
                                                    <button
                                                        key={pos.code}
                                                        type="button"
                                                        onClick={() =>
                                                            setManualPosition(active ? "TBC" : pos.code)
                                                        }
                                                        className={`h-10 rounded-xl text-xs font-extrabold border transition-colors cursor-pointer ${
                                                            active
                                                                ? "border-transparent shadow-2xs"
                                                                : "bg-zinc-50 text-zinc-700 border-zinc-200 hover:bg-zinc-100"
                                                        }`}
                                                        style={active ? accentFillStyle : undefined}
                                                    >
                                                        {pos.label}
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    </div>

                                    <Button
                                        type="submit"
                                        disabled={!manualPlayerName.trim() || isAddingSinglePlayer}
                                        className="w-full h-12 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-white font-bold text-sm cursor-pointer"
                                    >
                                        {isAddingSinglePlayer ? (
                                            <Loader2 className="h-4 w-4 animate-spin" />
                                        ) : (
                                            <>
                                                <Plus className="h-4 w-4 mr-1.5" /> Add player
                                                {manualPosition !== "TBC" ? ` (${manualPosition})` : ""} to squad
                                            </>
                                        )}
                                    </Button>
                                </form>
                            )}

                            {/* MODE 2: Paste List from WhatsApp / Notes / FA Full-Time */}
                            {squadEntryMode === "paste" && (
                                <div className="bg-white border border-zinc-200 rounded-2xl p-4 sm:p-5 shadow-xs space-y-4">
                                    <div>
                                        <h2 className="text-sm font-bold text-zinc-900">
                                            Paste your squad list
                                        </h2>
                                        <p className="text-xs text-zinc-500 mt-0.5">
                                            Paste one player per line from FA Full-Time, Mitoo, WhatsApp or Notes. Positions are optional — names without a position are saved as <strong>TBC</strong> (never assumed as midfielders).
                                        </p>
                                    </div>
                                    <textarea
                                        rows={6}
                                        value={rawSquadPaste}
                                        onChange={(e) => setRawSquadPaste(e.target.value)}
                                        placeholder={"One player name per line (optional shirt # or position, e.g. GK, CB, CM, ST)"}
                                        className="w-full rounded-xl border border-zinc-300 bg-white p-3.5 text-sm text-zinc-900 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-zinc-900"
                                    />
                                    {textPasteDrafts.length > 0 && (
                                        <div className="flex items-center justify-between gap-3 rounded-xl bg-zinc-50 border border-zinc-200 px-3.5 py-2.5">
                                            <span className="text-xs font-bold text-zinc-800">
                                                Detected {textPasteDrafts.length}{" "}
                                                {textPasteDrafts.length === 1 ? "player" : "players"} ready to add
                                            </span>
                                            <Button
                                                type="button"
                                                size="sm"
                                                disabled={isBulkImporting}
                                                onClick={() => handleImportBulkDrafts("paste")}
                                                className="h-9 px-4 rounded-lg font-bold text-xs cursor-pointer"
                                                style={accentFillStyle}
                                            >
                                                {isBulkImporting ? (
                                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                                ) : (
                                                    `Import ${textPasteDrafts.length} players`
                                                )}
                                            </Button>
                                        </div>
                                    )}
                                </div>
                            )}

                            {/* MODE 3: CSV Upload */}
                            {squadEntryMode === "csv" && (
                                <div className="bg-white border border-zinc-200 rounded-2xl p-5 shadow-xs space-y-4 text-center">
                                    <input
                                        ref={csvInputRef}
                                        type="file"
                                        accept=".csv,text/csv"
                                        onChange={handleCsvFileChange}
                                        className="hidden"
                                    />
                                    <div className="mx-auto h-11 w-11 rounded-2xl bg-zinc-100 text-zinc-700 flex items-center justify-center">
                                        <FileSpreadsheet className="h-5 w-5" />
                                    </div>
                                    <div>
                                        <h2 className="text-sm font-bold text-zinc-900">Import squad from CSV</h2>
                                        <p className="text-xs text-zinc-500 mt-1 max-w-md mx-auto">
                                            Supports columns such as <strong>Name</strong> (or First Name &amp; Surname), plus optional{" "}
                                            <strong>Position</strong> and <strong>Squad Number</strong>.
                                        </p>
                                    </div>
                                    <Button
                                        type="button"
                                        variant="outline"
                                        onClick={() => csvInputRef.current?.click()}
                                        className="h-11 px-5 rounded-xl border-zinc-300 bg-white text-zinc-900 font-bold text-xs"
                                    >
                                        <Upload className="h-4 w-4 mr-2" /> Choose CSV file
                                    </Button>

                                    {csvStagedPlayers.length > 0 && (
                                        <div className="pt-2 flex items-center justify-between gap-3 rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-left">
                                            <span className="text-xs font-bold text-emerald-900">
                                                {csvStagedPlayers.length} players loaded from CSV
                                            </span>
                                            <Button
                                                type="button"
                                                size="sm"
                                                disabled={isBulkImporting}
                                                onClick={() => handleImportBulkDrafts("csv")}
                                                className="h-9 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs"
                                            >
                                                {isBulkImporting ? (
                                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                                ) : (
                                                    `Import ${csvStagedPlayers.length} players`
                                                )}
                                            </Button>
                                        </div>
                                    )}
                                </div>
                            )}

                            {/* Live Added Squad Roster List (with Position Filter, 1-Tap Position Assignment & Delete All) */}
                            {existingPlayers.length > 0 && (
                                <div className="bg-white border border-zinc-200 rounded-2xl p-4 shadow-xs space-y-3">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <div className="flex items-center gap-2 flex-wrap">
                                            <span className="text-xs font-bold text-zinc-800">
                                                {rosterPositionFilter === "ALL"
                                                    ? `Squad roster (${existingPlayers.length})`
                                                    : `${rosterPositionFilter} players (${filteredRosterPlayers.length} of ${existingPlayers.length})`}
                                            </span>
                                            {rosterPositionFilter !== "ALL" && (
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        setRosterPositionFilter("ALL");
                                                        setManualPosition("TBC");
                                                    }}
                                                    className="text-[11px] font-bold text-zinc-600 hover:text-zinc-900 px-2 py-0.5 rounded-md bg-zinc-100 hover:bg-zinc-200 cursor-pointer"
                                                >
                                                    Show all ({existingPlayers.length})
                                                </button>
                                            )}
                                        </div>

                                        {/* Delete All Option with 2-Step Inline Confirmation */}
                                        <div className="flex items-center gap-2">
                                            {confirmDeleteAllSquad ? (
                                                <div className="inline-flex items-center gap-1.5 bg-rose-50 border border-rose-200 rounded-lg px-2 py-1">
                                                    <span className="text-[11px] font-bold text-rose-800">
                                                        Delete all {existingPlayers.length}?
                                                    </span>
                                                    <button
                                                        type="button"
                                                        disabled={isDeletingAllSquad}
                                                        onClick={handleDeleteAllOnboardingPlayers}
                                                        className="px-2 py-0.5 rounded bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-extrabold cursor-pointer"
                                                    >
                                                        {isDeletingAllSquad ? "Deleting..." : "Yes, delete all"}
                                                    </button>
                                                    <button
                                                        type="button"
                                                        disabled={isDeletingAllSquad}
                                                        onClick={() => setConfirmDeleteAllSquad(false)}
                                                        className="px-1.5 py-0.5 text-[11px] font-bold text-zinc-600 hover:text-zinc-900 cursor-pointer"
                                                    >
                                                        Cancel
                                                    </button>
                                                </div>
                                            ) : (
                                                <button
                                                    type="button"
                                                    onClick={() => setConfirmDeleteAllSquad(true)}
                                                    className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-600 hover:text-rose-700 px-2 py-1 rounded-lg hover:bg-rose-50 transition-colors cursor-pointer"
                                                >
                                                    <Trash2 className="h-3 w-3" />
                                                    Delete all
                                                </button>
                                            )}
                                        </div>
                                    </div>

                                    {/* Quick Roster Position Filter Pills */}
                                    <div className="flex flex-wrap items-center gap-1.5">
                                        {[
                                            { key: "ALL", label: `All (${existingPlayers.length})` },
                                            { key: "GK", label: `GK (${positionalCounts.GK})` },
                                            { key: "DEF", label: `DEF (${positionalCounts.DEF})` },
                                            { key: "MID", label: `MID (${positionalCounts.MID})` },
                                            { key: "FWD", label: `FWD (${positionalCounts.FWD})` },
                                            ...(positionalCounts.TBC > 0
                                                ? [{ key: "TBC", label: `TBC (${positionalCounts.TBC})` }]
                                                : []),
                                        ].map((f) => {
                                            const active =
                                                rosterPositionFilter.toUpperCase() === f.key ||
                                                (f.key !== "ALL" &&
                                                    !["ALL", "GK", "DEF", "MID", "FWD", "TBC"].includes(
                                                        rosterPositionFilter.toUpperCase()
                                                    ) &&
                                                    getPositionGroup(rosterPositionFilter) === f.key);
                                            return (
                                                <button
                                                    key={f.key}
                                                    type="button"
                                                    onClick={() => setRosterPositionFilter(f.key)}
                                                    style={
                                                        active
                                                            ? {
                                                                  backgroundColor: "#18181b",
                                                                  color: "#ffffff",
                                                                  borderColor: "#18181b",
                                                              }
                                                            : {
                                                                  backgroundColor: "#f8fafc",
                                                                  color: "#52525b",
                                                                  borderColor: "#e4e4e7",
                                                              }
                                                    }
                                                    className="px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer"
                                                >
                                                    {f.label}
                                                </button>
                                            );
                                        })}
                                    </div>

                                    {filteredRosterPlayers.length === 0 ? (
                                        <div className="py-6 text-center space-y-2 rounded-xl bg-zinc-50 border border-dashed border-zinc-200">
                                            <p className="text-xs font-bold text-zinc-700">
                                                No {rosterPositionFilter} players in your squad yet.
                                            </p>
                                            <p className="text-[11px] text-zinc-500">
                                                Add a {rosterPositionFilter} player above, or switch back to{" "}
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        setRosterPositionFilter("ALL");
                                                        setManualPosition("TBC");
                                                    }}
                                                    className="font-bold text-zinc-900 underline cursor-pointer"
                                                >
                                                    All ({existingPlayers.length})
                                                </button>{" "}
                                                to assign positions to existing players.
                                            </p>
                                        </div>
                                    ) : (
                                        <div className="max-h-60 overflow-y-auto divide-y divide-zinc-100 pr-1">
                                            {filteredRosterPlayers.map((p) => {
                                                const isTbc = getPositionGroup(p.position) === "TBC";
                                                return (
                                                    <div
                                                        key={p.id}
                                                        className="py-2 flex items-center justify-between gap-2 text-sm"
                                                    >
                                                        <div className="flex items-center gap-2.5 min-w-0">
                                                            <select
                                                                value={isTbc ? "TBC" : p.position}
                                                                onChange={(e) =>
                                                                    handleUpdateOnboardingPlayerPosition(p.id, e.target.value)
                                                                }
                                                                aria-label={`Set position for ${p.firstName}`}
                                                                className={`h-7 px-1.5 rounded-md text-[11px] font-extrabold border shrink-0 cursor-pointer focus:outline-none focus:ring-1 focus:ring-zinc-900 ${
                                                                    isTbc
                                                                        ? "bg-amber-50 text-amber-800 border-amber-200"
                                                                        : "bg-zinc-100 text-zinc-800 border-zinc-200"
                                                                }`}
                                                            >
                                                                <option value="TBC">TBC</option>
                                                                {QUICK_POSITIONS.map((qp) => (
                                                                    <option key={qp.code} value={qp.code}>
                                                                        {qp.label}
                                                                    </option>
                                                                ))}
                                                            </select>
                                                            {p.squadNumber !== null && (
                                                                <span className="text-xs font-bold text-zinc-400 shrink-0">
                                                                    #{p.squadNumber}
                                                                </span>
                                                            )}
                                                            <span className="font-semibold text-zinc-900 truncate">
                                                                {[p.firstName, p.lastName].filter(Boolean).join(" ")}
                                                            </span>
                                                        </div>
                                                        <button
                                                            type="button"
                                                            onClick={() => handleRemoveOnboardingPlayer(p.id)}
                                                            disabled={deletingPlayerId === p.id}
                                                            className="p-1.5 text-zinc-400 hover:text-rose-600 rounded-lg transition-colors cursor-pointer"
                                                            aria-label={`Remove ${p.firstName}`}
                                                        >
                                                            <Trash2 className="h-3.5 w-3.5" />
                                                        </button>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    )}
                                </div>
                            )}

                            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                                <Button
                                    type="button"
                                    variant="ghost"
                                    onClick={() => setStep(returnToSummary ? 7 : 3)}
                                    className="h-12 px-4 rounded-xl text-zinc-600 hover:text-zinc-900 hover:bg-zinc-100 font-semibold"
                                >
                                    <ArrowLeft className="h-4 w-4 mr-1.5" />
                                    Back
                                </Button>

                                <div className="flex items-center gap-2.5 ml-auto">
                                    {!returnToSummary && existingPlayers.length === 0 && (
                                        <Button
                                            type="button"
                                            variant="outline"
                                            disabled={isSaving}
                                            onClick={() => handleContinueFromSquad(true)}
                                            className="h-12 px-4 rounded-xl border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-100 font-semibold text-xs sm:text-sm"
                                        >
                                            Skip for now
                                        </Button>
                                    )}
                                    <Button
                                        type="button"
                                        disabled={isSaving}
                                        onClick={() => handleContinueFromSquad(false)}
                                        className="h-12 px-7 rounded-xl font-bold text-sm shadow-sm cursor-pointer"
                                        style={accentFillStyle}
                                    >
                                        {isSaving ? (
                                            <Loader2 className="h-4 w-4 animate-spin" />
                                        ) : returnToSummary ? (
                                            <>
                                                Back to summary <Check className="ml-2 h-4 w-4" />
                                            </>
                                        ) : (
                                            <>
                                                Continue <ArrowRight className="ml-2 h-4 w-4" />
                                            </>
                                        )}
                                    </Button>
                                </div>
                            </div>
                        </div>
                    );
                })()}

                {/* ========================================================= */}
                {/* STEP 5 — YOUR 7-DAY CLUBFLOW                              */}
                {/* ========================================================= */}
                {step === 5 && (() => {
                    const activeTrainingWeekdays = normalTrainingDays.filter((d) => d !== "Flexible");
                    const isFlexibleTraining = normalTrainingDays.includes("Flexible");
                    const trainingDaysHumanLabel =
                        activeTrainingWeekdays.length === 0
                            ? "weekly"
                            : activeTrainingWeekdays.length === 1
                              ? activeTrainingWeekdays[0]
                              : activeTrainingWeekdays.length === 2
                                ? `${activeTrainingWeekdays[0]} & ${activeTrainingWeekdays[1]}`
                                : `${activeTrainingWeekdays.slice(0, -1).join(", ")} & ${
                                      activeTrainingWeekdays[activeTrainingWeekdays.length - 1]
                                  }`;

                    const toggleTrainingDay = (day: string) => {
                        if (day === "Flexible") {
                            setNormalTrainingDays((prev) => (prev.includes("Flexible") ? [] : ["Flexible"]));
                            return;
                        }
                        setNormalTrainingDays((prev) => {
                            const withoutFlex = prev.filter((d) => d !== "Flexible");
                            const next = withoutFlex.includes(day)
                                ? withoutFlex.filter((d) => d !== day)
                                : [...withoutFlex, day];
                            return [...next].sort(
                                (a, b) =>
                                    WEEK_DAYS_ORDERED.indexOf(a as (typeof WEEK_DAYS_ORDERED)[number]) -
                                    WEEK_DAYS_ORDERED.indexOf(b as (typeof WEEK_DAYS_ORDERED)[number])
                            );
                        });
                    };

                    const handlePickMatchday = (matchId: string) => {
                        setNormalMatchday(matchId);
                        if (!hasCustomKickOffTime) {
                            const matchedOpt = MATCHDAY_OPTIONS.find((m) => m.id === matchId);
                            if (matchedOpt) {
                                setNormalKickOffTime(matchedOpt.defaultKo);
                            }
                        }
                        if (!hasCustomSelectionDay) {
                            setNormalSelectionDay(
                                matchId === "Sunday" ? "Friday" : matchId === "Midweek" ? "Monday" : "Thursday"
                            );
                        }
                    };

                    return (
                        <div className="space-y-6">
                            <div>
                                <span
                                    className="inline-block text-[11px] font-extrabold uppercase tracking-wider mb-1.5"
                                    style={{ color: accentTextHex }}
                                >
                                    Your 7-Day ClubFlow • Optional
                                </span>
                                <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-zinc-900">
                                    Let&apos;s organise your football week.
                                </h1>
                                <p className="mt-1.5 text-sm text-zinc-600 leading-relaxed">
                                    Set your training days, selection check-in and matchday below to tailor your weekly ClubFlow schedule.
                                </p>
                            </div>

                            <div className="bg-white border border-zinc-200 rounded-2xl p-5 sm:p-6 shadow-xs space-y-6">
                                {/* Live Dynamic 7-Day ClubFlow Chart */}
                                <MatchweekRhythmChart
                                    trainingDays={normalTrainingDays}
                                    trainingTime={normalTrainingTime}
                                    matchday={normalMatchday}
                                    selectionDay={normalSelectionDay}
                                    accentHex={accentHex}
                                />

                                {/* Multi-Select Training Days (1, 2, 3, 4+ days or Flexible) */}
                                <div className="space-y-2">
                                    <div className="flex items-center justify-between gap-2 flex-wrap">
                                        <label className="block text-xs font-bold text-zinc-800">
                                            Training days
                                        </label>
                                        <span className="text-[11px] text-zinc-500 font-medium">
                                            Select all days you train (1, 2, 3+ days — or Flexible)
                                        </span>
                                    </div>
                                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                                        {TRAINING_DAYS.map((day) => {
                                            const active =
                                                day === "Flexible"
                                                    ? isFlexibleTraining
                                                    : activeTrainingWeekdays.includes(day);
                                            return (
                                                <button
                                                    key={day}
                                                    type="button"
                                                    onClick={() => toggleTrainingDay(day)}
                                                    className={`h-11 px-3 rounded-xl text-xs font-bold border transition-all cursor-pointer inline-flex items-center justify-center gap-1.5 ${
                                                        active
                                                            ? "bg-zinc-900 text-white border-zinc-900 shadow-2xs"
                                                            : "bg-zinc-50 text-zinc-700 border-zinc-200 hover:bg-zinc-100"
                                                    }`}
                                                >
                                                    {active && <Check className="h-3.5 w-3.5 shrink-0" />}
                                                    <span>{day}</span>
                                                </button>
                                            );
                                        })}
                                    </div>
                                </div>

                                {/* Training Start Time & Weekly Auto-Schedule Toggle */}
                                {activeTrainingWeekdays.length > 0 && (
                                    <div className="space-y-2.5">
                                        <label htmlFor="cf-training-time" className="block text-xs font-bold text-zinc-800">
                                            Usual training start time
                                        </label>
                                        <div className="flex flex-wrap items-center gap-2">
                                            {TRAINING_TIME_PRESETS.map((t) => {
                                                const active = normalTrainingTime === t;
                                                return (
                                                    <button
                                                        key={t}
                                                        type="button"
                                                        onClick={() => setNormalTrainingTime(t)}
                                                        className={`h-10 px-3.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                                                            active
                                                                ? "border-transparent"
                                                                : "bg-zinc-50 text-zinc-700 border-zinc-200 hover:bg-zinc-100"
                                                        }`}
                                                        style={active ? accentFillStyle : undefined}
                                                    >
                                                        {t}
                                                    </button>
                                                );
                                            })}
                                            <Input
                                                id="cf-training-time"
                                                type="time"
                                                value={normalTrainingTime}
                                                onChange={(e) => setNormalTrainingTime(e.target.value)}
                                                className="h-10 w-32 rounded-xl bg-white border-zinc-300 text-zinc-900 text-xs font-semibold"
                                            />
                                        </div>

                                        {/* Pronounced Weekly Recurring Training Pill Switch */}
                                        <button
                                            type="button"
                                            role="switch"
                                            aria-checked={autoCreateWeeklyTraining}
                                            onClick={() => setAutoCreateWeeklyTraining((v) => !v)}
                                            className={`mt-3 w-full rounded-2xl border-2 p-4 text-left flex items-center justify-between gap-3.5 transition-all cursor-pointer shadow-xs ${
                                                autoCreateWeeklyTraining
                                                    ? "bg-emerald-50/90 border-emerald-500 ring-2 ring-emerald-500/20"
                                                    : "bg-white border-zinc-300 hover:border-emerald-500 hover:bg-emerald-50/35"
                                            }`}
                                        >
                                            <div className="flex items-start gap-3 min-w-0">
                                                <div
                                                    className={`h-10 w-10 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                                                        autoCreateWeeklyTraining
                                                            ? "bg-emerald-600 text-white shadow-xs"
                                                            : "bg-emerald-100 text-emerald-700 border border-emerald-200"
                                                    }`}
                                                >
                                                    <Calendar className="h-5 w-5" />
                                                </div>
                                                <div className="space-y-0.5 min-w-0">
                                                    <p className="text-sm font-extrabold text-zinc-900 leading-snug">
                                                        Automatically add {trainingDaysHumanLabel} training to my calendar each week
                                                    </p>
                                                    <p className="text-xs text-zinc-600 leading-relaxed">
                                                        Schedules your upcoming {trainingDaysHumanLabel} ({normalTrainingTime}) session{activeTrainingWeekdays.length > 1 ? "s" : ""} automatically ready for attendance — you can edit or cancel any session anytime.
                                                    </p>
                                                </div>
                                            </div>
                                            <div className="flex items-center gap-2 shrink-0">
                                                <span
                                                    className={`text-xs font-extrabold uppercase tracking-wider ${
                                                        autoCreateWeeklyTraining ? "text-emerald-700" : "text-zinc-500"
                                                    }`}
                                                >
                                                    {autoCreateWeeklyTraining ? "ON" : "OFF"}
                                                </span>
                                                <div
                                                    className="h-7 w-12 rounded-full p-0.5 flex items-center transition-colors shadow-inner"
                                                    style={{
                                                        backgroundColor: autoCreateWeeklyTraining ? "#059669" : "#94a3b8",
                                                    }}
                                                >
                                                    <div
                                                        className={`h-6 w-6 rounded-full shadow-md transition-transform duration-200 flex items-center justify-center ${
                                                            autoCreateWeeklyTraining ? "translate-x-5" : "translate-x-0"
                                                        }`}
                                                        style={{ backgroundColor: "#ffffff" }}
                                                    >
                                                        {autoCreateWeeklyTraining && (
                                                            <Check className="h-3.5 w-3.5 text-emerald-600 stroke-[3]" />
                                                        )}
                                                    </div>
                                                </div>
                                            </div>
                                        </button>
                                    </div>
                                )}

                                {/* Normal Matchday */}
                                <div className="space-y-2">
                                    <label className="block text-xs font-bold text-zinc-800">
                                        Normal matchday
                                    </label>
                                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                                        {MATCHDAY_OPTIONS.map((opt) => {
                                            const active = normalMatchday === opt.id;
                                            return (
                                                <button
                                                    key={opt.id}
                                                    type="button"
                                                    onClick={() => handlePickMatchday(opt.id)}
                                                    className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                                                        active
                                                            ? "bg-white border-zinc-900 ring-2 ring-zinc-900/10"
                                                            : "bg-zinc-50 border-zinc-200 hover:bg-zinc-100"
                                                    }`}
                                                >
                                                    <div className="flex items-center justify-between">
                                                        <span className="text-sm font-bold text-zinc-900">{opt.label}</span>
                                                        {active && (
                                                            <Check className="h-4 w-4" style={{ color: accentTextHex }} />
                                                        )}
                                                    </div>
                                                    <p className="text-[11px] text-zinc-500 mt-0.5">{opt.sub}</p>
                                                </button>
                                            );
                                        })}
                                    </div>
                                </div>

                                {/* Typical League Kick-Off Time */}
                                <div className="space-y-2.5">
                                    <div className="flex items-center justify-between gap-2 flex-wrap">
                                        <label
                                            htmlFor="cf-typical-kickoff-time"
                                            className="block text-xs font-bold text-zinc-800"
                                        >
                                            Typical kick-off time in your league
                                        </label>
                                        {detectedLeagueKickOff && detectedLeagueKickOff === normalKickOffTime ? (
                                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-[11px] font-bold text-emerald-700">
                                                <Check className="h-3 w-3" /> Detected from synced fixtures
                                            </span>
                                        ) : (
                                            <span className="text-[11px] text-zinc-500 font-medium">
                                                Sets default kick-off &amp; meet times for {normalMatchday || "league"} games
                                            </span>
                                        )}
                                    </div>

                                    <div className="flex flex-wrap items-center gap-2">
                                        {(
                                            KICKOFF_TIME_PRESETS_BY_DAY[normalMatchday] ||
                                            KICKOFF_TIME_PRESETS_BY_DAY.Saturday
                                        ).map((ko) => {
                                            const active = normalKickOffTime === ko;
                                            return (
                                                <button
                                                    key={`ko-${ko}`}
                                                    type="button"
                                                    onClick={() => {
                                                        setNormalKickOffTime(ko);
                                                        setHasCustomKickOffTime(true);
                                                    }}
                                                    className={`h-10 px-3.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                                                        active
                                                            ? "border-transparent shadow-2xs"
                                                            : "bg-zinc-50 text-zinc-700 border-zinc-200 hover:bg-zinc-100"
                                                    }`}
                                                    style={active ? accentFillStyle : undefined}
                                                >
                                                    {ko}
                                                </button>
                                            );
                                        })}
                                        <Input
                                            id="cf-typical-kickoff-time"
                                            type="time"
                                            value={normalKickOffTime}
                                            onChange={(e) => {
                                                setNormalKickOffTime(e.target.value);
                                                setHasCustomKickOffTime(true);
                                            }}
                                            className="h-10 w-32 rounded-xl bg-white border-zinc-300 text-zinc-900 text-xs font-semibold"
                                        />
                                    </div>

                                    {normalKickOffTime && (
                                        <p className="text-[11px] text-zinc-500 font-semibold">
                                            Typical matchday timings:{" "}
                                            <strong className="text-zinc-800">{normalKickOffTime} Kick-Off</strong>
                                            {" • "}
                                            Home meet{" "}
                                            <strong className="text-zinc-800">
                                                {computePreviewMeetTime(normalKickOffTime, homeMeetOffsetMinutes)}
                                            </strong>
                                            {" • "}
                                            Away meet{" "}
                                            <strong className="text-zinc-800">
                                                {computePreviewMeetTime(normalKickOffTime, awayMeetOffsetMinutes)}
                                            </strong>
                                        </p>
                                    )}
                                </div>

                                {/* Customisable Squad Selection & Availability Check Day */}
                                <div className="space-y-2">
                                    <div className="flex items-center justify-between gap-2 flex-wrap">
                                        <label className="block text-xs font-bold text-zinc-800">
                                            Squad selection &amp; availability check day
                                        </label>
                                        <span className="text-[11px] text-zinc-500 font-medium">
                                            When you normally finalise availability &amp; pick your squad
                                        </span>
                                    </div>
                                    <div className="grid grid-cols-4 sm:grid-cols-7 gap-1.5">
                                        {WEEK_DAYS_ORDERED.map((day) => {
                                            const active = normalSelectionDay === day;
                                            return (
                                                <button
                                                    key={`sel-${day}`}
                                                    type="button"
                                                    onClick={() => {
                                                        setNormalSelectionDay(day);
                                                        setHasCustomSelectionDay(true);
                                                    }}
                                                    className={`h-10 px-2 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                                                        active
                                                            ? "bg-sky-600 text-white border-sky-600 shadow-2xs"
                                                            : "bg-zinc-50 text-zinc-700 border-zinc-200 hover:bg-zinc-100"
                                                    }`}
                                                >
                                                    {day.slice(0, 3)}
                                                </button>
                                            );
                                        })}
                                    </div>
                                </div>

                                {/* #9 Saved Club Matchday Meet Times (Presets + Custom Minutes Input) & WhatsApp Note */}
                                <div className="rounded-xl bg-zinc-50 border border-zinc-200 p-4 space-y-3.5">
                                    <div>
                                        <p className="text-xs font-extrabold text-zinc-900">
                                            Saved Matchday Meet Time &amp; WhatsApp Note (Optional)
                                        </p>
                                        <p className="text-[11px] text-zinc-500 mt-0.5">
                                            Pick a preset or enter your own custom minutes before kick-off — automatically included in WhatsApp fixture messages.
                                        </p>
                                    </div>

                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                        <div className="space-y-1.5">
                                            <span className="block text-[11px] font-bold text-zinc-700">
                                                Home meet before KO
                                            </span>
                                            <div className="flex flex-wrap items-center gap-1.5">
                                                {[45, 60, 75, 90].map((mins) => (
                                                    <button
                                                        key={`home-meet-${mins}`}
                                                        type="button"
                                                        onClick={() => setHomeMeetOffsetMinutes(mins)}
                                                        className={`h-8 px-2.5 rounded-lg text-xs font-bold border cursor-pointer ${
                                                            homeMeetOffsetMinutes === mins
                                                                ? "bg-zinc-900 text-white border-zinc-900"
                                                                : "bg-white text-zinc-700 border-zinc-200 hover:bg-zinc-100"
                                                        }`}
                                                    >
                                                        {mins}m
                                                    </button>
                                                ))}
                                                <div className="inline-flex items-center gap-1 bg-white border border-zinc-300 rounded-lg px-2 h-8">
                                                    <input
                                                        type="number"
                                                        min={15}
                                                        max={240}
                                                        step={5}
                                                        value={homeMeetOffsetMinutes || ""}
                                                        onChange={(e) => {
                                                            const v = parseInt(e.target.value, 10);
                                                            setHomeMeetOffsetMinutes(isNaN(v) ? 0 : v);
                                                        }}
                                                        aria-label="Custom home meet minutes before kick-off"
                                                        className="w-11 text-xs font-extrabold text-zinc-900 bg-transparent focus:outline-none text-center"
                                                    />
                                                    <span className="text-[10px] font-semibold text-zinc-500">mins</span>
                                                </div>
                                            </div>
                                        </div>

                                        <div className="space-y-1.5">
                                            <span className="block text-[11px] font-bold text-zinc-700">
                                                Away meet before KO
                                            </span>
                                            <div className="flex flex-wrap items-center gap-1.5">
                                                {[60, 75, 90, 105].map((mins) => (
                                                    <button
                                                        key={`away-meet-${mins}`}
                                                        type="button"
                                                        onClick={() => setAwayMeetOffsetMinutes(mins)}
                                                        className={`h-8 px-2.5 rounded-lg text-xs font-bold border cursor-pointer ${
                                                            awayMeetOffsetMinutes === mins
                                                                ? "bg-zinc-900 text-white border-zinc-900"
                                                                : "bg-white text-zinc-700 border-zinc-200 hover:bg-zinc-100"
                                                        }`}
                                                    >
                                                        {mins}m
                                                    </button>
                                                ))}
                                                <div className="inline-flex items-center gap-1 bg-white border border-zinc-300 rounded-lg px-2 h-8">
                                                    <input
                                                        type="number"
                                                        min={15}
                                                        max={300}
                                                        step={5}
                                                        value={awayMeetOffsetMinutes || ""}
                                                        onChange={(e) => {
                                                            const v = parseInt(e.target.value, 10);
                                                            setAwayMeetOffsetMinutes(isNaN(v) ? 0 : v);
                                                        }}
                                                        aria-label="Custom away meet minutes before kick-off"
                                                        className="w-11 text-xs font-extrabold text-zinc-900 bg-transparent focus:outline-none text-center"
                                                    />
                                                    <span className="text-[10px] font-semibold text-zinc-500">mins</span>
                                                </div>
                                            </div>
                                        </div>
                                    </div>

                                    <div className="space-y-1">
                                        <label htmlFor="cf-matchday-rules" className="block text-[11px] font-bold text-zinc-700">
                                            Default WhatsApp kit / matchday note
                                        </label>
                                        <Input
                                            id="cf-matchday-rules"
                                            value={matchdayRulesNote}
                                            onChange={(e) => setMatchdayRulesNote(e.target.value)}
                                            placeholder={
                                                clubMode === "youth"
                                                    ? "e.g. Bring shin pads, water bottle & moulded boots"
                                                    : "e.g. Bring moulded boots, club tracksuit & £5 match subs"
                                            }
                                            className="h-10 rounded-xl bg-white border-zinc-300 text-zinc-900 text-xs"
                                        />
                                    </div>
                                </div>

                                {/* Competition confirmation */}
                                <div className="space-y-1.5">
                                    <label htmlFor="cf-week-competition" className="block text-xs font-bold text-zinc-800">
                                        Primary league or competition
                                    </label>
                                    <Input
                                        id="cf-week-competition"
                                        value={competition}
                                        onChange={(e) => setCompetition(e.target.value)}
                                        placeholder="e.g. Combined Counties Football League Premier Division"
                                        className="h-12 rounded-xl bg-white border-zinc-300 text-zinc-900 text-sm placeholder:text-zinc-400"
                                    />
                                </div>

                                <div className="rounded-xl bg-zinc-50 border border-zinc-200/80 px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-zinc-600">
                                    <Clock className="h-4 w-4 text-zinc-400 shrink-0 mt-0.5" />
                                    <span>
                                        You can change your training days, selection day or meet times anytime in Club Settings.
                                    </span>
                                </div>
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                                <Button
                                    type="button"
                                    variant="ghost"
                                    onClick={() => setStep(returnToSummary ? 7 : 4)}
                                    className="h-12 px-4 rounded-xl text-zinc-600 hover:text-zinc-900 hover:bg-zinc-100 font-semibold"
                                >
                                    <ArrowLeft className="h-4 w-4 mr-1.5" />
                                    Back
                                </Button>

                                <div className="flex items-center gap-2.5 ml-auto">
                                    {!returnToSummary && (
                                        <Button
                                            type="button"
                                            variant="outline"
                                            disabled={isSaving}
                                            onClick={() => handleSaveFootballWeek(true)}
                                            className="h-12 px-4 rounded-xl border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-100 font-semibold text-xs sm:text-sm"
                                        >
                                            Skip for now
                                        </Button>
                                    )}
                                    <Button
                                        type="button"
                                        disabled={isSaving}
                                        onClick={() => handleSaveFootballWeek(false)}
                                        className="h-12 px-7 rounded-xl font-bold text-sm shadow-sm cursor-pointer"
                                        style={accentFillStyle}
                                    >
                                        {isSaving ? (
                                            <Loader2 className="h-4 w-4 animate-spin" />
                                        ) : returnToSummary ? (
                                            <>
                                                Save &amp; back to summary <Check className="ml-2 h-4 w-4" />
                                            </>
                                        ) : (
                                            <>
                                                Continue <ArrowRight className="ml-2 h-4 w-4" />
                                            </>
                                        )}
                                    </Button>
                                </div>
                            </div>
                        </div>
                    );
                })()}

                {/* ========================================================= */}
                {/* STEP 6 — YOUR PRIORITIES + INCENTIVE TAGS                 */}
                {/* ========================================================= */}
                {step === 6 && (
                    <div className="space-y-6">
                        <div>
                            <div className="flex items-center justify-between gap-2 flex-wrap mb-1.5">
                                <span
                                    className="inline-block text-[11px] font-extrabold uppercase tracking-wider"
                                    style={{ color: accentTextHex }}
                                >
                                    Focus Areas • Select Any
                                </span>
                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-zinc-200/80 text-[11px] font-bold text-zinc-700">
                                    Tailored for{" "}
                                    {selectedRole === "Other" && customRoleLabel.trim()
                                        ? customRoleLabel.trim()
                                        : selectedRole}
                                </span>
                            </div>
                            <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-zinc-900">
                                What matters most to you?
                            </h1>
                            <p className="mt-1.5 text-sm text-zinc-600 leading-relaxed">
                                Pick the headaches you want off your plate first. We&apos;ll order your dashboard checklist and first recommended action around your choices.
                            </p>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            {ONBOARDING_PRIORITIES.map((item) => {
                                const isSelected = selectedPriorities.includes(item.id);
                                const Icon = item.icon;
                                return (
                                    <button
                                        key={item.id}
                                        type="button"
                                        onClick={() => togglePriority(item.id)}
                                        className={`text-left rounded-2xl border p-4 transition-all cursor-pointer flex flex-col justify-between gap-3 ${
                                            isSelected
                                                ? "bg-white border-zinc-900 ring-2 ring-zinc-900/10 shadow-xs"
                                                : "bg-white border-zinc-200 hover:border-zinc-300"
                                        }`}
                                    >
                                        <div className="flex items-start justify-between gap-3">
                                            <div
                                                className={`h-9 w-9 rounded-xl flex items-center justify-center shrink-0 ${
                                                    isSelected ? "text-white" : "bg-zinc-100 text-zinc-700"
                                                }`}
                                                style={isSelected ? accentFillStyle : undefined}
                                            >
                                                <Icon className="h-4 w-4" />
                                            </div>
                                            <div className="flex items-center gap-2">
                                                <span className="px-2 py-0.5 rounded-full bg-zinc-100 text-[10px] font-bold text-zinc-600">
                                                    {item.incentive}
                                                </span>
                                                <div
                                                    className={`h-5 w-5 rounded-md border flex items-center justify-center shrink-0 ${
                                                        isSelected
                                                            ? "border-zinc-900 bg-zinc-900 text-white"
                                                            : "border-zinc-300 bg-zinc-50"
                                                    }`}
                                                >
                                                    {isSelected && <Check className="h-3.5 w-3.5" />}
                                                </div>
                                            </div>
                                        </div>
                                        <div>
                                            <h2 className="text-sm font-bold text-zinc-900">{item.label}</h2>
                                            <p className="text-xs text-zinc-500 mt-1 leading-relaxed">
                                                {item.description}
                                            </p>
                                        </div>
                                    </button>
                                );
                            })}
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                            <Button
                                type="button"
                                variant="ghost"
                                onClick={() => setStep(returnToSummary ? 7 : 5)}
                                className="h-12 px-4 rounded-xl text-zinc-600 hover:text-zinc-900 hover:bg-zinc-100 font-semibold"
                            >
                                <ArrowLeft className="h-4 w-4 mr-1.5" />
                                Back
                            </Button>

                            <div className="flex items-center gap-2.5 ml-auto">
                                {!returnToSummary && selectedPriorities.length === 0 && (
                                    <Button
                                        type="button"
                                        variant="outline"
                                        disabled={isSaving}
                                        onClick={() => handleSavePriorities(true)}
                                        className="h-12 px-4 rounded-xl border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-100 font-semibold text-xs sm:text-sm"
                                    >
                                        Skip for now
                                    </Button>
                                )}
                                <Button
                                    type="button"
                                    disabled={isSaving}
                                    onClick={() => handleSavePriorities(false)}
                                    className="h-12 px-7 rounded-xl font-bold text-sm shadow-sm cursor-pointer"
                                    style={accentFillStyle}
                                >
                                    {isSaving ? (
                                        <Loader2 className="h-4 w-4 animate-spin" />
                                    ) : (
                                        <>
                                            Review workspace <ArrowRight className="ml-2 h-4 w-4" />
                                        </>
                                    )}
                                </Button>
                            </div>
                        </div>
                    </div>
                )}

                {/* ========================================================= */}
                {/* STEP 7 — WORKSPACE READY SUMMARY                          */}
                {/* ========================================================= */}
                {step === 7 && (() => {
                    const activeWeekdaysSummary = normalTrainingDays.filter((d) => d !== "Flexible");
                    const trainingSummaryStr = normalTrainingDays.includes("Flexible")
                        ? "Flexible training"
                        : activeWeekdaysSummary.length > 0
                          ? `Training: ${activeWeekdaysSummary.join(", ")}${
                                normalTrainingTime ? ` (${normalTrainingTime})` : ""
                            }`
                          : null;

                    return (
                        <div className="space-y-6">
                            <div>
                                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-extrabold uppercase tracking-wider mb-2">
                                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                                    Built for {displayClubName || "Your Club"}
                                </div>
                                <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-zinc-900">
                                    Your ClubFlow workspace is ready.
                                </h1>
                                <p className="mt-1.5 text-sm text-zinc-600 leading-relaxed">
                                    Review your club setup below, edit any section in a tap, or head straight into your live dashboard.
                                </p>
                            </div>

                            {/* Clean Club Workspace Summary Card */}
                            <div className="bg-white border border-zinc-200 rounded-2xl overflow-hidden shadow-sm">
                                {/* Branded Club Crest Banner */}
                                <div
                                    className="relative bg-[#11131a] text-white p-5 sm:p-6"
                                    style={{
                                        backgroundImage: `radial-gradient(ellipse at top right, ${accentHex}40 0%, transparent 62%)`,
                                    }}
                                >
                                    <div
                                        className="absolute inset-x-0 top-0 h-1"
                                        style={{ backgroundColor: accentHex }}
                                    />
                                    <div className="flex items-start justify-between gap-4">
                                        <div className="flex items-center gap-4 min-w-0">
                                            {logoPreview ? (
                                                <div className="h-16 w-16 rounded-2xl bg-white/10 border border-white/15 p-2 flex items-center justify-center shrink-0">
                                                    <img
                                                        src={logoPreview}
                                                        alt={displayClubName || "Club badge"}
                                                        className="h-full w-full object-contain"
                                                    />
                                                </div>
                                            ) : (
                                                <div
                                                    className="h-16 w-16 rounded-2xl flex items-center justify-center font-black text-xl shrink-0 border border-white/20 shadow-md"
                                                    style={accentFillStyle}
                                                >
                                                    {getClubInitials(displayClubName)}
                                                </div>
                                            )}
                                            <div className="min-w-0">
                                                <h2 className="text-xl sm:text-2xl font-black tracking-tight text-white truncate">
                                                    {displayClubName || "My Football Club"}
                                                </h2>
                                                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 mt-1 text-xs text-zinc-300 font-medium">
                                                    <span>{teamName.trim() || "First Team"}</span>
                                                    {competition.trim() && (
                                                        <>
                                                            <span className="text-zinc-600">•</span>
                                                            <span>{competition.trim()}</span>
                                                        </>
                                                    )}
                                                    {location.trim() && (
                                                        <>
                                                            <span className="text-zinc-600">•</span>
                                                            <span className="inline-flex items-center gap-1">
                                                                <MapPin className="h-3 w-3 text-zinc-400" />
                                                                {location.trim()}
                                                            </span>
                                                        </>
                                                    )}
                                                </div>
                                                <div className="flex items-center gap-2 mt-2 text-[11px] text-zinc-400 font-semibold">
                                                    <span className="inline-flex items-center gap-1">
                                                        <span
                                                            className="h-2.5 w-2.5 rounded-full border border-white/30"
                                                            style={{ backgroundColor: homeKitShirt }}
                                                        />
                                                        Home
                                                    </span>
                                                    <span className="inline-flex items-center gap-1">
                                                        <span
                                                            className="h-2.5 w-2.5 rounded-full border border-white/30"
                                                            style={{ backgroundColor: awayKitShirt }}
                                                        />
                                                        Away
                                                    </span>
                                                    <span className="inline-flex items-center gap-1">
                                                        <span
                                                            className="h-2.5 w-2.5 rounded-full border border-white/30"
                                                            style={{ backgroundColor: gkKitColor }}
                                                        />
                                                        GK
                                                    </span>
                                                    {paysPlayersOrStaff && (
                                                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 text-[10px] font-bold">
                                                            Budget Tab Enabled
                                                        </span>
                                                    )}
                                                </div>
                                            </div>
                                        </div>

                                        <button
                                            type="button"
                                            onClick={() => jumpToEditFromSummary(2)}
                                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-semibold text-zinc-200 shrink-0 cursor-pointer transition-colors"
                                        >
                                            <Pencil className="h-3 w-3" /> Edit
                                        </button>
                                    </div>
                                </div>

                                {/* Visual Snapshot: Base Formation Pitch + Your 7-Day ClubFlow & Readiness */}
                                <div className="p-4 sm:p-6 bg-zinc-50/70 border-b border-zinc-100 grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
                                    <div className="space-y-1.5">
                                        <div className="flex items-center justify-between text-xs font-bold text-zinc-700">
                                            <span>{preferredFormation} Base Shape</span>
                                            <span className="text-zinc-400">{existingPlayers.length} in squad</span>
                                        </div>
                                        <LiveTacticsPitchPreview
                                            players={existingPlayers}
                                            formation={preferredFormation}
                                            shirtHex={homeKitShirt}
                                            gkShirtHex={gkKitColor}
                                            pinnedSlotPlayers={pinnedSlotPlayers}
                                            compact
                                        />
                                    </div>

                                    <div className="space-y-3">
                                        <MatchweekRhythmChart
                                            trainingDays={normalTrainingDays}
                                            trainingTime={normalTrainingTime}
                                            matchday={normalMatchday}
                                            selectionDay={normalSelectionDay}
                                            accentHex={accentHex}
                                            compact
                                        />

                                        <div className="bg-white border border-zinc-200/90 rounded-xl p-3.5 space-y-2">
                                            <div className="flex items-center justify-between">
                                                <span className="text-xs font-extrabold text-zinc-900">
                                                    Setup Summary
                                                </span>
                                                <span className="text-[11px] font-extrabold text-emerald-600">
                                                    {workspaceReadinessItems.filter((i) => i.done).length}/
                                                    {workspaceReadinessItems.length} Configured
                                                </span>
                                            </div>
                                            <div className="h-1.5 w-full rounded-full bg-zinc-100 overflow-hidden">
                                                <div
                                                    className="h-full rounded-full bg-emerald-500 transition-all"
                                                    style={{
                                                        width: `${Math.round(
                                                            (workspaceReadinessItems.filter((i) => i.done).length /
                                                                workspaceReadinessItems.length) *
                                                                100
                                                        )}%`,
                                                    }}
                                                />
                                            </div>
                                        </div>
                                    </div>
                                </div>

                                {/* Milestone Quick-Edit Rows */}
                                <div className="divide-y divide-zinc-100">
                                    {/* Role */}
                                    <div className="p-4 sm:px-6 flex items-center justify-between gap-4">
                                        <div>
                                            <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                                                Your Role
                                            </p>
                                            <p className="text-sm font-bold text-zinc-900 mt-0.5">
                                                {selectedRole === "Other" && customRoleLabel.trim()
                                                    ? customRoleLabel.trim()
                                                    : selectedRole}
                                            </p>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => jumpToEditFromSummary(3)}
                                            className="text-xs font-bold text-zinc-500 hover:text-zinc-900 px-2.5 py-1.5 rounded-lg hover:bg-zinc-100 cursor-pointer"
                                        >
                                            Edit
                                        </button>
                                    </div>

                                    {/* Squad */}
                                    <div className="p-4 sm:px-6 flex items-center justify-between gap-4">
                                        <div>
                                            <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                                                Squad &amp; Shape ({preferredFormation})
                                            </p>
                                            <p className="text-sm font-bold text-zinc-900 mt-0.5">
                                                {existingPlayers.length > 0
                                                    ? `${existingPlayers.length} ${
                                                          existingPlayers.length === 1 ? "player" : "players"
                                                      } added to ${teamName.trim() || "First Team"}`
                                                    : "No players added yet — ready whenever you are"}
                                            </p>
                                            {existingPlayers.length > 0 && (
                                                <p className="text-xs text-zinc-500 mt-0.5">
                                                    {positionalCounts.GK} GK • {positionalCounts.DEF} DEF •{" "}
                                                    {positionalCounts.MID} MID • {positionalCounts.FWD} FWD
                                                    {positionalCounts.TBC > 0 ? ` • ${positionalCounts.TBC} TBC` : ""}
                                                </p>
                                            )}
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => jumpToEditFromSummary(4)}
                                            className="text-xs font-bold text-zinc-500 hover:text-zinc-900 px-2.5 py-1.5 rounded-lg hover:bg-zinc-100 shrink-0 cursor-pointer"
                                        >
                                            {existingPlayers.length > 0 ? "Edit squad" : "Add players"}
                                        </button>
                                    </div>

                                    {/* Your 7-Day ClubFlow */}
                                    <div className="p-4 sm:px-6 flex items-center justify-between gap-4">
                                        <div>
                                            <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                                                Your 7-Day ClubFlow
                                            </p>
                                            <p className="text-sm font-bold text-zinc-900 mt-0.5">
                                                {trainingSummaryStr || normalMatchday
                                                    ? [
                                                          trainingSummaryStr,
                                                          normalSelectionDay ? `Selection: ${normalSelectionDay}` : null,
                                                          normalMatchday
                                                              ? `Matchday: ${normalMatchday}${
                                                                    normalKickOffTime ? ` (${normalKickOffTime} KO)` : ""
                                                                }`
                                                              : null,
                                                      ]
                                                          .filter(Boolean)
                                                          .join(" • ")
                                                    : "Flexible weekly schedule"}
                                            </p>
                                            <p className="text-xs text-zinc-500 mt-0.5">
                                                Meet times: {homeMeetOffsetMinutes}m (Home) • {awayMeetOffsetMinutes}m (Away)
                                            </p>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => jumpToEditFromSummary(5)}
                                            className="text-xs font-bold text-zinc-500 hover:text-zinc-900 px-2.5 py-1.5 rounded-lg hover:bg-zinc-100 shrink-0 cursor-pointer"
                                        >
                                            Edit
                                        </button>
                                    </div>

                                    {/* Priorities */}
                                    <div className="p-4 sm:px-6 flex items-start justify-between gap-4">
                                        <div className="space-y-2">
                                            <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                                                Your Focus Areas
                                            </p>
                                            {selectedPriorities.length > 0 ? (
                                                <div className="flex flex-wrap gap-1.5">
                                                    {selectedPriorities.map((pid) => {
                                                        const found = ONBOARDING_PRIORITIES.find((p) => p.id === pid);
                                                        if (!found) return null;
                                                        return (
                                                            <Badge
                                                                key={pid}
                                                                variant="secondary"
                                                                className="bg-zinc-100 text-zinc-800 border-zinc-200 font-semibold text-xs"
                                                            >
                                                                {found.label}
                                                            </Badge>
                                                        );
                                                    })}
                                                </div>
                                            ) : (
                                                <p className="text-sm font-medium text-zinc-500">
                                                    General team &amp; matchday management
                                                </p>
                                            )}
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => jumpToEditFromSummary(6)}
                                            className="text-xs font-bold text-zinc-500 hover:text-zinc-900 px-2.5 py-1.5 rounded-lg hover:bg-zinc-100 shrink-0 cursor-pointer"
                                        >
                                            Edit
                                        </button>
                                    </div>
                                </div>

                                {/* Next Recommended Step Callout */}
                                <div className="bg-zinc-50 border-t border-zinc-200/80 px-4 sm:px-6 py-3.5 flex items-center justify-between gap-3">
                                    <div className="flex items-center gap-2.5 text-xs text-zinc-700">
                                        <Sparkles className="h-4 w-4 shrink-0" style={{ color: accentTextHex }} />
                                        <span>
                                            First recommended action on your dashboard:{" "}
                                            <strong className="text-zinc-900">{recommendedNextActionLabel}</strong>
                                        </span>
                                    </div>
                                </div>
                            </div>

                            <div className="flex items-center justify-between gap-3 pt-2">
                                <Button
                                    type="button"
                                    variant="ghost"
                                    disabled={isSaving}
                                    onClick={() => setStep(6)}
                                    className="h-12 px-4 rounded-xl text-zinc-600 hover:text-zinc-900 hover:bg-zinc-100 font-semibold"
                                >
                                    <ArrowLeft className="h-4 w-4 mr-1.5" />
                                    Back
                                </Button>

                                <Button
                                    type="button"
                                    disabled={isSaving}
                                    onClick={handleFinishOnboarding}
                                    className="h-13 px-8 rounded-xl font-extrabold text-sm sm:text-base shadow-md cursor-pointer"
                                    style={accentFillStyle}
                                >
                                    {isSaving ? (
                                        <Loader2 className="h-5 w-5 animate-spin" />
                                    ) : (
                                        <>
                                            Open your ClubFlow dashboard <ArrowRight className="ml-2 h-5 w-5" />
                                        </>
                                    )}
                                </Button>
                            </div>
                        </div>
                    );
                })()}
            </main>
        </div>
    );
}

export default function OnboardingPage() {
    return (
        <Suspense
            fallback={
                <div className="min-h-screen bg-[#060911] flex items-center justify-center">
                    <div className="h-9 w-9 rounded-full border-4 border-[#e11d48] border-t-transparent animate-spin" />
                </div>
            }
        >
            <OnboardingFlowInner />
        </Suspense>
    );
}
