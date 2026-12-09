"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
    Download,
    Share2,
    Check,
    ShieldAlert,
    Target,
    Zap,
    Trophy,
    Flame,
    AlertTriangle,
    Save,
    ArrowRight,
    Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ScoutOppositionReportData } from "@/app/api/public/scout-opposition/route";

interface VisualScoutingCardProps {
    report: ScoutOppositionReportData;
    clubName?: string;
    onSaveToReports?: (report: ScoutOppositionReportData) => void | Promise<void>;
    isSaving?: boolean;
    savedSuccess?: boolean;
    isPublicMode?: boolean;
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

export function VisualScoutingCard({
    report,
    clubName,
    onSaveToReports,
    isSaving = false,
    savedSuccess = false,
    isPublicMode = false,
}: VisualScoutingCardProps) {
    const [isExportingPng, setIsExportingPng] = useState(false);
    const [copiedWhatsapp, setCopiedWhatsapp] = useState(false);

    const tierConfig = (() => {
        switch (report.threatTier) {
            case "TITLE CONTENDER":
                return {
                    badgeBg: "bg-rose-500/20 border-rose-400/50 text-rose-300",
                    ringHex: "#f43f5e",
                    accentHex: "#fb7185",
                };
            case "HIGH-POWERED ATTACK":
                return {
                    badgeBg: "bg-amber-500/20 border-amber-400/50 text-amber-300",
                    ringHex: "#f59e0b",
                    accentHex: "#fbbf24",
                };
            case "VULNERABLE TARGET":
                return {
                    badgeBg: "bg-emerald-500/20 border-emerald-400/50 text-emerald-300",
                    ringHex: "#10b981",
                    accentHex: "#34d399",
                };
            default:
                return {
                    badgeBg: "bg-sky-500/20 border-sky-400/50 text-sky-300",
                    ringHex: "#38bdf8",
                    accentHex: "#7dd3fc",
                };
        }
    })();

    const buildWhatsAppBriefing = (): string => {
        const posStr = report.position
            ? `#${report.position}${report.totalTeams ? `/${report.totalTeams}` : ""} • `
            : "";
        const formStr = report.last5.length > 0 ? report.last5.join("-") : "N/A";
        const lines = [
            `🕵️ *OPPOSITION SCOUTING DOSSIER: ${report.teamName.toUpperCase()}*`,
            `🏆 ${report.leagueName}`,
            `📊 ${posStr}${report.won}W-${report.drawn}D-${report.lost}L (${report.ppg.toFixed(2)} PPG) • Form: ${formStr} (${report.streakLabel})`,
            `⚽ Attack: ${report.goalsPerGame.toFixed(2)} GF/g (${report.goalsFor}) | 🛡️ Defence: ${report.concededPerGame.toFixed(2)} GA/g (${report.goalsAgainst})`,
            report.homeRecord.played > 0 || report.awayRecord.played > 0
                ? `🏠 Home: ${report.homeRecord.ppg.toFixed(2)} PPG (${report.homeRecord.won}W-${report.homeRecord.drawn}D-${report.homeRecord.lost}L) | 🚌 Away: ${report.awayRecord.ppg.toFixed(2)} PPG (${report.awayRecord.won}W-${report.awayRecord.drawn}D-${report.awayRecord.lost}L)`
                : "",
            "",
            `💡 *VERDICT:* ${report.headlineVerdict}`,
            "",
            ...(report.dangerPlayers.length > 0
                ? [
                      `🚨 *KEY THREATS:*`,
                      ...report.dangerPlayers
                          .slice(0, 2)
                          .map(
                              (p, i) =>
                                  `• #${i + 1} ${p.name} — ${p.goals}G in ${p.appearances || "?"} apps${p.yellowCards > 0 ? ` (${p.yellowCards}Y)` : ""}`
                          ),
                      "",
                  ]
                : []),
            `🎯 *HOW WE BEAT THEM:*`,
            ...report.weaknesses.map((w) => `• ${w}`),
            "",
            `🛡️ *GAMEPLAN:* ${report.gameplanCues.restDefenceShape}`,
            `⚡ *TRIGGER:* ${report.gameplanCues.outOfPossession}`,
            "",
            `_Generated in 3s with ClubFlow AI Scout_`,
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
            const H = 1380;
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

            // Top radial emerald/sky stadium glow
            const glow = ctx.createRadialGradient(W * 0.8, 120, 20, W * 0.8, 120, 520);
            glow.addColorStop(0, "rgba(16, 185, 129, 0.22)");
            glow.addColorStop(0.6, "rgba(56, 189, 248, 0.08)");
            glow.addColorStop(1, "rgba(5, 9, 20, 0)");
            ctx.fillStyle = glow;
            ctx.fillRect(0, 0, W, 640);

            // Top accent bar
            const barGrad = ctx.createLinearGradient(0, 0, W, 0);
            barGrad.addColorStop(0, "#10b981");
            barGrad.addColorStop(0.5, "#38bdf8");
            barGrad.addColorStop(1, "#f59e0b");
            ctx.fillStyle = barGrad;
            ctx.fillRect(0, 0, W, 10);

            // Header Tag & Threat Tier
            ctx.fillStyle = "#34d399";
            ctx.font = "900 20px -apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif";
            ctx.textAlign = "left";
            ctx.fillText(
                `⚡ CLUBFLOW AI OPPOSITION DOSSIER${clubName ? ` • PREPARED FOR ${clubName.toUpperCase()}` : ""}`,
                56,
                64
            );

            // Team Name
            ctx.fillStyle = "#ffffff";
            ctx.font = "900 54px -apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif";
            const displayTeam =
                report.teamName.length > 24
                    ? `${report.teamName.slice(0, 23)}…`
                    : report.teamName;
            ctx.fillText(displayTeam.toUpperCase(), 56, 128);

            // League Subtitle
            ctx.fillStyle = "#94a3b8";
            ctx.font = "700 22px -apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif";
            const subLine = `${report.position ? `#${report.position}${report.totalTeams ? ` of ${report.totalTeams}` : ""}  •  ` : ""}${report.leagueName}`;
            ctx.fillText(subLine.slice(0, 62), 56, 166);

            // Threat Score Circle on Top Right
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
            ctx.font = "800 13px -apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif";
            ctx.fillText("THREAT", cx, cy + 28);
            ctx.restore();

            // Form Strip & Streak
            let fx = 56;
            const fy = 194;
            ctx.textAlign = "center";
            const formTokens = report.last5.length > 0 ? report.last5 : (["D"] as const);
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

            // Streak & Tier Pill
            ctx.fillStyle = "rgba(30, 41, 59, 0.95)";
            ctx.beginPath();
            ctx.roundRect(fx + 8, fy, 260, 36, 9);
            ctx.fill();
            ctx.fillStyle = "#e2e8f0";
            ctx.font = "800 17px -apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif";
            ctx.textAlign = "left";
            ctx.fillText(`🔥 ${report.streakLabel.toUpperCase()}`, fx + 22, fy + 24);

            ctx.fillStyle = "rgba(30, 41, 59, 0.95)";
            ctx.beginPath();
            ctx.roundRect(fx + 280, fy, 275, 36, 9);
            ctx.fill();
            ctx.fillStyle = tierConfig.accentHex;
            ctx.fillText(`⚡ ${report.threatTier}`, fx + 294, fy + 24);

            // 4 Stat Tiles Row
            const tileY = 254;
            const tileW = (W - 112 - 36) / 4;
            const tileH = 128;
            const tiles = [
                {
                    label: "SEASON RECORD",
                    big: `${report.ppg.toFixed(2)} PPG`,
                    sub: `${report.won}W • ${report.drawn}D • ${report.lost}L (${report.points} pts)`,
                    color: "#ffffff",
                },
                {
                    label: "ATTACK OUTPUT",
                    big: `${report.goalsPerGame.toFixed(2)} /G`,
                    sub: `${report.goalsFor} scored in ${report.played} games`,
                    color: "#34d399",
                },
                {
                    label: "DEFENSIVE LEAK",
                    big: `${report.concededPerGame.toFixed(2)} /G`,
                    sub: `${report.goalsAgainst} GA • ${report.cleanSheetPct}% clean sheets`,
                    color: report.concededPerGame >= 1.9 ? "#fb7185" : "#38bdf8",
                },
                {
                    label: "HOME vs AWAY",
                    big: `${report.homeRecord.ppg.toFixed(1)} vs ${report.awayRecord.ppg.toFixed(1)}`,
                    sub: `Home PPG vs Away PPG`,
                    color: "#fbbf24",
                },
            ];

            tiles.forEach((t, i) => {
                const tx = 56 + i * (tileW + 12);
                ctx.fillStyle = "rgba(15, 23, 42, 0.88)";
                ctx.strokeStyle = "rgba(148, 163, 184, 0.18)";
                ctx.lineWidth = 2;
                ctx.beginPath();
                ctx.roundRect(tx, tileY, tileW, tileH, 18);
                ctx.fill();
                ctx.stroke();

                ctx.textAlign = "left";
                ctx.fillStyle = "#94a3b8";
                ctx.font = "800 14px -apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif";
                ctx.fillText(t.label, tx + 18, tileY + 30);

                ctx.fillStyle = t.color;
                ctx.font = "900 34px -apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif";
                ctx.fillText(t.big, tx + 18, tileY + 76);

                ctx.fillStyle = "#cbd5e1";
                ctx.font = "600 14px -apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif";
                ctx.fillText(t.sub.slice(0, 28), tx + 18, tileY + 106);
            });

            // Headline Analyst Verdict Box
            const verdictY = 404;
            ctx.fillStyle = "rgba(16, 185, 129, 0.12)";
            ctx.strokeStyle = "rgba(52, 211, 153, 0.45)";
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.roundRect(56, verdictY, W - 112, 108, 18);
            ctx.fill();
            ctx.stroke();

            ctx.fillStyle = "#34d399";
            ctx.font = "900 16px -apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif";
            ctx.textAlign = "left";
            ctx.fillText("ANALYST VERDICT", 80, verdictY + 32);

            ctx.fillStyle = "#f8fafc";
            ctx.font = "800 23px -apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif";
            const vLines = wrapCanvasText(ctx, report.headlineVerdict, W - 160).slice(0, 2);
            vLines.forEach((ln, idx) => {
                ctx.fillText(ln, 80, verdictY + 66 + idx * 28);
            });

            // Danger Men Section
            let curY = 534;
            ctx.fillStyle = "rgba(15, 23, 42, 0.88)";
            ctx.strokeStyle = "rgba(251, 191, 36, 0.35)";
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.roundRect(56, curY, W - 112, 186, 18);
            ctx.fill();
            ctx.stroke();

            ctx.fillStyle = "#fbbf24";
            ctx.font = "900 18px -apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif";
            ctx.fillText("🚨 KEY PLAYER THREATS & DISCIPLINE INTEL", 80, curY + 34);

            if (report.dangerPlayers.length > 0) {
                report.dangerPlayers.slice(0, 3).forEach((p, idx) => {
                    const py = curY + 72 + idx * 38;
                    ctx.fillStyle = "#ffffff";
                    ctx.font = "800 20px -apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif";
                    ctx.fillText(
                        `#${idx + 1}  ${p.name}`,
                        80,
                        py
                    );
                    ctx.fillStyle = "#34d399";
                    ctx.font = "800 19px -apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif";
                    ctx.fillText(
                        `${p.goals} GOALS  •  ${p.appearances || "?"} APPS${p.yellowCards > 0 ? `  •  ${p.yellowCards} YC` : ""}`,
                        430,
                        py
                    );
                    ctx.fillStyle = "#94a3b8";
                    ctx.font = "700 16px -apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif";
                    ctx.fillText(p.roleTag.toUpperCase(), 805, py);
                });
            } else {
                ctx.fillStyle = "#cbd5e1";
                ctx.font = "700 20px -apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif";
                ctx.fillText(
                    `• Attack averages ${report.goalsPerGame.toFixed(2)} GF/game (${report.bttsPct}% of matches see Both Teams Score)`,
                    80,
                    curY + 82
                );
                ctx.fillText(
                    `• ${report.over25Pct}% of fixtures hit Over 2.5 Goals — high transition volume in wide channels`,
                    80,
                    curY + 124
                );
                ctx.fillStyle = "#94a3b8";
                ctx.font = "600 16px -apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif";
                ctx.fillText(
                    "(Individual player names hidden by league privacy settings on FA Full-Time)",
                    80,
                    curY + 160
                );
            }

            // Strengths vs How to Beat Them (2 Columns)
            curY = 742;
            const colW = (W - 112 - 20) / 2;
            const colH = 290;

            // Left Column: Strengths
            ctx.fillStyle = "rgba(15, 23, 42, 0.88)";
            ctx.strokeStyle = "rgba(56, 189, 248, 0.3)";
            ctx.beginPath();
            ctx.roundRect(56, curY, colW, colH, 18);
            ctx.fill();
            ctx.stroke();

            ctx.fillStyle = "#38bdf8";
            ctx.font = "900 18px -apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif";
            ctx.fillText("⚠️ WHAT THEY DO WELL", 80, curY + 36);

            ctx.fillStyle = "#e2e8f0";
            ctx.font = "600 18px -apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif";
            let sy = curY + 72;
            report.strengths.slice(0, 3).forEach((s) => {
                const lines = wrapCanvasText(ctx, `• ${s}`, colW - 44).slice(0, 3);
                lines.forEach((ln) => {
                    ctx.fillText(ln, 80, sy);
                    sy += 25;
                });
                sy += 10;
            });

            // Right Column: How to Exploit
            const rx = 56 + colW + 20;
            ctx.fillStyle = "rgba(15, 23, 42, 0.88)";
            ctx.strokeStyle = "rgba(16, 185, 129, 0.45)";
            ctx.beginPath();
            ctx.roundRect(rx, curY, colW, colH, 18);
            ctx.fill();
            ctx.stroke();

            ctx.fillStyle = "#34d399";
            ctx.font = "900 18px -apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif";
            ctx.fillText("🎯 HOW TO BEAT THEM", rx + 24, curY + 36);

            ctx.fillStyle = "#e2e8f0";
            ctx.font = "600 18px -apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif";
            let wy = curY + 72;
            report.weaknesses.slice(0, 3).forEach((w) => {
                const lines = wrapCanvasText(ctx, `• ${w}`, colW - 44).slice(0, 3);
                lines.forEach((ln) => {
                    ctx.fillText(ln, rx + 24, wy);
                    wy += 25;
                });
                wy += 10;
            });

            // Tactical Gameplan Box
            curY = 1054;
            ctx.fillStyle = "rgba(15, 23, 42, 0.95)";
            ctx.strokeStyle = "rgba(148, 163, 184, 0.22)";
            ctx.beginPath();
            ctx.roundRect(56, curY, W - 112, 224, 18);
            ctx.fill();
            ctx.stroke();

            ctx.fillStyle = "#fde047";
            ctx.font = "900 18px -apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif";
            ctx.fillText("📋 RECOMMENDED MATCHDAY GAMEPLAN", 80, curY + 36);

            const cues = [
                { tag: "REST-DEFENCE", text: report.gameplanCues.restDefenceShape, color: "#34d399" },
                { tag: "PRESSING CUE", text: report.gameplanCues.outOfPossession, color: "#38bdf8" },
                { tag: "KEY EXPLOIT", text: report.gameplanCues.keyExploit, color: "#fbbf24" },
            ];
            cues.forEach((c, idx) => {
                const cyRow = curY + 78 + idx * 52;
                ctx.fillStyle = "rgba(30, 41, 59, 0.95)";
                ctx.beginPath();
                ctx.roundRect(80, cyRow - 22, 162, 32, 8);
                ctx.fill();
                ctx.fillStyle = c.color;
                ctx.font = "900 14px -apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif";
                ctx.fillText(c.tag, 94, cyRow - 1);

                ctx.fillStyle = "#f1f5f9";
                ctx.font = "700 18px -apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif";
                const clipped = c.text.length > 74 ? `${c.text.slice(0, 73)}…` : c.text;
                ctx.fillText(clipped, 258, cyRow);
            });

            // Footer Watermark
            ctx.fillStyle = "#64748b";
            ctx.font = "800 18px -apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif";
            ctx.textAlign = "between" as CanvasTextAlign;
            ctx.textAlign = "left";
            ctx.fillText("BUILT WITH CLUBFLOW • INSTANT AI OPPOSITION SCOUT", 56, H - 38);
            ctx.textAlign = "right";
            ctx.fillStyle = "#34d399";
            ctx.fillText("clubflow.org.uk/scout", W - 56, H - 38);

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
            {/* Broadcast Visual Scouting Card */}
            <div className="relative rounded-3xl bg-gradient-to-br from-[#060b17] via-[#0c1528] to-[#070d1a] text-white border border-slate-700/70 shadow-2xl overflow-hidden">
                {/* Top Stadium Accent Gradient */}
                <div className="h-1.5 w-full bg-gradient-to-r from-emerald-400 via-sky-400 to-amber-400" />
                <div className="pointer-events-none absolute -top-24 -right-24 w-80 h-80 rounded-full bg-emerald-500/15 blur-3xl" />

                <div className="p-5 sm:p-7 space-y-5 relative">
                    {/* Header Row */}
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                        <div className="space-y-2 min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-400/40 text-emerald-300 text-[10px] font-black uppercase tracking-widest">
                                    <Sparkles className="h-3 w-3" />
                                    ClubFlow AI Scout Dossier
                                </span>
                                <span
                                    className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border text-[10px] font-black uppercase tracking-wider ${tierConfig.badgeBg}`}
                                >
                                    <Flame className="h-3 w-3" />
                                    {report.threatTier}
                                </span>
                            </div>

                            <h2 className="text-2xl sm:text-3xl font-black tracking-tight text-white break-words">
                                {report.teamName}
                            </h2>
                            <p className="text-xs sm:text-sm font-semibold text-slate-400 flex flex-wrap items-center gap-2">
                                {report.position && (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-800/90 border border-slate-700 text-white font-black text-xs">
                                        <Trophy className="h-3 w-3 text-amber-400" />#{report.position}
                                        {report.totalTeams ? ` of ${report.totalTeams}` : ""}
                                    </span>
                                )}
                                <span>{report.leagueName}</span>
                            </p>

                            {/* Last 5 Form + Streak */}
                            <div className="flex flex-wrap items-center gap-1.5 pt-1">
                                {(report.last5.length > 0 ? report.last5 : (["D"] as const)).map(
                                    (res, idx) => (
                                        <span
                                            key={idx}
                                            className={`w-7 h-7 rounded-lg text-xs font-black flex items-center justify-center shadow-sm ${
                                                res === "W"
                                                    ? "bg-emerald-500 text-white"
                                                    : res === "D"
                                                      ? "bg-amber-400 text-slate-950"
                                                      : "bg-rose-500 text-white"
                                            }`}
                                        >
                                            {res}
                                        </span>
                                    )
                                )}
                                <span className="ml-1 px-2.5 py-1 rounded-lg bg-slate-800/90 border border-slate-700 text-[11px] font-extrabold text-slate-200">
                                    🔥 {report.streakLabel}
                                </span>
                            </div>
                        </div>

                        {/* Threat Score Ring */}
                        <div className="flex items-center gap-3 sm:flex-col sm:items-center shrink-0 bg-slate-900/80 border border-slate-700/80 rounded-2xl px-4 py-3">
                            <div
                                className="w-14 h-14 rounded-full flex flex-col items-center justify-center border-4 shadow-inner"
                                style={{ borderColor: tierConfig.ringHex }}
                            >
                                <span className="text-xl font-black leading-none text-white">
                                    {report.threatScore}
                                </span>
                                <span className="text-[8px] font-black uppercase tracking-wider text-slate-400 mt-0.5">
                                    Threat
                                </span>
                            </div>
                            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                                AI Threat Index
                            </span>
                        </div>
                    </div>

                    {/* 4 Core Metric Tiles */}
                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
                        <div className="rounded-2xl bg-slate-900/85 border border-slate-800 p-3.5">
                            <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                                Season Record
                            </div>
                            <div className="text-xl sm:text-2xl font-black text-white mt-1">
                                {report.ppg.toFixed(2)}{" "}
                                <span className="text-xs font-bold text-slate-400">PPG</span>
                            </div>
                            <div className="text-[11px] font-semibold text-slate-400 mt-0.5">
                                {report.won}W • {report.drawn}D • {report.lost}L ({report.points} pts)
                            </div>
                        </div>

                        <div className="rounded-2xl bg-slate-900/85 border border-slate-800 p-3.5">
                            <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                                Attack Output
                            </div>
                            <div className="text-xl sm:text-2xl font-black text-emerald-400 mt-1">
                                {report.goalsPerGame.toFixed(2)}{" "}
                                <span className="text-xs font-bold text-slate-400">GF/G</span>
                            </div>
                            <div className="text-[11px] font-semibold text-slate-400 mt-0.5">
                                {report.goalsFor} scored in {report.played} games
                            </div>
                        </div>

                        <div className="rounded-2xl bg-slate-900/85 border border-slate-800 p-3.5">
                            <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                                Defensive Leak
                            </div>
                            <div
                                className={`text-xl sm:text-2xl font-black mt-1 ${
                                    report.concededPerGame >= 1.9 ? "text-rose-400" : "text-sky-400"
                                }`}
                            >
                                {report.concededPerGame.toFixed(2)}{" "}
                                <span className="text-xs font-bold text-slate-400">GA/G</span>
                            </div>
                            <div className="text-[11px] font-semibold text-slate-400 mt-0.5">
                                {report.goalsAgainst} GA • {report.cleanSheetPct}% clean sheets
                            </div>
                        </div>

                        <div className="rounded-2xl bg-slate-900/85 border border-slate-800 p-3.5">
                            <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                                Home vs Away
                            </div>
                            <div className="text-xl sm:text-2xl font-black text-amber-300 mt-1">
                                {report.homeRecord.ppg.toFixed(1)}{" "}
                                <span className="text-xs font-bold text-slate-500">vs</span>{" "}
                                {report.awayRecord.ppg.toFixed(1)}
                            </div>
                            <div className="text-[11px] font-semibold text-slate-400 mt-0.5">
                                H: {report.homeRecord.won}W-{report.homeRecord.lost}L • A:{" "}
                                {report.awayRecord.won}W-{report.awayRecord.lost}L
                            </div>
                        </div>
                    </div>

                    {/* Analyst Verdict Banner */}
                    <div className="rounded-2xl bg-emerald-500/10 border border-emerald-400/35 p-4">
                        <div className="text-[10px] font-black uppercase tracking-widest text-emerald-300 mb-1">
                            ⚡ Instant Analyst Verdict
                        </div>
                        <p className="text-sm sm:text-base font-extrabold text-white leading-snug">
                            {report.headlineVerdict}
                        </p>
                    </div>

                    {/* Key Player Threats (Scraped from FA Full-Time Player Stats) */}
                    {report.dangerPlayers.length > 0 && (
                        <div className="rounded-2xl bg-slate-900/90 border border-amber-400/30 p-4 space-y-2.5">
                            <div className="flex items-center justify-between">
                                <span className="text-xs font-black uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                                    <ShieldAlert className="h-4 w-4" />
                                    Scouted Danger Men (FA Full-Time Player Stats)
                                </span>
                                {report.disciplineTarget && (
                                    <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-rose-500/15 border border-rose-400/35 text-rose-300">
                                        🟨 Card Risk: {report.disciplineTarget.name} (
                                        {report.disciplineTarget.yellowCards}Y
                                        {report.disciplineTarget.redCards > 0
                                            ? `/${report.disciplineTarget.redCards}R`
                                            : ""}
                                        )
                                    </span>
                                )}
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                                {report.dangerPlayers.map((p, idx) => (
                                    <div
                                        key={p.name}
                                        className="rounded-xl bg-slate-950/75 border border-slate-800 p-3 space-y-1"
                                    >
                                        <div className="flex items-center justify-between gap-1.5">
                                            <span className="text-xs font-black text-white truncate">
                                                #{idx + 1} {p.name}
                                            </span>
                                            <span className="px-1.5 py-0.5 rounded bg-amber-400/15 text-amber-300 text-[10px] font-black shrink-0">
                                                {p.goals}G / {p.appearances || "?"}A
                                            </span>
                                        </div>
                                        <p className="text-[11px] text-slate-400 leading-snug">
                                            {p.tacticalNote}
                                        </p>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}

                    {/* 2-Column Strengths vs How To Beat Them */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <div className="rounded-2xl bg-slate-900/85 border border-sky-400/25 p-4 space-y-2">
                            <div className="text-xs font-black uppercase tracking-wider text-sky-300 flex items-center gap-1.5">
                                <AlertTriangle className="h-3.5 w-3.5" />
                                What They Do Well
                            </div>
                            <ul className="space-y-1.5 text-xs sm:text-[13px] text-slate-200 font-medium">
                                {report.strengths.map((s, i) => (
                                    <li key={i} className="flex items-start gap-2">
                                        <span className="text-sky-400 font-black mt-0.5">•</span>
                                        <span>{s}</span>
                                    </li>
                                ))}
                            </ul>
                        </div>

                        <div className="rounded-2xl bg-slate-900/85 border border-emerald-400/35 p-4 space-y-2">
                            <div className="text-xs font-black uppercase tracking-wider text-emerald-300 flex items-center gap-1.5">
                                <Target className="h-3.5 w-3.5" />
                                How To Beat Them
                            </div>
                            <ul className="space-y-1.5 text-xs sm:text-[13px] text-slate-200 font-medium">
                                {report.weaknesses.map((w, i) => (
                                    <li key={i} className="flex items-start gap-2">
                                        <span className="text-emerald-400 font-black mt-0.5">•</span>
                                        <span>{w}</span>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    </div>

                    {/* 3 Actionable Matchday Gameplan Cues */}
                    <div className="rounded-2xl bg-slate-950/80 border border-slate-800 p-4 space-y-2.5">
                        <div className="text-xs font-black uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                            <Zap className="h-3.5 w-3.5" />
                            Recommended Matchday Gameplan
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-xs">
                            <div className="rounded-xl bg-slate-900/90 border border-slate-800 p-2.5">
                                <span className="text-[10px] font-black uppercase tracking-wider text-emerald-400 block mb-0.5">
                                    🛡️ Rest-Defence Shape
                                </span>
                                <span className="text-slate-200 font-semibold leading-snug">
                                    {report.gameplanCues.restDefenceShape}
                                </span>
                            </div>
                            <div className="rounded-xl bg-slate-900/90 border border-slate-800 p-2.5">
                                <span className="text-[10px] font-black uppercase tracking-wider text-sky-400 block mb-0.5">
                                    🔥 Pressing Trigger
                                </span>
                                <span className="text-slate-200 font-semibold leading-snug">
                                    {report.gameplanCues.outOfPossession}
                                </span>
                            </div>
                            <div className="rounded-xl bg-slate-900/90 border border-slate-800 p-2.5">
                                <span className="text-[10px] font-black uppercase tracking-wider text-amber-400 block mb-0.5">
                                    ⚡ Key Matchday Exploit
                                </span>
                                <span className="text-slate-200 font-semibold leading-snug">
                                    {report.gameplanCues.keyExploit}
                                </span>
                            </div>
                        </div>
                    </div>

                    {/* Recent Match Tape */}
                    {report.recentMatches.length > 0 && (
                        <div className="pt-1 flex flex-wrap items-center gap-1.5 text-[11px]">
                            <span className="text-slate-400 font-extrabold uppercase tracking-wider text-[10px] mr-1">
                                Latest Results:
                            </span>
                            {report.recentMatches.map((m, idx) => (
                                <span
                                    key={`${m.date}-${idx}`}
                                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-900/90 border border-slate-800 text-slate-200 font-bold"
                                >
                                    <span
                                        className={`w-2 h-2 rounded-full ${
                                            m.outcome === "W"
                                                ? "bg-emerald-400"
                                                : m.outcome === "D"
                                                  ? "bg-amber-400"
                                                  : "bg-rose-400"
                                        }`}
                                    />
                                    <span>
                                        {m.isHome ? "vs" : "@"} {m.opponent}
                                    </span>
                                    <span className="text-white font-black">{m.scoreLabel}</span>
                                </span>
                            ))}
                        </div>
                    )}
                </div>
            </div>

            {/* Action Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 bg-surface-1 border border-border rounded-2xl p-3">
                <div className="flex flex-wrap items-center gap-2">
                    <Button
                        type="button"
                        onClick={handleDownloadScoutingPng}
                        disabled={isExportingPng}
                        className="bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-xs h-9"
                    >
                        <Download className="h-3.5 w-3.5 mr-1.5" />
                        {isExportingPng ? "Rendering HD Card..." : "Download Scouting Card (PNG)"}
                    </Button>

                    <Button
                        type="button"
                        variant="outline"
                        onClick={handleCopyWhatsApp}
                        className="font-extrabold text-xs h-9"
                    >
                        {copiedWhatsapp ? (
                            <>
                                <Check className="h-3.5 w-3.5 mr-1.5 text-emerald-500" />
                                Copied WhatsApp Briefing!
                            </>
                        ) : (
                            <>
                                <Share2 className="h-3.5 w-3.5 mr-1.5" />
                                Copy WhatsApp Briefing
                            </>
                        )}
                    </Button>
                </div>

                {onSaveToReports ? (
                    <Button
                        type="button"
                        onClick={() => onSaveToReports(report)}
                        disabled={isSaving || savedSuccess}
                        className="bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs h-9"
                    >
                        {savedSuccess ? (
                            <>
                                <Check className="h-3.5 w-3.5 mr-1.5" />
                                Saved to Opposition Reports!
                            </>
                        ) : (
                            <>
                                <Save className="h-3.5 w-3.5 mr-1.5" />
                                {isSaving ? "Saving Dossier..." : "Save to Opposition Reports"}
                            </>
                        )}
                    </Button>
                ) : isPublicMode ? (
                    <Link
                        href="/signup"
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs transition-all shadow-sm"
                    >
                        Build Your Starting XI &amp; Beat Them Free
                        <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                ) : null}
            </div>
        </div>
    );
}
