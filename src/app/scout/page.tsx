"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
    Sparkles,
    Search,
    ArrowRight,
    ShieldHalf,
    Zap,
    Trophy,
    Loader2,
} from "lucide-react";
import { VisualScoutingCard } from "@/components/scouting/visual-scouting-card";
import type { ScoutOppositionReportData } from "@/app/api/public/scout-opposition/route";

interface CandidateDivisionTeam {
    position: number;
    teamName: string;
    played: number;
    points: number;
    goalDifference: number;
    teamUrl: string | null;
}

export default function PublicOppositionScoutPage() {
    const [urlInput, setUrlInput] = useState("");
    const [teamHint, setTeamHint] = useState("");
    const [isLoading, setIsLoading] = useState(false);
    const [loadingStepText, setLoadingStepText] = useState("Connecting to FA Full-Time...");
    const [errorMsg, setErrorMsg] = useState<string | null>(null);
    const [report, setReport] = useState<ScoutOppositionReportData | null>(null);
    const [divisionPicker, setDivisionPicker] = useState<{
        leagueName: string;
        sourceUrl: string;
        teams: CandidateDivisionTeam[];
    } | null>(null);

    const runScout = async (targetUrl: string, targetTeamName = "") => {
        const cleanUrl = targetUrl.trim();
        if (!cleanUrl) {
            setErrorMsg("Paste an FA Full-Time team or division table link first.");
            return;
        }
        setErrorMsg(null);
        setIsLoading(true);
        setLoadingStepText("Reading FA Full-Time standings & results...");

        const t1 = setTimeout(
            () => setLoadingStepText("Scanning home/away splits & goal threats..."),
            950
        );
        const t2 = setTimeout(
            () => setLoadingStepText("Building matchday gameplan & dossier card..."),
            1900
        );

        try {
            const res = await fetch("/api/public/scout-opposition", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    url: cleanUrl,
                    targetTeamName: targetTeamName.trim() || undefined,
                }),
            });
            const data = await res.json();
            if (!res.ok || !data?.success) {
                setErrorMsg(
                    data?.error || "Could not scout that link. Check the URL and try again."
                );
                return;
            }

            if (data.mode === "pick_team" && Array.isArray(data.teams)) {
                setReport(null);
                setDivisionPicker({
                    leagueName: data.leagueName || "Select Opposition Team",
                    sourceUrl: data.sourceUrl || cleanUrl,
                    teams: data.teams,
                });
                return;
            }

            if (data.report) {
                setDivisionPicker(null);
                setReport(data.report);
            }
        } catch {
            setErrorMsg("Network error while contacting ClubFlow AI Scout.");
        } finally {
            clearTimeout(t1);
            clearTimeout(t2);
            setIsLoading(false);
        }
    };

    const handleLoadInstantDemo = () => {
        setErrorMsg(null);
        setDivisionPicker(null);
        setReport({
            teamName: "Burnham FC",
            leagueName: "Combined Counties Football League — Premier Division North",
            sourceUrl: "https://fulltime.thefa.com",
            position: 4,
            totalTeams: 20,
            played: 20,
            won: 11,
            drawn: 4,
            lost: 5,
            goalsFor: 46,
            goalsAgainst: 25,
            goalDifference: 21,
            points: 37,
            ppg: 1.85,
            goalsPerGame: 2.3,
            concededPerGame: 1.25,
            cleanSheets: 5,
            cleanSheetPct: 25,
            failedToScore: 3,
            failedToScorePct: 15,
            bttsPct: 70,
            over25Pct: 65,
            last5: ["W", "W", "W", "D", "L"],
            streakLabel: "3W from Last 5",
            homeRecord: {
                played: 10,
                won: 7,
                drawn: 2,
                lost: 1,
                goalsFor: 27,
                goalsAgainst: 9,
                ppg: 2.3,
                goalsPerGame: 2.7,
                concededPerGame: 0.9,
                cleanSheets: 4,
            },
            awayRecord: {
                played: 10,
                won: 4,
                drawn: 2,
                lost: 4,
                goalsFor: 19,
                goalsAgainst: 16,
                ppg: 1.4,
                goalsPerGame: 1.9,
                concededPerGame: 1.6,
                cleanSheets: 1,
            },
            recentMatches: [
                {
                    date: "2026-12-05",
                    opponent: "Reading City",
                    isHome: false,
                    goalsFor: 1,
                    goalsAgainst: 2,
                    outcome: "L",
                    scoreLabel: "1-2",
                    competition: "League",
                },
                {
                    date: "2026-11-28",
                    opponent: "Kidlington",
                    isHome: true,
                    goalsFor: 2,
                    goalsAgainst: 2,
                    outcome: "D",
                    scoreLabel: "2-2",
                    competition: "League",
                },
                {
                    date: "2026-11-21",
                    opponent: "Wokingham Town",
                    isHome: true,
                    goalsFor: 3,
                    goalsAgainst: 0,
                    outcome: "W",
                    scoreLabel: "3-0",
                    competition: "League",
                },
                {
                    date: "2026-11-14",
                    opponent: "Thatcham Town",
                    isHome: false,
                    goalsFor: 3,
                    goalsAgainst: 1,
                    outcome: "W",
                    scoreLabel: "3-1",
                    competition: "League",
                },
                {
                    date: "2026-11-07",
                    opponent: "Bedfont",
                    isHome: true,
                    goalsFor: 4,
                    goalsAgainst: 1,
                    outcome: "W",
                    scoreLabel: "4-1",
                    competition: "League",
                },
            ],
            nextFixture: null,
            dangerPlayers: [
                {
                    name: "Leo Mitchell",
                    appearances: 18,
                    goals: 14,
                    yellowCards: 2,
                    redCards: 0,
                    goalsPerGame: 0.78,
                    roleTag: "Primary Goal Threat",
                    tacticalNote:
                        "14 goals in 18 games (0.78/game) — deny space in the box & cut early supply.",
                },
                {
                    name: "Callum Reid",
                    appearances: 19,
                    goals: 8,
                    yellowCards: 4,
                    redCards: 0,
                    goalsPerGame: 0.42,
                    roleTag: "Secondary Scorer",
                    tacticalNote:
                        "8 goals (19 apps) — dangerous arriving late into half-spaces on cutbacks.",
                },
                {
                    name: "Dan O'Connor",
                    appearances: 17,
                    goals: 2,
                    yellowCards: 6,
                    redCards: 1,
                    goalsPerGame: 0.12,
                    roleTag: "Discipline Risk",
                    tacticalNote:
                        "6 yellows & 1 red — isolate 1v1 with your quickest winger early.",
                },
            ],
            disciplineTarget: {
                name: "Dan O'Connor",
                appearances: 17,
                goals: 2,
                yellowCards: 6,
                redCards: 1,
                goalsPerGame: 0.12,
                roleTag: "Discipline Risk",
                tacticalNote: "6 yellows & 1 red",
            },
            threatTier: "HIGH-POWERED ATTACK",
            threatScore: 81,
            headlineVerdict:
                "Dominant at home (2.30 PPG) — but drop to 1.40 PPG away from home with just 1 clean sheet in 10 road trips.",
            strengths: [
                "High-volume attack averaging 2.30 goals per game (46 scored in 20 matches).",
                "Focal threat Leo Mitchell accounts for 30% of total team goals (14G in 18 apps).",
                "Strong home comfort (7W-2D-1L, conceding just 0.90/game on home turf).",
            ],
            weaknesses: [
                "Away vulnerability: concede 1.60 goals/game on the road with only 1 away clean sheet all season.",
                "70% of their games see Both Teams Score — back line leaves wide transition gaps when full-backs push on.",
                "Discipline flashpoint: Dan O'Connor (6Y / 1R) — drive 1v1 at their back line early.",
            ],
            gameplanCues: {
                restDefenceShape:
                    "3-2 Rest-Defence (RB/LB tucks) — keep 5 screening Centre + Half-Spaces against fast counters",
                outOfPossession:
                    "Screen passes into Leo Mitchell (14G) — force buildup toward touchlines",
                keyExploit:
                    "70% of their games see both teams score — hit half-spaces immediately after turnovers",
            },
        });
    };

    return (
        <div className="min-h-screen bg-[#050914] text-white selection:bg-emerald-500/30">
            {/* Top Nav */}
            <header className="border-b border-slate-800/80 bg-[#050914]/90 backdrop-blur-md sticky top-0 z-30">
                <div className="max-w-5xl mx-auto px-4 h-16 flex items-center justify-between gap-3">
                    <Link href="/" className="flex items-center gap-2.5">
                        <div className="h-9 w-9 rounded-xl bg-emerald-500/15 border border-emerald-400/40 flex items-center justify-center">
                            <ShieldHalf className="h-5 w-5 text-emerald-400" />
                        </div>
                        <div>
                            <span className="font-black text-base tracking-tight text-white">
                                ClubFlow
                            </span>
                            <span className="ml-2 px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 text-[10px] font-black uppercase tracking-wider">
                                AI Scout
                            </span>
                        </div>
                    </Link>

                    <div className="flex items-center gap-2">
                        <Link
                            href="/login"
                            className="px-3 py-1.5 rounded-xl text-xs font-bold text-slate-300 hover:text-white transition-colors"
                        >
                            Sign In
                        </Link>
                        <Link
                            href="/signup"
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black transition-all"
                        >
                            Start Free Club Hub
                            <ArrowRight className="h-3.5 w-3.5" />
                        </Link>
                    </div>
                </div>
            </header>

            <main className="max-w-5xl mx-auto px-4 py-8 sm:py-12 space-y-8">
                {/* Hero Header */}
                <div className="text-center max-w-2xl mx-auto space-y-3">
                    <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-400/35 text-emerald-300 text-xs font-black uppercase tracking-wider">
                        <Sparkles className="h-3.5 w-3.5" />
                        3-Second Grassroots &amp; Non-League Scouting
                    </div>
                    <h1 className="text-3xl sm:text-5xl font-black tracking-tight leading-tight">
                        Paste Any{" "}
                        <span className="text-transparent bg-clip-text bg-gradient-to-r from-emerald-400 via-sky-400 to-amber-300">
                            FA Full-Time Link
                        </span>
                        . Know How To Beat Them.
                    </h1>
                    <p className="text-sm sm:text-base text-slate-400 font-medium">
                        Paste Saturday&apos;s opposition team page or league table URL. ClubFlow
                        instantly pulls their form, home vs away leaks, top goalscorers, and builds
                        a shareable WhatsApp scouting card.
                    </p>
                </div>

                {/* URL Input Bar */}
                <div className="max-w-3xl mx-auto rounded-3xl bg-slate-900/90 border border-slate-700/80 p-3 sm:p-4 shadow-2xl space-y-3">
                    <form
                        onSubmit={(e) => {
                            e.preventDefault();
                            runScout(urlInput, teamHint);
                        }}
                        className="flex flex-col sm:flex-row gap-2.5"
                    >
                        <div className="relative flex-1">
                            <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                            <input
                                type="url"
                                value={urlInput}
                                onChange={(e) => setUrlInput(e.target.value)}
                                placeholder="Paste fulltime.thefa.com team or division table link..."
                                className="w-full h-12 pl-10 pr-4 rounded-2xl bg-slate-950 border border-slate-700/90 text-sm font-semibold text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-emerald-400"
                            />
                        </div>
                        <button
                            type="submit"
                            disabled={isLoading}
                            className="h-12 px-6 rounded-2xl bg-gradient-to-r from-emerald-400 to-teal-400 hover:from-emerald-300 hover:to-teal-300 text-slate-950 font-black text-sm flex items-center justify-center gap-2 shrink-0 shadow-lg transition-all disabled:opacity-60"
                        >
                            {isLoading ? (
                                <>
                                    <Loader2 className="h-4 w-4 animate-spin" />
                                    Scouting...
                                </>
                            ) : (
                                <>
                                    <Zap className="h-4 w-4" />
                                    Generate Scouting Card
                                </>
                            )}
                        </button>
                    </form>

                    <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs">
                        <div className="flex items-center gap-2 text-slate-400">
                            <span>Optional team filter (if pasting a division table):</span>
                            <input
                                type="text"
                                value={teamHint}
                                onChange={(e) => setTeamHint(e.target.value)}
                                placeholder="e.g. Burnham"
                                className="h-7 px-2.5 rounded-lg bg-slate-950 border border-slate-800 text-xs font-semibold text-white placeholder:text-slate-600 w-36 focus:outline-none focus:border-emerald-400"
                            />
                        </div>
                        <button
                            type="button"
                            onClick={handleLoadInstantDemo}
                            className="text-emerald-400 hover:text-emerald-300 font-extrabold underline underline-offset-2"
                        >
                            ⚡ Preview Instant Demo Card
                        </button>
                    </div>

                    {errorMsg && (
                        <div className="rounded-xl bg-rose-500/15 border border-rose-400/40 px-3.5 py-2.5 text-xs font-bold text-rose-200">
                            {errorMsg}
                        </div>
                    )}
                </div>

                {/* Animated Radar Loading State */}
                {isLoading && (
                    <div className="max-w-xl mx-auto rounded-3xl bg-slate-900/80 border border-emerald-400/30 p-8 text-center space-y-3">
                        <div className="mx-auto w-14 h-14 rounded-full bg-emerald-500/15 border-2 border-emerald-400 flex items-center justify-center animate-pulse">
                            <Sparkles className="h-6 w-6 text-emerald-300" />
                        </div>
                        <p className="text-base font-black text-white">{loadingStepText}</p>
                        <p className="text-xs text-slate-400">
                            Checking league table, recent scorelines, home/away PPG &amp; player
                            records…
                        </p>
                    </div>
                )}

                {/* Division Team Picker (When User Pastes a League Table URL) */}
                {!isLoading && divisionPicker && (
                    <div className="rounded-3xl bg-slate-900/90 border border-slate-700/80 p-5 sm:p-6 space-y-4">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                            <div>
                                <span className="text-[10px] font-black uppercase tracking-widest text-emerald-400">
                                    Division Detected • {divisionPicker.teams.length} Clubs Found
                                </span>
                                <h2 className="text-lg sm:text-xl font-black text-white">
                                    {divisionPicker.leagueName} — Tap Saturday&apos;s Opponent
                                </h2>
                            </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                            {divisionPicker.teams.map((t) => (
                                <button
                                    key={`${t.position}-${t.teamName}`}
                                    type="button"
                                    onClick={() =>
                                        runScout(
                                            t.teamUrl || divisionPicker.sourceUrl,
                                            t.teamName
                                        )
                                    }
                                    className="flex items-center justify-between gap-2 p-3 rounded-2xl bg-slate-950/90 hover:bg-emerald-500/15 border border-slate-800 hover:border-emerald-400/50 text-left transition-all group"
                                >
                                    <div className="flex items-center gap-2.5 min-w-0">
                                        <span className="w-6 h-6 rounded-lg bg-slate-800 text-slate-300 group-hover:bg-emerald-400 group-hover:text-slate-950 text-xs font-black flex items-center justify-center shrink-0">
                                            {t.position}
                                        </span>
                                        <span className="text-xs sm:text-sm font-extrabold text-white truncate">
                                            {t.teamName}
                                        </span>
                                    </div>
                                    <span className="text-[11px] font-bold text-slate-400 shrink-0">
                                        {t.points > 0 || t.played > 0
                                            ? `${t.points} pts (${t.played}P)`
                                            : "Scout →"}
                                    </span>
                                </button>
                            ))}
                        </div>
                    </div>
                )}

                {/* Visual Scouting Card Output */}
                {!isLoading && report && (
                    <VisualScoutingCard report={report} isPublicMode={true} />
                )}
            </main>
        </div>
    );
}
