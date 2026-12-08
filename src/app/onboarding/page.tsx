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
    ArrowLeft,
    ArrowRight,
    BarChart3,
    Calendar,
    Camera,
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
type SquadEntryMode = "manual" | "paste" | "csv" | "scan" | "link";
type FormationCode = "4-3-3" | "4-2-3-1" | "4-4-2" | "3-5-2";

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

const FORMATION_PRESETS: Record<
    FormationCode,
    { label: string; slots: { x: number; y: number; role: string; group: "GK" | "DEF" | "MID" | "FWD" }[] }
> = {
    "4-3-3": {
        label: "4-3-3",
        slots: [
            { x: 50, y: 86, role: "GK", group: "GK" },
            { x: 17, y: 66, role: "LB", group: "DEF" },
            { x: 38, y: 70, role: "CB", group: "DEF" },
            { x: 62, y: 70, role: "CB", group: "DEF" },
            { x: 83, y: 66, role: "RB", group: "DEF" },
            { x: 50, y: 50, role: "CDM", group: "MID" },
            { x: 30, y: 40, role: "CM", group: "MID" },
            { x: 70, y: 40, role: "CM", group: "MID" },
            { x: 20, y: 20, role: "LW", group: "FWD" },
            { x: 50, y: 15, role: "ST", group: "FWD" },
            { x: 80, y: 20, role: "RW", group: "FWD" },
        ],
    },
    "4-2-3-1": {
        label: "4-2-3-1",
        slots: [
            { x: 50, y: 86, role: "GK", group: "GK" },
            { x: 17, y: 66, role: "LB", group: "DEF" },
            { x: 38, y: 70, role: "CB", group: "DEF" },
            { x: 62, y: 70, role: "CB", group: "DEF" },
            { x: 83, y: 66, role: "RB", group: "DEF" },
            { x: 36, y: 53, role: "CDM", group: "MID" },
            { x: 64, y: 53, role: "CDM", group: "MID" },
            { x: 20, y: 33, role: "LW", group: "FWD" },
            { x: 50, y: 34, role: "CAM", group: "MID" },
            { x: 80, y: 33, role: "RW", group: "FWD" },
            { x: 50, y: 15, role: "ST", group: "FWD" },
        ],
    },
    "4-4-2": {
        label: "4-4-2",
        slots: [
            { x: 50, y: 86, role: "GK", group: "GK" },
            { x: 17, y: 66, role: "LB", group: "DEF" },
            { x: 38, y: 70, role: "CB", group: "DEF" },
            { x: 62, y: 70, role: "CB", group: "DEF" },
            { x: 83, y: 66, role: "RB", group: "DEF" },
            { x: 18, y: 43, role: "LM", group: "MID" },
            { x: 39, y: 47, role: "CM", group: "MID" },
            { x: 61, y: 47, role: "CM", group: "MID" },
            { x: 82, y: 43, role: "RM", group: "MID" },
            { x: 36, y: 18, role: "ST", group: "FWD" },
            { x: 64, y: 18, role: "ST", group: "FWD" },
        ],
    },
    "3-5-2": {
        label: "3-5-2",
        slots: [
            { x: 50, y: 86, role: "GK", group: "GK" },
            { x: 26, y: 70, role: "CB", group: "DEF" },
            { x: 50, y: 72, role: "CB", group: "DEF" },
            { x: 74, y: 70, role: "CB", group: "DEF" },
            { x: 15, y: 45, role: "LWB", group: "DEF" },
            { x: 50, y: 54, role: "CDM", group: "MID" },
            { x: 33, y: 41, role: "CM", group: "MID" },
            { x: 67, y: 41, role: "CM", group: "MID" },
            { x: 85, y: 45, role: "RWB", group: "DEF" },
            { x: 36, y: 18, role: "ST", group: "FWD" },
            { x: 64, y: 18, role: "ST", group: "FWD" },
        ],
    },
};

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

