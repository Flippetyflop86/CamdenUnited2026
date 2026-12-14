"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { getAccessibleClubPalette } from "@/context/club-context";
import { FounderMessageWidget } from "@/components/marketing/founder-message-widget";
import {
    ArrowRight,
    Banknote,
    Calendar,
    Check,
    Copy,
    Loader2,
    MapPin,
    Shield,
    Sparkles,
    Trophy,
    Wallet,
} from "lucide-react";

type StandingsRow = {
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
    form?: ("W" | "D" | "L")[];
    is_our_club: boolean;
};

type PreviewFixture = {
    date: string;
    time?: string;
    opponent: string;
    is_home: boolean;
    result: string;
    scoreline?: string | null;
    competition?: string;
};

type ClubPreviewPayload = {
    id: string;
    clubName: string;
    primaryColor: string;
    awayColor?: string;
    logoUrl?: string | null;
    competition?: string;
    location?: string | null;
    leagueUrl?: string | null;
    leaguePosition?: number | null;
    standings: StandingsRow[];
    fixtures: PreviewFixture[];
    createdAt?: string;
};

function ordinal(n: number) {
    const s = ["th", "st", "nd", "rd"];
    const v = n % 100;
    return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

function normalizeTeamMatch(name: string): string {
    return (name || "")
        .toLowerCase()
        .replace(/\b(fc|afc|1st|first|xi|team)\b/g, "")
        .replace(/[^a-z0-9]+/g, " ")
        .trim();
}

export default function ClaimClubPreviewPage() {
    const params = useParams();
    const router = useRouter();
    const previewId = String(params?.previewId || "").trim();

    const [preview, setPreview] = useState<ClubPreviewPayload | null>(null);
    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [activeTab, setActiveTab] = useState<"scout" | "standings" | "fixtures" | "budget">("scout");
    const [selectedRivalName, setSelectedRivalName] = useState<string>("");
    const [copiedPoll, setCopiedPoll] = useState(false);

    const trackPreviewEvent = (action: string) => {
        if (!previewId || typeof window === "undefined") return;
        try {
            const sp = new URLSearchParams(window.location.search);
            const adminTest = sp.get("admin_test") === "1";
            if (adminTest) return;
            const payload = JSON.stringify({
                action,
                to: sp.get("to") || sp.get("who") || undefined,
                src: sp.get("src") || sp.get("utm_source") || undefined,
                referrer: document.referrer || undefined,
                adminTest,
            });
            if (navigator.sendBeacon) {
                const blob = new Blob([payload], { type: "application/json" });
                navigator.sendBeacon(`/api/public/club-preview/${encodeURIComponent(previewId)}`, blob);
            } else {
                fetch(`/api/public/club-preview/${encodeURIComponent(previewId)}`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: payload,
                    keepalive: true,
                }).catch(() => {});
            }
        } catch {}
    };

    useEffect(() => {
        if (!previewId) return;
        let cancelled = false;
        (async () => {
            setIsLoading(true);
            setError(null);
            try {
                const res = await fetch(`/api/public/club-preview/${encodeURIComponent(previewId)}`);
                const data = await res.json().catch(() => null);
                if (!res.ok || !data?.success || !data?.preview) {
                    if (!cancelled) {
                        setError(data?.error || "This club preview link could not be loaded.");
                    }
                    return;
                }
                if (!cancelled) {
                    const p: ClubPreviewPayload = data.preview;
                    setPreview(p);
                    trackPreviewEvent("opened");
                    if (p.standings && p.standings.length > 1) {
                        setActiveTab("scout");
                    } else if (p.fixtures && p.fixtures.length > 0) {
                        setActiveTab("fixtures");
                    } else {
                        setActiveTab("budget");
                    }
                }
            } catch {
                if (!cancelled) setError("Could not reach the preview server. Please try again.");
            } finally {
                if (!cancelled) setIsLoading(false);
            }
        })();
        return () => {
            cancelled = true;
        };
    }, [previewId]);

    const palette = useMemo(
        () => getAccessibleClubPalette(preview?.primaryColor || "#dc2626"),
        [preview?.primaryColor]
    );

    const todayIso = new Date().toISOString().split("T")[0];
    const upcomingFixtures = useMemo(
        () =>
            (preview?.fixtures || [])
                .filter((f) => f.result === "Pending" || f.date >= todayIso)
                .sort((a, b) => a.date.localeCompare(b.date)),
        [preview?.fixtures, todayIso]
    );
    const recentResults = useMemo(
        () =>
            (preview?.fixtures || [])
                .filter((f) => f.scoreline && f.result !== "Pending")
                .sort((a, b) => b.date.localeCompare(a.date))
                .slice(0, 6),
        [preview?.fixtures]
    );

    const nextFixture = upcomingFixtures[0] || null;

    const standings = preview?.standings || [];
    const totalTeams = standings.length;
    const hasGoals = standings.some((r) => (r.goals_for || 0) > 0 || (r.goals_against || 0) > 0);
    const ourRow = standings.find((r) => r.is_our_club);

    // PPG ranking map across division
    const ppgRankMap = useMemo(() => {
        const sorted = [...standings].sort((a, b) => {
            const ppgA = a.played > 0 ? a.points / a.played : 0;
            const ppgB = b.played > 0 ? b.points / b.played : 0;
            return ppgB - ppgA || b.points - a.points || b.goal_difference - a.goal_difference;
        });
        const map = new Map<string, number>();
        sorted.forEach((r, idx) => map.set(r.team_name, idx + 1));
        return map;
    }, [standings]);

    const rivalRows = useMemo(
        () => standings.filter((r) => !r.is_our_club),
        [standings]
    );

    // Auto-select next opponent (or closest rival in table) for Opposition Scout
    useEffect(() => {
        if (selectedRivalName || rivalRows.length === 0) return;
        if (nextFixture?.opponent) {
            const targetNorm = normalizeTeamMatch(nextFixture.opponent);
            const matched = rivalRows.find((r) => {
                const rn = normalizeTeamMatch(r.team_name);
                return rn === targetNorm || (targetNorm.length >= 4 && (rn.includes(targetNorm) || targetNorm.includes(rn)));
            });
            if (matched) {
                setSelectedRivalName(matched.team_name);
                return;
            }
        }
        if (ourRow) {
            const adjacent =
                rivalRows.find((r) => r.position === ourRow.position - 1) ||
                rivalRows.find((r) => r.position === ourRow.position + 1);
            if (adjacent) {
                setSelectedRivalName(adjacent.team_name);
                return;
            }
        }
        setSelectedRivalName(rivalRows[0].team_name);
    }, [rivalRows, nextFixture, ourRow, selectedRivalName]);

    const scoutedRival = useMemo(
        () =>
            rivalRows.find((r) => r.team_name === selectedRivalName) ||
            rivalRows[0] ||
            null,
        [rivalRows, selectedRivalName]
    );

    const scoutCardInsights = useMemo(() => {
        if (!scoutedRival) return null;
        const p = scoutedRival.played || 0;
        const ppg = p > 0 ? scoutedRival.points / p : 0;
        const ppgRank = ppgRankMap.get(scoutedRival.team_name) || scoutedRival.position;
        const gpg = p > 0 ? scoutedRival.goals_for / p : 0;
        const gapg = p > 0 ? scoutedRival.goals_against / p : 0;
        const winPct = p > 0 ? Math.round((scoutedRival.won / p) * 100) : 0;

        // Objective Season Rating (scaled 38–96 from PPG & GD/game)
        const gdPerGame = p > 0 ? scoutedRival.goal_difference / p : 0;
        const rawRating = Math.round(44 + (ppg / 3) * 44 + Math.max(-8, Math.min(8, gdPerGame * 3)));
        const seasonRating = p >= 3 ? Math.max(38, Math.min(96, rawRating)) : null;

        const strengths: string[] = [];
        const vulnerabilities: string[] = [];

        if (p >= 3) {
            if (ppg >= 2.0) {
                strengths.push(
                    `Averaging ${ppg.toFixed(2)} PPG (#${ppgRank} PPG in division) with a ${winPct}% win rate`
                );
            } else if (winPct >= 50) {
                strengths.push(`Won ${scoutedRival.won} of ${p} league matches (${winPct}% win rate)`);
            }

            if (hasGoals && gpg >= 2.0) {
                strengths.push(
                    `High-scoring attack — ${scoutedRival.goals_for} goals in ${p} games (${gpg.toFixed(2)}/game)`
                );
            }
            if (hasGoals && gapg <= 1.15) {
                strengths.push(
                    `Tight defensively — only ${scoutedRival.goals_against} conceded in ${p} games (${gapg.toFixed(2)}/game)`
                );
            }

            const droppedGames = scoutedRival.drawn + scoutedRival.lost;
            if (scoutedRival.lost >= Math.ceil(p * 0.4)) {
                vulnerabilities.push(
                    `Beaten in ${scoutedRival.lost} of ${p} league games (${Math.round(
                        (scoutedRival.lost / p) * 100
                    )}% loss rate)`
                );
            } else if (droppedGames >= Math.ceil(p * 0.45)) {
                vulnerabilities.push(
                    `Dropped points in ${droppedGames} of ${p} league matches (${scoutedRival.drawn}D ${scoutedRival.lost}L)`
                );
            }

            if (hasGoals && gapg >= 1.75) {
                vulnerabilities.push(
                    `Conceding ${gapg.toFixed(2)} goals per game (${scoutedRival.goals_against} conceded across ${p} fixtures)`
                );
            }
            if (hasGoals && gpg <= 1.25) {
                vulnerabilities.push(
                    `Low scoring output — ${ gpg.toFixed(2) } goals per game (${scoutedRival.goals_for} scored in ${p})`
                );
            }
        }

        return {
            ppg,
            ppgRank,
            gpg,
            gapg,
            seasonRating,
            strengths,
            vulnerabilities,
            notEnoughGames: p < 3,
        };
    }, [scoutedRival, ppgRankMap, hasGoals]);

    const sampleWhatsAppMessage = useMemo(() => {
        const cName = preview?.clubName || "Our Club";
        const opp = nextFixture?.opponent || scoutedRival?.team_name || "Saturday's Opposition";
        const dateLabel = nextFixture?.date
            ? new Date(`${nextFixture.date}T12:00:00`).toLocaleDateString("en-GB", {
                  weekday: "short",
                  day: "numeric",
                  month: "short",
              })
            : "Next Matchday";
        const ko = nextFixture?.time || "15:00";
        const venue = nextFixture
            ? nextFixture.is_home
                ? `Home${preview?.location ? ` (${preview.location})` : ""}`
                : "Away"
            : preview?.location || "Home";
        const comp = nextFixture?.competition || preview?.competition || "League";
        return `⚽ *${cName} — Matchday Availability*\n🆚 vs ${opp} (${venue})\n📅 ${dateLabel} • KO ${ko} (Meet 60m before)\n🏆 ${comp}\n\nReply with your availability:\n✅ Available\n❌ Unavailable\n⚠️ 50/50`;
    }, [preview, nextFixture, scoutedRival]);

    const handleClaimWorkspace = () => {
        if (!preview) return;
        trackPreviewEvent("clicked_claim");
        try {
            localStorage.setItem("clubflow_claimed_preview", JSON.stringify(preview));
        } catch {}
        router.push(
            `/signup?club=${encodeURIComponent(preview.clubName)}&claim=${encodeURIComponent(preview.id)}`
        );
    };

    const handleCopySamplePoll = async () => {
        try {
            await navigator.clipboard.writeText(sampleWhatsAppMessage);
            trackPreviewEvent("copied_poll");
            setCopiedPoll(true);
            setTimeout(() => setCopiedPoll(false), 2500);
        } catch {}
    };

    if (isLoading) {
        return (
            <div className="min-h-screen bg-[#060911] text-white flex flex-col items-center justify-center gap-3 p-6">
                <Loader2 className="w-8 h-8 animate-spin text-red-500" />
                <p className="text-sm font-semibold text-neutral-300">Loading live club preview...</p>
            </div>
        );
    }

    if (error || !preview) {
        return (
            <div className="min-h-screen bg-[#060911] text-white flex flex-col items-center justify-center p-6 text-center">
                <div className="max-w-md rounded-2xl bg-[#0d1323] border border-white/10 p-8 space-y-4">
                    <Shield className="w-10 h-10 text-red-500 mx-auto" />
                    <h1 className="text-xl font-black">Preview Not Found</h1>
                    <p className="text-sm text-neutral-400">{error || "This preview link is no longer available."}</p>
                    <Link
                        href="/signup"
                        className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-red-600 hover:bg-red-500 text-white font-bold text-sm"
                    >
                        <span>Join January Launch Waitlist</span>
                        <ArrowRight className="w-4 h-4" />
                    </Link>
                </div>
            </div>
        );
    }

    return (
        <div className="min-h-screen bg-[#060911] text-white pb-20">
            {/* Top Sticky Header */}
            <header className="sticky top-0 z-40 border-b border-white/10 bg-[#060911]/90 backdrop-blur-xl">
                <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
                    <Link href="/" className="flex items-center gap-2.5">
                        <img
                            src="/clubflow-logo.png"
                            alt="ClubFlow"
                            className="w-8 h-8 rounded-full object-cover border border-white/15"
                        />
                        <span className="font-black text-base tracking-tight">ClubFlow</span>
                    </Link>

                    <div className="flex items-center gap-2.5">
                        <span className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/25 text-emerald-400 text-xs font-bold">
                            <Sparkles className="w-3.5 h-3.5" />
                            Built for {preview.clubName}
                        </span>
                        <button
                            type="button"
                            onClick={handleClaimWorkspace}
                            style={{
                                backgroundColor: palette.buttonBgHex,
                                color: palette.buttonTextHex,
                            }}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl font-extrabold text-xs sm:text-sm shadow-lg transition-transform hover:scale-[1.01] cursor-pointer"
                        >
                            <span>Reserve for January</span>
                            <ArrowRight className="w-4 h-4" />
                        </button>
                    </div>
                </div>
            </header>

            <main className="max-w-6xl mx-auto px-4 sm:px-6 pt-8 sm:pt-12 space-y-8">
                {/* Club Hero Banner */}
                <div className="rounded-3xl border border-white/15 bg-gradient-to-br from-[#101729] via-[#0b101d] to-[#080c16] p-6 sm:p-10 shadow-2xl relative overflow-hidden">
                    <div
                        className="absolute -top-24 -right-24 w-72 h-72 rounded-full blur-[110px] opacity-30 pointer-events-none"
                        style={{ backgroundColor: preview.primaryColor }}
                    />

                    <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
                        <div className="flex items-start sm:items-center gap-4">
                            {preview.logoUrl ? (
                                <img
                                    src={preview.logoUrl}
                                    alt={preview.clubName}
                                    className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl object-contain bg-white/5 border border-white/15 p-1.5 shrink-0"
                                />
                            ) : (
                                <div
                                    style={{
                                        backgroundColor: palette.buttonBgHex,
                                        color: palette.buttonTextHex,
                                    }}
                                    className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl font-black text-2xl sm:text-3xl flex items-center justify-center shadow-lg shrink-0"
                                >
                                    {preview.clubName
                                        .split(/\s+/)
                                        .slice(0, 2)
                                        .map((w) => w[0])
                                        .join("")
                                        .toUpperCase()}
                                </div>
                            )}

                            <div className="space-y-1.5">
                                <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/10 text-[11px] font-bold text-neutral-200">
                                    <span>Live ClubFlow Preview</span>
                                    {preview.competition ? <span>• {preview.competition}</span> : null}
                                </div>
                                <h1 className="text-2xl sm:text-4xl font-black tracking-tight text-white">
                                    {preview.clubName}
                                </h1>
                                <div className="flex flex-wrap items-center gap-3 text-xs text-neutral-400">
                                    {ourRow && (
                                        <span className="font-bold text-white">
                                            Currently {ordinal(ourRow.position)} ({ourRow.points} pts from {ourRow.played} games)
                                        </span>
                                    )}
                                    {preview.location && (
                                        <span className="inline-flex items-center gap-1">
                                            <MapPin className="w-3.5 h-3.5" />
                                            {preview.location}
                                        </span>
                                    )}
                                    {rivalRows.length > 0 && (
                                        <span>• {rivalRows.length} division opponents ready to scout</span>
                                    )}
                                </div>
                            </div>
                        </div>

                        <div className="flex flex-col sm:flex-row lg:flex-col items-stretch sm:items-center lg:items-end gap-2.5 shrink-0">
                            <button
                                type="button"
                                onClick={handleClaimWorkspace}
                                style={{
                                    backgroundColor: palette.buttonBgHex,
                                    color: palette.buttonTextHex,
                                }}
                                className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl font-black text-sm shadow-xl transition-transform hover:scale-[1.01] cursor-pointer"
                            >
                                <span>Reserve {preview.clubName} for January Launch</span>
                                <ArrowRight className="w-4 h-4" />
                            </button>
                            <span className="text-[11px] text-neutral-400 text-center lg:text-right">
                                Official Launch January 2027 • Standings, fixtures &amp; opponent scout pre-loaded
                            </span>
                        </div>
                    </div>
                </div>

                {/* Interactive Preview Switcher — Ordered to match the live ClubFlow sidebar */}
                <div className="flex flex-wrap items-center gap-2">
                    <button
                        type="button"
                        onClick={() => {
                            setActiveTab("fixtures");
                            trackPreviewEvent("viewed_fixtures");
                        }}
                        className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold border transition-all cursor-pointer ${
                            activeTab === "fixtures"
                                ? "bg-white text-slate-950 border-white shadow-md"
                                : "bg-[#0d1323] text-neutral-300 border-white/10 hover:text-white"
                        }`}
                    >
                        <Calendar className="w-4 h-4" />
                        <span>
                            Fixtures
                            {preview.fixtures?.length ? ` (${preview.fixtures.length})` : ""}
                        </span>
                    </button>

                    <button
                        type="button"
                        onClick={() => setActiveTab("standings")}
                        className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold border transition-all cursor-pointer ${
                            activeTab === "standings"
                                ? "bg-white text-slate-950 border-white shadow-md"
                                : "bg-[#0d1323] text-neutral-300 border-white/10 hover:text-white"
                        }`}
                    >
                        <Trophy className="w-4 h-4" />
                        <span>League Table{totalTeams > 0 ? ` (${totalTeams})` : ""}</span>
                    </button>

                    <button
                        type="button"
                        onClick={() => {
                            setActiveTab("scout");
                            trackPreviewEvent("viewed_scout");
                        }}
                        className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold border transition-all cursor-pointer ${
                            activeTab === "scout"
                                ? "bg-white text-slate-950 border-white shadow-md"
                                : "bg-[#0d1323] text-neutral-300 border-white/10 hover:text-white"
                        }`}
                    >
                        <Sparkles className="w-4 h-4 text-red-500" />
                        <span>Opposition Scout{rivalRows.length > 0 ? ` (${rivalRows.length})` : ""}</span>
                    </button>

                    <button
                        type="button"
                        onClick={() => {
                            setActiveTab("budget");
                            trackPreviewEvent("viewed_budget");
                        }}
                        className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold border transition-all cursor-pointer ${
                            activeTab === "budget"
                                ? "bg-white text-slate-950 border-white shadow-md"
                                : "bg-[#0d1323] text-neutral-300 border-white/10 hover:text-white"
                        }`}
                    >
                        <Wallet className="w-4 h-4 text-emerald-400" />
                        <span>Budget</span>
                    </button>
                </div>

                {/* TAB 1: LIVE OPPOSITION SCOUT */}
                {activeTab === "scout" && (
                    <div className="space-y-4">
                        {scoutedRival && scoutCardInsights ? (
                            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                                {/* Left 5 Cols: Clickable Division Rivals Selector */}
                                <div className="lg:col-span-5 rounded-2xl border border-white/10 bg-[#0d1323] p-4 space-y-3">
                                    <div className="flex items-center justify-between">
                                        <span className="text-xs font-black uppercase tracking-wider text-neutral-300">
                                            Tap Any Opponent to Scout
                                        </span>
                                        <span className="text-[11px] font-semibold text-neutral-400">
                                            {rivalRows.length} Rivals
                                        </span>
                                    </div>
                                    <div className="space-y-1.5 max-h-[380px] overflow-y-auto pr-1">
                                        {rivalRows.map((r) => {
                                            const isSelected = r.team_name === scoutedRival.team_name;
                                            const rPpg = r.played > 0 ? (r.points / r.played).toFixed(2) : "0.00";
                                            const rPpgRank = ppgRankMap.get(r.team_name) || r.position;
                                            const isNextOpp =
                                                nextFixture &&
                                                normalizeTeamMatch(nextFixture.opponent) ===
                                                    normalizeTeamMatch(r.team_name);

                                            return (
                                                <button
                                                    key={r.team_name}
                                                    type="button"
                                                    onClick={() => {
                                                        setSelectedRivalName(r.team_name);
                                                        trackPreviewEvent("viewed_scout");
                                                    }}
                                                    className={`w-full text-left px-3 py-2.5 rounded-xl border transition-all flex items-center justify-between gap-2 cursor-pointer ${
                                                        isSelected
                                                            ? "bg-white text-slate-950 border-white shadow-md"
                                                            : "bg-white/[0.03] text-white border-white/[0.06] hover:bg-white/[0.07]"
                                                    }`}
                                                >
                                                    <div className="min-w-0">
                                                        <div className="flex items-center gap-1.5 flex-wrap">
                                                            <span className="text-xs font-black">
                                                                #{r.position} {r.team_name}
                                                            </span>
                                                            {isNextOpp && (
                                                                <span className="px-1.5 py-0.2 rounded bg-red-600 text-white text-[9px] font-black uppercase">
                                                                    Next Up
                                                                </span>
                                                            )}
                                                        </div>
                                                        <div
                                                            className={`text-[11px] mt-0.5 font-medium ${
                                                                isSelected ? "text-slate-600" : "text-neutral-400"
                                                            }`}
                                                        >
                                                            {r.points} pts ({r.played}P) • {rPpg} PPG (#{rPpgRank} PPG)
                                                        </div>
                                                    </div>
                                                    <span
                                                        className={`text-[11px] font-extrabold shrink-0 ${
                                                            isSelected ? "text-red-600" : "text-neutral-400"
                                                        }`}
                                                    >
                                                        Scout →
                                                    </span>
                                                </button>
                                            );
                                        })}
                                    </div>
                                </div>

                                {/* Right 7 Cols: Instant Scouting Card */}
                                <div className="lg:col-span-7 rounded-2xl border border-white/15 bg-[#0d1323] p-5 sm:p-6 space-y-5 shadow-xl">
                                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-4 border-b border-white/10">
                                        <div>
                                            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-red-500/15 border border-red-500/30 text-red-300 text-[10px] font-black uppercase">
                                                <Sparkles className="w-3 h-3" /> Instant Opposition Scouting Card
                                            </div>
                                            <h2 className="text-xl sm:text-2xl font-black text-white mt-1.5">
                                                {scoutedRival.team_name}
                                            </h2>
                                            <div className="flex flex-wrap items-center gap-2 mt-1.5 text-xs text-neutral-300 font-semibold">
                                                <span>
                                                    {ordinal(scoutedRival.position)} of {totalTeams}
                                                </span>
                                                <span>•</span>
                                                <span>
                                                    {scoutedRival.played}P ({scoutedRival.won}W {scoutedRival.drawn}D{" "}
                                                    {scoutedRival.lost}L)
                                                </span>
                                                <span>•</span>
                                                <span className="text-amber-300 font-bold">
                                                    {scoutCardInsights.ppg.toFixed(2)} PPG (#
                                                    {scoutCardInsights.ppgRank} PPG)
                                                </span>
                                            </div>
                                        </div>

                                        {scoutCardInsights.seasonRating !== null && (
                                            <div className="px-4 py-2 rounded-2xl bg-[#070b14] border border-white/10 text-center shrink-0 self-start">
                                                <div className="text-[9px] font-bold uppercase tracking-wider text-neutral-400">
                                                    Season Rating
                                                </div>
                                                <div className="text-2xl font-black text-emerald-400">
                                                    {scoutCardInsights.seasonRating}
                                                </div>
                                            </div>
                                        )}
                                    </div>

                                    {/* Key Numbers Row */}
                                    <div className="grid grid-cols-3 gap-2.5 text-center">
                                        <div className="rounded-xl bg-white/[0.04] border border-white/10 p-3">
                                            <div className="text-[10px] font-bold uppercase text-neutral-400">
                                                Points
                                            </div>
                                            <div className="text-lg font-black text-white mt-0.5">
                                                {scoutedRival.points}
                                            </div>
                                        </div>
                                        <div className="rounded-xl bg-white/[0.04] border border-white/10 p-3">
                                            <div className="text-[10px] font-bold uppercase text-neutral-400">
                                                Scored / Gm
                                            </div>
                                            <div className="text-lg font-black text-emerald-400 mt-0.5">
                                                {hasGoals ? scoutCardInsights.gpg.toFixed(2) : "—"}
                                            </div>
                                        </div>
                                        <div className="rounded-xl bg-white/[0.04] border border-white/10 p-3">
                                            <div className="text-[10px] font-bold uppercase text-neutral-400">
                                                Conceded / Gm
                                            </div>
                                            <div className="text-lg font-black text-amber-300 mt-0.5">
                                                {hasGoals ? scoutCardInsights.gapg.toFixed(2) : "—"}
                                            </div>
                                        </div>
                                    </div>

                                    {/* Strengths & Vulnerabilities */}
                                    {scoutCardInsights.notEnoughGames ? (
                                        <div className="rounded-xl bg-white/[0.04] border border-white/10 p-4 text-xs text-neutral-300">
                                            Strengths &amp; dropped-point patterns unlock automatically once an opponent has played 3+ league fixtures.
                                        </div>
                                    ) : (
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                            <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/25 p-3.5 space-y-1.5">
                                                <div className="text-[10px] font-black uppercase tracking-wider text-emerald-300">
                                                    Verified Strengths
                                                </div>
                                                {scoutCardInsights.strengths.length > 0 ? (
                                                    scoutCardInsights.strengths.map((s) => (
                                                        <p key={s} className="text-xs text-neutral-100 leading-snug">
                                                            • {s}
                                                        </p>
                                                    ))
                                                ) : (
                                                    <p className="text-xs text-neutral-300">
                                                        • Balanced mid-table profile across {scoutedRival.played} league games
                                                    </p>
                                                )}
                                            </div>

                                            <div className="rounded-xl bg-rose-500/10 border border-rose-500/25 p-3.5 space-y-1.5">
                                                <div className="text-[10px] font-black uppercase tracking-wider text-rose-300">
                                                    Where They Drop Points
                                                </div>
                                                {scoutCardInsights.vulnerabilities.length > 0 ? (
                                                    scoutCardInsights.vulnerabilities.map((v) => (
                                                        <p key={v} className="text-xs text-neutral-100 leading-snug">
                                                            • {v}
                                                        </p>
                                                    ))
                                                ) : (
                                                    <p className="text-xs text-neutral-300">
                                                        • Few obvious statistical weaknesses ({scoutedRival.lost}L in{" "}
                                                        {scoutedRival.played} games)
                                                    </p>
                                                )}
                                            </div>
                                        </div>
                                    )}

                                    <div className="rounded-xl bg-white/[0.04] border border-white/10 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                        <p className="text-xs text-neutral-300">
                                            Full hub also pulls <strong className="text-white">top goalscorers</strong>,{" "}
                                            <strong className="text-white">ever-present spine</strong>, and{" "}
                                            <strong className="text-white">home vs away PPG splits</strong> for every team.
                                        </p>
                                        <button
                                            type="button"
                                            onClick={handleClaimWorkspace}
                                            style={{
                                                backgroundColor: palette.buttonBgHex,
                                                color: palette.buttonTextHex,
                                            }}
                                            className="px-4 py-2 rounded-xl font-extrabold text-xs shrink-0 cursor-pointer"
                                        >
                                            Reserve for January →
                                        </button>
                                    </div>
                                </div>
                            </div>
                        ) : (
                            <div className="rounded-2xl border border-white/10 bg-[#0d1323] p-8 text-center space-y-3">
                                <Sparkles className="w-8 h-8 text-red-400 mx-auto" />
                                <p className="text-sm font-bold text-white">
                                    Paste {preview.clubName}&apos;s FA Full-Time, Mitoo, or Pitching In link inside ClubFlow to generate instant scouting cards for every opponent in your division.
                                </p>
                            </div>
                        )}
                    </div>
                )}

                {/* TAB 2: LIVE STANDINGS */}
                {activeTab === "standings" && (
                    <div className="space-y-3">
                        {totalTeams > 0 ? (
                            <div className="rounded-2xl border border-white/10 bg-[#0d1323] overflow-hidden shadow-xl">
                                <div className="overflow-x-auto">
                                    <table className="w-full text-xs sm:text-sm text-left">
                                        <thead className="text-[11px] uppercase text-neutral-400 bg-white/[0.03] border-b border-white/10">
                                            <tr>
                                                <th className="px-3 sm:px-4 py-3 font-bold">Pos</th>
                                                <th className="px-3 sm:px-4 py-3 font-bold">Club</th>
                                                <th className="px-2.5 py-3 text-center font-bold">P</th>
                                                <th className="hidden sm:table-cell px-2.5 py-3 text-center font-bold">W</th>
                                                <th className="hidden sm:table-cell px-2.5 py-3 text-center font-bold">D</th>
                                                <th className="hidden sm:table-cell px-2.5 py-3 text-center font-bold">L</th>
                                                {hasGoals && (
                                                    <>
                                                        <th className="hidden md:table-cell px-2.5 py-3 text-center font-bold">GF</th>
                                                        <th className="hidden md:table-cell px-2.5 py-3 text-center font-bold">GA</th>
                                                    </>
                                                )}
                                                <th className="px-2.5 py-3 text-center font-bold">GD</th>
                                                <th className="px-3 py-3 text-center font-bold text-white">Pts</th>
                                                <th className="px-3 py-3 text-center font-bold">Action</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {standings.map((row) => (
                                                <tr
                                                    key={`${row.position}-${row.team_name}`}
                                                    className={`border-b border-white/[0.06] ${
                                                        row.is_our_club ? "bg-white/[0.09]" : ""
                                                    }`}
                                                    style={
                                                        row.is_our_club
                                                            ? { borderLeft: `4px solid ${palette.buttonBgHex}` }
                                                            : undefined
                                                    }
                                                >
                                                    <td className="px-3 sm:px-4 py-2.5 font-bold text-neutral-300">
                                                        {row.position}
                                                    </td>
                                                    <td className="px-3 sm:px-4 py-2.5 font-semibold text-white">
                                                        <div className="flex items-center gap-2 flex-wrap">
                                                            <span className={row.is_our_club ? "font-black" : ""}>
                                                                {row.team_name}
                                                            </span>
                                                            {row.is_our_club && (
                                                                <span
                                                                    style={{
                                                                        backgroundColor: palette.buttonBgHex,
                                                                        color: palette.buttonTextHex,
                                                                    }}
                                                                    className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase"
                                                                >
                                                                    Your Club
                                                                </span>
                                                            )}
                                                        </div>
                                                    </td>
                                                    <td className="px-2.5 py-2.5 text-center text-neutral-300">{row.played}</td>
                                                    <td className="hidden sm:table-cell px-2.5 py-2.5 text-center text-neutral-300">{row.won}</td>
                                                    <td className="hidden sm:table-cell px-2.5 py-2.5 text-center text-neutral-300">{row.drawn}</td>
                                                    <td className="hidden sm:table-cell px-2.5 py-2.5 text-center text-neutral-300">{row.lost}</td>
                                                    {hasGoals && (
                                                        <>
                                                            <td className="hidden md:table-cell px-2.5 py-2.5 text-center text-neutral-400">{row.goals_for}</td>
                                                            <td className="hidden md:table-cell px-2.5 py-2.5 text-center text-neutral-400">{row.goals_against}</td>
                                                        </>
                                                    )}
                                                    <td
                                                        className={`px-2.5 py-2.5 text-center font-mono text-xs font-bold ${
                                                            row.goal_difference > 0
                                                                ? "text-emerald-400"
                                                                : row.goal_difference < 0
                                                                  ? "text-rose-400"
                                                                  : "text-neutral-400"
                                                        }`}
                                                    >
                                                        {row.goal_difference > 0 ? `+${row.goal_difference}` : row.goal_difference}
                                                    </td>
                                                    <td className="px-3 py-2.5 text-center font-black text-white">{row.points}</td>
                                                    <td className="px-3 py-2.5 text-center">
                                                        {!row.is_our_club ? (
                                                            <button
                                                                type="button"
                                                                onClick={() => {
                                                                    setSelectedRivalName(row.team_name);
                                                                    setActiveTab("scout");
                                                                    trackPreviewEvent("viewed_scout");
                                                                }}
                                                                className="text-xs font-bold text-red-400 hover:text-red-300 cursor-pointer"
                                                            >
                                                                Scout →
                                                            </button>
                                                        ) : (
                                                            <span className="text-xs text-neutral-500">—</span>
                                                        )}
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            </div>
                        ) : (
                            <div className="rounded-2xl border border-white/10 bg-[#0d1323] p-8 text-center space-y-3">
                                <Trophy className="w-8 h-8 text-neutral-400 mx-auto" />
                                <p className="text-sm font-bold text-white">
                                    Reserve {preview.clubName}&apos;s workspace to auto-sync your live FA Full-Time, Mitoo, or Pitching In standings.
                                </p>
                            </div>
                        )}
                    </div>
                )}

                {/* TAB 3: FIXTURES & WHATSAPP POLL */}
                {activeTab === "fixtures" && (
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                        <div className="rounded-2xl border border-white/10 bg-[#0d1323] p-5 space-y-4">
                            <div className="flex items-center justify-between">
                                <h3 className="font-black text-base text-white">
                                    1-Click WhatsApp Matchday Availability Poll
                                </h3>
                                <span className="text-[11px] font-bold text-emerald-400">Ready to Copy</span>
                            </div>
                            <pre className="rounded-xl bg-[#070b14] border border-white/10 p-4 text-xs text-neutral-200 whitespace-pre-wrap font-sans leading-relaxed">
                                {sampleWhatsAppMessage}
                            </pre>
                            <button
                                type="button"
                                onClick={handleCopySamplePoll}
                                className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs inline-flex items-center justify-center gap-2 cursor-pointer"
                            >
                                {copiedPoll ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                                <span>{copiedPoll ? "Copied to Clipboard!" : "Test Copy WhatsApp Poll"}</span>
                            </button>
                        </div>

                        <div className="rounded-2xl border border-white/10 bg-[#0d1323] p-5 space-y-4">
                            <h3 className="font-black text-base text-white">
                                Imported Schedule ({upcomingFixtures.length} Upcoming • {recentResults.length} Recent)
                            </h3>
                            {upcomingFixtures.length === 0 && recentResults.length === 0 ? (
                                <p className="text-xs text-neutral-400">
                                    ClubFlow keeps your full league and cup fixture list synced automatically — including postponements and rescheduled dates.
                                </p>
                            ) : (
                                <div className="space-y-2 max-h-[340px] overflow-y-auto pr-1">
                                    {upcomingFixtures.slice(0, 8).map((f, i) => (
                                        <div
                                            key={`up-${i}`}
                                            className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-white/[0.04] border border-white/[0.06] text-xs"
                                        >
                                            <div>
                                                <div className="font-bold text-white">
                                                    {f.is_home ? "vs" : "@"} {f.opponent}
                                                </div>
                                                <div className="text-[11px] text-neutral-400">
                                                    {f.date} • {f.time || "15:00"} • {f.is_home ? "Home" : "Away"}
                                                </div>
                                            </div>
                                            <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 font-bold text-[10px]">
                                                Upcoming
                                            </span>
                                        </div>
                                    ))}
                                    {recentResults.map((r, i) => (
                                        <div
                                            key={`res-${i}`}
                                            className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-white/[0.02] border border-white/[0.05] text-xs"
                                        >
                                            <div>
                                                <div className="font-semibold text-neutral-200">
                                                    {r.is_home ? "vs" : "@"} {r.opponent}
                                                </div>
                                                <div className="text-[11px] text-neutral-500">{r.date}</div>
                                            </div>
                                            <span
                                                className={`px-2 py-0.5 rounded font-black text-[11px] ${
                                                    r.result === "Win"
                                                        ? "bg-emerald-500/20 text-emerald-300"
                                                        : r.result === "Loss"
                                                          ? "bg-rose-500/20 text-rose-300"
                                                          : "bg-amber-500/20 text-amber-300"
                                                }`}
                                            >
                                                {r.result.charAt(0)} {r.scoreline}
                                            </span>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    </div>
                )}

                {/* TAB 4: PLAYING & STAFF BUDGET + BONUSES */}
                {activeTab === "budget" && (
                    <div className="rounded-2xl border border-white/15 bg-[#0d1323] p-5 sm:p-6 space-y-5 shadow-xl">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-white/10">
                            <div>
                                <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[10px] font-black uppercase">
                                    <Banknote className="w-3 h-3" /> Optional Playing &amp; Staff Budget Tab
                                </div>
                                <h3 className="text-xl font-black text-white mt-1.5">
                                    Track Weekly Wages, Matchday Bonuses &amp; Remaining Budget
                                </h3>
                                <p className="text-xs text-neutral-400 mt-0.5">
                                    Pay players or coaching staff? Turn on the Budget tab during setup (or keep it hidden for volunteer grassroots squads).
                                </p>
                            </div>

                            <div className="flex flex-wrap items-center gap-2 shrink-0 text-xs">
                                <div className="px-3 py-2 rounded-xl bg-white/[0.04] border border-white/10">
                                    <div className="text-[10px] text-neutral-400 font-bold">Left This Week</div>
                                    <div className="text-base font-black text-emerald-400">£115.00/wk</div>
                                </div>
                                <div className="px-3 py-2 rounded-xl bg-white/[0.04] border border-white/10">
                                    <div className="text-[10px] text-neutral-400 font-bold">Season Pot Left</div>
                                    <div className="text-base font-black text-white">£13,720.00</div>
                                </div>
                            </div>
                        </div>

                        <div className="divide-y divide-white/10 rounded-xl border border-white/10 bg-[#080c17] overflow-hidden">
                            {[
                                {
                                    name: "Centre Forward (#9)",
                                    role: "ST",
                                    rate: "£60.00 / week",
                                    bonuses: ["+£15 Goal", "+£10 Win"],
                                    paid: "£585.00 paid",
                                    sub: "incl. £105 bonuses",
                                },
                                {
                                    name: "First-Choice Keeper (#1)",
                                    role: "GK",
                                    rate: "£50.00 / week",
                                    bonuses: ["+£15 Clean Sheet", "+£10 Win"],
                                    paid: "£475.00 paid",
                                    sub: "incl. £75 bonuses",
                                },
                                {
                                    name: "Matchday Physio",
                                    role: "Staff • Physio",
                                    rate: "£45.00 / match",
                                    bonuses: [],
                                    paid: "£360.00 paid",
                                    sub: "8 matchdays logged",
                                },
                            ].map((row) => (
                                <div
                                    key={row.name}
                                    className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                                >
                                    <div>
                                        <div className="flex items-center gap-2 flex-wrap">
                                            <span className="font-bold text-white">{row.name}</span>
                                            <span className="px-2 py-0.5 rounded-full bg-white/10 text-[10px] font-bold text-neutral-300">
                                                {row.role}
                                            </span>
                                        </div>
                                        <div className="flex flex-wrap items-center gap-1.5 mt-1">
                                            <span className="text-neutral-300 font-semibold">{row.rate}</span>
                                            {row.bonuses.map((b) => (
                                                <span
                                                    key={b}
                                                    className="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-[10px] font-bold text-emerald-300"
                                                >
                                                    {b}
                                                </span>
                                            ))}
                                        </div>
                                    </div>

                                    <div className="sm:text-right">
                                        <div className="font-black text-white">{row.paid}</div>
                                        <div className="text-[11px] text-neutral-400">{row.sub}</div>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                )}

                <footer className="pt-6 border-t border-white/10 flex flex-col sm:flex-row items-center justify-between gap-3 text-[11px] text-neutral-500">
                    <span>
                        ClubFlow is an independent software platform and is not affiliated with or endorsed by The FA, FA Full-Time, Mitoo, or Pitching In.
                    </span>
                    <div className="flex items-center gap-4 shrink-0">
                        <button
                            type="button"
                            onClick={() => window.dispatchEvent(new Event("open-founder-message"))}
                            className="text-red-400 hover:text-red-300 font-bold underline cursor-pointer"
                        >
                            Message ClubFlow
                        </button>
                        <Link href="/privacy" className="hover:text-neutral-300 underline">
                            Privacy Policy
                        </Link>
                        <Link href="/terms" className="hover:text-neutral-300 underline">
                            Terms &amp; DPA
                        </Link>
                    </div>
                </footer>
            </main>
            <FounderMessageWidget
                defaultClubName={preview?.clubName || ""}
                claimPreviewId={String(previewId || "")}
                sourceTag="claim-preview"
            />
        </div>
    );
}
