"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
    Download,
    Share2,
    Check,
    Trophy,
    Flame,
    Save,
    ArrowRight,
    BarChart3,
    TrendingUp,
    TrendingDown,
    Award,
    Clock,
    Users,
    ShieldCheck,
    AlertCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useClub } from "@/context/club-context";
import type { ScoutOppositionReportData } from "@/app/api/public/scout-opposition/route";

interface VisualScoutingCardProps {
    report: ScoutOppositionReportData;
    clubName?: string;
    brandColor?: string;
    onSaveToReports?: (report: ScoutOppositionReportData) => void | Promise<void>;
    isSaving?: boolean;
    savedSuccess?: boolean;
    isPublicMode?: boolean;
}

function normalizeHexColor(raw?: string | null, fallback = "#dc2626"): string {
    const clean = String(raw || "").trim();
    if (/^#[0-9a-fA-F]{6}$/.test(clean)) return clean;
    if (/^#[0-9a-fA-F]{3}$/.test(clean)) {
        return `#${clean[1]}${clean[1]}${clean[2]}${clean[2]}${clean[3]}${clean[3]}`;
    }
    return fallback;
}

function hexToRgbTuple(hex: string): [number, number, number] {
    const norm = normalizeHexColor(hex);
    return [
        parseInt(norm.slice(1, 3), 16),
        parseInt(norm.slice(3, 5), 16),
        parseInt(norm.slice(5, 7), 16),
    ];
}

function hexToRgba(hex: string, alpha: number): string {
    const [r, g, b] = hexToRgbTuple(hex);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function ensureReadableOnDark(hex: string): string {
    const [r, g, b] = hexToRgbTuple(hex);
    const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    if (lum >= 0.45) return normalizeHexColor(hex);
    // Blend dark club colours (e.g. navy, maroon, black, dark green) with white so text pops on dark stadium slate
    const mix = lum < 0.2 ? 0.55 : 0.38;
    const nr = Math.min(255, Math.round(r + (255 - r) * mix));
    const ng = Math.min(255, Math.round(g + (255 - g) * mix));
    const nb = Math.min(255, Math.round(b + (255 - b) * mix));
    return `#${nr.toString(16).padStart(2, "0")}${ng.toString(16).padStart(2, "0")}${nb.toString(16).padStart(2, "0")}`;
}

function getStreakEmoji(streakLabel: string): string {
    const s = String(streakLabel || "").trim().toLowerCase();
    if (/win streak|\(\d+w streak\)/.test(s)) return "🔥";
    if (/unbeaten/.test(s)) return "🛡️";
    if (/winless|lost\s+\d+|^0w from last|^1w from last [45]/.test(s)) return "📉";
    if (/^[345]w from last/.test(s)) return "📈";
    return "📊";
}

function wrapCanvasText(
    ctx: CanvasRenderingContext2D,
    text: string,
    maxWidth: number
): string[] {
    const words = String(text || "").split(/\s+/).filter(Boolean);
    const lines: string[] = [];
    let current = "";
    for (const word of words) {
        const candidate = current ? `${current} ${word}` : word;
        if (ctx.measureText(candidate).width <= maxWidth) {
            current = candidate;
        } else {
            if (current) lines.push(current);
            current = word;
        }
    }
    if (current) lines.push(current);
    return lines;
}

function shortPlayerLabel(fullName: string): string {
    const parts = String(fullName || "").trim().split(/\s+/).filter(Boolean);
    if (parts.length <= 1) return parts[0] || "";
    return `${parts[0][0]}. ${parts[parts.length - 1]}`;
}

export function VisualScoutingCard({
    report,
    clubName,
    brandColor,
    onSaveToReports,
    isSaving = false,
    savedSuccess = false,
    isPublicMode = false,
}: VisualScoutingCardProps) {
    const { settings } = useClub();
    const effectiveClubHex = normalizeHexColor(brandColor || settings?.primaryColor, "#dc2626");
    const effectiveClubTextHex = ensureReadableOnDark(effectiveClubHex);
    const [isExportingPng, setIsExportingPng] = useState(false);
    const [copiedWhatsapp, setCopiedWhatsapp] = useState(false);
    const [resultsTab, setResultsTab] = useState<"league" | "cup">("league");

    React.useEffect(() => {
        setResultsTab("league");
    }, [report.teamName, report.sourceUrl]);

    const isEarlySeason = Boolean(report.isEarlySeasonSample || report.played < 5);
    const showEverPresents = Boolean(
        report.played >= 3 && report.squadIntel && report.squadIntel.everPresents.length > 0
    );
    const earlySeasonNote = `Early season sample (${report.played} league ${report.played === 1 ? "game" : "games"} played) — Key Strengths and Where They Drop Points unlock after 5 league matches so insights stay reliable.`;
    const noStrengthNote = `No standout statistical strengths across ${report.played} league games (${report.won}W-${report.drawn}D-${report.lost}L, ${report.ppg.toFixed(2)} PPG).`;
    const noWeaknessNote = `No clear statistical weakness across ${report.played} league games (${report.won}W-${report.drawn}D-${report.lost}L, ${report.concededPerGame.toFixed(2)} conceded/game).`;
    const hasCardStats = Boolean(
        report.squadIntel && report.squadIntel.hasCardData !== false
    );

    const tierConfig = (() => {
        switch (report.threatTier) {
            case "TOP OF THE TABLE":
                return {
                    badgeBg:
                        "bg-amber-500/12 border-amber-500/35 text-amber-700 dark:text-amber-300",
                    ringHex: "#10b981",
                    accentHex: "#fbbf24",
                };
            case "TOP 3":
                return {
                    badgeBg:
                        "bg-emerald-500/12 border-emerald-500/35 text-emerald-700 dark:text-emerald-300",
                    ringHex: "#10b981",
                    accentHex: "#34d399",
                };
            case "TOP HALF":
                return {
                    badgeBg:
                        "bg-sky-500/12 border-sky-500/35 text-sky-700 dark:text-sky-300",
                    ringHex: "#0284c7",
                    accentHex: "#7dd3fc",
                };
            case "BOTTOM HALF":
                return {
                    badgeBg:
                        "bg-amber-500/12 border-amber-500/35 text-amber-700 dark:text-amber-300",
                    ringHex: "#f59e0b",
                    accentHex: "#fbbf24",
                };
            case "IN RELEGATION ZONE":
                return {
                    badgeBg:
                        "bg-rose-500/12 border-rose-500/35 text-rose-700 dark:text-rose-300",
                    ringHex: "#e11d48",
                    accentHex: "#fb7185",
                };
            default:
                return {
                    badgeBg:
                        "bg-surface-2 border-border text-muted-foreground",
                    ringHex: "#0284c7",
                    accentHex: "#cbd5e1",
                };
        }
    })();

    const hasIntelStrip = Boolean(
        report.vsTopHalf || report.vsBottomHalf || report.squadIntel
    );

    const buildWhatsAppBriefing = (): string => {
        const posStr = report.position
            ? `#${report.position}${report.totalTeams ? ` of ${report.totalTeams}` : ""} • `
            : "";
        const ppgRankStr = report.ppgRank ? ` (#${report.ppgRank} PPG)` : "";
        const formStr = report.last5.length > 0 ? report.last5.join("-") : "N/A";
        const attRankStr = report.attackRank ? ` (#${report.attackRank} in league)` : "";
        const defRankStr = report.defenceRank ? ` (#${report.defenceRank} in league)` : "";

        const lines = [
            `📋 *OPPOSITION SCOUTING CARD: ${report.teamName.toUpperCase()}*`,
            `🏆 ${report.leagueName}`,
            `📊 ${posStr}${report.won}W-${report.drawn}D-${report.lost}L (${report.points} pts, ${report.ppg.toFixed(2)} PPG${ppgRankStr}) • Form: ${formStr} (${report.streakLabel})`,
            report.restAlert ? `⏱️ ${report.restAlert.label}` : "",
            `⚽ Goals Scored: ${report.goalsPerGame.toFixed(2)}/game (${report.goalsFor})${attRankStr} | 🛡️ Conceded: ${report.concededPerGame.toFixed(2)}/game (${report.goalsAgainst})${defRankStr}`,
            report.homeRecord.played > 0 || report.awayRecord.played > 0
                ? `🏠 Home: ${report.homeRecord.ppg.toFixed(2)} PPG (${report.homeRecord.won}W-${report.homeRecord.drawn}D-${report.homeRecord.lost}L) | 🚌 Away: ${report.awayRecord.ppg.toFixed(2)} PPG (${report.awayRecord.won}W-${report.awayRecord.drawn}D-${report.awayRecord.lost}L)`
                : "",
            report.vsTopHalf && report.vsBottomHalf
                ? `⚖️ vs Top Half: ${report.vsTopHalf.won}W-${report.vsTopHalf.drawn}D-${report.vsTopHalf.lost}L (${report.vsTopHalf.ppg.toFixed(2)} PPG) | vs Bottom Half: ${report.vsBottomHalf.won}W-${report.vsBottomHalf.drawn}D-${report.vsBottomHalf.lost}L (${report.vsBottomHalf.ppg.toFixed(2)} PPG)`
                : "",
            "",
            `📌 *SUMMARY:* ${report.headlineVerdict}`,
            "",
            ...(report.dangerPlayers.length > 0
                ? [
                      `⚽ *TOP GOALSCORERS:*`,
                      ...report.dangerPlayers.slice(0, 3).map(
                          (p, i) =>
                              `• #${i + 1} ${p.name} — ${p.goals} ${p.goals === 1 ? "goal" : "goals"}${p.appearances > 0 ? ` in ${p.appearances} apps` : ""}${p.yellowCards > 0 ? ` (${p.yellowCards}Y)` : ""}`
                      ),
                      ...(report.topScorerAvailability
                          ? [
                                report.topScorerAvailability.status === "present"
                                    ? `✓ ${report.topScorerAvailability.label}`
                                    : `⚠️ *SQUAD ALERT:* ${report.topScorerAvailability.label}`,
                            ]
                          : []),
                      "",
                  ]
                : []),
            ...(report.squadIntel
                ? [
                      `👥 *SQUAD:* ${report.squadIntel.totalPlayersUsed} players used (${report.squadIntel.rotationLabel})${hasCardStats ? ` • ${report.squadIntel.totalYellows}Y, ${report.squadIntel.totalReds}R (${report.squadIntel.cardsPerGame.toFixed(1)} cards/game)` : ""}`,
                      showEverPresents
                          ? `🔒 *EVER-PRESENTS:* ${report.squadIntel.everPresents
                                .map((ep) => `${ep.name} (${ep.appearances} apps)`)
                                .join(", ")}`
                          : "",
                      "",
                  ]
                : []),
            ...(report.cupSummary && report.cupSummary.played > 0
                ? [
                      `🏆 *CUP COMPETITIONS (Separate from League):* ${report.cupSummary.won}W-${report.cupSummary.drawn}D-${report.cupSummary.lost}L (${report.cupSummary.goalsFor} GF, ${report.cupSummary.goalsAgainst} GA in ${report.cupSummary.played} ties)`,
                      "",
                  ]
                : []),
            ...(isEarlySeason
                ? [`ℹ️ *SAMPLE NOTE:* ${earlySeasonNote}`, ""]
                : [
                      `✅ *KEY STRENGTHS:*`,
                      ...(report.strengths.length > 0
                          ? report.strengths.map((s) => `• ${s}`)
                          : [`• ${noStrengthNote}`]),
                      "",
                      `📉 *WHERE THEY DROP POINTS:*`,
                      ...(report.weaknesses.length > 0
                          ? report.weaknesses.map((w) => `• ${w}`)
                          : [`• ${noWeaknessNote}`]),
                      "",
                  ]),
            `_Built with ClubFlow Opposition Scout_`,
        ].filter((l, idx, arr) => !(l === "" && arr[idx - 1] === ""));
        return lines.join("\n");
    };

    const handleCopyWhatsApp = async () => {
        const text = buildWhatsAppBriefing();
        try {
            await navigator.clipboard.writeText(text);
            setCopiedWhatsapp(true);
            setTimeout(() => setCopiedWhatsapp(false), 2600);
        } catch {}
    };

    const handleDownloadScoutingPng = async () => {
        setIsExportingPng(true);
        try {
            const W = 1080;
            const H = (hasIntelStrip ? 1320 : 1170) - (isEarlySeason ? 140 : 0);
            const canvas = document.createElement("canvas");
            canvas.width = W;
            canvas.height = H;
            const ctx = canvas.getContext("2d");
            if (!ctx) return;

            // 1. Deep Stadium Floodlight Background
            const bg = ctx.createLinearGradient(0, 0, W, H);
            bg.addColorStop(0, "#050914");
            bg.addColorStop(0.5, "#0b1325");
            bg.addColorStop(1, "#060b16");
            ctx.fillStyle = bg;
            ctx.fillRect(0, 0, W, H);

            // Top radial club-coloured stadium glow
            const glow = ctx.createRadialGradient(W * 0.8, 120, 20, W * 0.8, 120, 520);
            glow.addColorStop(0, hexToRgba(effectiveClubHex, 0.28));
            glow.addColorStop(0.6, hexToRgba(effectiveClubHex, 0.1));
            glow.addColorStop(1, "rgba(5, 9, 20, 0)");
            ctx.fillStyle = glow;
            ctx.fillRect(0, 0, W, 640);

            // Top accent bar in user's selected club colour scheme
            const barGrad = ctx.createLinearGradient(0, 0, W, 0);
            barGrad.addColorStop(0, effectiveClubHex);
            barGrad.addColorStop(0.65, effectiveClubTextHex);
            barGrad.addColorStop(1, effectiveClubHex);
            ctx.fillStyle = barGrad;
            ctx.fillRect(0, 0, W, 10);

            // Header Tag
            ctx.fillStyle = effectiveClubTextHex;
            ctx.font = "900 19px -apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif";
            ctx.textAlign = "left";
            ctx.fillText(
                `OPPOSITION SCOUTING CARD${clubName ? `  •  ${clubName.toUpperCase()}` : ""}`,
                56,
                62
            );

            // Team Name
            ctx.fillStyle = "#ffffff";
            ctx.font = "900 54px -apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif";
            const displayTeam =
                report.teamName.length > 24
                    ? `${report.teamName.slice(0, 23)}…`
                    : report.teamName;
            ctx.fillText(displayTeam.toUpperCase(), 56, 126);

            // League Subtitle
            ctx.fillStyle = "#cbd5e1";
            ctx.font = "700 22px -apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif";
            const subLine = `${report.position ? `#${report.position}${report.totalTeams ? ` of ${report.totalTeams}` : ""}  •  ` : ""}${report.leagueName}`;
            ctx.fillText(subLine.slice(0, 64), 56, 164);

            // Form Rating Circle on Top Right
            const cx = W - 128;
            const cy = 114;
            ctx.save();
            ctx.beginPath();
            ctx.arc(cx, cy, 58, 0, Math.PI * 2);
            ctx.fillStyle = "rgba(15, 23, 42, 0.9)";
            ctx.fill();
            ctx.lineWidth = 8;
            ctx.strokeStyle = "rgba(148, 163, 184, 0.2)";
            ctx.stroke();

            ctx.beginPath();
            ctx.arc(
                cx,
                cy,
                58,
                -Math.PI / 2,
                -Math.PI / 2 + (Math.PI * 2 * report.threatScore) / 100
            );
            ctx.strokeStyle = tierConfig.ringHex;
            ctx.lineCap = "round";
            ctx.stroke();

            ctx.fillStyle = "#ffffff";
            ctx.font = "900 38px -apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif";
            ctx.textAlign = "center";
            ctx.fillText(String(report.threatScore), cx, cy + 8);
            ctx.fillStyle = "#94a3b8";
            ctx.font = "800 12px -apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif";
            ctx.fillText("SEASON", cx, cy + 28);
            ctx.restore();

            // Form Strip & Streak + Rest Alert
            let fx = 56;
            const fy = 192;
            ctx.textAlign = "center";
            const formTokens = report.last5;
            formTokens.forEach((res) => {
                ctx.fillStyle =
                    res === "W" ? "#10b981" : res === "D" ? "#f59e0b" : "#ef4444";
                ctx.beginPath();
                ctx.roundRect(fx, fy, 42, 36, 9);
                ctx.fill();
                ctx.fillStyle = res === "D" ? "#0f172a" : "#ffffff";
                ctx.font = "900 20px -apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif";
                ctx.fillText(res, fx + 21, fy + 25);
                fx += 50;
            });

            // Streak Pill (dynamic width for full uncapped streaks like "14 GAMES UNBEATEN")
            ctx.font = "800 16px -apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif";
            const streakCanvasText = `${getStreakEmoji(report.streakLabel)} ${report.streakLabel.toUpperCase()}`;
            const streakPillW = Math.min(280, Math.max(220, ctx.measureText(streakCanvasText).width + 30));
            ctx.fillStyle = "rgba(30, 41, 59, 0.95)";
            ctx.beginPath();
            ctx.roundRect(fx + 8, fy, streakPillW, 36, 9);
            ctx.fill();
            ctx.fillStyle = "#f1f5f9";
            ctx.textAlign = "left";
            ctx.fillText(streakCanvasText, fx + 20, fy + 24);

            // Rest Alert or Tier Pill
            const secondPillX = fx + 8 + streakPillW + 10;
            const secondPillW = Math.max(120, W - 56 - secondPillX);
            const secondPillText = report.restAlert
                ? `⏱️ ${report.restAlert.label}`
                : report.threatTier;
            ctx.fillStyle =
                report.restAlert?.isShortTurnaround
                    ? "rgba(245, 158, 11, 0.18)"
                    : "rgba(30, 41, 59, 0.95)";
            ctx.beginPath();
            ctx.roundRect(secondPillX, fy, secondPillW, 36, 9);
            ctx.fill();
            ctx.fillStyle = report.restAlert?.isShortTurnaround
                ? "#fcd34d"
                : tierConfig.accentHex;
            ctx.font = "800 15px -apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif";
            ctx.fillText(secondPillText.slice(0, 44), secondPillX + 14, fy + 24);

            // 4 Stat Tiles Row (with PPG Rank, Attack Rank & Defence Rank!)
            const tileY = 252;
            const tileW = (W - 112 - 36) / 4;
            const tileH = 128;
            const tiles = [
                {
                    label: "POINTS PER GAME",
                    rankPill: report.ppgRank ? `#${report.ppgRank} PPG` : "",
                    big: `${report.ppg.toFixed(2)} PPG`,
                    sub: `${report.won}W • ${report.drawn}D • ${report.lost}L (${report.points} pts)`,
                    color: "#ffffff",
                },
                {
                    label: "GOALS SCORED",
                    rankPill: report.attackRank ? `#${report.attackRank} ATK` : "",
                    big: `${report.goalsPerGame.toFixed(2)} /G`,
                    sub: `${report.goalsFor} scored in ${report.played} games`,
                    color: "#34d399",
                },
                {
                    label: "GOALS CONCEDED",
                    rankPill: report.defenceRank ? `#${report.defenceRank} DEF` : "",
                    big: `${report.concededPerGame.toFixed(2)} /G`,
                    sub: `${report.goalsAgainst} conceded • ${report.cleanSheetPct}% CS`,
                    color: report.concededPerGame >= 1.9 ? "#fb7185" : "#38bdf8",
                },
                {
                    label: "HOME vs AWAY PPG",
                    rankPill: "",
                    big: `${report.homeRecord.ppg.toFixed(2)} vs ${report.awayRecord.ppg.toFixed(2)}`,
                    sub: `H: ${report.homeRecord.won}W-${report.homeRecord.drawn}D-${report.homeRecord.lost}L • A: ${report.awayRecord.won}W-${report.awayRecord.drawn}D-${report.awayRecord.lost}L`,
                    color: "#fbbf24",
                },
            ];

            tiles.forEach((t, i) => {
                const tx = 56 + i * (tileW + 12);
                ctx.fillStyle = "rgba(15, 23, 42, 0.9)";
                ctx.strokeStyle = "rgba(148, 163, 184, 0.2)";
                ctx.lineWidth = 2;
                ctx.beginPath();
                ctx.roundRect(tx, tileY, tileW, tileH, 18);
                ctx.fill();
                ctx.stroke();

                ctx.textAlign = "left";
                ctx.fillStyle = "#94a3b8";
                ctx.font = "800 13px -apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif";
                ctx.fillText(t.label, tx + 16, tileY + 30);

                if (t.rankPill) {
                    ctx.textAlign = "right";
                    ctx.fillStyle = i === 0 ? effectiveClubTextHex : t.color;
                    ctx.font = "900 13px -apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif";
                    ctx.fillText(t.rankPill, tx + tileW - 14, tileY + 30);
                    ctx.textAlign = "left";
                }

                ctx.fillStyle = t.color;
                ctx.font = "900 30px -apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif";
                ctx.fillText(t.big, tx + 16, tileY + 75);

                ctx.fillStyle = "#cbd5e1";
                ctx.font = "600 13px -apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif";
                ctx.fillText(t.sub.slice(0, 31), tx + 16, tileY + 105);
            });

            // Season Summary Box (themed to user's selected club colour, matching live card)
            const verdictY = 398;
            ctx.fillStyle = hexToRgba(effectiveClubHex, 0.14);
            ctx.strokeStyle = hexToRgba(effectiveClubTextHex, 0.48);
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.roundRect(56, verdictY, W - 112, 102, 18);
            ctx.fill();
            ctx.stroke();

            ctx.fillStyle = effectiveClubTextHex;
            ctx.font = "900 15px -apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif";
            ctx.textAlign = "left";
            ctx.fillText("SEASON SUMMARY", 80, verdictY + 30);

            ctx.fillStyle = "#f8fafc";
            ctx.font = "800 21px -apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif";
            const vLines = wrapCanvasText(ctx, report.headlineVerdict, W - 160).slice(0, 2);
            vLines.forEach((ln, idx) => {
                ctx.fillText(ln, 80, verdictY + 62 + idx * 26);
            });

            // Top Goalscorers Section
            let curY = 518;
            ctx.fillStyle = "rgba(15, 23, 42, 0.9)";
            ctx.strokeStyle = "rgba(251, 191, 36, 0.35)";
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.roundRect(56, curY, W - 112, 184, 18);
            ctx.fill();
            ctx.stroke();

            ctx.fillStyle = "#fbbf24";
            ctx.font = "900 17px -apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif";
            ctx.fillText(
                report.dangerPlayers.length > 0
                    ? "TOP GOALSCORERS"
                    : report.isYouthSafeguarded
                      ? "TEAM SCORING PROFILE (U18 SAFEGUARDING • NO INDIVIDUAL NAMES)"
                      : "TEAM SCORING PROFILE",
                80,
                curY + 34
            );

            if (report.topScorerAvailability) {
                ctx.textAlign = "right";
                const isAbsent = report.topScorerAvailability.status !== "present";
                ctx.fillStyle = isAbsent ? "#fcd34d" : "#34d399";
                ctx.font = "800 14px -apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif";
                ctx.fillText(
                    `${isAbsent ? "⚠️ " : "✓ "}${report.topScorerAvailability.label}`.slice(0, 62),
                    W - 80,
                    curY + 34
                );
                ctx.textAlign = "left";
            } else if (report.disciplineTarget) {
                ctx.textAlign = "right";
                ctx.fillStyle = "#fda4af";
                ctx.font = "800 15px -apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif";
                ctx.fillText(
                    `Most Booked: ${report.disciplineTarget.name} (${report.disciplineTarget.yellowCards}Y${report.disciplineTarget.redCards > 0 ? `, ${report.disciplineTarget.redCards}R` : ""})`,
                    W - 80,
                    curY + 34
                );
                ctx.textAlign = "left";
            }

            if (report.dangerPlayers.length > 0) {
                report.dangerPlayers.slice(0, 3).forEach((p, idx) => {
                    const py = curY + 74 + idx * 37;
                    ctx.fillStyle = "#ffffff";
                    ctx.font = "800 20px -apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif";
                    const cleanName = p.name.length > 26 ? `${p.name.slice(0, 25)}…` : p.name;
                    ctx.fillText(`#${idx + 1}  ${cleanName}`, 80, py);

                    ctx.fillStyle = "#34d399";
                    ctx.font = "800 18px -apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif";
                    ctx.fillText(
                        `${p.goals} ${p.goals === 1 ? "Goal" : "Goals"}${p.appearances > 0 ? `  •  ${p.appearances} Apps` : ""}`,
                        470,
                        py
                    );

                    ctx.fillStyle = "#cbd5e1";
                    ctx.font = "600 16px -apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif";
                    ctx.fillText(p.tacticalNote.slice(0, 34), 725, py);
                });
            } else {
                ctx.fillStyle = "#cbd5e1";
                ctx.font = "700 19px -apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif";
                ctx.fillText(
                    `• Team averages ${report.goalsPerGame.toFixed(2)} goals per game (${report.goalsFor} scored in ${report.played} matches)`,
                    80,
                    curY + 84
                );
                ctx.fillText(
                    `• Both teams scored in ${report.bttsPct}% of matches (${report.over25Pct}% had 3+ total goals)`,
                    80,
                    curY + 124
                );
            }

            curY = 720;

            // Optional Squad & Table Split Intel Row (#1, #15, #16, #18 — hides Ever-Present Spine when < 3 games)
            if (hasIntelStrip) {
                const intelTiles = [
                    {
                        label: "VS TOP / BOTTOM HALF",
                        line1: report.vsTopHalf
                            ? `Top Half: ${report.vsTopHalf.won}W-${report.vsTopHalf.drawn}D-${report.vsTopHalf.lost}L (${report.vsTopHalf.ppg.toFixed(2)})`
                            : "League split pending",
                        line2: report.vsBottomHalf
                            ? `Btm Half: ${report.vsBottomHalf.won}W-${report.vsBottomHalf.drawn}D-${report.vsBottomHalf.lost}L (${report.vsBottomHalf.ppg.toFixed(2)})`
                            : "",
                        color: "#38bdf8",
                    },
                    {
                        label: "SQUAD ROTATION",
                        line1: report.squadIntel
                            ? `${report.squadIntel.totalPlayersUsed} Players Used`
                            : "N/A",
                        line2: report.squadIntel ? report.squadIntel.rotationLabel : "",
                        color: "#a78bfa",
                    },
                    ...(showEverPresents && report.squadIntel
                        ? [
                              {
                                  label: "EVER-PRESENT SPINE",
                                  line1: `${shortPlayerLabel(report.squadIntel.everPresents[0].name)} (${report.squadIntel.everPresents[0].appearances} apps)`,
                                  line2:
                                      report.squadIntel.everPresents.length > 1
                                          ? report.squadIntel.everPresents
                                                .slice(1, 3)
                                                .map((ep) => `${shortPlayerLabel(ep.name)} (${ep.appearances})`)
                                                .join(" • ")
                                          : "",
                                  color: "#34d399",
                              },
                          ]
                        : []),
                    hasCardStats
                        ? {
                              label: "TEAM DISCIPLINE",
                              line1: `${report.squadIntel!.totalYellows} Yellows • ${report.squadIntel!.totalReds} Reds`,
                              line2: `${report.squadIntel!.cardsPerGame.toFixed(1)} cards per game`,
                              color: "#fb7185",
                          }
                        : report.cupSummary && report.cupSummary.played > 0
                          ? {
                                label: "CUP COMPETITIONS",
                                line1: `${report.cupSummary.won}W • ${report.cupSummary.drawn}D • ${report.cupSummary.lost}L`,
                                line2: `${report.cupSummary.goalsFor} GF • ${report.cupSummary.goalsAgainst} GA (${report.cupSummary.played} ties)`,
                                color: "#fbbf24",
                            }
                          : {
                                label: "LEAGUE SAMPLE",
                                line1: `${report.played} League Matches`,
                                line2: `${report.cleanSheets} clean sheets (${report.cleanSheetPct}%)`,
                                color: "#fbbf24",
                            },
                ];

                const count = intelTiles.length;
                const intelW = (W - 112 - (count - 1) * 12) / count;
                const intelH = 132;

                intelTiles.forEach((it, idx) => {
                    const ix = 56 + idx * (intelW + 12);
                    ctx.fillStyle = "rgba(15, 23, 42, 0.9)";
                    ctx.strokeStyle = "rgba(148, 163, 184, 0.22)";
                    ctx.lineWidth = 2;
                    ctx.beginPath();
                    ctx.roundRect(ix, curY, intelW, intelH, 16);
                    ctx.fill();
                    ctx.stroke();

                    ctx.textAlign = "left";
                    ctx.fillStyle = it.color;
                    ctx.font = "900 12px -apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif";
                    ctx.fillText(it.label, ix + 15, curY + 28);

                    ctx.fillStyle = "#ffffff";
                    ctx.font = "800 16px -apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif";
                    ctx.fillText(it.line1.slice(0, 32), ix + 15, curY + 66);

                    ctx.fillStyle = "#cbd5e1";
                    ctx.font = "600 14px -apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif";
                    ctx.fillText(it.line2.slice(0, 34), ix + 15, curY + 98);
                });

                curY += 150;
            }

            // Key Strengths vs Where They Drop Points (or Early-Season Sample Guard when < 5 league games)
            const colH = isEarlySeason ? 152 : 292;
            if (isEarlySeason) {
                ctx.fillStyle = "rgba(15, 23, 42, 0.9)";
                ctx.strokeStyle = "rgba(251, 191, 36, 0.38)";
                ctx.beginPath();
                ctx.roundRect(56, curY, W - 112, colH, 18);
                ctx.fill();
                ctx.stroke();

                ctx.fillStyle = "#fbbf24";
                ctx.font = "900 16px -apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif";
                ctx.fillText(
                    `EARLY SEASON SAMPLE (${report.played} LEAGUE ${report.played === 1 ? "GAME" : "GAMES"} PLAYED)`,
                    80,
                    curY + 38
                );

                ctx.fillStyle = "#f1f5f9";
                ctx.font = "600 19px -apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif";
                const noteLines = wrapCanvasText(ctx, earlySeasonNote, W - 160).slice(0, 3);
                noteLines.forEach((ln, idx) => {
                    ctx.fillText(ln, 80, curY + 78 + idx * 27);
                });
            } else {
                const colW = (W - 112 - 20) / 2;

                // Left Column: Key Strengths (emerald, matching live card)
                ctx.fillStyle = "rgba(15, 23, 42, 0.9)";
                ctx.strokeStyle = "rgba(16, 185, 129, 0.45)";
                ctx.beginPath();
                ctx.roundRect(56, curY, colW, colH, 18);
                ctx.fill();
                ctx.stroke();

                ctx.fillStyle = "#34d399";
                ctx.font = "900 17px -apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif";
                ctx.fillText("KEY STRENGTHS", 80, curY + 36);

                ctx.fillStyle = "#f1f5f9";
                ctx.font = "600 18px -apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif";
                let sy = curY + 72;
                const canvasStrengths =
                    report.strengths.length > 0
                        ? report.strengths.slice(0, 3)
                        : [noStrengthNote];
                canvasStrengths.forEach((s) => {
                    const lines = wrapCanvasText(ctx, `• ${s}`, colW - 44).slice(0, 3);
                    lines.forEach((ln) => {
                        ctx.fillText(ln, 80, sy);
                        sy += 25;
                    });
                    sy += 10;
                });

                // Right Column: Where They Drop Points (rose/club accent, matching live card)
                const rx = 56 + colW + 20;
                ctx.fillStyle = "rgba(15, 23, 42, 0.9)";
                ctx.strokeStyle = "rgba(244, 63, 94, 0.45)";
                ctx.beginPath();
                ctx.roundRect(rx, curY, colW, colH, 18);
                ctx.fill();
                ctx.stroke();

                ctx.fillStyle = "#fb7185";
                ctx.font = "900 17px -apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif";
                ctx.fillText("WHERE THEY DROP POINTS", rx + 24, curY + 36);

                ctx.fillStyle = "#f1f5f9";
                ctx.font = "600 18px -apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif";
                let wy = curY + 72;
                const canvasWeaknesses =
                    report.weaknesses.length > 0 ? report.weaknesses.slice(0, 3) : [noWeaknessNote];
                canvasWeaknesses.forEach((w) => {
                    const lines = wrapCanvasText(ctx, `• ${w}`, colW - 44).slice(0, 3);
                    lines.forEach((ln) => {
                        ctx.fillText(ln, rx + 24, wy);
                        wy += 25;
                    });
                    wy += 10;
                });
            }

            // Latest League Results Strip
            if (report.recentMatches.length > 0) {
                const resY = curY + colH + 22;
                ctx.fillStyle = "#94a3b8";
                ctx.font = "800 14px -apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif";
                ctx.textAlign = "left";
                ctx.fillText("LEAGUE RESULTS:", 56, resY + 22);

                let mx = 200;
                report.recentMatches.slice(0, 4).forEach((m) => {
                    const label = `${m.isHome ? "vs" : "@"} ${m.opponent.slice(0, 15)} ${m.scoreLabel}`;
                    ctx.font = "700 15px -apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif";
                    const pillW = Math.min(210, ctx.measureText(label).width + 38);
                    if (mx + pillW > W - 56) return;

                    ctx.fillStyle = "rgba(15, 23, 42, 0.95)";
                    ctx.strokeStyle = "rgba(148, 163, 184, 0.22)";
                    ctx.beginPath();
                    ctx.roundRect(mx, resY, pillW, 34, 9);
                    ctx.fill();
                    ctx.stroke();

                    ctx.fillStyle =
                        m.outcome === "W" ? "#10b981" : m.outcome === "D" ? "#f59e0b" : "#ef4444";
                    ctx.beginPath();
                    ctx.arc(mx + 15, resY + 17, 5, 0, Math.PI * 2);
                    ctx.fill();

                    ctx.fillStyle = "#e2e8f0";
                    ctx.fillText(label, mx + 26, resY + 22);
                    mx += pillW + 10;
                });
            }

            // Footer Watermark
            ctx.fillStyle = "#64748b";
            ctx.font = "800 17px -apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif";
            ctx.textAlign = "left";
            ctx.fillText("CLUBFLOW • OPPOSITION SCOUTING CARD", 56, H - 34);
            ctx.textAlign = "right";
            ctx.fillStyle = effectiveClubTextHex;
            ctx.fillText("clubflow.org.uk/scout", W - 56, H - 34);

            const dataUrl = canvas.toDataURL("image/png");
            const link = document.createElement("a");
            const slug = report.teamName
                .toLowerCase()
                .replace(/[^a-z0-9]+/g, "-")
                .replace(/^-|-$/g, "");
            link.download = `clubflow-scout-${slug || "opposition"}.png`;
            link.href = dataUrl;
            link.click();
        } finally {
            setIsExportingPng(false);
        }
    };

    return (
        <div className="space-y-3">
            {/* Native ClubFlow Visual Scouting Card */}
            <div className="relative rounded-2xl bg-surface-1 text-foreground border border-border shadow-sm overflow-hidden">
                {/* Club Brand Accent Top Bar */}
                <div className="h-1.5 w-full bg-brand" />

                <div className="p-5 sm:p-6 space-y-5 relative">
                    {/* Header Row */}
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                        <div className="space-y-2 min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-brand/10 border border-brand/25 text-brand text-[11px] font-extrabold uppercase tracking-wider">
                                    <BarChart3 className="h-3 w-3" />
                                    Opposition Scouting Card
                                </span>
                                <span
                                    className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border text-[11px] font-extrabold uppercase tracking-wider ${tierConfig.badgeBg}`}
                                >
                                    <Trophy className="h-3 w-3" />
                                    {report.threatTier}
                                </span>
                                {report.isYouthSafeguarded && (
                                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-sky-500/12 border border-sky-500/35 text-sky-700 dark:text-sky-300 text-[11px] font-extrabold uppercase tracking-wider">
                                        <ShieldCheck className="h-3 w-3" />
                                        U18 Safeguarding • Team Stats Only
                                    </span>
                                )}
                            </div>

                            <h2 className="text-2xl sm:text-3xl font-black tracking-tight text-foreground break-words">
                                {report.teamName}
                            </h2>
                            <p className="text-xs sm:text-sm font-semibold text-muted-foreground flex flex-wrap items-center gap-2">
                                {report.position && (
                                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-surface-2 border border-border text-foreground font-black text-xs">
                                        <Trophy className="h-3.5 w-3.5 text-amber-500" />#{report.position}
                                        {report.totalTeams ? ` of ${report.totalTeams}` : ""}
                                    </span>
                                )}
                                <span>{report.leagueName}</span>
                            </p>

                            {/* Last 5 Form + Full-Season Uncapped Streak + #8 Rest/Midweek Alert */}
                            <div className="flex flex-wrap items-center gap-1.5 pt-1">
                                {report.last5.map((res, idx) => (
                                    <span
                                        key={idx}
                                        className={`w-7 h-7 rounded-lg text-xs font-black flex items-center justify-center shadow-xs ${
                                            res === "W"
                                                ? "bg-emerald-500 text-white"
                                                : res === "D"
                                                  ? "bg-amber-400 text-slate-950"
                                                  : "bg-rose-500 text-white"
                                        }`}
                                    >
                                        {res}
                                    </span>
                                ))}
                                <span className="ml-1 px-2.5 py-1 rounded-lg bg-surface-2 border border-border text-xs font-extrabold text-foreground">
                                    {getStreakEmoji(report.streakLabel)} {report.streakLabel}
                                </span>

                                {report.restAlert && (
                                    <span
                                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-bold ${
                                            report.restAlert.isShortTurnaround
                                                ? "bg-amber-500/12 border-amber-500/35 text-amber-700 dark:text-amber-300"
                                                : "bg-surface-2 border-border text-muted-foreground"
                                        }`}
                                    >
                                        <Clock className="h-3.5 w-3.5 shrink-0" />
                                        {report.restAlert.label}
                                    </span>
                                )}
                            </div>
                        </div>

                        {/* Season Rating Ring */}
                        <div className="flex items-center gap-3 sm:flex-col sm:items-center shrink-0 bg-surface-2 border border-border rounded-2xl px-4 py-3">
                            <div
                                className="w-14 h-14 rounded-full flex flex-col items-center justify-center border-4 bg-surface-1 shadow-xs"
                                style={{ borderColor: tierConfig.ringHex }}
                            >
                                <span className="text-xl font-black leading-none text-foreground">
                                    {report.threatScore}
                                </span>
                                <span className="text-[8px] font-black uppercase tracking-wider text-muted-foreground mt-0.5">
                                    Rating
                                </span>
                            </div>
                            <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">
                                Season Rating
                            </span>
                        </div>
                    </div>

                    {/* 4 Core Metric Tiles (with PPG Rank, Attack Rank & Defence Rank) */}
                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
                        <div className="rounded-xl bg-surface-2/60 border border-border p-3.5">
                            <div className="flex items-center justify-between gap-1.5">
                                <span className="text-[11px] font-extrabold uppercase tracking-wider text-muted-foreground">
                                    Points Per Game
                                </span>
                                {report.ppgRank && (
                                    <span className="px-1.5 py-0.5 rounded bg-brand/10 border border-brand/25 text-brand text-[10px] font-black">
                                        #{report.ppgRank} PPG
                                    </span>
                                )}
                            </div>
                            <div className="text-xl sm:text-2xl font-black text-foreground mt-1">
                                {report.ppg.toFixed(2)}{" "}
                                <span className="text-xs font-bold text-muted-foreground">PPG</span>
                            </div>
                            <div className="text-xs font-semibold text-muted-foreground mt-0.5">
                                {report.won}W • {report.drawn}D • {report.lost}L ({report.points} pts)
                            </div>
                        </div>

                        <div className="rounded-xl bg-surface-2/60 border border-border p-3.5">
                            <div className="flex items-center justify-between gap-1.5">
                                <span className="text-[11px] font-extrabold uppercase tracking-wider text-muted-foreground">
                                    Goals Scored
                                </span>
                                {report.attackRank && (
                                    <span className="px-1.5 py-0.5 rounded bg-emerald-500/12 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-[10px] font-black">
                                        #{report.attackRank} Attack
                                    </span>
                                )}
                            </div>
                            <div className="text-xl sm:text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-1">
                                {report.goalsPerGame.toFixed(2)}{" "}
                                <span className="text-xs font-bold text-muted-foreground">/ game</span>
                            </div>
                            <div className="text-xs font-semibold text-muted-foreground mt-0.5">
                                {report.goalsFor} scored in {report.played} games
                            </div>
                        </div>

                        <div className="rounded-xl bg-surface-2/60 border border-border p-3.5">
                            <div className="flex items-center justify-between gap-1.5">
                                <span className="text-[11px] font-extrabold uppercase tracking-wider text-muted-foreground">
                                    Goals Conceded
                                </span>
                                {report.defenceRank && (
                                    <span className="px-1.5 py-0.5 rounded bg-sky-500/12 border border-sky-500/30 text-sky-700 dark:text-sky-300 text-[10px] font-black">
                                        #{report.defenceRank} Defence
                                    </span>
                                )}
                            </div>
                            <div
                                className={`text-xl sm:text-2xl font-black mt-1 ${
                                    report.concededPerGame >= 1.9
                                        ? "text-rose-600 dark:text-rose-400"
                                        : "text-sky-600 dark:text-sky-400"
                                }`}
                            >
                                {report.concededPerGame.toFixed(2)}{" "}
                                <span className="text-xs font-bold text-muted-foreground">/ game</span>
                            </div>
                            <div className="text-xs font-semibold text-muted-foreground mt-0.5">
                                {report.goalsAgainst} conceded • {report.cleanSheetPct}% clean sheets
                            </div>
                        </div>

                        <div className="rounded-xl bg-surface-2/60 border border-border p-3.5">
                            <div className="text-[11px] font-extrabold uppercase tracking-wider text-muted-foreground">
                                Home vs Away PPG
                            </div>
                            <div className="text-xl sm:text-2xl font-black text-foreground mt-1">
                                {report.homeRecord.ppg.toFixed(2)}{" "}
                                <span className="text-xs font-bold text-muted-foreground">vs</span>{" "}
                                {report.awayRecord.ppg.toFixed(2)}
                            </div>
                            <div className="text-xs font-semibold text-muted-foreground mt-0.5">
                                H: {report.homeRecord.won}W-{report.homeRecord.drawn}D-
                                {report.homeRecord.lost}L • A: {report.awayRecord.won}W-
                                {report.awayRecord.drawn}D-{report.awayRecord.lost}L
                            </div>
                        </div>
                    </div>

                    {/* Season Summary Banner */}
                    <div className="rounded-xl bg-brand/5 border border-brand/25 p-4">
                        <div className="text-[11px] font-extrabold uppercase tracking-wider text-brand mb-1">
                            Season Summary
                        </div>
                        <p className="text-sm sm:text-base font-bold text-foreground leading-snug">
                            {report.headlineVerdict}
                        </p>
                    </div>

                    {/* Top Goalscorers + #20 Top-Scorer Recent Squad Availability */}
                    {report.dangerPlayers.length > 0 && (
                        <div className="rounded-xl bg-surface-1 border border-amber-500/35 border-l-4 border-l-amber-500 p-4 space-y-3 shadow-xs">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="text-xs font-black uppercase tracking-wider text-amber-600 dark:text-amber-400 flex items-center gap-1.5">
                                    <Award className="h-4 w-4" />
                                    Top Goalscorers
                                </span>
                                <div className="flex flex-wrap items-center gap-1.5">
                                    {report.topScorerAvailability && (
                                        <span
                                            className={`inline-flex items-center gap-1 text-xs font-bold px-2.5 py-0.5 rounded-full border ${
                                                report.topScorerAvailability.status === "present"
                                                    ? "bg-emerald-500/12 border-emerald-500/35 text-emerald-700 dark:text-emerald-300"
                                                    : "bg-amber-500/15 border-amber-500/40 text-amber-700 dark:text-amber-300"
                                            }`}
                                        >
                                            {report.topScorerAvailability.status === "present" ? (
                                                <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                                            ) : (
                                                <AlertCircle className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                                            )}
                                            {report.topScorerAvailability.label}
                                        </span>
                                    )}
                                    {report.disciplineTarget && (
                                        <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-rose-500/12 border border-rose-500/30 text-rose-700 dark:text-rose-300">
                                            🟨 Most Booked: {report.disciplineTarget.name} (
                                            {report.disciplineTarget.yellowCards}Y
                                            {report.disciplineTarget.redCards > 0
                                                ? `, ${report.disciplineTarget.redCards}R`
                                                : ""}
                                            )
                                        </span>
                                    )}
                                </div>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                                {report.dangerPlayers.map((p, idx) => (
                                    <div
                                        key={p.name}
                                        className="rounded-xl bg-surface-2/70 border border-border p-3.5 space-y-1.5"
                                    >
                                        <div className="flex items-start justify-between gap-2">
                                            <span className="text-xs sm:text-sm font-extrabold text-foreground leading-snug">
                                                #{idx + 1} {p.name}
                                            </span>
                                            <span className="px-2 py-0.5 rounded-md bg-amber-500/12 border border-amber-500/30 text-amber-700 dark:text-amber-300 text-[11px] font-extrabold shrink-0">
                                                {p.goals} {p.goals === 1 ? "Goal" : "Goals"}
                                                {p.appearances > 0 ? ` • ${p.appearances} Apps` : ""}
                                            </span>
                                        </div>
                                        {p.tacticalNote && (
                                            <p className="text-xs text-muted-foreground font-medium leading-snug">
                                                {p.tacticalNote}
                                            </p>
                                        )}
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}

                    {/* 4-Tile Intel Grid: #1 Top/Bottom Half, #15 Rotation, #16 Ever-Presents, #18 Team Discipline */}
                    {hasIntelStrip && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                            {/* #1 — Record vs Top-Half vs Bottom-Half */}
                            {(report.vsTopHalf || report.vsBottomHalf) && (
                                <div className="rounded-xl bg-surface-2/60 border border-border p-3.5 space-y-1.5">
                                    <div className="text-[11px] font-extrabold uppercase tracking-wider text-sky-600 dark:text-sky-400 flex items-center gap-1.5">
                                        <Trophy className="h-3.5 w-3.5" />
                                        vs Top / Bottom Half
                                    </div>
                                    {report.vsTopHalf && (
                                        <div className="flex items-center justify-between text-xs">
                                            <span className="text-muted-foreground font-semibold">
                                                vs Top Half:
                                            </span>
                                            <span className="text-foreground font-extrabold">
                                                {report.vsTopHalf.won}W-{report.vsTopHalf.drawn}D-
                                                {report.vsTopHalf.lost}L ({report.vsTopHalf.ppg.toFixed(2)})
                                            </span>
                                        </div>
                                    )}
                                    {report.vsBottomHalf && (
                                        <div className="flex items-center justify-between text-xs">
                                            <span className="text-muted-foreground font-semibold">
                                                vs Bottom Half:
                                            </span>
                                            <span className="text-emerald-600 dark:text-emerald-400 font-extrabold">
                                                {report.vsBottomHalf.won}W-{report.vsBottomHalf.drawn}D-
                                                {report.vsBottomHalf.lost}L (
                                                {report.vsBottomHalf.ppg.toFixed(2)})
                                            </span>
                                        </div>
                                    )}
                                </div>
                            )}

                            {/* #15 — Squad Rotation / Total Players Used */}
                            {report.squadIntel && (
                                <div className="rounded-xl bg-surface-2/60 border border-border p-3.5 space-y-1">
                                    <div className="text-[11px] font-extrabold uppercase tracking-wider text-violet-600 dark:text-violet-400 flex items-center gap-1.5">
                                        <Users className="h-3.5 w-3.5" />
                                        Squad Rotation
                                    </div>
                                    <div className="text-base sm:text-lg font-black text-foreground">
                                        {report.squadIntel.totalPlayersUsed} Players Used
                                    </div>
                                    <div className="text-xs font-semibold text-muted-foreground">
                                        {report.squadIntel.rotationLabel}
                                    </div>
                                </div>
                            )}

                            {/* #16 — Ever-Present Spine (minimum 3 league games into season) */}
                            {showEverPresents && report.squadIntel && (
                                <div className="rounded-xl bg-surface-2/60 border border-border p-3.5 space-y-1">
                                    <div className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
                                        <ShieldCheck className="h-3.5 w-3.5" />
                                        Ever-Present Spine
                                    </div>
                                    <div className="space-y-0.5 pt-0.5">
                                        {report.squadIntel.everPresents.slice(0, 3).map((ep) => (
                                            <div
                                                key={ep.name}
                                                className="flex items-center justify-between gap-2 text-xs"
                                            >
                                                <span className="text-foreground font-bold truncate">
                                                    {ep.name}
                                                </span>
                                                <span className="text-muted-foreground font-extrabold shrink-0">
                                                    {ep.appearances} {ep.appearances === 1 ? "app" : "apps"}
                                                </span>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}

                            {/* #18 — Team Discipline Totals (or Separate Cup Summary when cards aren't tracked on source site) */}
                            {hasCardStats && report.squadIntel ? (
                                <div className="rounded-xl bg-surface-2/60 border border-border p-3.5 space-y-1">
                                    <div className="text-[11px] font-extrabold uppercase tracking-wider text-rose-600 dark:text-rose-400 flex items-center gap-1.5">
                                        <span>🟨</span>
                                        Team Discipline
                                    </div>
                                    <div className="text-base sm:text-lg font-black text-foreground">
                                        {report.squadIntel.totalYellows}Y • {report.squadIntel.totalReds}R
                                    </div>
                                    <div className="text-xs font-semibold text-muted-foreground">
                                        {report.squadIntel.cardsPerGame.toFixed(1)} cards per game
                                    </div>
                                </div>
                            ) : report.cupSummary && report.cupSummary.played > 0 ? (
                                <div className="rounded-xl bg-surface-2/60 border border-border p-3.5 space-y-1">
                                    <div className="text-[11px] font-extrabold uppercase tracking-wider text-amber-600 dark:text-amber-400 flex items-center gap-1.5">
                                        <Trophy className="h-3.5 w-3.5" />
                                        Cup Runs (Separate)
                                    </div>
                                    <div className="text-base sm:text-lg font-black text-foreground">
                                        {report.cupSummary.won}W • {report.cupSummary.drawn}D •{" "}
                                        {report.cupSummary.lost}L
                                    </div>
                                    <div className="text-xs font-semibold text-muted-foreground">
                                        {report.cupSummary.goalsFor} GF • {report.cupSummary.goalsAgainst} GA (
                                        {report.cupSummary.played}{" "}
                                        {report.cupSummary.played === 1 ? "cup tie" : "cup ties"})
                                    </div>
                                </div>
                            ) : null}
                        </div>
                    )}

                    {/* 2-Column Factual Strengths vs Where They Drop Points (or Early-Season Sample Guard when < 5 league games) */}
                    {isEarlySeason ? (
                        <div className="rounded-xl bg-amber-500/8 border border-amber-500/35 p-4 space-y-1.5">
                            <div className="text-xs font-black uppercase tracking-wider text-amber-700 dark:text-amber-300 flex items-center gap-1.5">
                                <AlertCircle className="h-4 w-4" />
                                Early Season Sample ({report.played} League{" "}
                                {report.played === 1 ? "Game" : "Games"} Played)
                            </div>
                            <p className="text-xs sm:text-sm text-muted-foreground font-medium leading-relaxed">
                                Key Strengths and Where They Drop Points unlock once{" "}
                                <span className="font-extrabold text-foreground">{report.teamName}</span>{" "}
                                have played at least 5 league matches — avoiding unreliable early-season
                                extrapolations.
                            </p>
                        </div>
                    ) : (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            <div className="rounded-xl bg-surface-2/50 border border-emerald-500/30 border-l-4 border-l-emerald-500 p-4 space-y-2.5">
                                <div className="text-xs font-black uppercase tracking-wider text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
                                    <TrendingUp className="h-4 w-4" />
                                    Key Strengths
                                </div>
                                {report.strengths.length > 0 ? (
                                    <ul className="space-y-2 text-xs sm:text-sm text-foreground font-medium leading-relaxed">
                                        {report.strengths.map((s, i) => (
                                            <li key={i} className="flex items-start gap-2">
                                                <span className="text-emerald-500 font-black mt-0.5">
                                                    •
                                                </span>
                                                <span>{s}</span>
                                            </li>
                                        ))}
                                    </ul>
                                ) : (
                                    <p className="text-xs sm:text-sm text-muted-foreground font-medium leading-relaxed">
                                        {noStrengthNote}
                                    </p>
                                )}
                            </div>

                            <div className="rounded-xl bg-surface-2/50 border border-rose-500/30 border-l-4 border-l-rose-500 p-4 space-y-2.5">
                                <div className="text-xs font-black uppercase tracking-wider text-rose-600 dark:text-rose-400 flex items-center gap-1.5">
                                    <TrendingDown className="h-4 w-4" />
                                    Where They Drop Points
                                </div>
                                {report.weaknesses.length > 0 ? (
                                    <ul className="space-y-2 text-xs sm:text-sm text-foreground font-medium leading-relaxed">
                                        {report.weaknesses.map((w, i) => (
                                            <li key={i} className="flex items-start gap-2">
                                                <span className="text-rose-500 font-black mt-0.5">
                                                    •
                                                </span>
                                                <span>{w}</span>
                                            </li>
                                        ))}
                                    </ul>
                                ) : (
                                    <p className="text-xs sm:text-sm text-muted-foreground font-medium leading-relaxed">
                                        {noWeaknessNote}
                                    </p>
                                )}
                            </div>
                        </div>
                    )}

                    {/* League (Priority) vs Cup Competitions Separated Match Tape */}
                    {(report.recentMatches.length > 0 ||
                        (report.cupSummary && report.cupSummary.played > 0)) && (
                        <div className="pt-1 space-y-2.5">
                            {report.cupSummary && report.cupSummary.played > 0 && (
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-surface-2 border border-border">
                                        <button
                                            type="button"
                                            onClick={() => setResultsTab("league")}
                                            className={`px-3 py-1 rounded-lg text-xs font-extrabold transition-all ${
                                                resultsTab === "league"
                                                    ? "bg-brand text-brand-foreground shadow-xs"
                                                    : "text-muted-foreground hover:text-foreground"
                                            }`}
                                        >
                                            League Results (Priority • {report.played})
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setResultsTab("cup")}
                                            className={`px-3 py-1 rounded-lg text-xs font-extrabold transition-all ${
                                                resultsTab === "cup"
                                                    ? "bg-brand text-brand-foreground shadow-xs"
                                                    : "text-muted-foreground hover:text-foreground"
                                            }`}
                                        >
                                            Cup Competitions ({report.cupSummary.played} •{" "}
                                            {report.cupSummary.won}W-{report.cupSummary.drawn}D-
                                            {report.cupSummary.lost}L)
                                        </button>
                                    </div>
                                    <span className="text-[11px] font-semibold text-muted-foreground">
                                        All ratings &amp; PPG above reflect League games only
                                    </span>
                                </div>
                            )}

                            {resultsTab === "cup" && report.cupSummary ? (
                                <div className="rounded-xl bg-surface-2/60 border border-border p-3 space-y-2">
                                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                        <span className="font-extrabold text-amber-600 dark:text-amber-400 uppercase tracking-wider text-[11px]">
                                            Cup Record: {report.cupSummary.won}W • {report.cupSummary.drawn}D •{" "}
                                            {report.cupSummary.lost}L ({report.cupSummary.goalsFor} scored,{" "}
                                            {report.cupSummary.goalsAgainst} conceded)
                                        </span>
                                        {report.cupSummary.competitions.length > 0 && (
                                            <span className="text-[11px] text-muted-foreground font-medium">
                                                {report.cupSummary.competitions.slice(0, 3).join(" • ")}
                                            </span>
                                        )}
                                    </div>
                                    <div className="flex flex-wrap items-center gap-1.5 text-xs">
                                        {report.cupSummary.recentMatches.slice(0, 6).map((m, idx) => (
                                            <span
                                                key={`cup-${m.date}-${idx}`}
                                                title={m.competitionLabel || "Cup Competition"}
                                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-surface-1 border border-border text-foreground font-semibold"
                                            >
                                                <span
                                                    className={`w-2 h-2 rounded-full ${
                                                        m.outcome === "W"
                                                            ? "bg-emerald-500"
                                                            : m.outcome === "D"
                                                              ? "bg-amber-400"
                                                              : "bg-rose-500"
                                                    }`}
                                                />
                                                <span>
                                                    {m.isHome ? "vs" : "@"} {m.opponent}
                                                </span>
                                                <span className="font-black">{m.scoreLabel}</span>
                                            </span>
                                        ))}
                                    </div>
                                </div>
                            ) : (
                                report.recentMatches.length > 0 && (
                                    <div className="flex flex-wrap items-center gap-1.5 text-xs">
                                        <span className="text-muted-foreground font-extrabold uppercase tracking-wider text-[11px] mr-1">
                                            Latest League Results:
                                        </span>
                                        {report.recentMatches.map((m, idx) => (
                                            <span
                                                key={`${m.date}-${idx}`}
                                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-surface-2/80 border border-border text-foreground font-semibold"
                                            >
                                                <span
                                                    className={`w-2 h-2 rounded-full ${
                                                        m.outcome === "W"
                                                            ? "bg-emerald-500"
                                                            : m.outcome === "D"
                                                              ? "bg-amber-400"
                                                              : "bg-rose-500"
                                                    }`}
                                                />
                                                <span>
                                                    {m.isHome ? "vs" : "@"} {m.opponent}
                                                </span>
                                                <span className="font-black">{m.scoreLabel}</span>
                                            </span>
                                        ))}
                                    </div>
                                )
                            )}
                        </div>
                    )}
                </div>
            </div>

            {/* Action Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 bg-surface-1 border border-border rounded-2xl p-3 shadow-xs">
                <div className="flex flex-wrap items-center gap-2">
                    <Button
                        type="button"
                        onClick={handleDownloadScoutingPng}
                        disabled={isExportingPng}
                        className="bg-brand hover:bg-brand-hover text-brand-foreground font-extrabold text-xs h-9"
                    >
                        <Download className="h-3.5 w-3.5 mr-1.5" />
                        {isExportingPng ? "Rendering Card..." : "Download Scouting Card (PNG)"}
                    </Button>

                    <Button
                        type="button"
                        variant="outline"
                        onClick={handleCopyWhatsApp}
                        className="border-border font-extrabold text-xs h-9"
                    >
                        {copiedWhatsapp ? (
                            <>
                                <Check className="h-3.5 w-3.5 mr-1.5 text-emerald-600 dark:text-emerald-400" />
                                Copied WhatsApp Briefing!
                            </>
                        ) : (
                            <>
                                <Share2 className="h-3.5 w-3.5 mr-1.5 text-muted-foreground" />
                                Copy WhatsApp Briefing
                            </>
                        )}
                    </Button>
                </div>

                {onSaveToReports ? (
                    <Button
                        type="button"
                        variant="outline"
                        onClick={() => onSaveToReports(report)}
                        disabled={isSaving || savedSuccess}
                        className="border-brand/40 text-brand hover:bg-brand/10 font-black text-xs h-9"
                    >
                        {savedSuccess ? (
                            <>
                                <Check className="h-3.5 w-3.5 mr-1.5" />
                                Saved to Opposition Reports!
                            </>
                        ) : (
                            <>
                                <Save className="h-3.5 w-3.5 mr-1.5" />
                                {isSaving ? "Saving Report..." : "Save to Opposition Reports"}
                            </>
                        )}
                    </Button>
                ) : isPublicMode ? (
                    <Link
                        href="/signup"
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-brand hover:bg-brand-hover text-brand-foreground font-black text-xs transition-all shadow-xs"
                    >
                        Build Your Starting XI Free
                        <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                ) : null}
            </div>
        </div>
    );
}