const WORKSPACE_STEPS: { step: OnboardingStepId; shortLabel: string; required: boolean }[] = [
    { step: 2, shortLabel: "Your Club", required: true },
    { step: 3, shortLabel: "Your Role", required: true },
    { step: 4, shortLabel: "Squad", required: false },
    { step: 5, shortLabel: "Football Week", required: false },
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

function getPositionGroup(pos?: string): "GK" | "DEF" | "MID" | "FWD" {
    const up = (pos || "").toUpperCase().trim();
    if (up === "GK" || up.includes("KEEP")) return "GK";
    if (["CB", "RB", "LB", "RWB", "LWB", "DEF"].includes(up) || up.includes("BACK") || up.includes("DEF")) return "DEF";
    if (["ST", "CF", "RW", "LW", "FWD"].includes(up) || up.includes("STRIK") || up.includes("WING") || up.includes("FORW")) {
        return "FWD";
    }
    return "MID";
}

function normalizePositionString(raw?: string): string {
    const up = (raw || "").trim().toUpperCase();
    if (!up) return "CM";
    if (up === "GK" || up.includes("GOALKEEPER") || up.includes("KEEPER")) return "GK";
    if (up === "RWB" || up.includes("RIGHT WING BACK") || up.includes("RIGHT WING-BACK")) return "RWB";
    if (up === "LWB" || up.includes("LEFT WING BACK") || up.includes("LEFT WING-BACK")) return "LWB";
    if (up === "RB" || up.includes("RIGHT BACK") || up.includes("RIGHT-BACK")) return "RB";
    if (up === "LB" || up.includes("LEFT BACK") || up.includes("LEFT-BACK")) return "LB";
    if (up === "CB" || up === "DEF" || up.includes("CENTRE BACK") || up.includes("CENTER BACK") || up.includes("DEFENDER")) return "CB";
    if (up === "CDM" || up === "DM" || up.includes("DEFENSIVE MID") || up.includes("HOLDING")) return "CDM";
    if (up === "CAM" || up === "AM" || up.includes("ATTACKING MID")) return "CAM";
    if (up === "RW" || up === "RM" || up.includes("RIGHT WING")) return "RW";
    if (up === "LW" || up === "LM" || up.includes("LEFT WING") || up === "WINGER") return "LW";
    if (up === "ST" || up === "CF" || up === "FWD" || up.includes("STRIKER") || up.includes("FORWARD")) return "ST";
    if (["CM", "MID", "MIDFIELDER"].includes(up) || up.includes("MID")) return "CM";
    return "CM";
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

        let position = "CM";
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

async function runBrowserOcrFallback(file: File): Promise<string> {
    if (typeof window === "undefined") return "";
    const w = window as unknown as {
        Tesseract?: { recognize: (f: File, lang: string) => Promise<{ data?: { text?: string } }> };
    };
    if (!w.Tesseract) {
        await new Promise<void>((resolve, reject) => {
            const existing = document.querySelector('script[data-tesseract="1"]') as HTMLScriptElement | null;
            if (existing) {
                if (w.Tesseract) return resolve();
                existing.addEventListener("load", () => resolve());
                existing.addEventListener("error", () => reject(new Error("Could not load image scanner")));
                return;
            }
            const script = document.createElement("script");
            script.src = "https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js";
            script.async = true;
            script.dataset.tesseract = "1";
            script.onload = () => resolve();
            script.onerror = () => reject(new Error("Could not load image scanner"));
            document.head.appendChild(script);
        });
    }
    const result = await w.Tesseract!.recognize(file, "eng");
    return result?.data?.text || "";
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
 * Maps real added players onto tactical pitch slots (matching exact role first, then positional group,
 * then open slots) so managers physically see their squad populate their tactics board as they type!
 */
function assignPlayersToPitchSlots(
    players: OnboardingPlayerRow[],
    formation: FormationCode
): Array<{
    x: number;
    y: number;
    role: string;
    group: "GK" | "DEF" | "MID" | "FWD";
    player: OnboardingPlayerRow | null;
}> {
    const template = FORMATION_PRESETS[formation] || FORMATION_PRESETS["4-3-3"];
    const assigned = template.slots.map((s) => ({ ...s, player: null as OnboardingPlayerRow | null }));
    const usedIds = new Set<string>();

    // Pass 1: Exact position code match
    for (const slot of assigned) {
        const found = players.find(
            (p) => !usedIds.has(p.id) && p.position.toUpperCase() === slot.role.toUpperCase()
        );
        if (found) {
            slot.player = found;
            usedIds.add(found.id);
        }
    }

    // Pass 2: Same positional group (GK / DEF / MID / FWD)
    for (const slot of assigned) {
        if (slot.player) continue;
        const found = players.find(
            (p) => !usedIds.has(p.id) && getPositionGroup(p.position) === slot.group
        );
        if (found) {
            slot.player = found;
            usedIds.add(found.id);
        }
    }

    // Pass 3: Any remaining open outfield/GK slot so early entries always appear on the board
    for (const slot of assigned) {
        if (slot.player) continue;
        const found = players.find((p) => !usedIds.has(p.id));
        if (found) {
            slot.player = found;
            usedIds.add(found.id);
        }
    }

    return assigned;
}

/**
 * Physical-to-digital replication: Realistic mini magnetic tactics pitch showing the club's
 * Home Kit shirt colour, preferred formation, and live player tokens.
 */
function LiveTacticsPitchPreview({
    players,
    formation,
    shirtHex,
    compact = false,
}: {
    players: OnboardingPlayerRow[];
    formation: FormationCode;
    shirtHex: string;
    compact?: boolean;
}) {
    const slots = useMemo(() => assignPlayersToPitchSlots(players, formation), [players, formation]);
    const isLightShirt = getHexLuminance(shirtHex) > 0.68;
    const shirtTextHex = isLightShirt ? "#0f172a" : "#ffffff";

    return (
        <div
            className={`relative w-full rounded-2xl overflow-hidden border border-emerald-900/40 bg-gradient-to-b from-[#14532d] via-[#166534] to-[#14532d] select-none shadow-inner ${
                compact ? "h-48" : "h-60 sm:h-64"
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

            {/* Tactical Slot Tokens */}
            {slots.map((slot, idx) => {
                const filled = Boolean(slot.player);
                const tokenBg =
                    slot.group === "GK" && filled ? "#059669" : filled ? shirtHex : "rgba(15,23,42,0.45)";
                const tokenFg =
                    slot.group === "GK" && filled ? "#ffffff" : filled ? shirtTextHex : "rgba(255,255,255,0.75)";
                const shortName = slot.player
                    ? (slot.player.lastName || slot.player.firstName).slice(0, 10)
                    : slot.role;

                return (
                    <div
                        key={idx}
                        className="absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center transition-all duration-300"
                        style={{ left: `${slot.x}%`, top: `${slot.y}%` }}
                    >
                        <div
                            className={`rounded-full flex items-center justify-center font-black transition-transform ${
                                compact ? "h-6 w-6 text-[9px]" : "h-7 w-7 sm:h-8 sm:w-8 text-[10px]"
                            } ${
                                filled
                                    ? "shadow-md ring-2 ring-white/80 scale-105"
                                    : "border border-dashed border-white/45"
                            }`}
                            style={{ backgroundColor: tokenBg, color: tokenFg }}
                        >
                            {slot.player ? slot.player.squadNumber ?? slot.player.position : slot.role}
                        </div>
                        {!compact && (
                            <span
                                className={`mt-0.5 px-1.5 py-0 rounded text-[9px] font-bold leading-tight max-w-[68px] truncate ${
                                    filled
                                        ? "bg-zinc-950/80 text-white"
                                        : "text-emerald-100/75"
                                }`}
                            >
                                {shortName}
                            </span>
                        )}
                    </div>
                );
            })}
        </div>
    );
}

/**
 * Dynamic 7-Day Matchweek Rhythm Chart — visualises the club's real training night,
 * selection window, matchday peak, and post-match review across Mon–Sun.
 */
function MatchweekRhythmChart({
    trainingDay,
    trainingTime,
    matchday,
    accentHex,
}: {
    trainingDay: string;
    trainingTime: string;
    matchday: string;
    accentHex: string;
}) {
    const resolvedMatchDayName =
        matchday === "Sunday" ? "Sunday" : matchday === "Midweek" ? "Wednesday" : "Saturday";
    const matchDayIdx = WEEK_DAYS_ORDERED.indexOf(resolvedMatchDayName as (typeof WEEK_DAYS_ORDERED)[number]);
    const selectionDayIdx = (matchDayIdx - 2 + 7) % 7;
    const reviewDayIdx = (matchDayIdx + 1) % 7;

    const bars = WEEK_DAYS_ORDERED.map((dayName, idx) => {
        const isMatch = dayName === resolvedMatchDayName;
        const isTraining = trainingDay && trainingDay !== "Flexible" && dayName === trainingDay;
        const isSelection = idx === selectionDayIdx && !isMatch && !isTraining;
        const isReview = idx === reviewDayIdx && !isMatch && !isTraining;

        if (isMatch) {
            return {
                short: dayName.slice(0, 3),
                heightPct: 100,
                tag: "Matchday",
                detail: "Starting XI & Result",
                color: accentHex,
                active: true,
            };
        }
        if (isTraining) {
            return {
                short: dayName.slice(0, 3),
                heightPct: 76,
                tag: "Training",
                detail: trainingTime || "Session",
                color: "#10b981",
                active: true,
            };
        }
        if (isSelection) {
            return {
                short: dayName.slice(0, 3),
                heightPct: 52,
                tag: "Selection",
                detail: "Availability check",
                color: "#0ea5e9",
                active: true,
            };
        }
        if (isReview) {
            return {
                short: dayName.slice(0, 3),
                heightPct: 38,
                tag: "Stats",
                detail: "Goals & MOTM",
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
                    <span>Your 7-Day ClubFlow Touchpoint Rhythm</span>
                </div>
                <span className="text-[11px] font-semibold text-zinc-500">
                    4 focused check-ins / week
                </span>
            </div>

            <div className="grid grid-cols-7 gap-1.5 sm:gap-2 items-end h-28 pt-3">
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
                    Post-match stats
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
    const [leagueUrlInput, setLeagueUrlInput] = useState("");
    const [isSyncingLeagueUrl, setIsSyncingLeagueUrl] = useState(false);
    const [leagueSyncSummary, setLeagueSyncSummary] = useState<{
        type: "success" | "error";
        text: string;
    } | null>(null);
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
    const [squadEntryMode, setSquadEntryMode] = useState<SquadEntryMode>("manual");
    const [existingPlayers, setExistingPlayers] = useState<OnboardingPlayerRow[]>([]);
    const [isLoadingPlayers, setIsLoadingPlayers] = useState(false);
    const [manualPlayerName, setManualPlayerName] = useState("");
    const [manualPosition, setManualPosition] = useState("CM");
    const [manualSquadNumber, setManualSquadNumber] = useState("");
    const [isAddingSinglePlayer, setIsAddingSinglePlayer] = useState(false);
    const [deletingPlayerId, setDeletingPlayerId] = useState<string | null>(null);

    const [rawSquadPaste, setRawSquadPaste] = useState("");
    const [csvStagedPlayers, setCsvStagedPlayers] = useState<ParsedSquadDraft[]>([]);
    const [isBulkImporting, setIsBulkImporting] = useState(false);
    const [isScanningImage, setIsScanningImage] = useState(false);
    const [mintingPlayerLink, setMintingPlayerLink] = useState(false);
    const [copiedPlayerLink, setCopiedPlayerLink] = useState(false);
    const [squadFeedback, setSquadFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);

    // Step 5: Your Football Week & Matchday Rules
    const [normalTrainingDay, setNormalTrainingDay] = useState<string>("");
    const [normalTrainingTime, setNormalTrainingTime] = useState<string>("19:30");
    const [normalMatchday, setNormalMatchday] = useState<string>("Saturday");
    const [autoCreateWeeklyTraining, setAutoCreateWeeklyTraining] = useState<boolean>(false);
    const [homeMeetOffsetMinutes, setHomeMeetOffsetMinutes] = useState<number>(60);
    const [awayMeetOffsetMinutes, setAwayMeetOffsetMinutes] = useState<number>(75);
    const [matchdayRulesNote, setMatchdayRulesNote] = useState<string>("");

    // Step 6: Your Priorities
    const [selectedPriorities, setSelectedPriorities] = useState<string[]>([]);
    const [hasCustomizedPriorities, setHasCustomizedPriorities] = useState(false);

    // Step 7: Tunnel Walkout & 9:16 Matchday Story Reveal
    const [storyKitMode, setStoryKitMode] = useState<"home" | "away">("home");
    const [isWalkingOut, setIsWalkingOut] = useState(false);

    const badgeInputRef = useRef<HTMLInputElement>(null);
    const csvInputRef = useRef<HTMLInputElement>(null);
    const scanImageInputRef = useRef<HTMLInputElement>(null);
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
            if (savedFormation && savedFormation in FORMATION_PRESETS) {
                setPreferredFormation(savedFormation as FormationCode);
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

        if (settings.normalTrainingDay) {
            setNormalTrainingDay(settings.normalTrainingDay);
        }
        if (settings.normalTrainingTime) {
            setNormalTrainingTime(settings.normalTrainingTime);
        }
        if (settings.normalMatchday) {
            setNormalMatchday(settings.normalMatchday);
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
                            position: p.position || "CM",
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
        setIsUploadingBadge(true);
        setStepError(null);
        try {
            let processedFile: File | Blob = file;
            if (file.type !== "image/svg+xml" && file.size > 120 * 1024) {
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
            const [leagueRes, fixturesRes] = await Promise.allSettled([
                fetch("/api/sync-league", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ url: cleanUrl, clubName: targetClub }),
                }).then((r) => r.json()),
                fetch("/api/sync-fixtures", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ url: cleanUrl, clubName: targetClub, clubId }),
                }).then((r) => r.json()),
            ]);

            const leagueData = leagueRes.status === "fulfilled" ? leagueRes.value : null;
            const fixturesData = fixturesRes.status === "fulfilled" ? fixturesRes.value : null;

            let standingsRows: any[] = [];
            let importedTeamsCount = 0;
            let importedFixturesCount = 0;
            let detectedLeagueName = "";
            let detectedPos: number | null = null;

            if (leagueData?.success && Array.isArray(leagueData.standings) && leagueData.standings.length > 0) {
                standingsRows = leagueData.standings;
                importedTeamsCount = standingsRows.length;
                detectedPos = leagueData.position || null;
                detectedLeagueName = String(leagueData.leagueName || "").trim();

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
                }
            }

            if (fixturesData?.success && Array.isArray(fixturesData.matches) && fixturesData.matches.length > 0 && clubId) {
                const { data: existingMatches } = await supabase
                    .from("matches")
                    .select("date, opponent")
                    .eq("club_id", clubId);
                const existingKeySet = new Set(
                    (existingMatches || []).map(
                        (m: any) => `${m.date}__${String(m.opponent || "").toLowerCase().trim()}`
                    )
                );
                const compFallback = detectedLeagueName || competition.trim() || "League";
                const newFixtures = fixturesData.matches
                    .filter((m: any) => {
                        const key = `${m.date}__${String(m.opponent || "").toLowerCase().trim()}`;
                        if (!m.date || !m.opponent || existingKeySet.has(key)) return false;
                        existingKeySet.add(key);
                        return true;
                    })
                    .map((m: any) => ({
                        club_id: clubId,
                        date: m.date,
                        time: m.time || "15:00",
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
                    "Could not auto-read standings from that URL (some FA Full-Time pages require a CAPTCHA). We saved the link so you can paste or screenshot-import on the League page.";
                await updateSettings({ leagueUrl: cleanUrl }).catch(() => {});
                setLeagueSyncSummary({ type: "error", text: errText });
                return;
            }

            await updateSettings({
                leagueUrl: cleanUrl,
                ...(detectedPos ? { leaguePosition: detectedPos } : {}),
                ...(detectedLeagueName && !competition.trim()
                    ? { defaultCompetition: detectedLeagueName }
                    : {}),
                ...(standingsRows.length > 0
                    ? {
                          lastImportHistory: {
                              ...(settings.lastImportHistory || {}),
                              leagueTable: standingsRows,
                              leagueTableSyncedAt: new Date().toISOString(),
                          },
                      }
                    : {}),
            });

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
            }
        } catch {
            // Ignore
        } finally {
            setDeletingPlayerId(null);
        }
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
                        lowerMap["position"] || lowerMap["pos"] || lowerMap["role"] || lowerMap["primaryposition"] || "CM";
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

    const handleSquadImageScan = async (file: File) => {
        if (!file.type.startsWith("image/")) return;
        setIsScanningImage(true);
        setSquadFeedback(null);
        try {
            let extractedText = "";
            const fd = new FormData();
            fd.append("image", file);
            const res = await fetch("/api/parse-squad-image", {
                method: "POST",
                body: fd,
            }).catch(() => null);

            if (res && res.ok) {
                const data = await res.json().catch(() => ({}));
                if (data?.available && data?.text) {
                    extractedText = String(data.text);
                }
            }

            if (!extractedText) {
                extractedText = await runBrowserOcrFallback(file);
            }

            const extractedDrafts = parseSquadPasteText(extractedText);
            if (extractedDrafts.length === 0) {
                setSquadFeedback({
                    type: "error",
                    text: "Could not detect clear player names from that image. Try cropping closer to the player list or paste the names directly.",
                });
            } else {
                const formatted = extractedDrafts
                    .map(
                        (p) =>
                            `${p.squadNumber ? `${p.squadNumber}. ` : ""}${p.firstName}${
                                p.lastName ? ` ${p.lastName}` : ""
                            } (${p.position})`
                    )
                    .join("\n");
                setRawSquadPaste((prev) => (prev ? `${prev}\n${formatted}` : formatted));
                setSquadEntryMode("paste");
                setSquadFeedback({
                    type: "success",
                    text: `Detected ${extractedDrafts.length} players from your screenshot — review below and tap Import.`,
                });
            }
        } catch (err: any) {
            setSquadFeedback({
                type: "error",
                text: err?.message || "Could not scan squad image.",
            });
        } finally {
            setIsScanningImage(false);
        }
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
                    position: d.position || "CM",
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
                text: `Added ${rowsToInsert.length} players to ${activeSquad} — look at your tactics board!`,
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

    const handleCopyOneTimePlayerLink = async () => {
        if (!clubId || typeof window === "undefined" || mintingPlayerLink) return;
        setMintingPlayerLink(true);
        setSquadFeedback(null);
        try {
            const {
                data: { session },
            } = await supabase.auth.getSession();
            const accessToken = session?.access_token;
            if (!accessToken) throw new Error("Session expired — please sign in again.");

            const res = await fetch(`/api/public/squad-onboarding/${encodeURIComponent(clubId)}`, {
                method: "PUT",
                headers: { Authorization: `Bearer ${accessToken}` },
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok || !data?.token) {
                throw new Error(data?.error || "Could not generate player registration link.");
            }
            const targetSquad = teamName.trim() || "First Team";
            const params = new URLSearchParams({ token: data.token, squad: targetSquad });
            const url = `${window.location.origin}/squad-onboarding/${clubId}?${params.toString()}`;
            const displayClub = clubName.trim() || settings.name || "Our Club";
            const msg = `📋 *${displayClub} (${targetSquad}) — Player Registration*\nTap your unique link below to add your position & player details:\n${url}`;

            await navigator.clipboard.writeText(msg);
            setCopiedPlayerLink(true);
            setSquadFeedback({
                type: "success",
                text: "Copied 1-time player registration message for WhatsApp!",
            });
            setTimeout(() => setCopiedPlayerLink(false), 3500);
        } catch (err: any) {
            setSquadFeedback({
                type: "error",
                text: err?.message || "Could not copy player link.",
            });
        } finally {
            setMintingPlayerLink(false);
        }
    };

    const handleSelectFormation = (fmt: FormationCode) => {
        setPreferredFormation(fmt);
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
                const inferredKo = matchdayObj?.defaultKo || settings.defaultHomeKickOff || "15:00";

                // Preferences ONLY — never creates fake training_sessions or matches rows
                await updateSettings({
                    normalTrainingDay: normalTrainingDay || null,
                    normalTrainingTime:
                        normalTrainingDay && normalTrainingDay !== "Flexible" ? normalTrainingTime || null : null,
                    normalMatchday: normalMatchday || null,
                    autoCreateWeeklyTraining: Boolean(
                        normalTrainingDay && normalTrainingDay !== "Flexible" && autoCreateWeeklyTraining
                    ),
                    homeMeetOffsetMinutes,
                    awayMeetOffsetMinutes,
                    matchdayRulesNote: matchdayRulesNote.trim(),
                    matchdayConfirmDefaults: {
                        ...(settings.matchdayConfirmDefaults || {}),
                        meetTimeOffset: String(homeMeetOffsetMinutes),
                        pollAdditionalNotes: matchdayRulesNote.trim(),
                    },
                    defaultCompetition: competition.trim() || settings.defaultCompetition || "League",
                    defaultHomeKickOff: inferredKo,
                    ...(!isRerun ? { onboardingStep: nextStep } : {}),
                });

                trackAnalyticsEvent("weekly_schedule_completed", {
                    clubId,
                    userId: user?.id,
                    properties: {
                        has_training_day: Boolean(normalTrainingDay),
                        normal_training_day: normalTrainingDay || "unset",
                        normal_matchday: normalMatchday || "unset",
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
                location: location.trim() || null,
                homeGround: settings.homeGround || location.trim() || null,
                defaultCompetition: competition.trim() || settings.defaultCompetition || "League",
                squads: buildMergedSquadsList(effectiveTeam),
                onboardingRole: effectiveRole,
                normalTrainingDay: normalTrainingDay || null,
                normalTrainingTime:
                    normalTrainingDay && normalTrainingDay !== "Flexible" ? normalTrainingTime || null : null,
                normalMatchday: normalMatchday || null,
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
                    has_weekly_schedule: Boolean(normalTrainingDay || normalMatchday),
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
        const counts = { GK: 0, DEF: 0, MID: 0, FWD: 0 };
        existingPlayers.forEach((p) => {
            counts[getPositionGroup(p.position)] += 1;
        });
        return counts;
    }, [existingPlayers]);

    const recommendedNextActionLabel = useMemo(() => {
        for (const p of selectedPriorities) {
            if (p === "starting_xi") {
                return existingPlayers.length === 0
                    ? "Finish setting up your squad"
                    : "Build your first starting XI";
            }
            if (p === "training") return "Create your first training session";
            if ((p === "availability" || p === "performance") && existingPlayers.length === 0) {
                return "Finish setting up your squad";
            }
            if (p === "opposition") return "Add your next fixture";
            if (p === "availability" || p === "performance" || p === "club_management") {
                return "Add your next fixture";
            }
        }
        if (existingPlayers.length === 0) return "Finish setting up your squad";
        return "Add your next fixture";
    }, [selectedPriorities, existingPlayers.length]);

    const workspaceReadinessItems = useMemo(
        () => [
            { label: "Club identity & kit", done: Boolean(clubName.trim()) },
            { label: "Manager role", done: Boolean(selectedRole) },
            { label: "Squad roster", done: existingPlayers.length > 0 },
            { label: "Weekly matchweek rhythm", done: Boolean(normalTrainingDay || normalMatchday) },
            { label: "Priority focus areas", done: selectedPriorities.length > 0 },
        ],
        [clubName, selectedRole, existingPlayers.length, normalTrainingDay, normalMatchday, selectedPriorities.length]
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
                                    accept="image/*"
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
                {step === 4 && (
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
                                Get your players organised so you&apos;re ready for training and matchday. Watch your players snap directly onto your {displayClubName || "club"} tactics board as you add them.
                            </p>
                        </div>

                        {/* Live Tactics Pitch + Positional Balance Bar Chart */}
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
                                            Pick your base shape and add names below (or skip for later)
                                        </p>
                                    </div>
                                </div>

                                {/* Base Formation Selector */}
                                <div className="inline-flex items-center rounded-xl bg-zinc-100 p-1 border border-zinc-200">
                                    {(Object.keys(FORMATION_PRESETS) as FormationCode[]).map((fmt) => {
                                        const active = preferredFormation === fmt;
                                        return (
                                            <button
                                                key={fmt}
                                                type="button"
                                                onClick={() => handleSelectFormation(fmt)}
                                                className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold transition-all cursor-pointer ${
                                                    active
                                                        ? "bg-zinc-900 text-white shadow-2xs"
                                                        : "text-zinc-600 hover:text-zinc-900"
                                                }`}
                                            >
                                                {fmt}
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>

                            {/* Physical-to-Digital Live Tactics Pitch */}
                            <LiveTacticsPitchPreview
                                players={existingPlayers}
                                formation={preferredFormation}
                                shirtHex={homeKitShirt}
                            />

                            {/* Positional Depth Distribution Bar Chart */}
                            <div className="grid grid-cols-4 gap-2 pt-1">
                                {[
                                    { key: "GK", count: positionalCounts.GK, refMax: 2, color: "bg-amber-500" },
                                    { key: "DEF", count: positionalCounts.DEF, refMax: 6, color: "bg-sky-500" },
                                    { key: "MID", count: positionalCounts.MID, refMax: 6, color: "bg-emerald-500" },
                                    { key: "FWD", count: positionalCounts.FWD, refMax: 5, color: "bg-rose-500" },
                                ].map((grp) => {
                                    const pct =
                                        grp.count === 0
                                            ? 0
                                            : Math.min(100, Math.max(18, Math.round((grp.count / grp.refMax) * 100)));
                                    return (
                                        <div
                                            key={grp.key}
                                            className="rounded-xl bg-zinc-50 border border-zinc-200/80 px-2.5 py-2 space-y-1.5"
                                        >
                                            <div className="flex items-center justify-between text-[11px] font-extrabold">
                                                <span className="text-zinc-600">{grp.key}</span>
                                                <span className="text-zinc-900">{grp.count}</span>
                                            </div>
                                            <div className="h-1.5 w-full rounded-full bg-zinc-200 overflow-hidden">
                                                <div
                                                    className={`h-full rounded-full transition-all duration-300 ${grp.color}`}
                                                    style={{ width: `${pct}%` }}
                                                />
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>

                            {/* Entry Method Switcher */}
                            <div className="pt-2 border-t border-zinc-100 grid grid-cols-2 sm:grid-cols-5 gap-1.5">
                                {[
                                    { id: "manual" as const, label: "Quick Add", icon: Plus },
                                    { id: "paste" as const, label: "Paste List", icon: ClipboardPaste },
                                    { id: "csv" as const, label: "Upload CSV", icon: FileSpreadsheet },
                                    { id: "scan" as const, label: "Screenshot", icon: Camera },
                                    { id: "link" as const, label: "Player Link", icon: Link2 },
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
                                            className={`flex items-center justify-center gap-1.5 h-10 px-2.5 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                                                active
                                                    ? "bg-zinc-900 text-white border-zinc-900"
                                                    : "bg-zinc-50 text-zinc-700 border-zinc-200 hover:bg-zinc-100"
                                            }`}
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
                                            placeholder="e.g. Jordan Pickford"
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
                                    <span className="block text-xs font-bold text-zinc-800">Position</span>
                                    <div className="grid grid-cols-5 sm:grid-cols-10 gap-1.5">
                                        {QUICK_POSITIONS.map((pos) => {
                                            const active = manualPosition === pos.code;
                                            return (
                                                <button
                                                    key={pos.code}
                                                    type="button"
                                                    onClick={() => setManualPosition(pos.code)}
                                                    className={`h-10 rounded-xl text-xs font-extrabold border transition-colors cursor-pointer ${
                                                        active
                                                            ? "text-white border-transparent shadow-2xs"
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
                                            <Plus className="h-4 w-4 mr-1.5" /> Add player to squad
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
                                        Paste one player per line from WhatsApp, Notes, FA Full-Time or Mitoo (e.g.{" "}
                                        <code className="bg-zinc-100 px-1.5 py-0.5 rounded text-zinc-700">
                                            1. Sam Johnstone (GK)
                                        </code>
                                        ).
                                    </p>
                                </div>
                                <textarea
                                    rows={6}
                                    value={rawSquadPaste}
                                    onChange={(e) => setRawSquadPaste(e.target.value)}
                                    placeholder={"1. Callum Mercer (GK)\n4. Marcus Vance - CB\n8. Finley Maddox CM\n9. Nathan Cross ST"}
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
                                        Supports columns such as <strong>Name</strong> (or First Name &amp; Surname),{" "}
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

                        {/* MODE 4: Screenshot OCR */}
                        {squadEntryMode === "scan" && (
                            <div className="bg-white border border-zinc-200 rounded-2xl p-5 shadow-xs space-y-4 text-center">
                                <input
                                    ref={scanImageInputRef}
                                    type="file"
                                    accept="image/*"
                                    onChange={(e) => {
                                        const f = e.target.files?.[0];
                                        if (f) handleSquadImageScan(f);
                                        e.target.value = "";
                                    }}
                                    className="hidden"
                                />
                                <div className="mx-auto h-11 w-11 rounded-2xl bg-zinc-100 text-zinc-700 flex items-center justify-center">
                                    <Camera className="h-5 w-5" />
                                </div>
                                <div>
                                    <h2 className="text-sm font-bold text-zinc-900">
                                        Scan a team sheet or squad screenshot
                                    </h2>
                                    <p className="text-xs text-zinc-500 mt-1 max-w-md mx-auto">
                                        Upload a screenshot from FA Full-Time, a spreadsheet or your notes app — we&apos;ll extract the names for you to review.
                                    </p>
                                </div>
                                <Button
                                    type="button"
                                    variant="outline"
                                    disabled={isScanningImage}
                                    onClick={() => scanImageInputRef.current?.click()}
                                    className="h-11 px-5 rounded-xl border-zinc-300 bg-white text-zinc-900 font-bold text-xs"
                                >
                                    {isScanningImage ? (
                                        <>
                                            <Loader2 className="h-4 w-4 mr-2 animate-spin" /> Scanning screenshot...
                                        </>
                                    ) : (
                                        <>
                                            <Camera className="h-4 w-4 mr-2" /> Upload screenshot
                                        </>
                                    )}
                                </Button>
                            </div>
                        )}

                        {/* MODE 5: 1-Time Player Self-Registration Link */}
                        {squadEntryMode === "link" && (
                            <div className="bg-white border border-zinc-200 rounded-2xl p-5 shadow-xs space-y-4 text-center">
                                <div className="mx-auto h-11 w-11 rounded-2xl bg-zinc-100 text-zinc-700 flex items-center justify-center">
                                    <Link2 className="h-5 w-5" />
                                </div>
                                <div>
                                    <h2 className="text-sm font-bold text-zinc-900">
                                        Let players send in their own details
                                    </h2>
                                    <p className="text-xs text-zinc-500 mt-1 max-w-md mx-auto">
                                        Generate a single-use WhatsApp registration link branded with{" "}
                                        <strong>{displayClubName || "your club"}</strong>. You can also create links anytime from your Squad page.
                                    </p>
                                </div>
                                <Button
                                    type="button"
                                    variant="outline"
                                    disabled={mintingPlayerLink}
                                    onClick={handleCopyOneTimePlayerLink}
                                    className="h-11 px-5 rounded-xl border-zinc-300 bg-white text-zinc-900 font-bold text-xs"
                                >
                                    {mintingPlayerLink ? (
                                        <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                                    ) : copiedPlayerLink ? (
                                        <Check className="h-4 w-4 mr-2 text-emerald-600" />
                                    ) : (
                                        <Copy className="h-4 w-4 mr-2" />
                                    )}
                                    {copiedPlayerLink ? "Copied for WhatsApp!" : "Copy 1-time player link"}
                                </Button>
                            </div>
                        )}

                        {/* Live Added Squad Roster List */}
                        {existingPlayers.length > 0 && (
                            <div className="bg-white border border-zinc-200 rounded-2xl p-4 shadow-xs space-y-2.5">
                                <div className="flex items-center justify-between">
                                    <span className="text-xs font-bold text-zinc-700">
                                        Squad roster ({existingPlayers.length})
                                    </span>
                                    <span className="text-[11px] text-zinc-400">Saved to ClubFlow</span>
                                </div>
                                <div className="max-h-52 overflow-y-auto divide-y divide-zinc-100 pr-1">
                                    {existingPlayers.map((p) => (
                                        <div
                                            key={p.id}
                                            className="py-2 flex items-center justify-between gap-2 text-sm"
                                        >
                                            <div className="flex items-center gap-2.5 min-w-0">
                                                <span className="inline-flex items-center justify-center w-9 h-6 rounded-md bg-zinc-100 text-[11px] font-extrabold text-zinc-700 shrink-0">
                                                    {p.position}
                                                </span>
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
                                                className="p-1.5 text-zinc-400 hover:text-rose-600 rounded-lg transition-colors"
                                                aria-label={`Remove ${p.firstName}`}
                                            >
                                                <Trash2 className="h-3.5 w-3.5" />
                                            </button>
                                        </div>
                                    ))}
                                </div>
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
                )}

                {/* ========================================================= */}
                {/* STEP 5 — YOUR FOOTBALL WEEK + 7-DAY RHYTHM CHART          */}
                {/* ========================================================= */}
                {step === 5 && (
                    <div className="space-y-6">
                        <div>
                            <span
                                className="inline-block text-[11px] font-extrabold uppercase tracking-wider mb-1.5"
                                style={{ color: accentTextHex }}
                            >
                                Weekly Rhythm • Optional
                            </span>
                            <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-zinc-900">
                                Let&apos;s organise your football week.
                            </h1>
                            <p className="mt-1.5 text-sm text-zinc-600 leading-relaxed">
                                Grassroots clubs run on a weekly cycle, not 9-to-5 office admin. Set your routine below to see how ClubFlow structures your week around training and kick-off.
                            </p>
                        </div>

                        <div className="bg-white border border-zinc-200 rounded-2xl p-5 sm:p-6 shadow-xs space-y-6">
                            {/* Live Dynamic 7-Day Matchweek Rhythm Chart */}
                            <MatchweekRhythmChart
                                trainingDay={normalTrainingDay}
                                trainingTime={normalTrainingTime}
                                matchday={normalMatchday}
                                accentHex={accentHex}
                            />

                            {/* Normal Training Day */}
                            <div className="space-y-2">
                                <label className="block text-xs font-bold text-zinc-800">
                                    Normal training day
                                </label>
                                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                                    {TRAINING_DAYS.map((day) => {
                                        const active = normalTrainingDay === day;
                                        return (
                                            <button
                                                key={day}
                                                type="button"
                                                onClick={() => setNormalTrainingDay(active ? "" : day)}
                                                className={`h-11 px-3 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                                                    active
                                                        ? "bg-zinc-900 text-white border-zinc-900 shadow-2xs"
                                                        : "bg-zinc-50 text-zinc-700 border-zinc-200 hover:bg-zinc-100"
                                                }`}
                                            >
                                                {day}
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>

                            {/* Training Time */}
                            {normalTrainingDay && normalTrainingDay !== "Flexible" && (
                                <div className="space-y-2">
                                    <label htmlFor="cf-training-time" className="block text-xs font-bold text-zinc-800">
                                        Normal training start time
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
                                                            ? "text-white border-transparent"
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

                                    {/* #15 "Set & Forget" Auto-Recurring Weekly Training Toggle */}
                                    <button
                                        type="button"
                                        onClick={() => setAutoCreateWeeklyTraining((v) => !v)}
                                        className={`mt-2 w-full rounded-xl border p-3.5 text-left flex items-start justify-between gap-3 transition-all cursor-pointer ${
                                            autoCreateWeeklyTraining
                                                ? "bg-emerald-50/70 border-emerald-500 ring-1 ring-emerald-500/20"
                                                : "bg-zinc-50 border-zinc-200 hover:bg-zinc-100"
                                        }`}
                                    >
                                        <div className="space-y-0.5">
                                            <p className="text-xs font-extrabold text-zinc-900">
                                                &ldquo;Set &amp; Forget&rdquo; — Auto-create {normalTrainingDay} training each Monday
                                            </p>
                                            <p className="text-[11px] text-zinc-600">
                                                Automatically puts your {normalTrainingDay} {normalTrainingTime} register &amp; 1-tap RSVP link live at the start of every week.
                                            </p>
                                        </div>
                                        <div
                                            className={`h-5 w-5 rounded-md border flex items-center justify-center shrink-0 mt-0.5 ${
                                                autoCreateWeeklyTraining
                                                    ? "bg-emerald-600 border-emerald-600 text-white"
                                                    : "bg-white border-zinc-300"
                                            }`}
                                        >
                                            {autoCreateWeeklyTraining && <Check className="h-3.5 w-3.5" />}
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
                                                onClick={() => setNormalMatchday(opt.id)}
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

                            {/* #9 Saved Club Matchday Rules & WhatsApp Voice */}
                            <div className="rounded-xl bg-zinc-50 border border-zinc-200 p-4 space-y-3">
                                <div>
                                    <p className="text-xs font-extrabold text-zinc-900">
                                        Saved Matchday Meet &amp; WhatsApp Rules (Optional)
                                    </p>
                                    <p className="text-[11px] text-zinc-500 mt-0.5">
                                        Set once — automatically included whenever you copy a 1-tap fixture briefing for WhatsApp.
                                    </p>
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                    <div className="space-y-1.5">
                                        <span className="block text-[11px] font-bold text-zinc-700">
                                            Home meet before KO
                                        </span>
                                        <div className="flex flex-wrap gap-1.5">
                                            {[45, 60, 75, 90].map((mins) => (
                                                <button
                                                    key={`home-meet-${mins}`}
                                                    type="button"
                                                    onClick={() => setHomeMeetOffsetMinutes(mins)}
                                                    className={`px-2.5 py-1 rounded-lg text-xs font-bold border cursor-pointer ${
                                                        homeMeetOffsetMinutes === mins
                                                            ? "bg-zinc-900 text-white border-zinc-900"
                                                            : "bg-white text-zinc-700 border-zinc-200 hover:bg-zinc-100"
                                                    }`}
                                                >
                                                    {mins}m
                                                </button>
                                            ))}
                                        </div>
                                    </div>

                                    <div className="space-y-1.5">
                                        <span className="block text-[11px] font-bold text-zinc-700">
                                            Away meet before KO
                                        </span>
                                        <div className="flex flex-wrap gap-1.5">
                                            {[60, 75, 90, 105].map((mins) => (
                                                <button
                                                    key={`away-meet-${mins}`}
                                                    type="button"
                                                    onClick={() => setAwayMeetOffsetMinutes(mins)}
                                                    className={`px-2.5 py-1 rounded-lg text-xs font-bold border cursor-pointer ${
                                                        awayMeetOffsetMinutes === mins
                                                            ? "bg-zinc-900 text-white border-zinc-900"
                                                            : "bg-white text-zinc-700 border-zinc-200 hover:bg-zinc-100"
                                                    }`}
                                                >
                                                    {mins}m
                                                </button>
                                            ))}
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
                                    placeholder="e.g. Essex Olympian League Premier Division"
                                    className="h-12 rounded-xl bg-white border-zinc-300 text-zinc-900 text-sm placeholder:text-zinc-400"
                                />
                            </div>

                            <div className="rounded-xl bg-zinc-50 border border-zinc-200/80 px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-zinc-600">
                                <Clock className="h-4 w-4 text-zinc-400 shrink-0 mt-0.5" />
                                <span>
                                    This saves your weekly rhythm preference only — ClubFlow only shows real scheduled sessions and fixtures on your calendar once you add them.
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
                )}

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
                {/* STEP 7 — TUNNEL WALKOUT & 9:16 MATCHDAY REVEAL FINALE     */}
                {/* ========================================================= */}
                {step === 7 && (() => {
                    const activeStoryHex = storyKitMode === "home" ? homeKitShirt : awayKitShirt;
                    const safeStoryGlowHex = getSafeBrandAccent(activeStoryHex);
                    const captainPlayer = existingPlayers[0] || null;
                    const captainDisplayName = captainPlayer
                        ? `${captainPlayer.squadNumber ? `#${captainPlayer.squadNumber} ` : ""}${captainPlayer.firstName}${
                              captainPlayer.lastName ? ` ${captainPlayer.lastName}` : ""
                          }`
                        : null;
                    const effectiveGroundLabel =
                        location.trim() || settings.homeGround || "Home Ground";
                    const effectiveKoTime =
                        normalMatchday === "Sunday" ? "10:30" : settings.defaultHomeKickOff || "15:00";

                    return (
                        <div className="space-y-6">
                            <div>
                                <div
                                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-[11px] font-extrabold uppercase tracking-wider mb-2"
                                    style={{
                                        backgroundColor: `${accentHex}18`,
                                        borderColor: `${accentTextHex}40`,
                                        color: accentTextHex,
                                    }}
                                >
                                    <Trophy className="h-3.5 w-3.5" />
                                    Tunnel Walkout • Built for {displayClubName || "Your Club"}
                                </div>
                                <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-zinc-900">
                                    The floodlights are on for {displayClubName || "your club"}.
                                </h1>
                                <p className="mt-1.5 text-sm text-zinc-600 leading-relaxed">
                                    Your custom 9:16 matchday graphics, tactics board and weekly dugout are ready. Preview your first Instagram &amp; WhatsApp story card below — then step out onto the touchline.
                                </p>
                            </div>

                            {/* Grand Finale Card: Tunnel Showcase + Live 9:16 Story Preview + Blueprint */}
                            <div className="bg-white border border-zinc-200 rounded-2xl overflow-hidden shadow-sm">
                                {/* Branded Club Crest Tunnel Banner */}
                                <div
                                    className="relative bg-[#0b0f19] text-white p-5 sm:p-6"
                                    style={{
                                        backgroundImage: `radial-gradient(ellipse at top right, ${safeStoryGlowHex}52 0%, transparent 62%), radial-gradient(ellipse at bottom left, ${accentHex}2e 0%, transparent 60%)`,
                                    }}
                                >
                                    <div
                                        className="absolute inset-x-0 top-0 h-1 transition-colors duration-300"
                                        style={{ backgroundColor: safeStoryGlowHex }}
                                    />
                                    <div className="flex items-start justify-between gap-4">
                                        <div className="flex items-center gap-4 min-w-0">
                                            {logoPreview ? (
                                                <div className="h-16 w-16 rounded-2xl bg-white/10 border border-white/15 p-2 flex items-center justify-center shrink-0 shadow-lg">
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
                                                <div className="inline-flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-widest text-emerald-400 mb-0.5">
                                                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                                                    Matchday Workspace Ready
                                                </div>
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

                                {/* Interactive Reveal: Live 9:16 Matchday Story Card + Tactics & Blueprint */}
                                <div className="p-4 sm:p-6 bg-zinc-50/80 border-b border-zinc-100 grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
                                    {/* Left (5 cols): Live 9:16 Instagram / WhatsApp Story Graphic Preview */}
                                    <div className="md:col-span-5 flex flex-col items-center">
                                        {/* Strip Switcher + Confetti Test */}
                                        <div className="flex items-center justify-center gap-1.5 mb-3">
                                            <div className="inline-flex items-center p-1 rounded-xl bg-zinc-200/80 border border-zinc-300/60">
                                                <button
                                                    type="button"
                                                    onClick={() => setStoryKitMode("home")}
                                                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-extrabold transition-all cursor-pointer ${
                                                        storyKitMode === "home"
                                                            ? "bg-white text-zinc-900 shadow-xs"
                                                            : "text-zinc-600 hover:text-zinc-900"
                                                    }`}
                                                >
                                                    <span
                                                        className="h-2.5 w-2.5 rounded-full border border-black/15"
                                                        style={{ backgroundColor: homeKitShirt }}
                                                    />
                                                    Home Strip
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => setStoryKitMode("away")}
                                                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-extrabold transition-all cursor-pointer ${
                                                        storyKitMode === "away"
                                                            ? "bg-white text-zinc-900 shadow-xs"
                                                            : "text-zinc-600 hover:text-zinc-900"
                                                    }`}
                                                >
                                                    <span
                                                        className="h-2.5 w-2.5 rounded-full border border-black/15"
                                                        style={{ backgroundColor: awayKitShirt }}
                                                    />
                                                    Away Strip
                                                </button>
                                            </div>

                                            <button
                                                type="button"
                                                onClick={() =>
                                                    fireClubConfettiBurst([
                                                        homeKitShirt,
                                                        awayKitShirt,
                                                        accentHex,
                                                        gkKitColor,
                                                        "#fbbf24",
                                                    ])
                                                }
                                                title="Test club confetti"
                                                className="px-2.5 py-1.5 rounded-xl bg-white border border-zinc-200 hover:border-zinc-300 text-[11px] font-extrabold text-zinc-700 hover:text-zinc-900 shadow-2xs transition-all cursor-pointer"
                                            >
                                                🎉 Pop
                                            </button>
                                        </div>

                                        {/* 9:16 Phone Story Frame */}
                                        <div className="relative w-[228px] sm:w-[238px] aspect-[9/16] rounded-[28px] border-[5px] border-zinc-950 bg-[#070b14] text-white shadow-2xl overflow-hidden flex flex-col justify-between p-3.5 select-none">
                                            {/* Floodlight & Diagonal Kit Sash */}
                                            <div
                                                className="absolute inset-0 pointer-events-none transition-all duration-500"
                                                style={{
                                                    backgroundImage: `radial-gradient(circle at 50% 18%, ${safeStoryGlowHex}75 0%, transparent 58%), linear-gradient(155deg, ${safeStoryGlowHex}28 0%, transparent 45%, ${accentHex}26 100%)`,
                                                }}
                                            />
                                            <div
                                                className="absolute -right-12 top-20 w-40 h-8 rotate-[-28deg] opacity-35 pointer-events-none transition-colors duration-300"
                                                style={{ backgroundColor: activeStoryHex }}
                                            />

                                            {/* Top Story Chrome */}
                                            <div className="relative z-10 space-y-2">
                                                <div className="grid grid-cols-3 gap-1">
                                                    <div className="h-0.5 rounded-full bg-white" />
                                                    <div className="h-0.5 rounded-full bg-white/35" />
                                                    <div className="h-0.5 rounded-full bg-white/35" />
                                                </div>
                                                <div className="flex items-center justify-between text-[9px] font-extrabold uppercase tracking-wider text-white/80">
                                                    <span className="truncate max-w-[130px]">
                                                        {competition.trim() || "MATCHDAY LIVE"}
                                                    </span>
                                                    <span className="px-1.5 py-0.5 rounded bg-white/15 text-[8px] text-white">
                                                        9:16 STORY
                                                    </span>
                                                </div>
                                            </div>

                                            {/* Center Crest, Club Title & Captain / Squad Spotlight */}
                                            <div className="relative z-10 flex flex-col items-center text-center my-auto py-2 space-y-2.5">
                                                {logoPreview ? (
                                                    <div className="h-16 w-16 rounded-2xl bg-white/10 backdrop-blur-xs border border-white/20 p-2 flex items-center justify-center shadow-lg">
                                                        <img
                                                            src={logoPreview}
                                                            alt={displayClubName || "Club crest"}
                                                            className="h-full w-full object-contain drop-shadow"
                                                        />
                                                    </div>
                                                ) : (
                                                    <div
                                                        className="h-16 w-16 rounded-2xl flex items-center justify-center font-black text-xl border-2 border-white/30 shadow-lg transition-colors duration-300"
                                                        style={{
                                                            backgroundColor: getAccessibleClubPalette(activeStoryHex).buttonBgHex,
                                                            color: getAccessibleClubPalette(activeStoryHex).buttonTextHex,
                                                        }}
                                                    >
                                                        {getClubInitials(displayClubName)}
                                                    </div>
                                                )}

                                                <div className="space-y-0.5 px-1">
                                                    <p className="text-[9px] font-extrabold uppercase tracking-[0.2em] text-amber-300">
                                                        IT&apos;S MATCHDAY
                                                    </p>
                                                    <h3 className="text-base font-black uppercase tracking-tight leading-tight text-white line-clamp-2">
                                                        {displayClubName || "YOUR FOOTBALL CLUB"}
                                                    </h3>
                                                    <p className="text-[10px] font-bold text-zinc-300">
                                                        {teamName.trim() || "First Team"} • {preferredFormation}
                                                    </p>
                                                </div>

                                                {/* Captain / Starting XI Card */}
                                                <div className="w-full rounded-xl bg-black/45 backdrop-blur-xs border border-white/15 p-2.5 text-left space-y-1.5">
                                                    {captainDisplayName ? (
                                                        <>
                                                            <div className="flex items-center justify-between gap-1">
                                                                <span className="text-[8px] font-extrabold uppercase tracking-wider text-amber-300">
                                                                    ★ Featured Skipper
                                                                </span>
                                                                <span className="text-[8px] font-bold px-1.5 py-0.5 rounded bg-amber-400/20 text-amber-200 border border-amber-300/30">
                                                                    CAPT (C)
                                                                </span>
                                                            </div>
                                                            <p className="text-xs font-black text-white truncate">
                                                                {captainDisplayName}
                                                            </p>
                                                            {existingPlayers.length > 1 && (
                                                                <div className="pt-1 border-t border-white/10 grid grid-cols-2 gap-1">
                                                                    {existingPlayers.slice(1, 5).map((pl) => (
                                                                        <span
                                                                            key={pl.id}
                                                                            className="text-[9px] font-semibold text-zinc-300 truncate"
                                                                        >
                                                                            {pl.squadNumber ? `${pl.squadNumber}. ` : ""}
                                                                            {pl.lastName || pl.firstName}
                                                                        </span>
                                                                    ))}
                                                                </div>
                                                            )}
                                                        </>
                                                    ) : (
                                                        <div className="text-center py-1 space-y-0.5">
                                                            <p className="text-[10px] font-extrabold text-white">
                                                                {preferredFormation} Starting XI Graphic
                                                            </p>
                                                            <p className="text-[9px] text-zinc-300 leading-snug">
                                                                Your starters, subs &amp; captain badge export in 1 tap
                                                            </p>
                                                        </div>
                                                    )}
                                                </div>
                                            </div>

                                            {/* Bottom Matchday Venue & Kit Strip Bar */}
                                            <div className="relative z-10 rounded-xl bg-white/10 backdrop-blur-xs border border-white/15 px-2.5 py-2 space-y-1">
                                                <div className="flex items-center justify-between text-[9px] font-extrabold text-white">
                                                    <span>
                                                        {normalMatchday || "Saturday"} • {effectiveKoTime} KO
                                                    </span>
                                                    <span className="inline-flex items-center gap-1">
                                                        <span
                                                            className="h-2 w-2 rounded-full border border-white/40"
                                                            style={{ backgroundColor: homeKitShirt }}
                                                            title="Home kit"
                                                        />
                                                        <span
                                                            className="h-2 w-2 rounded-full border border-white/40"
                                                            style={{ backgroundColor: awayKitShirt }}
                                                            title="Away kit"
                                                        />
                                                        <span
                                                            className="h-2 w-2 rounded-full border border-white/40"
                                                            style={{ backgroundColor: gkKitColor }}
                                                            title="GK kit"
                                                        />
                                                    </span>
                                                </div>
                                                <div className="flex items-center justify-between text-[8px] text-zinc-300 font-medium">
                                                    <span className="truncate max-w-[135px]">
                                                        📍 {effectiveGroundLabel}
                                                    </span>
                                                    <span className="font-bold text-white/70">ClubFlow</span>
                                                </div>
                                            </div>
                                        </div>

                                        <p className="mt-2.5 text-[11px] font-semibold text-zinc-500 text-center">
                                            Live preview of your 1-tap Instagram &amp; WhatsApp Story export
                                        </p>
                                    </div>

                                    {/* Right (7 cols): Tactics Pitch + Workspace Setup Blueprint */}
                                    <div className="md:col-span-7 space-y-4">
                                        <div className="space-y-1.5">
                                            <div className="flex items-center justify-between text-xs font-bold text-zinc-700">
                                                <span>
                                                    {preferredFormation} Tactics Board ({storyKitMode === "home" ? "Home" : "Away"} Kit)
                                                </span>
                                                <span className="text-zinc-400">{existingPlayers.length} in squad</span>
                                            </div>
                                            <LiveTacticsPitchPreview
                                                players={existingPlayers}
                                                formation={preferredFormation}
                                                shirtHex={activeStoryHex}
                                                compact
                                            />
                                        </div>

                                        <div className="bg-white border border-zinc-200/90 rounded-xl p-4 space-y-2.5">
                                            <div className="flex items-center justify-between">
                                                <span className="text-xs font-extrabold text-zinc-900">
                                                    Dugout Readiness Blueprint
                                                </span>
                                                <span className="text-[11px] font-extrabold text-emerald-600">
                                                    {workspaceReadinessItems.filter((i) => i.done).length}/
                                                    {workspaceReadinessItems.length} Configured
                                                </span>
                                            </div>
                                            <div className="h-2 w-full rounded-full bg-zinc-100 overflow-hidden">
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
                                            <div className="space-y-1.5 pt-1">
                                                {workspaceReadinessItems.map((item) => (
                                                    <div
                                                        key={item.label}
                                                        className="flex items-center justify-between text-xs"
                                                    >
                                                        <span className="text-zinc-600 font-medium">{item.label}</span>
                                                        <span
                                                            className={`font-bold ${
                                                                item.done ? "text-emerald-600" : "text-zinc-400"
                                                            }`}
                                                        >
                                                            {item.done ? "Ready ✓" : "Add later"}
                                                        </span>
                                                    </div>
                                                ))}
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

                                    {/* Training & Matchweek Preference */}
                                    <div className="p-4 sm:px-6 flex items-center justify-between gap-4">
                                        <div>
                                            <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                                                Football Week Preference
                                            </p>
                                            <p className="text-sm font-bold text-zinc-900 mt-0.5">
                                                {normalTrainingDay || normalMatchday
                                                    ? [
                                                          normalTrainingDay
                                                              ? `Training: ${normalTrainingDay}${
                                                                    normalTrainingDay !== "Flexible" && normalTrainingTime
                                                                        ? ` at ${normalTrainingTime}`
                                                                        : ""
                                                                }`
                                                              : null,
                                                          normalMatchday ? `Matchday: ${normalMatchday}` : null,
                                                      ]
                                                          .filter(Boolean)
                                                          .join(" • ")
                                                    : "Flexible weekly schedule"}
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
                                            First action waiting in your dugout:{" "}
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
                                    className="h-13 px-8 rounded-xl font-extrabold text-sm sm:text-base shadow-lg transition-transform active:scale-[0.99] cursor-pointer"
                                    style={{
                                        backgroundColor: accentHex,
                                        color: accentFgHex,
                                        boxShadow: clubPalette.useDarkForeground
                                            ? `inset 0 0 0 1px rgba(15, 23, 42, 0.18), 0 10px 26px -6px ${accentHex}75`
                                            : `0 10px 26px -6px ${accentHex}75`,
                                    }}
                                >
                                    {isSaving ? (
                                        <span className="inline-flex items-center gap-2">
                                            <Loader2 className="h-5 w-5 animate-spin" />
                                            {isWalkingOut ? "Whistle blown — entering dugout..." : "Saving..."}
                                        </span>
                                    ) : (
                                        <>
                                            Enter Your Dugout <ArrowRight className="ml-2 h-5 w-5" />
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
