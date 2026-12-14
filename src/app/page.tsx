"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { FounderMessageWidget } from "@/components/marketing/founder-message-widget";
import {
    ArrowRight,
    Shield,
    Users,
    FileSpreadsheet,
    LayoutDashboard,
    Calendar,
    Trophy,
    Shirt,
    Search,
    Clock,
    MapPin,
    Star,
    Smartphone,
    Gavel,
    ClipboardCheck,
    Menu,
    X,
    Plus,
    CreditCard,
    Activity,
    Copy,
    Check,
    Home,
    Plane,
    AlertCircle,
    AlertTriangle,
    Settings,
    Coins,
    Target,
    UserPlus,
    CheckCircle2,
    ChevronDown,
    Share2,
    RefreshCw,
    Flame,
    FileText,
    Swords,
    Zap,
    MessageCircle,
    Palette,
    Image as ImageIcon,
    Sparkles,
    Wallet,
    Banknote,
} from "lucide-react";

type ShowcaseTabId =
    | "dashboard"
    | "squad"
    | "matchday-xi"
    | "training"
    | "scout"
    | "budget";

const SHOWCASE_TABS: {
    id: ShowcaseTabId;
    label: string;
    shortLabel: string;
    url: string;
    headline: string;
}[] = [
    {
        id: "dashboard",
        label: "Dashboard",
        shortLabel: "Dashboard",
        url: "app.clubflow.org.uk/dashboard",
        headline: "Your entire week at a glance — form, next fixture, training attendance, and top performers.",
    },
    {
        id: "squad",
        label: "Squad",
        shortLabel: "Squad",
        url: "app.clubflow.org.uk/squad",
        headline: "Appearances, sub minutes, goals, assists, injuries, and yellow-card ban risks synced automatically.",
    },
    {
        id: "matchday-xi",
        label: "Matchday Planner",
        shortLabel: "Matchday",
        url: "app.clubflow.org.uk/matchday-xi",
        headline: "Pick your starting XI from available players, assign set pieces, and export your lineup graphic.",
    },
    {
        id: "training",
        label: "Training",
        shortLabel: "Training",
        url: "app.clubflow.org.uk/training",
        headline: "Plan midweek sessions and see who has actually been turning up before you pick Saturday's team.",
    },
    {
        id: "scout",
        label: "Opposition Scout",
        shortLabel: "Scout",
        url: "app.clubflow.org.uk/scout",
        headline: "Paste your FA Full-Time, Mitoo, or Pitching In league link once — tap any club for an instant scouting card, PPG rank, danger men & where they drop points.",
    },
    {
        id: "budget",
        label: "Budget",
        shortLabel: "Budget",
        url: "app.clubflow.org.uk/budgets",
        headline: "Optional playing & staff budget tracker — log weekly pay and goal/win/clean-sheet bonuses with live deductions from your remaining budget.",
    },
];

const FAQ_ITEMS = [
    {
        q: "Who is ClubFlow built for?",
        a: "ClubFlow is designed specifically for Grassroots, Semi-Pro, and Academies — built for football managers, coaches, and club secretaries who want a proper operational setup without enterprise complexity.",
    },
    {
        q: "Does ClubFlow work on mobile as well as laptop and desktop?",
        a: "Yes. Every screen in ClubFlow is built to work on both desktop and mobile browsers. You can plan your Matchday Planner and opposition reports on a laptop mid-week, then check attendance, log match stats, or copy your WhatsApp briefing pitchside from your phone.",
    },
    {
        q: "How long does it take to set up my club?",
        a: "You can create your club workspace in under two minutes. Once inside, you can add or import your squad, set your club colours and division, and immediately begin scheduling training and fixtures.",
    },
    {
        q: "Can I bring in my existing league table, fixtures, and squad list?",
        a: "Yes. ClubFlow supports syncing league standings and fixtures as well as importing and exporting player, attendance, and recruitment data via Excel/CSV so you don't have to type everything from scratch.",
    },
    {
        q: "Can I export graphics and spreadsheets for my coaching staff and players?",
        a: "Yes. You can export Matchday Planner pitch graphics, training attendance leaderboards, one-click WhatsApp fixture and training briefings, and Excel/PDF reports for recruitment and squad records.",
    },
    {
        q: "Is our club data private to our staff?",
        a: "Yes. Your squad availability, tactical lineups, opposition scouting reports, recruitment targets, and financial ledgers are strictly private to your authenticated club workspace.",
    },
];

/**
 * Realistic Modern iPhone Titanium Frame with Dynamic Island, Status Bar, Side Buttons & Home Indicator
 */
function RealisticPhoneMockup({
    activeBottomTab,
    title,
    subtitle,
    children,
}: {
    activeBottomTab: "home" | "xi" | "training";
    title: string;
    subtitle: string;
    children: React.ReactNode;
}) {
    return (
        <div className="flex flex-col items-center">
            {/* Outer Hardware Wrapper with Physical Side Buttons */}
            <div className="relative w-[294px] h-[600px] select-none">
                {/* Left Side Buttons: Silent/Action + Volume Up + Volume Down */}
                <div className="absolute -left-[3px] top-[106px] w-[3px] h-6 rounded-l-sm bg-gradient-to-b from-neutral-500 to-neutral-700" />
                <div className="absolute -left-[3px] top-[148px] w-[3px] h-11 rounded-l-sm bg-gradient-to-b from-neutral-500 to-neutral-700" />
                <div className="absolute -left-[3px] top-[202px] w-[3px] h-11 rounded-l-sm bg-gradient-to-b from-neutral-500 to-neutral-700" />
                {/* Right Side Button: Power / Lock */}
                <div className="absolute -right-[3px] top-[166px] w-[3px] h-16 rounded-r-sm bg-gradient-to-b from-neutral-500 to-neutral-700" />

                {/* Brushed Titanium Frame */}
                <div className="w-full h-full rounded-[50px] p-[3px] bg-gradient-to-b from-[#4a505e] via-[#262a34] to-[#181b22] shadow-[0_30px_70px_-15px_rgba(0,0,0,0.9)]">
                    {/* Inner Black Glass Bezel */}
                    <div className="w-full h-full rounded-[47px] bg-[#050507] p-[9px] flex flex-col ring-1 ring-white/10">
                        {/* Rounded OLED Screen */}
                        <div className="w-full h-full rounded-[39px] overflow-hidden bg-[#FCFCFD] text-neutral-900 flex flex-col justify-between relative">
                            {/* Top iOS Status Bar + Dynamic Island */}
                            <div className="bg-[#171717] text-white pt-2.5 pb-1.5 px-5 flex items-center justify-between shrink-0">
                                <span className="text-[11px] font-semibold tracking-tight w-10">9:41</span>

                                {/* Dynamic Island */}
                                <div className="w-[82px] h-[22px] rounded-full bg-black border border-white/[0.06] flex items-center justify-end pr-2 shadow-inner">
                                    <span className="w-2.5 h-2.5 rounded-full bg-[#0f172a] ring-1 ring-indigo-400/25 flex items-center justify-center">
                                        <span className="w-1 h-1 rounded-full bg-sky-400/40" />
                                    </span>
                                </div>

                                {/* Cellular + Wi-Fi + Battery */}
                                <div className="flex items-center justify-end gap-1 w-10">
                                    <div className="flex items-end gap-[1.5px] h-2.5">
                                        <span className="w-[2px] h-[3px] bg-white rounded-[0.5px]" />
                                        <span className="w-[2px] h-[5px] bg-white rounded-[0.5px]" />
                                        <span className="w-[2px] h-[7px] bg-white rounded-[0.5px]" />
                                        <span className="w-[2px] h-[9px] bg-white rounded-[0.5px]" />
                                    </div>
                                    <svg className="w-3 h-3 text-white" viewBox="0 0 24 24" fill="currentColor">
                                        <path d="M12 18c1.1 0 2 .9 2 2s-.9 2-2 2-2-.9-2-2 .9-2 2-2zm-4.9-2.3l1.4 1.4C9.5 16.4 10.7 16 12 16s2.5.4 3.5 1.1l1.4-1.4C15.6 14.6 13.9 14 12 14s-3.6.6-4.9 1.7zm-2.8-2.8l1.4 1.4C7.3 13 9.5 12 12 12s4.7 1 6.3 2.3l1.4-1.4C17.7 11.1 15 10 12 10s-5.7 1.1-7.7 2.9z" />
                                    </svg>
                                    <div className="flex items-center">
                                        <div className="w-[16px] h-[9px] rounded-[2.5px] border border-white/75 p-[1px] flex items-center">
                                            <div className="w-full h-full bg-white rounded-[1px]" />
                                        </div>
                                    </div>
                                </div>
                            </div>

                            {/* Main App Body */}
                            <div className="flex-1 flex flex-col min-h-0 overflow-hidden bg-[#F6F7F9]">
                                {children}
                            </div>

                            {/* Bottom Mobile App Tab Bar + iOS Home Indicator */}
                            <div className="bg-white border-t border-neutral-200 pt-1.5 pb-2 px-4 shrink-0">
                                <div className="grid grid-cols-4 text-center text-[8px] font-bold">
                                    <div className={activeBottomTab === "home" ? "text-red-600" : "text-neutral-400"}>
                                        <LayoutDashboard className="w-3.5 h-3.5 mx-auto mb-0.5" />
                                        <span>Club</span>
                                    </div>
                                    <div className={activeBottomTab === "xi" ? "text-red-600" : "text-neutral-400"}>
                                        <Shirt className="w-3.5 h-3.5 mx-auto mb-0.5" />
                                        <span>Match XI</span>
                                    </div>
                                    <div className={activeBottomTab === "training" ? "text-red-600" : "text-neutral-400"}>
                                        <ClipboardCheck className="w-3.5 h-3.5 mx-auto mb-0.5" />
                                        <span>Training</span>
                                    </div>
                                    <div className="text-neutral-400">
                                        <CreditCard className="w-3.5 h-3.5 mx-auto mb-0.5" />
                                        <span>Subs</span>
                                    </div>
                                </div>
                                <div className="mt-2 flex justify-center">
                                    <div className="w-28 h-[4px] rounded-full bg-neutral-900/85" />
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            {/* External Caption Below Phone */}
            <div className="mt-5 text-center">
                <div className="text-sm font-bold text-white">{title}</div>
                <div className="text-xs text-neutral-400 mt-0.5">{subtitle}</div>
            </div>
        </div>
    );
}

/**
 * Exact SVG Jersey & Name Pill matching src/app/matchday-xi/page.tsx
 */
function PitchJerseyNode({
    x,
    y,
    number,
    name,
    kitColor = "#e11d48",
    textColor = "#ffffff",
    isCaptain = false,
    badge,
    compact = false,
}: {
    x: number;
    y: number;
    number: number | string;
    name: string;
    kitColor?: string;
    textColor?: string;
    isCaptain?: boolean;
    badge?: string;
    compact?: boolean;
}) {
    return (
        <div
            className="absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center select-none transition-all duration-500 ease-out"
            style={{ left: `${x}%`, top: `${y}%` }}
        >
            <div className="relative flex flex-col items-center">
                <svg
                    className={`${
                        compact ? "w-6 h-6" : "w-8 h-8 sm:w-9 sm:h-9"
                    } drop-shadow-[0_2px_4px_rgba(0,0,0,0.45)] mb-0.5 z-10`}
                    viewBox="0 0 100 100"
                    fill="none"
                    xmlns="http://www.w3.org/2000/svg"
                >
                    <path
                        d="M 30,20 L 70,20 L 85,35 L 75,45 L 68,38 L 68,85 L 32,85 L 32,38 L 25,45 L 15,35 Z"
                        fill={kitColor}
                        stroke="#000"
                        strokeWidth="3.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                    />
                    <path d="M 40,20 Q 50,28 60,20" stroke="#000" strokeWidth="3.5" fill="none" />
                    <text
                        x="50"
                        y="64"
                         fontFamily="Arial, sans-serif"
                        fontSize="28"
                        fontWeight="900"
                        fill={textColor}
                        textAnchor="middle"
                    >
                        {number}
                    </text>
                </svg>

                {isCaptain && (
                    <div
                        className={`absolute -top-0.5 -right-1.5 ${
                            compact ? "w-3.5 h-3.5 text-[7px]" : "w-4 h-4 text-[8px]"
                        } rounded-full bg-amber-400 text-neutral-950 font-black flex items-center justify-center border border-black z-20 shadow`}
                    >
                        C
                    </div>
                )}

                {badge && (
                    <div className="absolute -top-1 -left-2 px-1 py-0.2 rounded bg-red-600 text-white font-black text-[7px] border border-white/40 z-20 shadow">
                        {badge}
                    </div>
                )}

                <div
                    className={`bg-neutral-900/95 text-white ${
                        compact ? "text-[7px] px-1.5 py-0.5" : "text-[9px] sm:text-[10px] px-2 py-0.5"
                    } font-bold rounded shadow-md whitespace-nowrap border border-white/20 flex items-center gap-1 z-20 -mt-1`}
                >
                    <span>{name}</span>
                </div>
            </div>
        </div>
    );
}

/**
 * Standard Pitch Markings matching src/app/matchday-xi/page.tsx
 */
function RealisticPitchMarkings({ children }: { children: React.ReactNode }) {
    return (
        <div className="relative w-full h-full bg-[#2b7c3d] rounded-xl overflow-hidden border-[3px] border-white/90 shadow-inner select-none">
            <div
                className="absolute inset-0 opacity-15 pointer-events-none"
                style={{
                    backgroundImage:
                        "repeating-linear-gradient(0deg, transparent, transparent 10%, rgba(255,255,255,0.18) 10%, rgba(255,255,255,0.18) 20%)",
                }}
            />
            <div className="absolute inset-0 pointer-events-none">
                <div className="absolute top-1/2 left-0 right-0 h-[2px] bg-white/60 -translate-y-1/2" />
                <div className="absolute top-1/2 left-1/2 w-20 h-20 border-[2px] border-white/60 rounded-full -translate-x-1/2 -translate-y-1/2" />
                <div className="absolute top-1/2 left-1/2 w-1.5 h-1.5 bg-white/60 rounded-full -translate-x-1/2 -translate-y-1/2" />
                <div className="absolute top-0 left-1/2 w-36 h-14 border-b-[2px] border-x-[2px] border-white/60 -translate-x-1/2" />
                <div className="absolute top-0 left-1/2 w-16 h-6 border-b-[2px] border-x-[2px] border-white/60 -translate-x-1/2" />
                <div className="absolute bottom-0 left-1/2 w-36 h-14 border-t-[2px] border-x-[2px] border-white/60 -translate-x-1/2" />
                <div className="absolute bottom-0 left-1/2 w-16 h-6 border-t-[2px] border-x-[2px] border-white/60 -translate-x-1/2" />
            </div>
            {children}
        </div>
    );
}

/**
 * Interactive Sidebar matching src/components/layout/app-shell.tsx (#171717)
 */
