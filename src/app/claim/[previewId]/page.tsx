"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { getAccessibleClubPalette } from "@/context/club-context";
import {
    ArrowRight,
    Calendar,
    Check,
    Copy,
    Loader2,
    MapPin,
    Shield,
    Shirt,
    Sparkles,
    Trophy,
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

const PITCH_433_SLOTS = [
    { role: "GK", x: 50, y: 87, isGk: true },
    { role: "LB", x: 17, y: 69 },
    { role: "CB", x: 38, y: 72 },
    { role: "CB", x: 62, y: 72 },
    { role: "RB", x: 83, y: 69 },
    { role: "DM", x: 50, y: 52 },
    { role: "CM", x: 29, y: 40 },
    { role: "CM", x: 71, y: 40 },
    { role: "LW", x: 20, y: 19 },
    { role: "ST", x: 50, y: 14 },
    { role: "RW", x: 80, y: 19 },
];

function ordinal(n: number) {
    const s = ["th", "st", "nd", "rd"];
    const v = n % 100;
    return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

export default function ClaimClubPreviewPage() {
    const params = useParams();
    const router = useRouter();
    const previewId = String(params?.previewId || "").trim();

    const [preview, setPreview] = useState<ClubPreviewPayload | null>(null);
    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [activeTab, setActiveTab] = useState<"standings" | "fixtures" | "matchday">("standings");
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
                    if ((!p.standings || p.standings.length === 0) && p.fixtures?.length > 0) {
                        setActiveTab("fixtures");
                    } else if ((!p.standings || p.standings.length === 0) && (!p.fixtures || p.fixtures.length === 0)) {
                        setActiveTab("matchday");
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

    const sampleWhatsAppMessage = useMemo(() => {
        const cName = preview?.clubName || "Our Club";
        const opp = nextFixture?.opponent || "Saturday's Opposition";
        const dateLabel = nextFixture?.date
            ? new Date(`${nextFixture.date}T12:00:00`).toLocaleDateString("en-GB", {
                  weekday: "short",
                  day: "numeric",
                  month: "short",
              })
            : "This Saturday";
        const ko = nextFixture?.time || "15:00";
        const venue = nextFixture
            ? nextFixture.is_home
                ? `Home${preview?.location ? ` (${preview.location})` : ""}`
                : "Away"
            : preview?.location || "Home";
        const comp = nextFixture?.competition || preview?.competition || "League";
        return `⚽ *${cName} — Matchday Availability*\n🆚 vs ${opp} (${venue})\n📅 ${dateLabel} • KO ${ko} (Meet 60m before)\n🏆 ${comp}\n\nReply with your availability:\n✅ Available\n❌ Unavailable\n⚠️ 50/50`;
    }, [preview, nextFixture]);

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
                        <span>Build Your Club Hub Free</span>
                        <ArrowRight className="w-4 h-4" />
                    </Link>
                </div>
            </div>
        );
    }

    const standings = preview.standings || [];
    const totalTeams = standings.length;
    const promoSpots = totalTeams >= 4 ? 1 : 0;
    const playoffSpots = totalTeams >= 12 ? 4 : totalTeams >= 8 ? 2 : 0;
    const relegSpots = totalTeams >= 22 ? 3 : totalTeams >= 8 ? 2 : totalTeams >= 4 ? 1 : 0;
    const hasGoals = standings.some((r) => (r.goals_for || 0) > 0 || (r.goals_against || 0) > 0);
    const ourRow = standings.find((r) => r.is_our_club);

    return (
        <div className="min-h-screen bg-[#060911] text-white pb-20">
            {/* Top Claim Sticky Header */}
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
                            Pre-built for {preview.clubName}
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
                            <span>Claim {preview.clubName}</span>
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
                                    {upcomingFixtures.length > 0 && (
                                        <span>• {upcomingFixtures.length} upcoming fixtures ready</span>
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
                                <span>Claim {preview.clubName}&apos;s Hub in 1 Click</span>
                                <ArrowRight className="w-4 h-4" />
                            </button>
                            <span className="text-[11px] text-neutral-400 text-center lg:text-right">
                                30-day free full access • Standings, colours &amp; fixtures pre-loaded
                            </span>
                        </div>
                    </div>
                </div>

                {/* Interactive Preview Switcher */}
                <div className="flex flex-wrap items-center gap-2">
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
                        <span>Live League Table{totalTeams > 0 ? ` (${totalTeams})` : ""}</span>
                    </button>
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
                            Fixtures &amp; WhatsApp Poll
                            {preview.fixtures?.length ? ` (${preview.fixtures.length})` : ""}
                        </span>
                    </button>
                    <button
                        type="button"
                        onClick={() => {
                            setActiveTab("matchday");
                            trackPreviewEvent("viewed_matchday");
                        }}
                        className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold border transition-all cursor-pointer ${
                            activeTab === "matchday"
                                ? "bg-white text-slate-950 border-white shadow-md"
                                : "bg-[#0d1323] text-neutral-300 border-white/10 hover:text-white"
                        }`}
                    >
                        <Shirt className="w-4 h-4" />
                        <span>Matchday XI Tactics Board</span>
                    </button>
                </div>

                {/* TAB 1: LIVE STANDINGS */}
                {activeTab === "standings" && (
                    <div className="space-y-3">
                        {totalTeams > 0 ? (
                            <>
                                <div className="flex flex-wrap items-center gap-4 text-xs text-neutral-300 px-3.5 py-2.5 rounded-xl bg-[#0d1323] border border-white/10">
                                    {promoSpots > 0 && (
                                        <span className="inline-flex items-center gap-1.5 font-semibold">
                                            <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500" />
                                            Promotion ({ordinal(1)})
                                        </span>
                                    )}
                                    {playoffSpots > 0 && (
                                        <span className="inline-flex items-center gap-1.5 font-semibold">
                                            <span className="w-2.5 h-2.5 rounded-sm bg-sky-500" />
                                            Play-Offs ({ordinal(promoSpots + 1)}–{ordinal(promoSpots + playoffSpots)})
                                        </span>
                                    )}
                                    {relegSpots > 0 && (
                                        <span className="inline-flex items-center gap-1.5 font-semibold">
                                            <span className="w-2.5 h-2.5 rounded-sm bg-rose-500" />
                                            Relegation ({ordinal(totalTeams - relegSpots + 1)}–{ordinal(totalTeams)})
                                        </span>
                                    )}
                                </div>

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
                                                    <th className="px-3 py-3 text-center font-bold">Last 5</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {standings.map((row) => {
                                                    const zone =
                                                        promoSpots > 0 && row.position <= promoSpots
                                                            ? "promotion"
                                                            : playoffSpots > 0 &&
                                                                row.position > promoSpots &&
                                                                row.position <= promoSpots + playoffSpots
                                                              ? "playoff"
                                                              : relegSpots > 0 && row.position > totalTeams - relegSpots
                                                                ? "relegation"
                                                                : null;
                                                    const posBadge =
                                                        zone === "promotion"
                                                            ? "bg-emerald-500 text-white"
                                                            : zone === "playoff"
                                                              ? "bg-sky-500 text-white"
                                                              : zone === "relegation"
                                                                ? "bg-rose-500 text-white"
                                                                : "text-neutral-300";
                                                    const formItems = Array.isArray(row.form) ? row.form.slice(-5) : [];

                                                    return (
                                                        <tr
                                                            key={`${row.position}-${row.team_name}`}
                                                            className={`border-b border-white/[0.06] ${
                                                                row.is_our_club
                                                                    ? "bg-white/[0.09]"
                                                                    : zone === "promotion"
                                                                      ? "bg-emerald-500/[0.04]"
                                                                      : zone === "playoff"
                                                                        ? "bg-sky-500/[0.035]"
                                                                        : zone === "relegation"
                                                                          ? "bg-rose-500/[0.04]"
                                                                          : ""
                                                            }`}
                                                            style={
                                                                row.is_our_club
                                                                    ? { borderLeft: `4px solid ${palette.buttonBgHex}` }
                                                                    : undefined
                                                            }
                                                        >
                                                            <td className="px-3 sm:px-4 py-2.5 font-bold">
                                                                <span
                                                                    className={`inline-flex items-center justify-center min-w-[22px] h-[22px] px-1.5 rounded-md text-xs font-extrabold ${posBadge}`}
                                                                >
                                                                    {row.position}
                                                                </span>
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
                                                            <td className="px-3 py-2.5 text-center whitespace-nowrap">
                                                                {formItems.length > 0 ? (
                                                                    <div className="inline-flex items-center gap-1">
                                                                        {formItems.map((res, idx) => (
                                                                            <span
                                                                                key={idx}
                                                                                className={`inline-flex items-center justify-center w-5 h-5 rounded text-[10px] font-black ${
                                                                                    res === "W"
                                                                                        ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
                                                                                        : res === "D"
                                                                                          ? "bg-amber-500/20 text-amber-300 border border-amber-500/40"
                                                                                          : "bg-rose-500/20 text-rose-300 border border-rose-500/40"
                                                                                }`}
                                                                            >
                                                                                {res}
                                                                            </span>
                                                                        ))}
                                                                    </div>
                                                                ) : (
                                                                    <span className="text-neutral-600">—</span>
                                                                )}
                                                            </td>
                                                        </tr>
                                                    );
                                                })}
                                            </tbody>
                                        </table>
                                    </div>
                                </div>
                            </>
                        ) : (
                            <div className="rounded-2xl border border-white/10 bg-[#0d1323] p-8 text-center space-y-3">
                                <Trophy className="w-8 h-8 text-neutral-400 mx-auto" />
                                <p className="text-sm font-bold text-white">
                                    Claim {preview.clubName}&apos;s workspace to auto-sync your live FA Full-Time or Mitoo league standings.
                                </p>
                            </div>
                        )}
                    </div>
                )}

                {/* TAB 2: FIXTURES & WHATSAPP POLL */}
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
                                    Once claimed, ClubFlow keeps your full league and cup fixture list synced automatically.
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

                {/* TAB 3: MATCHDAY XI PITCH IN CLUB COLOURS */}
                {activeTab === "matchday" && (
                    <div className="grid grid-cols-1 lg:grid-cols-5 gap-6 items-center">
                        <div className="lg:col-span-3 rounded-2xl border border-white/15 bg-gradient-to-b from-emerald-900 to-emerald-950 p-4 shadow-xl">
                            <div className="relative w-full aspect-[4/3] rounded-xl border-2 border-white/30 overflow-hidden">
                                <div className="absolute inset-x-0 top-1/2 h-0.5 bg-white/25" />
                                <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-24 h-24 rounded-full border-2 border-white/25" />
                                <div className="absolute left-1/2 top-0 -translate-x-1/2 w-40 h-14 border-2 border-t-0 border-white/25" />
                                <div className="absolute left-1/2 bottom-0 -translate-x-1/2 w-40 h-14 border-2 border-b-0 border-white/25" />

                                {PITCH_433_SLOTS.map((slot, idx) => (
                                    <div
                                        key={idx}
                                        style={{ left: `${slot.x}%`, top: `${slot.y}%` }}
                                        className="absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center gap-1"
                                    >
                                        <div
                                            style={{
                                                backgroundColor: slot.isGk ? "#10b981" : palette.buttonBgHex,
                                                color: slot.isGk ? "#ffffff" : palette.buttonTextHex,
                                            }}
                                            className="w-9 h-9 sm:w-10 sm:h-10 rounded-full border-2 border-white shadow-lg flex items-center justify-center font-black text-[11px]"
                                        >
                                            {slot.role}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>

                        <div className="lg:col-span-2 rounded-2xl border border-white/10 bg-[#0d1323] p-6 space-y-4">
                            <h3 className="text-xl font-black text-white">
                                Styled in {preview.clubName}&apos;s Kit Colours
                            </h3>
                            <p className="text-xs sm:text-sm text-neutral-300 leading-relaxed">
                                Claim this workspace to paste your squad list from WhatsApp or FA Full-Time, pick from 18+ formations, track training attendance &amp; yellow-card ban risks, and collect match subs via Apple Pay / Google Pay.
                            </p>
                            <button
                                type="button"
                                onClick={handleClaimWorkspace}
                                style={{
                                    backgroundColor: palette.buttonBgHex,
                                    color: palette.buttonTextHex,
                                }}
                                className="w-full py-3.5 rounded-xl font-black text-sm inline-flex items-center justify-center gap-2 shadow-lg cursor-pointer"
                            >
                                <span>Claim {preview.clubName} Now</span>
                                <ArrowRight className="w-4 h-4" />
                            </button>
                        </div>
                    </div>
                )}
            </main>
        </div>
    );
}