function RealAppSidebar({
    activeNav,
    onSelectTab,
}: {
    activeNav: ShowcaseTabId;
    onSelectTab?: (tab: ShowcaseTabId) => void;
}) {
    // Exact flat sidebar order matching src/components/layout/sidebar.tsx
    const sidebarItems: { name: string; id?: ShowcaseTabId; icon: any }[] = [
        { name: "Dashboard", id: "dashboard", icon: LayoutDashboard },
        { name: "Squad", id: "squad", icon: Users },
        { name: "Matchday Planner", id: "matchday-xi", icon: Shirt },
        { name: "Training", id: "training", icon: Activity },
        { name: "Fixtures", icon: Calendar },
        { name: "League Table", icon: Trophy },
        { name: "Opposition Scout", id: "scout", icon: Sparkles },
        { name: "Opposition Reports", icon: Target },
        { name: "Recruitment", icon: UserPlus },
        { name: "Subs & Payments", icon: CreditCard },
        { name: "Budget", id: "budget", icon: Wallet },
        { name: "Administration", icon: Settings },
    ];

    return (
        <div className="hidden lg:flex w-52 shrink-0 bg-[#171717] text-white flex-col justify-between border-r border-neutral-800 select-none">
            <div>
                {/* Top Brand Header + Squad Switcher Pill (matches real Sidebar) */}
                <div className="px-4 pt-3.5 pb-3 border-b border-white/5 space-y-2">
                    <div className="flex items-center gap-2.5">
                        <div className="w-7 h-7 rounded-lg bg-red-600 flex items-center justify-center font-black text-white text-xs shadow-sm shrink-0">
                            NU
                        </div>
                        <div className="text-xs font-black tracking-tight text-white truncate">
                            Northbrook United
                        </div>
                    </div>
                    <div className="flex items-center justify-between rounded-lg bg-white/[0.06] border border-white/10 px-2.5 py-1 text-[10px] font-semibold text-neutral-200">
                        <span>First Team</span>
                        <ChevronDown className="w-3 h-3 text-neutral-400" />
                    </div>
                </div>

                {/* Exact Top-to-Bottom Navigation Order */}
                <div className="px-2.5 py-3 space-y-0.5">
                    {sidebarItems.map((item) => {
                        const Icon = item.icon;
                        const isActive = item.id === activeNav;
                        const isInteractive = Boolean(item.id && onSelectTab);
                        return (
                            <button
                                key={item.name}
                                type="button"
                                onClick={() =>
                                    item.id && onSelectTab ? onSelectTab(item.id) : undefined
                                }
                                className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-md text-[11px] font-medium transition-colors text-left ${
                                    isActive
                                        ? "bg-red-600 text-white shadow-sm shadow-red-900/30 font-semibold"
                                        : isInteractive
                                          ? "text-neutral-300 hover:bg-neutral-800/80 hover:text-white cursor-pointer"
                                          : "text-neutral-400 cursor-default"
                                }`}
                            >
                                <span className="flex items-center gap-2 truncate">
                                    <Icon
                                        className={`w-3.5 h-3.5 shrink-0 ${
                                            isActive ? "text-white" : "text-neutral-400"
                                        }`}
                                    />
                                    <span className="truncate">{item.name}</span>
                                </span>
                                {isInteractive && !isActive && (
                                    <span className="w-1.5 h-1.5 rounded-full bg-neutral-700" />
                                )}
                            </button>
                        );
                    })}
                </div>
            </div>
        </div>
    );
}

/**
 * SCREEN 1: STREAMLINED REAL DASHBOARD (~65% content focus: Club Header + Splits, 3-Card Briefing Row, Season Leaderboards)
 */
function FullDashboardPreview({
    onNavigate,
}: {
    onNavigate: (tab: ShowcaseTabId) => void;
}) {
    return (
        <div className="p-4 sm:p-5 space-y-3.5 bg-[#FCFCFD] text-neutral-900 select-none">
            {/* 1. Club Identity Header + Form + Home/Away Splits */}
            <div className="bg-white rounded-2xl border border-neutral-200/80 shadow-sm p-3.5 sm:p-4 flex flex-col xl:flex-row xl:items-center justify-between gap-3.5">
                <div className="flex items-center gap-3">
                    <div className="w-11 h-11 rounded-2xl bg-red-600 flex items-center justify-center font-black text-white text-sm shadow-sm shrink-0">
                        NU
                    </div>
                    <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-base sm:text-lg font-black text-neutral-900 tracking-tight">
                                Northbrook United
                            </h3>
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200/80">
                                <Trophy className="w-3 h-3 text-amber-500" /> #1st in League
                            </span>
                            <span className="text-[11px] font-semibold text-neutral-400">
                                Premier Division • 2025/26
                            </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                            <span className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider mr-0.5">
                                Form:
                            </span>
                            {["W", "W", "D", "W", "W"].map((res, idx) => (
                                <span
                                    key={idx}
                                    className={`w-4 h-4 rounded text-[9px] font-black flex items-center justify-center text-white shadow-xs ${
                                        res === "W" ? "bg-emerald-500" : "bg-amber-400"
                                    }`}
                                >
                                    {res}
                                </span>
                            ))}
                            <span className="ml-1 text-[10px] sm:text-[11px] font-bold text-neutral-500">
                                11W – 2D – 1L (35 Pts • 2.50 PPG)
                            </span>
                        </div>
                    </div>
                </div>

                {/* Home & Away Splits */}
                <div className="grid grid-cols-2 gap-2 sm:w-auto shrink-0">
                    <div className="bg-neutral-50 rounded-xl p-2 border border-neutral-200/80 flex items-center gap-2">
                        <div className="w-7 h-7 rounded-lg bg-emerald-50 border border-emerald-100 flex items-center justify-center text-emerald-600 shrink-0">
                            <Home className="w-3.5 h-3.5" />
                        </div>
                        <div>
                            <div className="text-[9px] font-bold uppercase tracking-wider text-neutral-400">
                                Home Split
                            </div>
                            <div className="text-xs font-black text-neutral-900">6W-1D-0L</div>
                            <div className="text-[10px] font-bold text-emerald-600">2.71 PPG</div>
                        </div>
                    </div>
                    <div className="bg-neutral-50 rounded-xl p-2 border border-neutral-200/80 flex items-center gap-2">
                        <div className="w-7 h-7 rounded-lg bg-blue-50 border border-blue-100 flex items-center justify-center text-blue-600 shrink-0">
                            <Plane className="w-3.5 h-3.5" />
                        </div>
                        <div>
                            <div className="text-[9px] font-bold uppercase tracking-wider text-neutral-400">
                                Away Split
                            </div>
                            <div className="text-xs font-black text-neutral-900">5W-1D-1L</div>
                            <div className="text-[10px] font-bold text-blue-600">2.29 PPG</div>
                        </div>
                    </div>
                </div>
            </div>

            {/* 2. Three-Column Briefing Row: Next Match | Next Training | Last Match Recap */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-3.5">
                {/* Card 1: Next Match */}
                <div className="bg-white rounded-2xl border border-neutral-200/80 shadow-sm p-3.5 flex flex-col justify-between">
                    <div>
                        <div className="flex items-center justify-between mb-2">
                            <span className="text-[10px] font-black uppercase tracking-wider text-neutral-400 flex items-center gap-1.5">
                                <Calendar className="w-3.5 h-3.5 text-red-600" /> Next Match
                            </span>
                            <div className="flex items-center gap-1">
                                <span className="px-1.5 py-0.5 text-[9px] font-black uppercase rounded-md bg-red-50 text-red-700 border border-red-200">
                                    3 DAYS
                                </span>
                                <span className="px-1.5 py-0.5 text-[9px] font-extrabold uppercase rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200">
                                    HOME
                                </span>
                            </div>
                        </div>
                        <div className="flex items-center gap-2">
                            <div className="text-sm sm:text-base font-black text-neutral-900">
                                vs Kingswood Rovers
                            </div>
                            <span className="px-1.5 py-0.5 text-[10px] font-black rounded bg-neutral-100 text-neutral-700 border border-neutral-200">
                                #2nd
                            </span>
                        </div>
                        <div className="text-[11px] text-neutral-500 mt-1 space-y-0.5 font-medium">
                            <div className="flex items-center gap-1.5">
                                <Clock className="w-3 h-3 text-neutral-400" /> Sat 14 Nov • 14:00 KO
                            </div>
                            <div className="flex items-center gap-1.5">
                                <MapPin className="w-3 h-3 text-neutral-400" /> Northbrook Community Ground
                            </div>
                        </div>
                    </div>

                    <div className="mt-3 pt-2.5 border-t border-neutral-100 flex items-center gap-2">
                        <span className="flex-1 py-1.5 px-2 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200/60 font-bold text-[10px] flex items-center justify-center gap-1">
                            <Copy className="w-3 h-3" /> WhatsApp
                        </span>
                        <button
                            type="button"
                            onClick={() => onNavigate("matchday-xi")}
                            className="flex-1 py-1.5 px-2 rounded-lg bg-red-600 hover:bg-red-700 text-white font-bold text-[10px] text-center transition-colors cursor-pointer"
                        >
                            Matchday Planner →
                        </button>
                    </div>
                </div>

                {/* Card 2: Next Training */}
                <div className="bg-white rounded-2xl border border-neutral-200/80 shadow-sm p-3.5 flex flex-col justify-between">
                    <div>
                        <div className="flex items-center justify-between mb-2">
                            <span className="text-[10px] font-black uppercase tracking-wider text-neutral-400 flex items-center gap-1.5">
                                <ClipboardCheck className="w-3.5 h-3.5 text-emerald-600" /> Next Training
                            </span>
                            <span className="px-2 py-0.5 text-[9px] font-extrabold rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200">
                                18 Attending
                            </span>
                        </div>
                        <div className="text-sm sm:text-base font-black text-neutral-900">
                            Thursday Night Session
                        </div>
                        <div className="text-[11px] text-neutral-500 mt-1 space-y-0.5 font-medium">
                            <div className="flex items-center gap-1.5">
                                <Clock className="w-3 h-3 text-neutral-400" /> Thu 12 Nov • 19:30 – 21:00
                            </div>
                            <div className="flex items-center gap-1.5">
                                <MapPin className="w-3 h-3 text-neutral-400" /> 3G Pitch 1 (Floodlit)
                            </div>
                        </div>
                    </div>

                    <div className="mt-3 pt-2.5 border-t border-neutral-100 flex items-center gap-2">
                        <span className="flex-1 py-1.5 px-2 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200/60 font-bold text-[10px] flex items-center justify-center gap-1">
                            <Copy className="w-3 h-3" /> WhatsApp
                        </span>
                        <button
                            type="button"
                            onClick={() => onNavigate("training")}
                            className="flex-1 py-1.5 px-2 rounded-lg bg-neutral-900 hover:bg-neutral-800 text-white font-bold text-[10px] text-center transition-colors cursor-pointer"
                        >
                            Attendance →
                        </button>
                    </div>
                </div>

                {/* Card 3: Last Match Recap */}
                <div className="bg-white rounded-2xl border border-neutral-200/80 shadow-sm p-3.5 flex flex-col justify-between">
                    <div>
                        <div className="flex items-center justify-between mb-2">
                            <span className="text-[10px] font-black uppercase tracking-wider text-neutral-400 flex items-center gap-1.5">
                                <Activity className="w-3.5 h-3.5 text-blue-600" /> Last Match Recap
                            </span>
                            <div className="flex items-center gap-1.5">
                                <span className="text-[10px] font-bold text-neutral-400">Sat 7 Nov</span>
                                <span className="px-1.5 py-0.5 text-[9px] font-black uppercase rounded-md bg-emerald-500 text-white">
                                    WIN
                                </span>
                            </div>
                        </div>

                        <div className="bg-neutral-50 rounded-xl p-2 border border-neutral-200/80 flex items-center justify-between">
                            <div>
                                <div className="text-xs font-black text-neutral-900">
                                    Northbrook United
                                </div>
                                <div className="text-xs font-semibold text-neutral-500">
                                    Millbrook Town
                                </div>
                            </div>
                            <div className="text-right">
                                <div className="text-xs font-black text-emerald-600">3</div>
                                <div className="text-xs font-bold text-neutral-400">1</div>
                            </div>
                        </div>

                        <div className="mt-2 flex items-center justify-between text-[10px] text-neutral-600 font-semibold px-1">
                            <span>⚽ M. Vance (2), C. Gallagher</span>
                            <span className="text-amber-700 font-bold">⭐ M. Vance</span>
                        </div>
                    </div>

                    <div className="mt-2.5 pt-2 border-t border-neutral-100 flex items-center justify-between text-[10px]">
                        <span className="text-neutral-400 font-semibold">Premier Division</span>
                        <button
                            type="button"
                            onClick={() => onNavigate("scout")}
                            className="font-bold text-red-600 hover:text-red-700 cursor-pointer"
                        >
                            Scout Next Opponent →
                        </button>
                    </div>
                </div>
            </div>

            {/* 3. Season Leaderboards 4-Card Strip */}
            <div>
                <div className="flex items-center justify-between mb-2">
                    <span className="text-[10px] font-black uppercase tracking-wider text-neutral-500">
                        Season Leaderboards (All Competitions)
                    </span>
                    <span className="text-[10px] font-bold text-neutral-400">
                        14 Matches Played
                    </span>
                </div>
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
                    <div className="bg-white rounded-xl border border-neutral-200/80 p-3 shadow-xs">
                        <div className="flex items-center justify-between">
                            <span className="text-[9px] font-bold uppercase tracking-wider text-neutral-400">
                                Top Goalscorer
                            </span>
                            <span className="text-[9px] font-black px-1.5 py-0.5 rounded bg-red-50 text-red-600">
                                FWD
                            </span>
                        </div>
                        <div className="text-xl font-black text-neutral-900 mt-0.5">14</div>
                        <div className="text-xs font-extrabold text-neutral-800">
                            Marcus Vance
                        </div>
                        <div className="text-[10px] font-semibold text-neutral-400">
                            0.88 GPG • 2 Pens
                        </div>
                    </div>

                    <div className="bg-white rounded-xl border border-neutral-200/80 p-3 shadow-xs">
                        <div className="flex items-center justify-between">
                            <span className="text-[9px] font-bold uppercase tracking-wider text-neutral-400">
                                Most Assists
                            </span>
                            <span className="text-[9px] font-black px-1.5 py-0.5 rounded bg-blue-50 text-blue-600">
                                MID
                            </span>
                        </div>
                        <div className="text-xl font-black text-neutral-900 mt-0.5">11</div>
                        <div className="text-xs font-extrabold text-neutral-800">
                            Declan Sterling
                        </div>
                        <div className="text-[10px] font-semibold text-neutral-400">
                            18 G/A (7G, 11A)
                        </div>
                    </div>

                    <div className="bg-white rounded-xl border border-neutral-200/80 p-3 shadow-xs">
                        <div className="flex items-center justify-between">
                            <span className="text-[9px] font-bold uppercase tracking-wider text-neutral-400">
                                Man of the Match
                            </span>
                            <span className="text-[9px] font-black px-1.5 py-0.5 rounded bg-amber-50 text-amber-700">
                                ⭐ MOTM
                            </span>
                        </div>
                        <div className="text-xl font-black text-neutral-900 mt-0.5">4</div>
                        <div className="text-xs font-extrabold text-neutral-800">
                            Callum Gallagher
                        </div>
                        <div className="text-[10px] font-semibold text-neutral-400">
                            14 Starts • CM
                        </div>
                    </div>

                    <div className="bg-white rounded-xl border border-neutral-200/80 p-3 shadow-xs">
                        <div className="flex items-center justify-between">
                            <span className="text-[9px] font-bold uppercase tracking-wider text-neutral-400">
                                Training Commitment
                            </span>
                            <span className="text-[9px] font-black px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700">
                                🔥 9 Streak
                            </span>
                        </div>
                        <div className="text-xl font-black text-emerald-600 mt-0.5">94%</div>
                        <div className="text-xs font-extrabold text-neutral-800">
                            Harrison Cole
                        </div>
                        <div className="text-[10px] font-semibold text-neutral-400">
                            17/18 Sessions
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}

/**
 * SCREEN 1B: PLAYER SQUAD — APPEARANCES, MINUTES, ASSISTS & DISCIPLINE
 */
function FullSquadPreview() {
    const [squadFilter, setSquadFilter] = useState<"all" | "caution" | "unavailable">("all");

    const squadRows = [
        {
            num: 9,
            name: "Marcus Vance",
            pos: "ST",
            status: "Available",
            apps: "14",
            subs: "0",
            mins: "1,215'",
            goals: 14,
            assists: 4,
            yc: 1,
        },
        {
            num: 10,
            name: "Declan Sterling",
            pos: "CAM",
            status: "Available",
            apps: "14",
            subs: "0",
            mins: "1,190'",
            goals: 7,
            assists: 11,
            yc: 2,
        },
        {
            num: 8,
            name: "Callum Gallagher",
            pos: "CM",
            status: "Available",
            apps: "13",
            subs: "1",
            mins: "1,145'",
            goals: 5,
            assists: 6,
            yc: 2,
        },
        {
            num: 4,
            name: "Tom Hughes",
            pos: "CDM",
            status: "Available",
            apps: "12",
            subs: "2",
            mins: "1,060'",
            goals: 1,
            assists: 3,
            yc: 4,
            cautionAlert: true,
        },
        {
            num: 5,
            name: "Dan Foster (C)",
            pos: "CB",
            status: "Available",
            apps: "14",
            subs: "0",
            mins: "1,260'",
            goals: 2,
            assists: 1,
            yc: 1,
        },
        {
            num: 14,
            name: "Harrison Cole",
            pos: "MID",
            status: "Available",
            apps: "6",
            subs: "8",
            mins: "685'",
            goals: 3,
            assists: 5,
            yc: 0,
        },
        {
            num: 19,
            name: "Kieran Walsh",
            pos: "LB",
            status: "Injured • Hamstring",
            apps: "9",
            subs: "1",
            mins: "780'",
            goals: 0,
            assists: 3,
            yc: 2,
        },
    ];

    const visibleRows = squadRows.filter((p) => {
        if (squadFilter === "caution") return Boolean(p.cautionAlert);
        if (squadFilter === "unavailable") return p.status !== "Available";
        return true;
    });

    return (
        <div className="p-4 sm:p-5 space-y-3.5 bg-[#FCFCFD] text-neutral-900 select-none">
            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base sm:text-lg font-black text-neutral-900">
                        Player Squad & Season Stats
                    </h3>
                    <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                        Synced from Matchday Planner • 14 Games
                    </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2.5 py-1 rounded-lg bg-white border border-neutral-200 text-neutral-700 text-[11px] font-bold flex items-center gap-1 shadow-2xs">
                        <FileSpreadsheet className="w-3 h-3 text-emerald-600" /> Export Squad Stats
                    </span>
                    <span className="px-2.5 py-1 rounded-lg bg-red-600 text-white text-[11px] font-bold flex items-center gap-1">
                        <Plus className="w-3 h-3" /> Add Player
                    </span>
                </div>
            </div>

            {/* Interactive Filter Strip */}
            <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
                    <button
                        type="button"
                        onClick={() => setSquadFilter("all")}
                        className={`px-2.5 py-1 rounded-full text-[10px] transition-colors cursor-pointer ${
                            squadFilter === "all"
                                ? "bg-neutral-900 text-white"
                                : "bg-white border border-neutral-200 text-neutral-600 hover:bg-neutral-100"
                        }`}
                    >
                        All Squad (26)
                    </button>
                    <button
                        type="button"
                        onClick={() => setSquadFilter("caution")}
                        className={`px-2.5 py-1 rounded-full text-[10px] border flex items-center gap-1 transition-colors cursor-pointer ${
                            squadFilter === "caution"
                                ? "bg-amber-500 text-white border-amber-600"
                                : "bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100"
                        }`}
                    >
                        <AlertTriangle className="w-3 h-3" />
                        1 Suspension Risk (4 YC)
                    </button>
                    <button
                        type="button"
                        onClick={() => setSquadFilter("unavailable")}
                        className={`px-2.5 py-1 rounded-full text-[10px] border transition-colors cursor-pointer ${
                            squadFilter === "unavailable"
                                ? "bg-rose-600 text-white border-rose-600"
                                : "bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100"
                        }`}
                    >
                        3 Unavailable / Injured
                    </button>
                </div>
                <span className="text-[10px] font-semibold text-neutral-400">
                    23 Fit for Saturday
                </span>
            </div>

            {/* Squad Appearances, Minutes, Goals, Assists & Cards Table */}
            <div className="bg-white rounded-2xl border border-neutral-200/80 shadow-sm overflow-hidden">
                <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                        <thead>
                            <tr className="border-b border-neutral-200 bg-neutral-50/70 text-[9px] font-black uppercase tracking-wider text-neutral-400">
                                <th className="py-2.5 px-3">Player</th>
                                <th className="py-2.5 px-2">Status</th>
                                <th className="py-2.5 px-2 text-center">Apps (Sub)</th>
                                <th className="py-2.5 px-2 text-center">Minutes</th>
                                <th className="py-2.5 px-2 text-center">Goals</th>
                                <th className="py-2.5 px-2 text-center">Assists</th>
                                <th className="py-2.5 px-3 text-right">Cards</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-neutral-100 text-xs">
                            {visibleRows.map((p) => (
                                <tr key={p.num} className="hover:bg-neutral-50/80">
                                    <td className="py-2.5 px-3">
                                        <div className="flex items-center gap-2">
                                            <span className="w-5 h-5 rounded bg-neutral-900 text-white font-black text-[9px] flex items-center justify-center shrink-0">
                                                {p.num}
                                            </span>
                                            <div>
                                                <div className="font-bold text-neutral-900 leading-tight">
                                                    {p.name}
                                                </div>
                                                <div className="text-[9px] font-extrabold text-neutral-400">
                                                    {p.pos}
                                                </div>
                                            </div>
                                        </div>
                                    </td>
                                    <td className="py-2.5 px-2">
                                        <span
                                            className={`inline-flex items-center px-2 py-0.5 rounded-full text-[9px] font-bold border ${
                                                p.status === "Available"
                                                    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                                    : "bg-rose-50 text-rose-700 border-rose-200"
                                            }`}
                                        >
                                            {p.status}
                                        </span>
                                    </td>
                                    <td className="py-2.5 px-2 text-center font-bold text-neutral-800 tabular-nums">
                                        {p.apps}{" "}
                                        <span className="text-neutral-400 font-semibold text-[10px]">
                                            ({p.subs})
                                        </span>
                                    </td>
                                    <td className="py-2.5 px-2 text-center">
                                        <span className="px-2 py-0.5 rounded bg-neutral-100 text-neutral-800 font-bold text-[11px] tabular-nums">
                                            {p.mins}
                                        </span>
                                    </td>
                                    <td className="py-2.5 px-2 text-center font-black text-emerald-700 tabular-nums">
                                        {p.goals}
                                    </td>
                                    <td className="py-2.5 px-2 text-center font-black text-sky-700 tabular-nums">
                                        {p.assists}
                                    </td>
                                    <td className="py-2.5 px-3 text-right">
                                        {p.yc > 0 ? (
                                            <span
                                                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-black border ${
                                                    p.cautionAlert
                                                        ? "bg-amber-100 text-amber-900 border-amber-400"
                                                        : "bg-yellow-50 text-yellow-800 border-yellow-300"
                                                }`}
                                            >
                                                <span className="w-2 h-2.5 rounded-[1px] bg-amber-400 border border-amber-600 inline-block" />
                                                <span>
                                                    {p.yc}
                                                    {p.cautionAlert ? " • 1 off ban" : ""}
                                                </span>
                                            </span>
                                        ) : (
                                            <span className="text-[10px] text-neutral-300 font-bold">
                                                0
                                            </span>
                                        )}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    );
}

/**
 * SCREEN 2: STREAMLINED MATCHDAY XI (~65% content height)
 */
function getContrastText(hex: string): string {
    const clean = hex.replace("#", "");
    if (clean.length !== 6) return "#ffffff";
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    const yiq = (r * 299 + g * 587 + b * 114) / 1000;
    return yiq >= 155 ? "#0f172a" : "#ffffff";
}

function FullMatchdayXiPreview() {
    const [kitChoice, setKitChoice] = useState<"home" | "away" | "third" | "custom">("home");
    const [customKitHex, setCustomKitHex] = useState("#f59e0b");
    const [tacticalShape, setTacticalShape] = useState<"base" | "inPossession">("base");

    const kitConfig =
        kitChoice === "home"
            ? { fill: "#e11d48", text: "#ffffff", label: "Home Kit" }
            : kitChoice === "away"
            ? { fill: "#f8fafc", text: "#0f172a", label: "Away Kit" }
            : kitChoice === "third"
            ? { fill: "#2563eb", text: "#ffffff", label: "3rd Kit" }
            : { fill: customKitHex, text: getContrastText(customKitHex), label: "Custom Kit" };

    const isInPoss = tacticalShape === "inPossession";

    return (
        <div className="p-4 sm:p-5 bg-[#FCFCFD] text-neutral-900 select-none">
            {/* Top Bar */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-3.5 mb-3.5 border-b border-neutral-200">
                <div>
                    <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base sm:text-lg font-black text-neutral-900">Matchday Planner</h3>
                        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-red-50 text-red-700 border border-red-200">
                            Sat 14 Nov vs Kingswood Rovers (H)
                        </span>
                    </div>
                </div>
                <div className="flex items-center gap-2">
                    <span className="px-2.5 py-1 rounded-lg bg-white border border-neutral-200 text-neutral-700 text-[11px] font-bold shadow-2xs">
                        Saved Lineup ✓
                    </span>
                    <span className="px-2.5 py-1 rounded-lg bg-red-600 text-white text-[11px] font-bold shadow-xs flex items-center gap-1.5">
                        <Share2 className="w-3 h-3" /> Export Pitch Graphic
                    </span>
                </div>
            </div>

            {/* 3-Column Matchday Planner Interface */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-start">
                {/* Left Column: Available Squad Pool */}
                <div className="lg:col-span-3 bg-white rounded-xl border border-neutral-200 shadow-xs p-3">
                    <div className="flex items-center justify-between mb-2">
                        <span className="text-xs font-bold text-neutral-900 flex items-center gap-1.5">
                            <Users className="w-3.5 h-3.5 text-neutral-500" /> Available Squad
                        </span>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                            23 Fit
                        </span>
                    </div>

                    <div className="flex flex-wrap gap-1 mb-2">
                        {["All", "GK", "DEF", "MID", "FWD"].map((f, i) => (
                            <span
                                key={f}
                                className={`px-2 py-0.5 rounded text-[9px] font-bold ${
                                    i === 0
                                        ? "bg-neutral-900 text-white"
                                        : "bg-neutral-100 text-neutral-600"
                                }`}
                            >
                                {f}
                            </span>
                        ))}
                    </div>

                    <div className="text-[9px] font-bold uppercase tracking-wider text-neutral-400 mb-1.5">
                        Remaining Pool (7)
                    </div>
                    <div className="space-y-1 max-h-[290px] overflow-y-auto pr-0.5">
                        {[
                            { name: "B. Holloway", pos: "GK", startedLast: false, att: "94%" },
                            { name: "C. Doyle", pos: "DEF", startedLast: true, att: "89%" },
                            { name: "L. Jennings", pos: "MID", startedLast: false, att: "94%" },
                            { name: "M. Richards", pos: "DEF", startedLast: false, att: "89%" },
                            { name: "J. Abbott", pos: "MID", startedLast: false, att: "83%" },
                            { name: "F. Spencer", pos: "FWD", startedLast: false, att: "83%" },
                            { name: "R. Patel", pos: "DEF", startedLast: false, att: "78%" },
                        ].map((p) => (
                            <div
                                key={p.name}
                                className="flex items-center justify-between px-2 py-1.5 rounded-lg border border-neutral-200/80 bg-white hover:border-neutral-300 text-xs"
                            >
                                <div className="min-w-0">
                                    <div className="font-bold text-neutral-900 text-[11px] truncate">
                                        {p.name}
                                    </div>
                                    <div className="flex items-center gap-1 mt-0.5">
                                        <span className="text-[8px] font-black px-1 py-0.2 rounded bg-neutral-100 text-neutral-600">
                                            {p.pos}
                                        </span>
                                        <span className="text-[8px] font-semibold text-neutral-400">
                                            Train: {p.att}
                                        </span>
                                        {p.startedLast && (
                                            <span className="text-[8px] font-black px-1 py-0.2 rounded bg-emerald-50 text-emerald-700">
                                                Started Last
                                            </span>
                                        )}
                                    </div>
                                </div>
                                <Plus className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
                            </div>
                        ))}
                    </div>
                </div>

                {/* Center Column: Interactive Kit & Tactical Controls + Green Pitch */}
                <div className="lg:col-span-6 space-y-2">
                    <div className="bg-white p-2 rounded-xl border border-neutral-200 shadow-xs space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                            {/* Tactical Shape Toggle */}
                            <div className="flex items-center bg-neutral-100 p-0.5 rounded-lg border border-neutral-200/60 text-[10px] font-bold">
                                <button
                                    type="button"
                                    onClick={() => setTacticalShape("base")}
                                    className={`px-2 py-1 rounded-md transition-all cursor-pointer ${
                                        !isInPoss
                                            ? "bg-white text-neutral-900 shadow-2xs"
                                            : "text-neutral-500 hover:text-neutral-800"
                                    }`}
                                >
                                    Base XI (4-3-3)
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setTacticalShape("inPossession")}
                                    className={`px-2 py-1 rounded-md transition-all cursor-pointer ${
                                        isInPoss
                                            ? "bg-emerald-600 text-white shadow-2xs"
                                            : "text-neutral-500 hover:text-neutral-800"
                                    }`}
                                >
                                    In-Possession (3-2-5)
                                </button>
                            </div>

                            <span className="px-2 py-0.5 rounded-lg bg-neutral-100 border border-neutral-200 text-[10px] font-bold text-neutral-800">
                                {isInPoss ? "RB Jumps → 3-2-5" : "4-3-3"}
                            </span>
                        </div>

                        {/* Interactive Home / Away / 3rd + Any Club Colour Switcher */}
                        <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1 border-t border-neutral-100">
                            <div className="flex flex-wrap items-center gap-1">
                                <span className="text-[9px] font-extrabold uppercase tracking-wider text-neutral-500 mr-0.5">
                                    Match Kit:
                                </span>
                                {[
                                    { id: "home" as const, label: "Home", dot: "#e11d48", border: "border-rose-700" },
                                    { id: "away" as const, label: "Away", dot: "#f8fafc", border: "border-neutral-400" },
                                    { id: "third" as const, label: "3rd", dot: "#2563eb", border: "border-blue-700" },
                                ].map((k) => {
                                    const active = kitChoice === k.id;
                                    return (
                                        <button
                                            key={k.id}
                                            type="button"
                                            onClick={() => setKitChoice(k.id)}
                                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold border transition-all cursor-pointer ${
                                                active
                                                    ? "bg-neutral-900 text-white border-neutral-900 shadow-2xs"
                                                    : "bg-neutral-50 text-neutral-700 border-neutral-200 hover:bg-neutral-100"
                                            }`}
                                        >
                                            <span
                                                className={`w-2.5 h-2.5 rounded-full border ${k.border}`}
                                                style={{ backgroundColor: k.dot }}
                                            />
                                            <span>{k.label}</span>
                                        </button>
                                    );
                                })}

                                {/* Custom Any-Colour Picker so visitors see any hex is supported */}
                                <label
                                    title="Pick any custom club kit colour"
                                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold border transition-all cursor-pointer ${
                                        kitChoice === "custom"
                                            ? "bg-neutral-900 text-white border-neutral-900 shadow-2xs"
                                            : "bg-neutral-50 text-neutral-700 border-neutral-200 hover:bg-neutral-100"
                                    }`}
                                >
                                    <span
                                        className="w-2.5 h-2.5 rounded-full border border-black/20"
                                        style={{
                                            background:
                                                kitChoice === "custom"
                                                    ? customKitHex
                                                    : "conic-gradient(#ef4444, #eab308, #22c55e, #3b82f6, #a855f7, #ef4444)",
                                        }}
                                    />
                                    <span>Custom Colour</span>
                                    <input
                                        type="color"
                                        value={customKitHex}
                                        onChange={(e) => {
                                            setCustomKitHex(e.target.value);
                                            setKitChoice("custom");
                                        }}
                                        className="sr-only"
                                    />
                                </label>
                            </div>
                            <span className="text-[9px] font-semibold text-neutral-400 hidden sm:inline">
                                Any club colours supported
                            </span>
                        </div>
                    </div>

                    <div className="h-[340px] w-full">
                        <RealisticPitchMarkings>
                            {/* Attacking Half 5-Corridor & Rest-Defence Overlay when In-Possession (3-2-5) is active */}
                            {isInPoss && (
                                <div className="absolute inset-0 pointer-events-none z-0 animate-in fade-in duration-300">
                                    {/* Attacking Half Lanes (Top 50% towards opponent goal) */}
                                    <div className="absolute top-0 left-0 right-0 h-1/2">
                                        <div className="absolute top-0 bottom-0 left-[20%] border-l border-dashed border-amber-200/65" />
                                        <div className="absolute top-0 bottom-0 left-[40%] border-l border-dashed border-amber-200/65" />
                                        <div className="absolute top-0 bottom-0 left-[60%] border-l border-dashed border-amber-200/65" />
                                        <div className="absolute top-0 bottom-0 left-[80%] border-l border-dashed border-amber-200/65" />
                                        {[
                                            { lbl: "WIDE L", left: "10%" },
                                            { lbl: "HALF-SPACE L", left: "30%" },
                                            { lbl: "CENTRAL", left: "50%" },
                                            { lbl: "HALF-SPACE R", left: "70%" },
                                            { lbl: "WIDE R", left: "90%" },
                                        ].map((c) => (
                                            <span
                                                key={c.lbl}
                                                style={{ left: c.left }}
                                                className="absolute top-1.5 -translate-x-1/2 px-1 py-0.2 rounded bg-black/55 text-[7px] font-black tracking-wider text-amber-200 whitespace-nowrap"
                                            >
                                                {c.lbl}
                                            </span>
                                        ))}
                                    </div>

                                    {/* 3-2 Rest-Defence Structural Shield */}
                                    <div
                                        className="absolute rounded-xl border border-dashed border-emerald-300/80 bg-emerald-950/25 flex items-end justify-center pb-0.5"
                                        style={{ left: "16%", right: "16%", top: "48%", bottom: "18%" }}
                                    >
                                        <span className="px-1.5 py-0.2 rounded bg-emerald-950/85 text-[7px] font-black uppercase tracking-wider text-emerald-300 border border-emerald-400/30">
                                            🛡️ 3-2 Rest Defence Unit
                                        </span>
                                    </div>
                                </div>
                            )}

                            <PitchJerseyNode
                                x={50}
                                y={89}
                                number={1}
                                name="J. Mercer"
                                kitColor="#10b981"
                            />
                            <PitchJerseyNode
                                x={isInPoss ? 26 : 16}
                                y={isInPoss ? 69 : 71}
                                number={3}
                                name="A. Clarke"
                                kitColor={kitConfig.fill}
                                textColor={kitConfig.text}
                            />
                            <PitchJerseyNode
                                x={isInPoss ? 50 : 38}
                                y={isInPoss ? 71 : 74}
                                number={5}
                                name="D. Foster"
                                kitColor={kitConfig.fill}
                                textColor={kitConfig.text}
                                isCaptain
                            />
                            <PitchJerseyNode
                                x={isInPoss ? 74 : 62}
                                y={isInPoss ? 69 : 74}
                                number={6}
                                name="R. Bennett"
                                kitColor={kitConfig.fill}
                                textColor={kitConfig.text}
                            />
                            <PitchJerseyNode
                                x={isInPoss ? 90 : 84}
                                y={isInPoss ? 22 : 71}
                                number={2}
                                name="L. Reid"
                                kitColor={kitConfig.fill}
                                textColor={kitConfig.text}
                                badge={isInPoss ? "JUMP" : undefined}
                            />
                            <PitchJerseyNode
                                x={isInPoss ? 61 : 50}
                                y={isInPoss ? 55 : 54}
                                number={4}
                                name="T. Hughes"
                                kitColor={kitConfig.fill}
                                textColor={kitConfig.text}
                            />
                            <PitchJerseyNode
                                x={isInPoss ? 39 : 29}
                                y={isInPoss ? 55 : 43}
                                number={8}
                                name="C. Gallagher"
                                kitColor={kitConfig.fill}
                                textColor={kitConfig.text}
                            />
                            <PitchJerseyNode
                                x={isInPoss ? 30 : 71}
                                y={isInPoss ? 26 : 43}
                                number={10}
                                name="D. Sterling"
                                kitColor={kitConfig.fill}
                                textColor={kitConfig.text}
                            />
                            <PitchJerseyNode
                                x={isInPoss ? 10 : 20}
                                y={isInPoss ? 22 : 20}
                                number={11}
                                name="E. Brooks"
                                kitColor={kitConfig.fill}
                                textColor={kitConfig.text}
                            />
                            <PitchJerseyNode
                                x={50}
                                y={15}
                                number={9}
                                name="M. Vance"
                                kitColor={kitConfig.fill}
                                textColor={kitConfig.text}
                            />
                            <PitchJerseyNode
                                x={isInPoss ? 70 : 80}
                                y={isInPoss ? 25 : 20}
                                number={7}
                                name="O. Grant"
                                kitColor={kitConfig.fill}
                                textColor={kitConfig.text}
                            />
                        </RealisticPitchMarkings>
                    </div>
                </div>

                {/* Right Column: Substitutes Bench & Synchronized Roles & Set Pieces */}
                <div className="lg:col-span-3 space-y-2.5">
                    <div className="bg-white rounded-xl border border-neutral-200 shadow-xs p-3">
                        <div className="flex items-center justify-between mb-1.5">
                            <span className="text-xs font-bold text-neutral-900">
                                Substitutes Bench
                            </span>
                            <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.2 rounded">
                                5 / 5
                            </span>
                        </div>
                        <div className="space-y-1">
                            {[
                                { num: 12, name: "S. Henderson", pos: "DEF" },
                                { num: 14, name: "H. Cole", pos: "MID" },
                                { num: 15, name: "N. Palmer", pos: "FWD" },
                                { num: 16, name: "K. Murray", pos: "DEF" },
                                { num: 17, name: "Z. Bello", pos: "FWD" },
                            ].map((sub) => (
                                <div
                                    key={sub.num}
                                    className="flex items-center justify-between px-2 py-1 rounded-lg bg-neutral-50 border border-neutral-200/80 text-[11px]"
                                >
                                    <div className="flex items-center gap-1.5">
                                        <span className="w-4 h-4 rounded bg-neutral-900 text-white font-black text-[9px] flex items-center justify-center">
                                            {sub.num}
                                        </span>
                                        <span className="font-bold text-neutral-800">
                                            {sub.name}
                                        </span>
                                    </div>
                                    <span className="text-[9px] font-black text-neutral-400">
                                        {sub.pos}
                                    </span>
                                </div>
                            ))}
                        </div>
                    </div>

                    <div className="bg-white rounded-xl border border-neutral-200 shadow-xs p-3">
                        <div className="text-xs font-bold text-neutral-900 mb-1.5">
                            Roles & Set Pieces
                        </div>
                        <div className="space-y-1.5 text-[10px]">
                            {[
                                { role: "Captain (C)", player: "5. D. Foster" },
                                { role: "Penalties", player: "9. M. Vance" },
                                { role: "Free Kicks", player: "10. D. Sterling" },
                                { role: "Corners", player: "7. O. Grant" },
                            ].map((r) => (
                                <div key={r.role} className="flex items-center justify-between">
                                    <span className="text-neutral-500 font-medium">{r.role}</span>
                                    <span className="font-bold text-neutral-900 bg-neutral-100 px-1.5 py-0.5 rounded border border-neutral-200">
                                        {r.player}
                                    </span>
                                </div>
                            ))}
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}

/**
 * SCREEN 3: FULL-SCALE REAL TRAINING & ATTENDANCE (matching src/app/training/page.tsx + WeeklyFootballCalendar)
 */
function FullTrainingPreview() {
    const trainingDays = [
        { day: "MON", date: "9", type: "rest" },
        {
            day: "TUE",
            date: "10",
            type: "training",
            time: "19:30",
            title: "High Press & Transitions",
            pitch: "3G Pitch 1",
            attending: 19,
        },
        { day: "WED", date: "11", type: "rest" },
        {
            day: "THU",
            date: "12",
            type: "training",
            time: "19:30",
            title: "Set Pieces & Defensive Shape",
            pitch: "3G Pitch 1",
            attending: 18,
            isNext: true,
        },
        { day: "FRI", date: "13", type: "rest" },
        {
            day: "SAT",
            date: "14",
            type: "match",
            time: "14:00",
            title: "vs Kingswood Rovers (H)",
            pitch: "Premier Division",
        },
        { day: "SUN", date: "15", type: "rest" },
    ];

    const attendanceRows = [
        {
            rank: 1,
            name: "Harrison Cole",
            streak: 9,
            pos: "MID",
            attended: "17 / 18",
            late: 0,
            last5: ["✓", "✓", "✓", "✓", "✓"],
            pct: 94,
        },
        {
            rank: 2,
            name: "Dan Foster",
            streak: 6,
            pos: "DEF",
            attended: "17 / 18",
            late: 1,
            last5: ["✓", "✓", "L", "✓", "✓"],
            pct: 94,
        },
        {
            rank: 3,
            name: "Jordan Mercer",
            streak: 5,
            pos: "GK",
            attended: "16 / 18",
            late: 0,
            last5: ["✓", "✓", "✓", "✓", "✓"],
            pct: 89,
        },
        {
            rank: 4,
            name: "Marcus Vance",
            streak: 4,
            pos: "FWD",
            attended: "16 / 18",
            late: 1,
            last5: ["×", "✓", "✓", "L", "✓"],
            pct: 89,
        },
    ];

    return (
        <div className="p-4 sm:p-5 space-y-3.5 bg-[#FCFCFD] text-neutral-900 select-none">
            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div>
                    <h3 className="text-base sm:text-lg font-black text-neutral-900">
                        Training Schedule & Attendance
                    </h3>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <div className="flex items-center bg-neutral-200/70 p-0.5 rounded-lg text-[10px] font-bold">
                        <span className="px-2 py-1 text-neutral-600">Schedule</span>
                        <span className="px-2 py-1 rounded-md bg-white text-neutral-900 shadow-2xs">
                            Schedule + Attendance
                        </span>
                    </div>
                    <span className="px-2.5 py-1 rounded-lg bg-red-600 text-white text-[11px] font-bold flex items-center gap-1">
                        <Plus className="w-3 h-3" /> Add Session
                    </span>
                </div>
            </div>

            {/* 7-Day Weekly Football Calendar Strip */}
            <div className="bg-white rounded-2xl border border-neutral-200/80 shadow-xs p-3">
                <div className="flex items-center justify-between mb-2">
                    <span className="text-[11px] font-black text-neutral-900 uppercase tracking-wider">
                        Training Week • 9 Nov – 15 Nov
                    </span>
                    <span className="text-[10px] font-semibold text-neutral-400">
                        2 Sessions • 1 Matchday
                    </span>
                </div>
                <div className="grid grid-cols-3 sm:grid-cols-7 gap-2">
                    {trainingDays.map((d) => (
                        <div
                            key={d.day}
                            className={`rounded-xl p-2 border text-left transition-all ${
                                d.type === "rest" ? "hidden sm:block " : ""
                            }${
                                d.type === "training"
                                    ? d.isNext
                                        ? "bg-emerald-50/70 border-emerald-300 ring-1 ring-emerald-200"
                                        : "bg-white border-neutral-200"
                                    : d.type === "match"
                                    ? "bg-red-50/70 border-red-200"
                                    : "bg-neutral-50/70 border-neutral-200/60 opacity-65"
                            }`}
                        >
                            <div className="flex items-center justify-between text-[10px] font-black">
                                <span className="text-neutral-500">{d.day}</span>
                                <span className="text-neutral-900">{d.date}</span>
                            </div>
                            {d.type === "training" && (
                                <div className="mt-1.5">
                                    <span className="inline-block px-1.5 py-0.2 rounded text-[8px] font-black uppercase bg-emerald-600 text-white">
                                        {d.time}
                                    </span>
                                    <div className="text-[10px] font-bold text-neutral-900 mt-1 leading-tight line-clamp-1">
                                        {d.title}
                                    </div>
                                    <div className="text-[9px] font-semibold text-emerald-700 mt-0.5">
                                        {d.attending} Going
                                    </div>
                                </div>
                            )}
                            {d.type === "match" && (
                                <div className="mt-1.5">
                                    <span className="inline-block px-1.5 py-0.2 rounded text-[8px] font-black uppercase bg-red-600 text-white">
                                        {d.time}
                                    </span>
                                    <div className="text-[10px] font-black text-neutral-900 mt-1 leading-tight line-clamp-1">
                                        {d.title}
                                    </div>
                                    <div className="text-[9px] font-semibold text-red-700 mt-0.5">
                                        {d.pitch}
                                    </div>
                                </div>
                            )}
                            {d.type === "rest" && (
                                <div className="mt-3 text-[9px] font-semibold text-neutral-400">
                                    Rest
                                </div>
                            )}
                        </div>
                    ))}
                </div>
            </div>

            {/* Training Attendance Table Card */}
            <div className="bg-white rounded-2xl border border-neutral-200/80 shadow-sm p-3.5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-2.5">
                    <div>
                        <div className="text-xs sm:text-sm font-black text-neutral-900">
                            Training Attendance Leaderboard
                        </div>
                        <div className="text-[10px] text-neutral-500">
                            18 Sessions Recorded • 86% Squad Average Commitment
                        </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                        <span className="px-2 py-1 rounded-md bg-neutral-100 text-neutral-700 text-[10px] font-bold flex items-center gap-1">
                            <Share2 className="w-3 h-3" /> Share Graphic
                        </span>
                        <span className="px-2 py-1 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold flex items-center gap-1">
                            <FileSpreadsheet className="w-3 h-3" /> Export Excel
                        </span>
                    </div>
                </div>

                <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                        <thead>
                            <tr className="border-b border-neutral-200 text-[9px] font-bold uppercase text-neutral-400">
                                <th className="py-1.5 px-2">Player</th>
                                <th className="py-1.5 px-2">Pos</th>
                                <th className="py-1.5 px-2 text-center">Attended</th>
                                <th className="py-1.5 px-2 text-center hidden sm:table-cell">Last 5</th>
                                <th className="py-1.5 px-2 text-right">Attendance %</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-neutral-100 text-xs">
                            {attendanceRows.map((row) => (
                                <tr key={row.name} className="hover:bg-neutral-50/80">
                                    <td className="py-2 px-2">
                                        <div className="flex items-center gap-1.5">
                                            <span className="w-4 h-4 rounded-full bg-neutral-100 text-neutral-600 font-bold text-[9px] flex items-center justify-center shrink-0">
                                                {row.rank}
                                            </span>
                                            <span className="font-bold text-neutral-900 truncate">
                                                {row.name}
                                            </span>
                                            {row.streak >= 4 && (
                                                <span className="hidden sm:inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded-full text-[8px] font-black bg-orange-50 text-orange-700 border border-orange-200">
                                                    <Flame className="w-2.5 h-2.5 text-orange-500" />
                                                    {row.streak}
                                                </span>
                                            )}
                                        </div>
                                    </td>
                                    <td className="py-2 px-2">
                                        <span className="px-1.5 py-0.5 rounded bg-neutral-100 text-neutral-700 font-black text-[9px]">
                                            {row.pos}
                                        </span>
                                    </td>
                                    <td className="py-2 px-2 text-center font-bold text-neutral-800 text-[11px]">
                                        {row.attended}
                                    </td>
                                    <td className="py-2 px-2 hidden sm:table-cell">
                                        <div className="flex items-center justify-center gap-1">
                                            {row.last5.map((s, i) => (
                                                <span
                                                    key={i}
                                                    className={`w-4 h-4 rounded text-[9px] font-black flex items-center justify-center ${
                                                        s === "✓"
                                                            ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                                            : s === "L"
                                                            ? "bg-amber-50 text-amber-700 border border-amber-200"
                                                            : "bg-red-50 text-red-600 border border-red-200"
                                                    }`}
                                                >
                                                    {s}
                                                </span>
                                            ))}
                                        </div>
                                    </td>
                                    <td className="py-2 px-2 text-right">
                                        <div className="flex items-center justify-end gap-2">
                                            <div className="w-16 h-1.5 bg-neutral-100 rounded-full overflow-hidden hidden sm:block">
                                                <div
                                                    className="h-full bg-emerald-500 rounded-full"
                                                    style={{ width: `${row.pct}%` }}
                                                />
                                            </div>
                                            <span className="font-black text-neutral-900 text-[11px]">
                                                {row.pct}%
                                            </span>
                                        </div>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    );
}

/**
 * SCREEN 5: AUTOMATED OPPOSITION SCOUT (LEAGUE LINK -> INSTANT SCOUTING CARD)
 */
function FullOppositionScoutPreview() {
    const [selectedIdx, setSelectedIdx] = useState(0);

    const rivals = [
        {
            pos: 2,
            name: "Kingswood Rovers",
            pts: 33,
            played: 15,
            ppg: "2.20",
            ppgRank: "#2 PPG",
            rating: 86,
            record: "10W • 3D • 2L",
            zone: "Play-Off Zone (2nd of 16)",
            form: ["W", "W", "D", "W", "L"],
            homePpg: "2.57",
            awayPpg: "1.71",
            gpg: "2.40",
            concededPg: "1.13",
            strengths: [
                "Scored in 14 of 15 league matches (2.40 goals/game)",
                "Unbeaten at home in 7 league games (2.57 Home PPG)",
            ],
            dropsPoints: [
                "Dropped points in 4 of 7 away fixtures (1.71 Away PPG vs 2.57 Home)",
                "Conceded 2+ goals in 3 of their last 5 away trips",
            ],
            scorers: [
                { name: "Callum Bradshaw", goals: 11, apps: 14 },
                { name: "Luke Pennant", goals: 7, apps: 15 },
            ],
            spine: ["G. Turner (15/15)", "M. Dawson (15/15)", "L. Pennant (15/15)"],
        },
        {
            pos: 3,
            name: "Broadfields Athletic",
            pts: 30,
            played: 14,
            ppg: "2.14",
            ppgRank: "#3 PPG",
            rating: 83,
            record: "9W • 3D • 2L",
            zone: "Play-Off Zone (3rd of 16)",
            form: ["W", "D", "W", "W", "W"],
            homePpg: "2.14",
            awayPpg: "2.14",
            gpg: "2.07",
            concededPg: "0.93",
            strengths: [
                "6-match unbeaten league run (5W 1D)",
                "Meanest defence in division (0.93 conceded/game • 7 clean sheets)",
            ],
            dropsPoints: [
                "3 draws against bottom-half blocks when held 0–0 at half-time",
            ],
            scorers: [
                { name: "Tariq Mensah", goals: 9, apps: 13 },
                { name: "Samir Patel", goals: 6, apps: 14 },
            ],
            spine: ["D. Holloway (14/14)", "K. Okafor (14/14)", "S. Patel (14/14)"],
        },
        {
            pos: 6,
            name: "Harrow Rangers",
            pts: 22,
            played: 15,
            ppg: "1.47",
            ppgRank: "#6 PPG",
            rating: 69,
            record: "6W • 4D • 5L",
            zone: "6th of 16",
            form: ["L", "W", "D", "L", "W"],
            homePpg: "1.88",
            awayPpg: "1.00",
            gpg: "1.60",
            concededPg: "1.67",
            strengths: [
                "Dangerous set-piece threat — scored 2+ goals in 6 home games",
            ],
            dropsPoints: [
                "Only 1.00 PPG away from home (2W 1D 4L)",
                "Just 1 clean sheet in 15 league matches (25 conceded)",
            ],
            scorers: [
                { name: "Jordan Blake", goals: 8, apps: 15 },
                { name: "Ethan Doyle", goals: 5, apps: 12 },
            ],
            spine: ["R. Keane (15/15)", "J. Blake (15/15)", "A. Costa (14/15)"],
        },
    ];

    const active = rivals[selectedIdx] || rivals[0];

    return (
        <div className="p-4 sm:p-5 space-y-3.5 bg-[#FCFCFD] text-neutral-900 select-none">
            {/* Saved Division Header */}
            <div className="bg-white rounded-2xl border border-neutral-200/90 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 shadow-2xs">
                <div>
                    <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-red-50 border border-red-200 text-red-700 text-[9px] font-black uppercase">
                        <Sparkles className="w-2.5 h-2.5" /> Saved League • FA Full-Time / Mitoo / Pitching In
                    </div>
                    <h3 className="text-sm sm:text-base font-black text-neutral-900 mt-1">
                        Premier Division — Tap Any Club to Scout
                    </h3>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                    {rivals.map((r, idx) => (
                        <button
                            key={r.name}
                            type="button"
                            onClick={() => setSelectedIdx(idx)}
                            className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold border transition-all cursor-pointer ${
                                selectedIdx === idx
                                    ? "bg-red-600 text-white border-red-600 shadow-xs"
                                    : "bg-neutral-50 text-neutral-700 border-neutral-200 hover:bg-neutral-100"
                            }`}
                        >
                            #{r.pos} {r.name}
                        </button>
                    ))}
                </div>
            </div>

            {/* Instant Scouting Card */}
            <div className="bg-white rounded-2xl border border-neutral-200/90 p-4 shadow-sm space-y-3.5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-neutral-100">
                    <div>
                        <div className="flex flex-wrap items-center gap-2">
                            <span className="text-base sm:text-lg font-black text-neutral-900">
                                {active.name}
                            </span>
                            <span className="px-2 py-0.5 rounded-full bg-neutral-100 border border-neutral-200 text-[10px] font-bold text-neutral-700">
                                {active.zone}
                            </span>
                            <span className="px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-[10px] font-black text-amber-800">
                                {active.ppg} PPG ({active.ppgRank})
                            </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 mt-1.5 text-[11px] font-semibold text-neutral-500">
                            <span>{active.played}P • {active.record} • <strong className="text-neutral-900">{active.pts} pts</strong></span>
                            <span>•</span>
                            <span className="inline-flex items-center gap-1">
                                Last 5:
                                {active.form.map((f, i) => (
                                    <span
                                        key={i}
                                        className={`w-4 h-4 rounded text-[9px] font-black text-white inline-flex items-center justify-center ${
                                            f === "W"
                                                ? "bg-emerald-500"
                                                : f === "D"
                                                  ? "bg-amber-400"
                                                  : "bg-rose-500"
                                        }`}
                                    >
                                        {f}
                                    </span>
                                ))}
                            </span>
                        </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                        <div className="px-3 py-1.5 rounded-xl bg-neutral-900 text-white text-center">
                            <div className="text-[8px] font-bold uppercase tracking-wider text-neutral-400">
                                Season Rating
                            </div>
                            <div className="text-base font-black text-emerald-400">{active.rating}</div>
                        </div>
                        <div className="px-2.5 py-1.5 rounded-xl bg-neutral-50 border border-neutral-200 text-[10px]">
                            <div className="font-bold text-neutral-800">Home: {active.homePpg} PPG</div>
                            <div className="font-bold text-neutral-500">Away: {active.awayPpg} PPG</div>
                        </div>
                    </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div className="rounded-xl bg-emerald-50/70 border border-emerald-200/80 p-3 space-y-1.5">
                        <div className="text-[10px] font-black uppercase tracking-wider text-emerald-800">
                            Verified Strengths
                        </div>
                        {active.strengths.map((s) => (
                            <div key={s} className="text-[11px] text-neutral-800 font-medium leading-snug">
                                • {s}
                            </div>
                        ))}
                    </div>

                    <div className="rounded-xl bg-rose-50/70 border border-rose-200/80 p-3 space-y-1.5">
                        <div className="text-[10px] font-black uppercase tracking-wider text-rose-800">
                            Where They Drop Points
                        </div>
                        {active.dropsPoints.map((w) => (
                            <div key={w} className="text-[11px] text-neutral-800 font-medium leading-snug">
                                • {w}
                            </div>
                        ))}
                    </div>

                    <div className="rounded-xl bg-neutral-50 border border-neutral-200/90 p-3 space-y-2">
                        <div>
                            <div className="text-[10px] font-black uppercase tracking-wider text-neutral-500 mb-1">
                                Top Goalscorers
                            </div>
                            {active.scorers.map((sc) => (
                                <div key={sc.name} className="flex items-center justify-between text-[11px] font-bold">
                                    <span className="text-neutral-900">{sc.name}</span>
                                    <span className="text-red-600">{sc.goals}G ({sc.apps} apps)</span>
                                </div>
                            ))}
                        </div>
                        <div className="pt-1.5 border-t border-neutral-200">
                            <div className="text-[9px] font-black uppercase tracking-wider text-neutral-400 mb-1">
                                Ever-Present Spine
                            </div>
                            <div className="flex flex-wrap gap-1">
                                {active.spine.map((sp) => (
                                    <span key={sp} className="px-1.5 py-0.5 rounded bg-white border border-neutral-200 text-[9px] font-bold text-neutral-700">
                                        {sp}
                                    </span>
                                ))}
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}

/**
 * SCREEN 6: PLAYING & STAFF BUDGET + MATCHDAY BONUSES
 */
function FullPlayingBudgetPreview() {
    const roster = [
        {
            name: "Marcus Vance",
            role: "ST",
            kind: "player",
            base: "£60.00 / week",
            bonuses: ["+£15 Goal", "+£10 Win"],
            paid: "£585.00 paid",
            detail: "8 payments • incl. £105 bonus",
        },
        {
            name: "Jordan Mercer",
            role: "GK",
            kind: "player",
            base: "£50.00 / week",
            bonuses: ["+£15 Clean Sheet", "+£10 Win"],
            paid: "£475.00 paid",
            detail: "8 payments • incl. £75 bonus",
        },
        {
            name: "Dan Foster",
            role: "CB (C)",
            kind: "player",
            base: "£55.00 / week",
            bonuses: ["+£15 Clean Sheet"],
            paid: "£485.00 paid",
            detail: "8 payments • incl. £45 bonus",
        },
        {
            name: "Kieran Doyle",
            role: "Staff • Physio",
            kind: "staff",
            base: "£45.00 / match",
            bonuses: [],
            paid: "£360.00 paid",
            detail: "8 payments",
        },
    ];

    return (
        <div className="p-4 sm:p-5 space-y-3.5 bg-[#FCFCFD] text-neutral-900 select-none">
            {/* Clean 1-Row Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                    <div className="flex items-center gap-2">
                        <h3 className="text-base sm:text-lg font-black text-neutral-900">Budget</h3>
                        <span className="px-2 py-0.5 rounded-full bg-neutral-100 border border-neutral-200 text-[10px] font-bold text-neutral-600">
                            Optional Semi-Pro / Paid Squad Tab
                        </span>
                    </div>
                    <div className="text-[11px] font-semibold text-neutral-500 mt-0.5">
                        £450.00/wk budget • £295.00/wk base + £40.00 bonuses •{" "}
                        <span className="text-emerald-600 font-bold">£115.00/wk left</span>
                    </div>
                </div>
                <div className="flex items-center gap-1.5">
                    <span className="px-2.5 py-1 rounded-lg bg-white border border-neutral-200 text-neutral-800 text-[11px] font-bold flex items-center gap-1">
                        <Banknote className="w-3 h-3 text-emerald-600" /> Log Pay &amp; Bonus
                    </span>
                    <span className="px-2.5 py-1 rounded-lg bg-red-600 text-white text-[11px] font-bold flex items-center gap-1">
                        <Plus className="w-3 h-3" /> Add Pay
                    </span>
                </div>
            </div>

            {/* Remaining Budget Bar */}
            <div className="bg-white rounded-2xl border border-neutral-200/90 p-3.5 space-y-2.5 shadow-2xs">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                        <div className="text-[10px] font-bold uppercase tracking-wider text-neutral-400">
                            Remaining This Week (After Wages &amp; Matchday Bonuses)
                        </div>
                        <div className="flex items-baseline gap-2">
                            <span className="text-2xl font-black text-emerald-600">£115.00/wk</span>
                            <span className="text-xs font-semibold text-neutral-500">
                                left of £450.00/wk
                            </span>
                        </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-[11px]">
                        <span className="px-2.5 py-1 rounded-lg bg-neutral-50 border border-neutral-200 font-bold text-neutral-800">
                            Total Paid: £2,480.00 (£225 bonuses)
                        </span>
                        <span className="px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 font-bold text-emerald-800">
                            Season Pot Left: £13,720.00
                        </span>
                    </div>
                </div>
                <div className="h-2 w-full rounded-full bg-neutral-100 overflow-hidden">
                    <div className="h-full rounded-full bg-emerald-500" style={{ width: "74%" }} />
                </div>
            </div>

            {/* Clean Roster Rows */}
            <div className="bg-white rounded-2xl border border-neutral-200/90 divide-y divide-neutral-100 overflow-hidden shadow-2xs">
                {roster.map((person) => (
                    <div
                        key={person.name}
                        className="px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                        <div>
                            <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="text-xs font-black text-neutral-900">
                                    {person.name}
                                </span>
                                <span
                                    className={`px-2 py-0.5 rounded-full text-[9px] font-bold border ${
                                        person.kind === "staff"
                                            ? "bg-amber-50 text-amber-800 border-amber-200"
                                            : "bg-neutral-100 text-neutral-700 border-neutral-200"
                                    }`}
                                >
                                    {person.role}
                                </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5 mt-1 text-[11px]">
                                <span className="font-semibold text-neutral-700">{person.base}</span>
                                {person.bonuses.map((b) => (
                                    <span
                                        key={b}
                                        className="px-1.5 py-0.2 rounded-full bg-emerald-50 border border-emerald-200 text-[10px] font-bold text-emerald-700"
                                    >
                                        {b}
                                    </span>
                                ))}
                            </div>
                        </div>

                        <div className="flex items-center justify-between sm:justify-end gap-3">
                            <div className="sm:text-right">
                                <div className="text-xs font-black text-neutral-900">{person.paid}</div>
                                <div className="text-[10px] text-neutral-500">{person.detail}</div>
                            </div>
                            <span className="px-2.5 py-1 rounded-lg bg-white border border-neutral-200 text-[10px] font-bold text-neutral-800">
                                + Pay
                            </span>
                        </div>
                    </div>
                ))}
            </div>
        </div>
    );
}

const WHATSAPP_SAMPLES: Record<
    "matchday" | "training" | "result",
    { label: string; title: string; timestamp: string; body: string }
> = {
    matchday: {
        label: "Matchday Squad Briefing",
        title: "Northbrook First Team • Players Chat",
        timestamp: "Fri 19:15",
        body: `🔴⚪ *NORTHBROOK UNITED — MATCHDAY SQUAD*
🏆 Premier Division vs Kingswood Rovers (H)
📅 Sat 14 Nov • 🕑 KO: 14:00 • ⏱ Meet: 12:45 Sharp
📍 Northbrook Community Ground, Mill Lane, NW4 2AA
👕 Kit: Home Crimson / White (GK: Emerald)

*STARTING XI (4-3-3):*
1 J. Mercer | 2 L. Reid, 5 D. Foster (C), 6 R. Bennett, 3 A. Clarke | 4 T. Hughes, 8 C. Gallagher, 10 D. Sterling | 7 O. Grant, 9 M. Vance, 11 E. Brooks

*BENCH (5):* 12 S. Henderson, 14 H. Cole, 15 N. Palmer, 16 K. Murray, 17 Z. Bello
🎯 Pens: M. Vance • FK: D. Sterling • Corners: O. Grant

React ✅ once seen. £5 match subs via ClubFlow link.`,
    },
    training: {
        label: "Mid-Week Training Poll",
        title: "Northbrook First Team • Players Chat",
        timestamp: "Tue 10:30",
        body: `⚽ *THURSDAY TRAINING — AVAILABILITY POLL*
📅 Thu 12 Nov • 🕢 19:30 – 21:00 (Arrive 19:15)
📍 Northbrook 3G Pitch 1 (Moulded / Astro boots only)
📋 Focus: Set Pieces & Out-of-Possession Rest Defence

✅ Currently Going (18): H. Cole, D. Foster, J. Mercer, M. Vance, D. Sterling, C. Gallagher +12 others.

Tap your availability link to confirm IN or OUT before Wed 20:00.`,
    },
    result: {
        label: "Full-Time Result Recap",
        title: "Northbrook First Team • Players Chat",
        timestamp: "Sat 16:12",
        body: `✅ *FULL TIME: Northbrook United 3 – 1 Millbrook Town*
🏆 Premier Division • #1st in Table (35 Pts • 2.50 PPG)

⚽ *Goals:* M. Vance (23', 67'), C. Gallagher (81')
👟 *Assists:* D. Sterling (2), T. Hughes
⭐ *Man of the Match:* Marcus Vance

Appearances, minutes & season leaderboards updated on ClubFlow.`,
    },
};

export default function LandingPage() {
    const [activeTab, setActiveTab] = useState<ShowcaseTabId>("dashboard");
    const [autoCyclePaused, setAutoCyclePaused] = useState(false);
    const [isHoveringShowcase, setIsHoveringShowcase] = useState(false);
    const [cycleProgress, setCycleProgress] = useState(0);
    const [whatsappTab, setWhatsappTab] = useState<"matchday" | "training" | "result">("matchday");
    const [copiedWhatsapp, setCopiedWhatsapp] = useState(false);
    const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
    const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0);
    const [heroClubName, setHeroClubName] = useState("");

    // Inline Waitlist Form State
    const [wlClub, setWlClub] = useState("");
    const [wlName, setWlName] = useState("");
    const [wlEmail, setWlEmail] = useState("");
    const [wlLeagueUrl, setWlLeagueUrl] = useState("");
    const [wlHandle, setWlHandle] = useState("");
    const [wlMessage, setWlMessage] = useState("");
    const [wlEmailSent, setWlEmailSent] = useState(false);
    const [wlFollowUp, setWlFollowUp] = useState("");
    const [wlSelectedTopics, setWlSelectedTopics] = useState<string[]>([]);
    const [wlFollowUpSending, setWlFollowUpSending] = useState(false);
    const [wlFollowUpSent, setWlFollowUpSent] = useState(false);

    const WAITLIST_QUICK_TOPICS = [
        "🔍 Send our next opponent's scouting card",
        "📲 Chasing weekly WhatsApp availability",
        "💷 Collecting match subs & fines",
        "📋 Managing player pay / weekly budget",
        "🏟️ Multi-team club setup (Firsts / Reserves / Youth)",
    ];

    const toggleWlTopic = (topic: string) => {
        setWlSelectedTopics((prev) =>
            prev.includes(topic) ? prev.filter((t) => t !== topic) : [...prev, topic]
        );
    };
    const [wlHoneypot, setWlHoneypot] = useState("");
    const [wlLoading, setWlLoading] = useState(false);
    const [wlDone, setWlDone] = useState(false);
    const [wlError, setWlError] = useState("");
    const [refSource, setRefSource] = useState("");

    useEffect(() => {
        if (typeof window === "undefined") return;
        try {
            const params = new URLSearchParams(window.location.search);
            const r =
                params.get("ref")?.trim() ||
                params.get("src")?.trim() ||
                params.get("utm_source")?.trim() ||
                "";
            if (r) {
                setRefSource(r);
                sessionStorage.setItem("clubflow_ref_source", r);
            } else {
                const stored = sessionStorage.getItem("clubflow_ref_source");
                if (stored) setRefSource(stored);
            }
        } catch {}
    }, []);

    const handleInlineWaitlistSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setWlError("");
        if (!wlClub.trim() || !wlEmail.trim()) {
            setWlError("Please enter your club name and email address.");
            return;
        }
        setWlLoading(true);
        try {
            const res = await fetch("/api/public/waitlist", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    clubName: wlClub.trim(),
                    name: wlName.trim() || undefined,
                    email: wlEmail.trim(),
                    leagueUrl: wlLeagueUrl.trim() || undefined,
                    contactHandle: wlHandle.trim() || undefined,
                    message: wlMessage.trim() || undefined,
                    website: wlHoneypot || undefined,
                    ref: refSource || undefined,
                    referrer: typeof document !== "undefined" ? document.referrer : undefined,
                }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok || !data?.success) {
                throw new Error(data?.error || "Could not join waitlist right now.");
            }
            setWlEmailSent(Boolean(data?.emailSent));
            if (wlMessage.trim()) {
                setWlFollowUpSent(true);
            }
            setWlDone(true);
        } catch (err: any) {
            setWlError(err?.message || "Could not join waitlist right now.");
        } finally {
            setWlLoading(false);
        }
    };

    const handleInlineFollowUpSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        const combinedParts: string[] = [];
        if (wlSelectedTopics.length > 0) {
            combinedParts.push(`Priorities: ${wlSelectedTopics.join(" • ")}`);
        }
        if (wlFollowUp.trim()) {
            combinedParts.push(wlFollowUp.trim());
        }
        const finalMessage = combinedParts.join("\n");
        if (!finalMessage) {
            setWlError("Tap a priority chip or drop your league & division first.");
            return;
        }
        setWlFollowUpSending(true);
        setWlError("");
        try {
            const res = await fetch("/api/public/waitlist", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    clubName: wlClub.trim(),
                    name: wlName.trim() || undefined,
                    email: wlEmail.trim(),
                    leagueUrl: wlLeagueUrl.trim() || undefined,
                    contactHandle: wlHandle.trim() || undefined,
                    message: finalMessage,
                    isFollowUpMessage: true,
                    website: wlHoneypot || undefined,
                    ref: refSource || "homepage-waitlist-preview-request",
                }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok || !data?.success) {
                throw new Error(data?.error || "Could not send request right now.");
            }
            setWlFollowUpSent(true);
            setWlFollowUp("");
            setWlSelectedTopics([]);
        } catch (err: any) {
            setWlError(err?.message || "Could not send request right now.");
        } finally {
            setWlFollowUpSending(false);
        }
    };

    useEffect(() => {
        if (autoCyclePaused || isHoveringShowcase) return;
        const interval = setInterval(() => {
            setCycleProgress((prev) => {
                if (prev >= 100) {
                    setActiveTab((current) => {
                        const idx = SHOWCASE_TABS.findIndex((t) => t.id === current);
                        const nextIdx = (idx + 1) % SHOWCASE_TABS.length;
                        return SHOWCASE_TABS[nextIdx].id;
                    });
                    return 0;
                }
                return prev + 1.5;
            });
        }, 95);
        return () => clearInterval(interval);
    }, [autoCyclePaused, isHoveringShowcase]);

    const handleManualTabSelect = (tab: ShowcaseTabId) => {
        setActiveTab(tab);
        setAutoCyclePaused(true);
        setCycleProgress(0);
    };

    const handleCopySampleWhatsapp = () => {
        if (typeof navigator !== "undefined" && navigator.clipboard) {
            navigator.clipboard.writeText(WHATSAPP_SAMPLES[whatsappTab].body).catch(() => {});
        }
        setCopiedWhatsapp(true);
        setTimeout(() => setCopiedWhatsapp(false), 2200);
    };

    const currentShowcase =
        SHOWCASE_TABS.find((t) => t.id === activeTab) || SHOWCASE_TABS[0];

    return (
        <div className="min-h-screen bg-[#060911] text-white selection:bg-red-600 selection:text-white overflow-x-hidden">
            {/* Subtle Atmospheric Background */}
            <div className="fixed inset-0 pointer-events-none z-0">
                <div className="absolute -top-48 left-1/2 -translate-x-1/2 w-[1100px] h-[540px] bg-gradient-to-b from-red-600/14 via-rose-950/6 to-transparent blur-[130px] rounded-full" />
                <div
                    className="absolute inset-0 opacity-[0.025]"
                    style={{
                        backgroundImage:
                            "linear-gradient(to right, #ffffff 1px, transparent 1px), linear-gradient(to bottom, #ffffff 1px, transparent 1px)",
                        backgroundSize: "56px 56px",
                    }}
                />
            </div>

            {/* =================================================================
                NAVIGATION BAR
            ================================================================= */}
            <header className="sticky top-0 z-50 border-b border-white/[0.08] bg-[#060911]/85 backdrop-blur-xl">
                <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 sm:h-20 flex items-center justify-between">
                    <Link href="/" className="flex items-center gap-3 group">
                        <div className="w-10 h-10 rounded-full overflow-hidden border border-white/15 shadow-lg flex items-center justify-center bg-[#060911]">
                            <img
                                src="/clubflow-logo.png"
                                alt="ClubFlow Logo"
                                className="w-full h-full object-cover"
                            />
                        </div>
                        <div className="flex flex-col">
                            <span className="text-lg sm:text-xl font-black tracking-tight text-white leading-none">
                                ClubFlow
                            </span>
                            <span className="text-[10px] font-bold uppercase tracking-widest text-red-500 mt-1">
                                Football Operations
                            </span>
                        </div>
                    </Link>

                    {/* Desktop Links */}
                    <nav className="hidden md:flex items-center gap-8 text-sm font-medium text-neutral-300">
                        <a href="#preview" className="hover:text-white transition-colors">
                            Inside the App
                        </a>
                        <a href="#benefits" className="hover:text-white transition-colors">
                            Why ClubFlow
                        </a>
                        <a href="#features" className="hover:text-white transition-colors">
                            Features
                        </a>
                        <a href="#waitlist" className="hover:text-white transition-colors inline-flex items-center gap-1.5">
                            <span>Waitlist</span>
                            <span className="px-1.5 py-0.5 rounded-full bg-red-500/20 border border-red-400/35 text-red-300 text-[10px] font-extrabold uppercase tracking-wide">
                                Jan 2027
                            </span>
                        </a>
                        <a href="#faq" className="hover:text-white transition-colors">
                            FAQ
                        </a>
                    </nav>

                    {/* Desktop Actions */}
                    <div className="hidden sm:flex items-center gap-3">
                        <Link
                            href="/login"
                            className="px-4 py-2 text-sm font-semibold text-neutral-300 hover:text-white transition-colors"
                        >
                            Sign In
                        </Link>
                        <a
                            href="#waitlist"
                            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-white font-bold text-sm shadow-lg shadow-red-600/25 transition-all hover:-translate-y-0.5"
                        >
                            <span>Join Waitlist</span>
                            <ArrowRight className="w-4 h-4" />
                        </a>
                    </div>

                    {/* Mobile Hamburger Button */}
                    <button
                        type="button"
                        onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
                        className="sm:hidden p-2 rounded-lg text-neutral-300 hover:text-white hover:bg-white/5"
                        aria-label="Toggle Menu"
                    >
                        {mobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
                    </button>
                </div>

                {/* Mobile Dropdown Menu */}
                {mobileMenuOpen && (
                    <div className="sm:hidden border-t border-white/10 bg-[#0b101d] px-4 py-4 space-y-3">
                        <div className="flex flex-col space-y-2 text-sm font-semibold text-neutral-200">
                            <a
                                href="#preview"
                                onClick={() => setMobileMenuOpen(false)}
                                className="py-1.5"
                            >
                                Inside the App
                            </a>
                            <a
                                href="#benefits"
                                onClick={() => setMobileMenuOpen(false)}
                                className="py-1.5"
                            >
                                Why ClubFlow
                            </a>
                            <a
                                href="#features"
                                onClick={() => setMobileMenuOpen(false)}
                                className="py-1.5"
                            >
                                Features
                            </a>
                            <a
                                href="#waitlist"
                                onClick={() => setMobileMenuOpen(false)}
                                className="py-1.5 text-red-400"
                            >
                                January 2027 Waitlist
                            </a>
                            <a
                                href="#faq"
                                onClick={() => setMobileMenuOpen(false)}
                                className="py-1.5"
                            >
                                FAQ
                            </a>
                        </div>
                        <div className="pt-2 border-t border-white/10 flex flex-col gap-2">
                            <Link
                                href="/login"
                                className="w-full py-2.5 text-center rounded-xl border border-white/15 text-sm font-bold text-white"
                            >
                                Sign In
                            </Link>
                            <a
                                href="#waitlist"
                                onClick={() => setMobileMenuOpen(false)}
                                className="w-full py-2.5 text-center rounded-xl bg-red-600 text-sm font-bold text-white"
                            >
                                Join Waitlist
                            </a>
                        </div>
                    </div>
                )}
            </header>

            <main className="relative z-10">
                {/* =================================================================
                    SECTION 1: HERO & INTERACTIVE PREVIEW
                ================================================================= */}
                <section className="pt-12 pb-16 sm:pt-20 sm:pb-24 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto">
                    <div className="text-center max-w-3xl mx-auto">
                        <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-red-500/10 border border-red-500/25 text-xs font-bold text-red-300 mb-6">
                            <Sparkles className="w-3.5 h-3.5 text-red-400" />
                            <span>Official Launch January 2027 • Early Access Waitlist Open</span>
                        </div>

                        <h1 className="text-4xl sm:text-6xl lg:text-[62px] font-black tracking-tight leading-[1.07] text-white">
                            Plan the week.{" "}
                            <span className="text-neutral-200">Know your opposition.</span>{" "}
                            <span className="text-red-500">Win on Saturday.</span>
                        </h1>

                        <p className="mt-5 text-base sm:text-lg text-neutral-400 max-w-xl mx-auto leading-relaxed">
                            Instant opposition scouting from your league link, 1-tap WhatsApp availability, matchday lineups, subs &amp; playing budgets — built for grassroots and semi-pro clubs.
                        </p>

                        <div className="mt-8 flex flex-col items-center justify-center gap-3">
                            <form
                                onSubmit={(e) => {
                                    e.preventDefault();
                                    const trimmed = heroClubName.trim();
                                    if (trimmed) setWlClub(trimmed);
                                    const el = document.getElementById("waitlist");
                                    if (el) {
                                        el.scrollIntoView({ behavior: "smooth" });
                                    } else {
                                        window.location.href = trimmed
                                            ? `/signup?club=${encodeURIComponent(trimmed)}`
                                            : "/signup";
                                    }
                                }}
                                className="w-full max-w-lg flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 bg-white/[0.04] border border-white/15 p-2 rounded-2xl shadow-2xl"
                            >
                                <input
                                    type="text"
                                    value={heroClubName}
                                    onChange={(e) => setHeroClubName(e.target.value)}
                                    placeholder="Enter your club name (e.g. Broadfields United FC)"
                                    aria-label="Enter your club name"
                                    className="flex-1 h-12 px-4 rounded-xl bg-transparent text-white placeholder:text-neutral-500 text-sm font-semibold focus:outline-none"
                                />
                                <button
                                    type="submit"
                                    className="inline-flex items-center justify-center gap-2 h-12 px-6 rounded-xl bg-red-600 hover:bg-red-500 text-white font-bold text-sm shadow-lg shadow-red-600/25 transition-all shrink-0 cursor-pointer"
                                >
                                    <span>Join January Waitlist</span>
                                    <ArrowRight className="w-4 h-4" />
                                </button>
                            </form>
                            <p className="text-xs text-neutral-400">
                                Onboarding clubs in batches this January for the second-half season run-in.{" "}
                                <button
                                    type="button"
                                    onClick={() => window.dispatchEvent(new Event("open-founder-message"))}
                                    className="text-red-400 hover:text-red-300 font-bold underline underline-offset-2 cursor-pointer"
                                >
                                    Got a question? Send us an enquiry &rarr;
                                </button>
                            </p>
                        </div>
                    </div>

                    {/* =============================================================
                        INTERACTIVE PRODUCT PREVIEW (#preview)
                    ============================================================= */}
                    <div
                        id="preview"
                        className="mt-12 sm:mt-14 scroll-mt-24"
                        onMouseEnter={() => setIsHoveringShowcase(true)}
                        onMouseLeave={() => setIsHoveringShowcase(false)}
                    >
                        {/* Clean Single-Row Tab Bar */}
                        <div className="flex justify-center mb-5">
                            <div className="inline-flex flex-wrap items-center justify-center gap-1 p-1.5 rounded-2xl bg-[#0d1322]/90 border border-white/10 shadow-lg">
                                {SHOWCASE_TABS.map((tab) => {
                                    const isSelected = tab.id === activeTab;
                                    return (
                                        <button
                                            key={tab.id}
                                            type="button"
                                            onClick={() => handleManualTabSelect(tab.id)}
                                            className={`relative overflow-hidden px-3.5 py-2 rounded-xl text-xs sm:text-[13px] font-semibold transition-all cursor-pointer whitespace-nowrap ${
                                                isSelected
                                                    ? "bg-red-600 text-white shadow-sm"
                                                    : "text-neutral-400 hover:text-white hover:bg-white/5"
                                            }`}
                                        >
                                            <span className="hidden sm:inline">{tab.label}</span>
                                            <span className="sm:hidden">{tab.shortLabel}</span>
                                            {isSelected && !autoCyclePaused && (
                                                <span
                                                    className="absolute bottom-0 left-0 h-[2px] bg-white/80 transition-all duration-100 ease-linear"
                                                    style={{ width: `${cycleProgress}%` }}
                                                />
                                            )}
                                        </button>
                                    );
                                })}
                            </div>
                        </div>

                        {/* Browser Window Frame containing the Real App */}
                        <div className="rounded-2xl sm:rounded-3xl border border-white/15 bg-[#111111] shadow-[0_30px_90px_-20px_rgba(0,0,0,0.9)] overflow-hidden">
                            {/* Minimal Browser Top Bar */}
                            <div className="h-10 bg-[#141414] border-b border-neutral-800 px-4 flex items-center justify-between select-none">
                                <div className="flex items-center gap-2">
                                    <span className="w-2.5 h-2.5 rounded-full bg-[#ff5f56]" />
                                    <span className="w-2.5 h-2.5 rounded-full bg-[#ffbd2e]" />
                                    <span className="w-2.5 h-2.5 rounded-full bg-[#27c93f]" />
                                </div>
                                <div className="px-3 py-0.5 rounded-md bg-[#1f1f1f] border border-neutral-800 text-[10px] sm:text-[11px] font-mono text-neutral-400 truncate max-w-[220px] sm:max-w-none">
                                    {currentShowcase.url}
                                </div>
                                <div className="w-12 hidden sm:block" />
                            </div>

                            {/* Real Application Shell */}
                            <div className="flex min-h-[410px] bg-[#FCFCFD]">
                                <RealAppSidebar
                                    activeNav={activeTab}
                                    onSelectTab={handleManualTabSelect}
                                />

                                <div className="flex-1 min-w-0 overflow-x-hidden">
                                    {activeTab === "dashboard" && (
                                        <FullDashboardPreview onNavigate={handleManualTabSelect} />
                                    )}
                                    {activeTab === "squad" && <FullSquadPreview />}
                                    {activeTab === "matchday-xi" && <FullMatchdayXiPreview />}
                                    {activeTab === "training" && <FullTrainingPreview />}
                                    {activeTab === "scout" && <FullOppositionScoutPreview />}
                                    {activeTab === "budget" && <FullPlayingBudgetPreview />}
                                </div>
                            </div>
                        </div>

                        <p className="mt-4 text-center text-xs sm:text-sm text-neutral-400 max-w-2xl mx-auto">
                            {currentShowcase.headline}
                        </p>
                    </div>
                </section>

                {/* =================================================================
                    SECTION 2: THREE PILLARS (#benefits)
                ================================================================= */}
                <section
                    id="benefits"
                    className="py-16 sm:py-24 border-t border-white/[0.06] bg-[#080c17]/60"
                >
                    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                        <div className="text-center max-w-2xl mx-auto mb-12 sm:mb-14">
                            <h2 className="text-3xl sm:text-4xl font-black tracking-tight text-white">
                                Built around your football week.
                            </h2>
                            <p className="mt-3 text-base text-neutral-400">
                                Less time chasing players in group chats and spreadsheets — more time preparing the team.
                            </p>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                            <div className="rounded-2xl bg-[#0d1323]/90 border border-white/10 p-6 sm:p-7">
                                <div className="w-10 h-10 rounded-xl bg-red-600/15 border border-red-500/30 flex items-center justify-center text-red-400 mb-4">
                                    <Sparkles className="w-5 h-5" />
                                </div>
                                <h3 className="text-lg font-bold text-white">
                                    Instant Opposition Scout
                                </h3>
                                <p className="mt-2 text-sm text-neutral-400 leading-relaxed">
                                    Paste your FA Full-Time, Mitoo, or Pitching In league link once — tap any opponent in your division for live form, PPG rank, top scorers, and where they drop points.
                                </p>
                            </div>

                            <div className="rounded-2xl bg-[#0d1323]/90 border border-white/10 p-6 sm:p-7">
                                <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400 mb-4">
                                    <Shirt className="w-5 h-5" />
                                </div>
                                <h3 className="text-lg font-bold text-white">
                                    Matchday XI &amp; WhatsApp Polls
                                </h3>
                                <p className="mt-2 text-sm text-neutral-400 leading-relaxed">
                                    See who has been turning up to training, pick your starting XI in your club kit colours, export pitch graphics, and copy 1-tap WhatsApp availability polls.
                                </p>
                            </div>

                            <div className="rounded-2xl bg-[#0d1323]/90 border border-white/10 p-6 sm:p-7">
                                <div className="w-10 h-10 rounded-xl bg-sky-500/15 border border-sky-500/30 flex items-center justify-center text-sky-400 mb-4">
                                    <Wallet className="w-5 h-5" />
                                </div>
                                <h3 className="text-lg font-bold text-white">
                                    Playing Budgets &amp; Match Subs
                                </h3>
                                <p className="mt-2 text-sm text-neutral-400 leading-relaxed">
                                    Pay players? Track weekly budgets, season pots, and goal/win/clean-sheet bonuses automatically — or collect player subs and fines via Apple Pay &amp; Google Pay.
                                </p>
                            </div>
                        </div>
                    </div>
                </section>

                {/* =================================================================
                    #3 & #4 WHATSAPP BRIEFING + EXPORTABLE MATCHDAY GRAPHICS & SCOUTING PDFS
                ================================================================= */}
                <section className="py-16 sm:py-24 border-t border-white/[0.07]">
                    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                        <div className="text-center max-w-2xl mx-auto mb-12">
                            <h2 className="text-3xl sm:text-4xl font-black tracking-tight text-white">
                                Ready for the players&apos; group chat.
                            </h2>
                            <p className="mt-3 text-base text-neutral-400">
                                Copy formatted WhatsApp match messages, starting XI graphics, and opposition notes straight into your squad chat.
                            </p>
                        </div>

                        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
                            {/* #3 Left 5 Cols: Live 1-Click WhatsApp Briefing Generator */}
                            <div className="lg:col-span-5 rounded-2xl bg-[#0d1323] border border-white/10 p-5 sm:p-6 flex flex-col justify-between">
                                <div>
                                    <div className="flex items-center justify-between gap-2 mb-3">
                                        <span className="inline-flex items-center gap-1.5 text-xs font-black text-emerald-400 uppercase tracking-wider">
                                            <MessageCircle className="w-4 h-4" />
                                            1-Click WhatsApp Generator
                                        </span>
                                        <button
                                            type="button"
                                            onClick={handleCopySampleWhatsapp}
                                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-300 text-[11px] font-bold transition-colors cursor-pointer"
                                        >
                                            {copiedWhatsapp ? (
                                                <>
                                                    <Check className="w-3 h-3" />
                                                    <span>Copied ✓</span>
                                                </>
                                            ) : (
                                                <>
                                                    <Copy className="w-3 h-3" />
                                                    <span>Copy Sample</span>
                                                </>
                                            )}
                                        </button>
                                    </div>

                                    {/* Template Switcher */}
                                    <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#070b14] border border-white/10 mb-3.5 text-[10px] font-bold">
                                        {(
                                            [
                                                { id: "matchday", label: "Matchday XI" },
                                                { id: "training", label: "Training Poll" },
                                                { id: "result", label: "FT Result" },
                                            ] as const
                                        ).map((t) => (
                                            <button
                                                key={t.id}
                                                type="button"
                                                onClick={() => setWhatsappTab(t.id)}
                                                className={`py-1.5 px-2 rounded-lg transition-all cursor-pointer ${
                                                    whatsappTab === t.id
                                                        ? "bg-emerald-600 text-white shadow-xs"
                                                        : "text-neutral-400 hover:text-white"
                                                }`}
                                            >
                                                {t.label}
                                            </button>
                                        ))}
                                    </div>

                                    {/* Authentic WhatsApp Chat Card */}
                                    <div className="rounded-2xl bg-[#0b141a] border border-emerald-500/20 p-3.5 shadow-inner">
                                        <div className="flex items-center justify-between pb-2 mb-2.5 border-b border-white/10 text-[10px]">
                                            <span className="font-bold text-emerald-400">
                                                {WHATSAPP_SAMPLES[whatsappTab].title}
                                            </span>
                                            <span className="text-neutral-400">
                                                {WHATSAPP_SAMPLES[whatsappTab].timestamp}
                                            </span>
                                        </div>
                                        <div className="rounded-xl bg-[#005c4b]/35 border border-emerald-500/25 p-3 text-[11px] text-neutral-100 whitespace-pre-line leading-relaxed font-sans">
                                            {WHATSAPP_SAMPLES[whatsappTab].body}
                                        </div>
                                    </div>
                                </div>

                                <p className="mt-3 text-[11px] text-neutral-400">
                                    Automatically pulls kick-off, meet time, full venue postcode, kit colours, lineup & set-piece takers.
                                </p>
                            </div>

                            {/* #4 Right 7 Cols: Exported Matchday XI PNG Graphic + Opposition Scouting PDF */}
                            <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4">
                                {/* Card A: Exported Matchday XI Pitch Graphic */}
                                <div className="rounded-2xl bg-gradient-to-b from-[#131926] to-[#0b0f18] border border-white/15 p-4 shadow-2xl flex flex-col justify-between select-none">
                                    <div>
                                        <div className="flex items-center justify-between mb-2.5">
                                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-500/15 border border-red-500/30 text-red-400 text-[9px] font-black uppercase">
                                                <ImageIcon className="w-3 h-3" /> PNG Pitch Graphic
                                            </span>
                                            <span className="text-[9px] font-bold text-neutral-400">
                                                1-Click Download
                                            </span>
                                        </div>

                                        {/* Stadium Graphic Poster Frame */}
                                        <div className="rounded-xl bg-[#090d16] border border-white/10 p-3 text-center">
                                            <div className="text-[8px] font-black uppercase tracking-widest text-red-400">
                                                Premier Division • Starting XI
                                            </div>
                                            <div className="text-xs font-black text-white mt-0.5 tracking-tight">
                                                NORTHBROOK UTD vs KINGSWOOD
                                            </div>
                                            <div className="text-[8px] font-bold text-neutral-400 mt-0.5 mb-2">
                                                KO 14:00 • MEET 12:45 • HOME (4-3-3)
                                            </div>

                                            <div className="h-[195px] w-full">
                                                <RealisticPitchMarkings>
                                                    <PitchJerseyNode x={50} y={88} number={1} name="Mercer" kitColor="#10b981" compact />
                                                    <PitchJerseyNode x={16} y={70} number={3} name="Clarke" compact />
                                                    <PitchJerseyNode x={38} y={73} number={5} name="Foster" isCaptain compact />
                                                    <PitchJerseyNode x={62} y={73} number={6} name="Bennett" compact />
                                                    <PitchJerseyNode x={84} y={70} number={2} name="Reid" compact />
                                                    <PitchJerseyNode x={50} y={53} number={4} name="Hughes" compact />
                                                    <PitchJerseyNode x={28} y={40} number={8} name="Gallagher" compact />
                                                    <PitchJerseyNode x={72} y={40} number={10} name="Sterling" compact />
                                                    <PitchJerseyNode x={20} y={18} number={11} name="Brooks" compact />
                                                    <PitchJerseyNode x={50} y={14} number={9} name="Vance" compact />
                                                    <PitchJerseyNode x={80} y={18} name="Grant" number={7} compact />
                                                </RealisticPitchMarkings>
                                            </div>

                                            <div className="mt-2 pt-1.5 border-t border-white/10 flex items-center justify-between text-[8px] text-neutral-300 font-bold">
                                                <span>BENCH: 12 Henderson • 14 Cole • 15 Palmer • 16 Murray • 17 Bello</span>
                                                <span className="text-amber-400">C: Foster</span>
                                            </div>
                                        </div>
                                    </div>

                                    <p className="mt-2.5 text-[11px] text-neutral-400">
                                        Export crisp Base XI or In-Possession tactical graphics for your changing room or social feed.
                                    </p>
                                </div>

                                {/* Card B: Exported Opposition Scouting Dossier PDF */}
                                <div className="rounded-2xl bg-[#0d1323] border border-white/15 p-4 shadow-2xl flex flex-col justify-between select-none">
                                    <div>
                                        <div className="flex items-center justify-between mb-2.5">
                                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-500/15 border border-indigo-500/30 text-indigo-300 text-[9px] font-black uppercase">
                                                <FileText className="w-3 h-3" /> Scouting Report PDF
                                            </span>
                                            <span className="text-[9px] font-bold text-neutral-400">
                                                Staff & Players Brief
                                            </span>
                                        </div>

                                        {/* Crisp White PDF Sheet Mockup */}
                                        <div className="rounded-xl bg-white text-neutral-900 p-3.5 shadow-md border border-neutral-200 space-y-2.5">
                                            <div className="flex items-start justify-between border-b border-neutral-200 pb-2">
                                                <div>
                                                    <div className="text-[8px] font-black uppercase tracking-widest text-red-600">
                                                        Opposition Dossier • Matchweek 15
                                                    </div>
                                                    <div className="text-xs font-black text-neutral-900">
                                                        Kingswood Rovers (#2nd)
                                                    </div>
                                                </div>
                                                <span className="px-1.5 py-0.5 rounded bg-neutral-900 text-white text-[8px] font-black">
                                                    4-2-3-1
                                                </span>
                                            </div>

                                            <div className="grid grid-cols-2 gap-1.5 text-[9px]">
                                                <div className="p-2 rounded-lg bg-emerald-50/70 border border-emerald-200">
                                                    <div className="font-black text-emerald-800 uppercase text-[8px]">
                                                        Build-Up Pattern
                                                    </div>
                                                    <p className="text-neutral-700 mt-0.5 leading-snug">
                                                        Direct diagonals to #9 Bradshaw; #10 Pennant attacks second balls.
                                                    </p>
                                                </div>
                                                <div className="p-2 rounded-lg bg-rose-50/70 border border-rose-200">
                                                    <div className="font-black text-rose-800 uppercase text-[8px]">
                                                        Key Area to Exploit
                                                    </div>
                                                    <p className="text-neutral-700 mt-0.5 leading-snug">
                                                        Space in behind advancing full-backs on quick wide transitions.
                                                    </p>
                                                </div>
                                            </div>

                                            <div className="rounded-lg bg-neutral-50 border border-neutral-200 p-2 space-y-1">
                                                <div className="text-[8px] font-black uppercase tracking-wider text-neutral-500">
                                                    Flagged Danger Men
                                                </div>
                                                <div className="flex items-center justify-between text-[9px] font-bold">
                                                    <span className="text-neutral-900">#9 C. Bradshaw (ST)</span>
                                                    <span className="text-red-600 font-black">11 Goals • Aerial</span>
                                                </div>
                                                <div className="flex items-center justify-between text-[9px] font-bold">
                                                    <span className="text-neutral-900">#10 L. Pennant (CAM)</span>
                                                    <span className="text-amber-700 font-black">8 Assists • Set Pieces</span>
                                                </div>
                                            </div>

                                            <div className="pt-1 border-t border-neutral-100 flex items-center justify-between text-[8px] font-bold text-neutral-400">
                                                <span>H2H: 2W - 1D - 0L</span>
                                                <span>Generated by ClubFlow</span>
                                            </div>
                                        </div>
                                    </div>

                                    <p className="mt-2.5 text-[11px] text-neutral-400">
                                        Share structured 1-page PDF scouting dossiers with your coaching staff ahead of training.
                                    </p>
                                </div>
                            </div>
                        </div>
                    </div>
                </section>

                {/* =================================================================
                    SECTION 3: FULL-SCALE MOBILE SHOWCASE & CAPABILITIES (#features)
                ================================================================= */}
                <section
                    id="features"
                    className="py-16 sm:py-24 border-t border-white/[0.07] max-w-7xl mx-auto px-4 sm:px-6 lg:px-8"
                >
                    <div className="text-center max-w-2xl mx-auto mb-12">
                        <h2 className="text-3xl sm:text-4xl font-black tracking-tight text-white">
                            In your pocket on matchday.
                        </h2>
                        <p className="mt-3 text-base text-neutral-400">
                            Check your starting XI in the changing room, copy fixture details to WhatsApp, or tick off Thursday night training straight from your phone.
                        </p>
                    </div>

                    {/* 3 Realistic iPhone Mockups */}
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-10 lg:gap-8 items-start justify-items-center">
                        {/* PHONE 1: Mobile Dashboard */}
                        <RealisticPhoneMockup
                            activeBottomTab="home"
                            title="Club Dashboard"
                            subtitle="Form, splits, next fixture & live subs"
                        >
                            <div className="h-10 bg-[#171717] text-white px-3.5 flex items-center justify-between border-t border-white/[0.06] shrink-0">
                                <div className="flex items-center gap-2">
                                    <div className="w-5 h-5 rounded bg-red-600 font-black text-[9px] flex items-center justify-center">
                                        NU
                                    </div>
                                    <span className="font-bold text-xs">Northbrook United</span>
                                </div>
                                <Menu className="w-4 h-4 text-neutral-400" />
                            </div>

                            <div className="p-3 space-y-2.5 flex-1">
                                {/* Rank & Form */}
                                <div className="bg-white rounded-xl p-2.5 border border-neutral-200/90 shadow-2xs">
                                    <div className="flex items-center justify-between">
                                        <span className="text-[11px] font-black text-neutral-900">
                                            Premier Division
                                        </span>
                                        <span className="px-2 py-0.5 rounded-full text-[9px] font-black bg-amber-50 text-amber-800 border border-amber-200">
                                            #1st (35 Pts)
                                        </span>
                                    </div>
                                    <div className="flex items-center gap-1 mt-1.5">
                                        <span className="text-[8px] font-bold text-neutral-400 uppercase mr-1">
                                            Form:
                                        </span>
                                        {["W", "W", "D", "W", "W"].map((r, i) => (
                                            <span
                                                key={i}
                                                className={`w-4 h-4 rounded text-[8px] font-black text-white flex items-center justify-center ${
                                                    r === "W" ? "bg-emerald-500" : "bg-amber-400"
                                                }`}
                                            >
                                                {r}
                                            </span>
                                        ))}
                                    </div>
                                    <div className="grid grid-cols-2 gap-1.5 mt-2 pt-2 border-t border-neutral-100 text-[9px]">
                                        <div className="bg-neutral-50 p-1.5 rounded border border-neutral-200/70">
                                            <div className="text-neutral-400 font-bold text-[7px] uppercase">
                                                Home Split
                                            </div>
                                            <div className="font-black text-neutral-900">
                                                6W-1D-0L • 2.71
                                            </div>
                                        </div>
                                        <div className="bg-neutral-50 p-1.5 rounded border border-neutral-200/70">
                                            <div className="text-neutral-400 font-bold text-[7px] uppercase">
                                                Away Split
                                            </div>
                                            <div className="font-black text-neutral-900">
                                                5W-1D-1L • 2.29
                                            </div>
                                        </div>
                                    </div>
                                </div>

                                {/* Next Match Mobile Card */}
                                <div className="bg-white rounded-xl p-2.5 border border-neutral-200/90 shadow-2xs">
                                    <div className="flex items-center justify-between mb-1">
                                        <span className="text-[8px] font-black uppercase text-neutral-400">
                                            Next Match • Saturday
                                        </span>
                                        <span className="px-1.5 py-0.2 rounded text-[8px] font-black bg-emerald-50 text-emerald-700">
                                            HOME • 4G
                                        </span>
                                    </div>
                                    <div className="text-xs font-black text-neutral-900">
                                        vs Kingswood Rovers (#2nd)
                                    </div>
                                    <div className="text-[9px] text-neutral-500 mt-0.5">
                                        KO 15:00 • Meet 14:00 • Northbrook Ground
                                    </div>
                                    <div className="grid grid-cols-2 gap-1.5 mt-2">
                                        <span className="py-1.5 rounded-lg bg-emerald-50 text-emerald-700 font-bold text-[9px] text-center border border-emerald-200">
                                            WhatsApp Copy
                                        </span>
                                        <span className="py-1.5 rounded-lg bg-red-600 text-white font-bold text-[9px] text-center">
                                            Matchday XI
                                        </span>
                                    </div>
                                </div>

                                {/* Squad Leaders & Subs Snapshot */}
                                <div className="bg-white rounded-xl p-2.5 border border-neutral-200/90 shadow-2xs space-y-1.5">
                                    <div className="flex items-center justify-between text-[8px] font-black uppercase text-neutral-400">
                                        <span>Season Leaders</span>
                                        <span className="text-emerald-600">14 Games</span>
                                    </div>
                                    <div className="flex items-center justify-between text-[10px]">
                                        <span className="font-bold text-neutral-800">⚽ M. Vance</span>
                                        <span className="font-black text-emerald-700">14 Goals</span>
                                    </div>
                                    <div className="flex items-center justify-between text-[10px]">
                                        <span className="font-bold text-neutral-800">👟 D. Sterling</span>
                                        <span className="font-black text-sky-700">11 Assists</span>
                                    </div>
                                    <div className="pt-1.5 border-t border-neutral-100 flex items-center justify-between text-[9px]">
                                        <span className="font-semibold text-neutral-500">Match Subs</span>
                                        <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 font-bold">
                                            14 / 16 Paid
                                        </span>
                                    </div>
                                </div>
                            </div>
                        </RealisticPhoneMockup>

                        {/* PHONE 2: Mobile Matchday Planner */}
                        <RealisticPhoneMockup
                            activeBottomTab="xi"
                            title="Matchday Planner"
                            subtitle="Starting XI, bench & 1-tap WhatsApp export"
                        >
                            <div className="h-10 bg-[#171717] text-white px-3.5 flex items-center justify-between border-t border-white/[0.06] shrink-0">
                                <div className="flex items-center gap-2">
                                    <Shirt className="w-3.5 h-3.5 text-red-500" />
                                    <span className="font-bold text-xs">Matchday Planner</span>
                                </div>
                                <span className="px-2 py-0.5 rounded bg-red-600 text-[9px] font-bold">
                                    4-3-3
                                </span>
                            </div>

                            <div className="p-2.5 space-y-2 flex-1 flex flex-col justify-between">
                                <div className="h-[248px] w-full">
                                    <RealisticPitchMarkings>
                                        <PitchJerseyNode
                                            x={50}
                                            y={88}
                                            number={1}
                                            name="J. Mercer"
                                            kitColor="#10b981"
                                            compact
                                        />
                                        <PitchJerseyNode
                                            x={17}
                                            y={70}
                                            number={3}
                                            name="A. Clarke"
                                            compact
                                        />
                                        <PitchJerseyNode
                                            x={38}
                                            y={73}
                                            number={5}
                                            name="D. Foster"
                                            isCaptain
                                            compact
                                        />
                                        <PitchJerseyNode
                                            x={62}
                                            y={73}
                                            number={6}
                                            name="R. Bennett"
                                            compact
                                        />
                                        <PitchJerseyNode
                                            x={83}
                                            y={70}
                                            number={2}
                                            name="L. Reid"
                                            compact
                                        />
                                        <PitchJerseyNode
                                            x={50}
                                            y={53}
                                            number={4}
                                            name="T. Hughes"
                                            compact
                                        />
                                        <PitchJerseyNode
                                            x={28}
                                            y={42}
                                            number={8}
                                            name="C. Gallagher"
                                            compact
                                        />
                                        <PitchJerseyNode
                                            x={72}
                                            y={42}
                                            number={10}
                                            name="D. Sterling"
                                            compact
                                        />
                                        <PitchJerseyNode
                                            x={20}
                                            y={19}
                                            number={11}
                                            name="E. Brooks"
                                            compact
                                        />
                                        <PitchJerseyNode
                                            x={50}
                                            y={14}
                                            number={9}
                                            name="M. Vance"
                                            compact
                                        />
                                        <PitchJerseyNode
                                            x={80}
                                            y={19}
                                            number={7}
                                            name="O. Grant"
                                            compact
                                        />
                                    </RealisticPitchMarkings>
                                </div>

                                <div className="bg-white rounded-xl p-2.5 border border-neutral-200/90 text-[10px] space-y-1.5">
                                    <div className="flex items-center justify-between">
                                        <span className="font-black text-neutral-900 uppercase text-[8px]">
                                            Bench (5 Selected)
                                        </span>
                                        <span className="text-[8px] font-bold text-emerald-700">
                                            16 Squad Ready
                                        </span>
                                    </div>
                                    <div className="flex flex-wrap gap-1">
                                        {["12 Henderson", "14 Cole", "15 Palmer", "16 Murray", "17 Bello"].map(
                                            (subName) => (
                                                <span
                                                    key={subName}
                                                    className="px-1.5 py-0.5 rounded bg-neutral-100 text-neutral-700 font-semibold text-[8px]"
                                                >
                                                    {subName}
                                                </span>
                                            )
                                        )}
                                    </div>
                                    <div className="flex items-center justify-between pt-1 border-t border-neutral-100 text-neutral-800 font-bold text-[9px]">
                                        <span>Capt: D. Foster</span>
                                        <span>Pens: M. Vance</span>
                                    </div>
                                </div>

                                <div className="grid grid-cols-2 gap-1.5">
                                    <span className="py-1.5 rounded-lg bg-emerald-600 text-white font-bold text-[9px] text-center">
                                        Share to WhatsApp
                                    </span>
                                    <span className="py-1.5 rounded-lg bg-neutral-900 text-white font-bold text-[9px] text-center">
                                        Save XI Graphic
                                    </span>
                                </div>
                            </div>
                        </RealisticPhoneMockup>

                        {/* PHONE 3: Mobile Training & Attendance */}
                        <RealisticPhoneMockup
                            activeBottomTab="training"
                            title="Training Attendance"
                            subtitle="Streaks, last 5 sessions & commitment %"
                        >
                            <div className="h-10 bg-[#171717] text-white px-3.5 flex items-center justify-between border-t border-white/[0.06] shrink-0">
                                <div className="flex items-center gap-2">
                                    <ClipboardCheck className="w-3.5 h-3.5 text-emerald-400" />
                                    <span className="font-bold text-xs">Training</span>
                                </div>
                                <span className="px-2 py-0.5 rounded bg-emerald-600 text-[9px] font-bold">
                                    86% Avg
                                </span>
                            </div>

                            <div className="p-3 space-y-2.5 flex-1 flex flex-col justify-between">
                                <div className="space-y-2">
                                    <div className="bg-emerald-50/90 border border-emerald-200 rounded-xl p-2.5">
                                        <div className="flex items-center justify-between text-[9px] font-black text-emerald-800">
                                            <span>THU 12 NOV • 19:30</span>
                                            <span>18 GOING</span>
                                        </div>
                                        <div className="text-[11px] font-black text-neutral-900 mt-0.5">
                                            Set Pieces &amp; Rest Defence
                                        </div>
                                    </div>

                                    <div className="bg-white rounded-xl border border-neutral-200/90 divide-y divide-neutral-100">
                                        {[
                                            {
                                                name: "Harrison Cole",
                                                streak: "🔥 9",
                                                last5: ["✓", "✓", "✓", "✓", "✓"],
                                                pct: "94%",
                                            },
                                            {
                                                name: "Dan Foster",
                                                streak: "🔥 6",
                                                last5: ["✓", "✓", "L", "✓", "✓"],
                                                pct: "94%",
                                            },
                                            {
                                                name: "Jordan Mercer",
                                                streak: "🔥 5",
                                                last5: ["✓", "✓", "✓", "✓", "✓"],
                                                pct: "89%",
                                            },
                                            {
                                                name: "Marcus Vance",
                                                streak: "🔥 4",
                                                last5: ["✓", "–", "✓", "✓", "✓"],
                                                pct: "83%",
                                            },
                                            {
                                                name: "Callum Gallagher",
                                                streak: "🔥 4",
                                                last5: ["✓", "✓", "–", "✓", "✓"],
                                                pct: "83%",
                                            },
                                        ].map((p) => (
                                            <div
                                                key={p.name}
                                                className="px-2.5 py-2 flex items-center justify-between text-[10px]"
                                            >
                                                <div>
                                                    <div className="font-bold text-neutral-900 flex items-center gap-1">
                                                        <span>{p.name}</span>
                                                        <span className="text-[8px] px-1 rounded bg-orange-50 text-orange-700 font-black">
                                                            {p.streak}
                                                        </span>
                                                    </div>
                                                    <div className="flex items-center gap-0.5 mt-1">
                                                        {p.last5.map((s, idx) => (
                                                            <span
                                                                key={idx}
                                                                className={`w-3.5 h-3.5 rounded text-[7px] font-black flex items-center justify-center ${
                                                                    s === "✓"
                                                                        ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                                                        : s === "L"
                                                                        ? "bg-amber-50 text-amber-700 border border-amber-200"
                                                                        : "bg-neutral-100 text-neutral-400 border border-neutral-200"
                                                                }`}
                                                            >
                                                                {s}
                                                            </span>
                                                        ))}
                                                    </div>
                                                </div>
                                                <span className="font-black text-emerald-700 text-[11px]">
                                                    {p.pct}
                                                </span>
                                            </div>
                                        ))}
                                    </div>
                                </div>

                                <div className="py-1.5 rounded-lg bg-emerald-600 text-white font-bold text-[9px] text-center">
                                    ✓ Save Thursday Register
                                </div>
                            </div>
                        </RealisticPhoneMockup>
                    </div>
                </section>

                {/* =================================================================
                    SECTION 3B: JANUARY 2027 OFFICIAL LAUNCH WAITLIST (#waitlist)
                ================================================================= */}
                <section
                    id="waitlist"
                    className="py-16 sm:py-24 border-t border-white/[0.07] px-4 sm:px-6 lg:px-8 scroll-mt-20"
                >
                    <div className="max-w-3xl mx-auto">
                        <div className="rounded-3xl bg-gradient-to-b from-[#131b31] via-[#0d1323] to-[#0a0f1c] border border-white/15 p-6 sm:p-10 shadow-2xl">
                            <div className="text-center max-w-xl mx-auto mb-8">
                                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-red-500/15 border border-red-500/30 text-red-300 text-xs font-extrabold uppercase tracking-wider mb-3">
                                    <Sparkles className="w-3.5 h-3.5 text-red-400" />
                                    <span>Official Launch • January 2027</span>
                                </div>
                                <h2 className="text-3xl sm:text-4xl font-black tracking-tight text-white">
                                    Join the January Early Access Waitlist
                                </h2>
                                <p className="mt-3 text-sm sm:text-base text-neutral-300 leading-relaxed">
                                    We&apos;re onboarding our first wave of grassroots and semi-pro clubs in January for the second half of the season. Drop your club details below for priority access — paste your league link and we&apos;ll pre-load your table &amp; next opponent ahead of launch.
                                </p>
                            </div>

                            {wlDone ? (
                                <div className="rounded-2xl bg-emerald-500/10 border border-emerald-500/35 p-6 text-center space-y-4 max-w-xl mx-auto">
                                    <div className="space-y-2">
                                        <CheckCircle2 className="w-8 h-8 text-emerald-400 mx-auto" />
                                        <h3 className="text-xl font-black text-white">
                                            {wlClub.trim()} is on the January Launch List!
                                        </h3>
                                        <p className="text-xs sm:text-sm text-neutral-300 max-w-md mx-auto">
                                            {wlEmailSent ? (
                                                <>
                                                    We&apos;ve sent a confirmation email to{" "}
                                                    <strong className="text-white">{wlEmail.trim()}</strong>. Keep an eye out for your priority launch invite.
                                                </>
                                            ) : (
                                                <>
                                                    Your club details went straight into the{" "}
                                                    <strong className="text-white">ClubFlow Inbox</strong> — we&apos;ll reach out to{" "}
                                                    <strong className="text-white">{wlEmail.trim()}</strong> with your priority launch invite.
                                                </>
                                            )}
                                        </p>
                                    </div>

                                    <div className="rounded-xl border border-white/15 bg-[#070b14]/95 p-4 sm:p-5 text-left space-y-3">
                                        <div className="text-[11px] font-extrabold uppercase tracking-wider text-amber-400">
                                            ⚡ Want Your Club Preview Built in 24 Hours?
                                        </div>
                                        {wlFollowUpSent ? (
                                            <div className="space-y-1.5">
                                                <p className="text-xs font-bold text-emerald-300">
                                                    ✓ Priority preview request received for {wlClub.trim()}!
                                                </p>
                                                <p className="text-xs text-neutral-400">
                                                    We&apos;ll send your custom preview and early access details straight to <strong className="text-white">{wlEmail.trim()}</strong>.
                                                </p>
                                                <button
                                                    type="button"
                                                    onClick={() => setWlFollowUpSent(false)}
                                                    className="text-[11px] font-bold text-red-400 hover:text-red-300 underline cursor-pointer"
                                                >
                                                    Add another note
                                                </button>
                                            </div>
                                        ) : (
                                            <form onSubmit={handleInlineFollowUpSubmit} className="space-y-3">
                                                <p className="text-xs text-neutral-300 leading-relaxed">
                                                    We&apos;re hand-building the first 25 clubs ahead of January. Tap what matters most below (or drop your league &amp; division) to jump the queue and get{" "}
                                                    <strong className="text-white">{wlClub.trim()}&apos;s</strong> live table &amp; next opponent scouting card sent over early:
                                                </p>

                                                {wlError && (
                                                    <div className="rounded-lg bg-rose-500/15 border border-rose-500/35 px-3 py-1.5 text-[11px] font-semibold text-rose-300">
                                                        {wlError}
                                                    </div>
                                                )}

                                                <div className="flex flex-wrap gap-1.5">
                                                    {WAITLIST_QUICK_TOPICS.map((topic) => {
                                                        const active = wlSelectedTopics.includes(topic);
                                                        return (
                                                            <button
                                                                key={topic}
                                                                type="button"
                                                                onClick={() => {
                                                                    setWlError("");
                                                                    toggleWlTopic(topic);
                                                                }}
                                                                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition-all cursor-pointer text-left ${
                                                                    active
                                                                        ? "bg-red-600/25 border-red-500 text-white shadow-sm"
                                                                        : "bg-[#0B101D] border-white/12 text-neutral-300 hover:border-white/30 hover:text-white"
                                                                }`}
                                                            >
                                                                {active ? `✓ ${topic}` : topic}
                                                            </button>
                                                        );
                                                    })}
                                                </div>

                                                <textarea
                                                    rows={2}
                                                    value={wlFollowUp}
                                                    onChange={(e) => {
                                                        setWlError("");
                                                        setWlFollowUp(e.target.value);
                                                    }}
                                                    placeholder="Optional: Tell us your league & division (e.g. Combined Counties Prem North) or ask a quick question..."
                                                    className="w-full p-2.5 rounded-xl bg-[#0B101D] border border-white/15 text-xs text-white placeholder:text-neutral-500 focus:outline-none focus:border-red-500 resize-none"
                                                />
                                                <button
                                                    type="submit"
                                                    disabled={wlFollowUpSending}
                                                    className="w-full h-10 rounded-xl bg-red-600 hover:bg-red-500 text-white font-bold text-xs inline-flex items-center justify-center gap-1.5 shadow-md shadow-red-600/20 transition-all cursor-pointer"
                                                >
                                                    {wlFollowUpSending ? "Requesting Early Preview..." : "Request Early Club Preview →"}
                                                </button>
                                            </form>
                                        )}
                                    </div>
                                </div>
                            ) : (
                                <form onSubmit={handleInlineWaitlistSubmit} className="space-y-4 max-w-xl mx-auto relative">
                                    <input
                                        type="text"
                                        name="website"
                                        value={wlHoneypot}
                                        onChange={(e) => setWlHoneypot(e.target.value)}
                                        tabIndex={-1}
                                        autoComplete="off"
                                        aria-hidden="true"
                                        className="absolute -left-[9999px] opacity-0 pointer-events-none h-0 w-0"
                                    />
                                    {wlError && (
                                        <div className="rounded-xl bg-rose-500/15 border border-rose-500/35 px-4 py-2.5 text-xs font-semibold text-rose-300">
                                            {wlError}
                                        </div>
                                    )}

                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                                        <div className="space-y-1.5">
                                            <label className="block text-xs font-bold text-neutral-300">
                                                Club Name <span className="text-red-400">*</span>
                                            </label>
                                            <input
                                                type="text"
                                                required
                                                value={wlClub}
                                                onChange={(e) => setWlClub(e.target.value)}
                                                placeholder="e.g. Broadfields United FC"
                                                className="w-full h-11 px-3.5 rounded-xl bg-[#070b14] border border-white/15 text-sm text-white placeholder:text-neutral-500 focus:outline-none focus:border-red-500"
                                            />
                                        </div>
                                        <div className="space-y-1.5">
                                            <label className="block text-xs font-bold text-neutral-300">
                                                Your Name
                                            </label>
                                            <input
                                                type="text"
                                                value={wlName}
                                                onChange={(e) => setWlName(e.target.value)}
                                                placeholder="e.g. Danny Smith"
                                                className="w-full h-11 px-3.5 rounded-xl bg-[#070b14] border border-white/15 text-sm text-white placeholder:text-neutral-500 focus:outline-none focus:border-red-500"
                                            />
                                        </div>
                                    </div>

                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                                        <div className="space-y-1.5">
                                            <label className="block text-xs font-bold text-neutral-300">
                                                Email Address <span className="text-red-400">*</span>
                                            </label>
                                            <input
                                                type="email"
                                                required
                                                value={wlEmail}
                                                onChange={(e) => setWlEmail(e.target.value)}
                                                placeholder="manager@club.com"
                                                className="w-full h-11 px-3.5 rounded-xl bg-[#070b14] border border-white/15 text-sm text-white placeholder:text-neutral-500 focus:outline-none focus:border-red-500"
                                            />
                                        </div>
                                        <div className="space-y-1.5">
                                            <label className="block text-xs font-bold text-neutral-300">
                                                X Handle or WhatsApp{" "}
                                                <span className="text-neutral-500 font-normal">(optional)</span>
                                            </label>
                                            <input
                                                type="text"
                                                value={wlHandle}
                                                onChange={(e) => setWlHandle(e.target.value)}
                                                placeholder="@yourclub or 07..."
                                                className="w-full h-11 px-3.5 rounded-xl bg-[#070b14] border border-white/15 text-sm text-white placeholder:text-neutral-500 focus:outline-none focus:border-red-500"
                                            />
                                        </div>
                                    </div>

                                    <div className="space-y-1.5">
                                        <label className="block text-xs font-bold text-neutral-300">
                                            FA Full-Time / Mitoo / League Link{" "}
                                            <span className="text-neutral-500 font-normal">
                                                (optional — pre-loads your table &amp; next opponent)
                                            </span>
                                        </label>
                                        <input
                                            type="text"
                                            value={wlLeagueUrl}
                                            onChange={(e) => setWlLeagueUrl(e.target.value)}
                                            placeholder="https://fulltime.thefa.com/..."
                                            className="w-full h-11 px-3.5 rounded-xl bg-[#070b14] border border-white/15 text-sm text-white placeholder:text-neutral-500 focus:outline-none focus:border-red-500"
                                        />
                                    </div>

                                    <div className="space-y-1.5">
                                        <label className="block text-xs font-bold text-neutral-300">
                                            Message or Question{" "}
                                            <span className="text-neutral-500 font-normal">
                                                (optional — goes straight to the ClubFlow Inbox)
                                            </span>
                                        </label>
                                        <textarea
                                            rows={3}
                                            value={wlMessage}
                                            onChange={(e) => setWlMessage(e.target.value)}
                                            placeholder="Tell us about your club, ask a question, or request a custom preview of your division..."
                                            className="w-full p-3.5 rounded-xl bg-[#070b14] border border-white/15 text-sm text-white placeholder:text-neutral-500 focus:outline-none focus:border-red-500 resize-none"
                                        />
                                    </div>

                                    <button
                                        type="submit"
                                        disabled={wlLoading}
                                        className="w-full h-12 rounded-xl bg-red-600 hover:bg-red-500 text-white font-bold text-sm inline-flex items-center justify-center gap-2 shadow-lg shadow-red-600/25 transition-all cursor-pointer"
                                    >
                                        <span>
                                            {wlLoading
                                                ? "Reserving your spot..."
                                                : "Join January Launch Waitlist"}
                                        </span>
                                        {!wlLoading && <ArrowRight className="w-4 h-4" />}
                                    </button>

                                    <p className="text-[11px] text-neutral-400 text-center leading-relaxed">
                                        By joining the waitlist, you agree to receive ClubFlow launch updates and accept our{" "}
                                        <Link href="/terms" className="text-neutral-300 underline hover:text-white">
                                            Terms of Service
                                        </Link>{" "}
                                        and{" "}
                                        <Link href="/privacy" className="text-neutral-300 underline hover:text-white">
                                            UK GDPR Privacy Policy
                                        </Link>
                                        . Unsubscribe anytime.
                                    </p>
                                </form>
                            )}
                        </div>
                    </div>
                </section>

                {/* =================================================================
                    SECTION 4: FREQUENTLY ASKED QUESTIONS (#faq)
                ================================================================= */}
                <section
                    id="faq"
                    className="py-16 sm:py-24 border-t border-white/[0.07] bg-[#080c17]/60"
                >
                    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
                        <div className="text-center mb-12">
                            <div className="text-xs font-bold uppercase tracking-widest text-red-500 mb-2">
                                Frequently Asked Questions
                            </div>
                            <h2 className="text-3xl sm:text-4xl font-black tracking-tight text-white">
                                Everything you need to know before getting started
                            </h2>
                        </div>

                        <div className="space-y-3">
                            {FAQ_ITEMS.map((item, index) => {
                                const isOpen = openFaqIndex === index;
                                return (
                                    <div
                                        key={item.q}
                                        className="rounded-2xl bg-[#0d1323] border border-white/10 overflow-hidden"
                                    >
                                        <button
                                            type="button"
                                            onClick={() =>
                                                setOpenFaqIndex(isOpen ? null : index)
                                            }
                                            className="w-full px-6 py-4 text-left flex items-center justify-between gap-4 cursor-pointer"
                                        >
                                            <span className="text-sm sm:text-base font-bold text-white">
                                                {item.q}
                                            </span>
                                            <ChevronDown
                                                className={`w-4 h-4 text-neutral-400 shrink-0 transition-transform ${
                                                    isOpen ? "rotate-180 text-white" : ""
                                                }`}
                                            />
                                        </button>
                                        {isOpen && (
                                            <div className="px-6 pb-5 text-sm text-neutral-400 leading-relaxed border-t border-white/[0.06] pt-3">
                                                {item.a}
                                            </div>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                </section>

                {/* =================================================================
                    SECTION 5: FINAL CALL TO ACTION
                ================================================================= */}
                <section className="py-16 sm:py-24 border-t border-white/[0.07] px-4 sm:px-6 lg:px-8">
                    <div className="max-w-5xl mx-auto rounded-3xl bg-gradient-to-br from-[#131b31] via-[#0e1425] to-[#1a0c14] border border-white/15 p-8 sm:p-14 text-center shadow-2xl">
                        <h2 className="text-3xl sm:text-5xl font-black tracking-tight text-white">
                            Want your club ready for January?
                        </h2>
                        <p className="mt-4 text-base sm:text-lg text-neutral-300 max-w-2xl mx-auto">
                            Join the January 2027 early access waitlist — bring your opposition scouting, squad availability, matchday lineups, subs, and playing budget into one hub.
                        </p>
                        <div className="mt-8 flex flex-col sm:flex-row items-center justify-center gap-3.5">
                            <a
                                href="#waitlist"
                                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-8 py-4 rounded-xl bg-red-600 hover:bg-red-500 text-white font-bold text-base shadow-xl shadow-red-600/25 transition-all"
                            >
                                <span>Join January Waitlist</span>
                                <ArrowRight className="w-4 h-4" />
                            </a>
                            <Link
                                href="/login"
                                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-8 py-4 rounded-xl bg-white/5 hover:bg-white/10 text-white font-semibold text-base border border-white/10 transition-all"
                            >
                                <span>Sign In to Existing Club</span>
                            </Link>
                        </div>
                    </div>
                </section>
            </main>

            {/* Footer */}
            <footer className="border-t border-white/[0.08] py-10 px-4 sm:px-6 lg:px-8 bg-[#05070e]">
                <div className="max-w-7xl mx-auto space-y-4">
                    <div className="flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-neutral-500">
                        <div className="flex flex-wrap items-center justify-center gap-2 text-center sm:text-left">
                            <img
                                src="/clubflow-logo.png"
                                alt="ClubFlow"
                                className="w-6 h-6 rounded-full object-cover"
                            />
                            <span className="font-bold text-neutral-300">ClubFlow</span>
                            <span>• Grassroots, Semi-Pro &amp; Academy Football Operations</span>
                        </div>
                        <div className="flex flex-wrap items-center justify-center gap-4 sm:gap-6">
                            <a href="#preview" className="hover:text-neutral-300">
                                Inside the App
                            </a>
                            <a href="#features" className="hover:text-neutral-300">
                                Features
                            </a>
                            <a href="#waitlist" className="hover:text-neutral-300 text-red-400 font-semibold">
                                January Waitlist
                            </a>
                            <a href="#faq" className="hover:text-neutral-300">
                                FAQ
                            </a>
                            <Link href="/privacy" className="hover:text-neutral-300">
                                Privacy Policy
                            </Link>
                            <Link href="/terms" className="hover:text-neutral-300">
                                Terms &amp; DPA
                            </Link>
                            <button
                                type="button"
                                onClick={() => window.dispatchEvent(new Event("open-founder-message"))}
                                className="hover:text-neutral-300 cursor-pointer"
                            >
                                Message Founder
                            </button>
                            <Link href="/login" className="hover:text-neutral-300">
                                Sign In
                            </Link>
                            <a href="#waitlist" className="text-red-400 font-bold hover:text-red-300">
                                Join Waitlist
                            </a>
                        </div>
                    </div>

                    <p className="text-[11px] text-neutral-500/80 text-center sm:text-left leading-relaxed border-t border-white/[0.05] pt-4">
                        ClubFlow is an independent software platform and is not affiliated with, endorsed by, or sponsored by The Football Association (The FA), FA Full-Time, Football Mitoo, Pitching In, or any football league or competition. Playing budget and payment tools are internal record-keeping aids only and do not constitute tax, HMRC, or FA registration advice.
                    </p>
                </div>
            </footer>
            <FounderMessageWidget defaultClubName={heroClubName} sourceTag="homepage" />
        </div>
    );
}