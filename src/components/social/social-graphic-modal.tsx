"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { getSubscription } from "@/lib/subscription-utils";
import { Award, Check, Copy, Download, Loader2, Share2, ShieldHalf, Sparkles, Trophy } from "lucide-react";

export type SocialGraphicVariant = "starting_xi" | "full_time" | "motm";

export interface SocialPitchToken {
    x: number;
    y: number;
    number: string | number;
    name: string;
    role: string;
    isGK?: boolean;
    isCaptain?: boolean;
}

export interface SocialGraphicData {
    clubName: string;
    clubLogo?: string | null;
    squadName?: string;
    primaryColor?: string;
    homeKitShirt?: string;
    gkKitColor?: string;
    opponent: string;
    isHome?: boolean;
    competition?: string;
    dateLabel?: string;
    kickOffTime?: string;
    venue?: string;
    // Starting XI specific
    formationLabel?: string;
    pitchTokens?: SocialPitchToken[];
    substitutes?: string[];
    captainName?: string;
    // Full-Time & MOTM specific
    clubGoals?: number;
    opponentGoals?: number;
    resultOutcome?: "Win" | "Draw" | "Loss" | "Pending";
    goalscorers?: string;
    assists?: string;
    motmName?: string;
    motmPosition?: string;
    motmNumber?: number | string | null;
    motmImageUrl?: string | null;
}

interface SocialGraphicModalProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    initialVariant?: SocialGraphicVariant;
    allowedVariants?: SocialGraphicVariant[];
    data: SocialGraphicData;
}

function getLuminance(hex: string): number {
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

function getSafeAccent(hex?: string): string {
    if (!hex || !/^#[0-9A-Fa-f]{6}$/.test(hex)) return "#e11d48";
    return getLuminance(hex) > 0.8 ? "#e11d48" : hex;
}

function getInitials(name?: string): string {
    if (!name) return "FC";
    const words = name
        .replace(/\b(fc|afc|sc|cf|1st|first|xi)\b/gi, "")
        .trim()
        .split(/\s+/)
        .filter(Boolean);
    if (words.length === 0) return name.slice(0, 2).toUpperCase();
    if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
    return (words[0][0] + words[1][0]).toUpperCase();
}

function loadCanvasImage(src?: string | null): Promise<HTMLImageElement | null> {
    if (!src || typeof window === "undefined") return Promise.resolve(null);
    return new Promise((resolve) => {
        const img = new window.Image();
        img.crossOrigin = "Anonymous";
        img.onload = () => resolve(img);
        img.onerror = () => resolve(null);
        img.src = src;
    });
}

function drawRoundedRect(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number
) {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
}

function wrapCanvasLines(
    ctx: CanvasRenderingContext2D,
    text: string,
    maxWidth: number,
    maxLines = 3
): string[] {
    const words = text.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) return [];
    const lines: string[] = [];
    let current = words[0];

    for (let i = 1; i < words.length; i++) {
        const candidate = `${current} ${words[i]}`;
        if (ctx.measureText(candidate).width <= maxWidth) {
            current = candidate;
        } else {
            lines.push(current);
            current = words[i];
            if (lines.length === maxLines - 1) break;
        }
    }
    lines.push(current);
    return lines.slice(0, maxLines);
}

export function SocialGraphicModal({
    open,
    onOpenChange,
    initialVariant = "starting_xi",
    allowedVariants = ["starting_xi", "full_time", "motm"],
    data,
}: SocialGraphicModalProps) {
    const [variant, setVariant] = useState<SocialGraphicVariant>(initialVariant);
    const [previewUrl, setPreviewUrl] = useState<string | null>(null);
    const [isRendering, setIsRendering] = useState(false);
    const [copiedImg, setCopiedImg] = useState(false);
    const [isPaidPlan, setIsPaidPlan] = useState(false);
    const [includeWatermarkPaidToggle, setIncludeWatermarkPaidToggle] = useState(false);

    useEffect(() => {
        if (open) {
            setVariant(initialVariant);
            const sub = getSubscription();
            setIsPaidPlan(Boolean(sub.isPaymentConfigured));
        }
    }, [open, initialVariant]);

    const showWatermark = !isPaidPlan || includeWatermarkPaidToggle;

    const renderStoryGraphic = useCallback(async () => {
        if (!open || typeof document === "undefined") return;
        setIsRendering(true);

        try {
            const W = 1080;
            const H = 1920;
            const canvas = document.createElement("canvas");
            canvas.width = W;
            canvas.height = H;
            const ctx = canvas.getContext("2d");
            if (!ctx) return;

            const accent = getSafeAccent(data.primaryColor);
            const shirtHex = data.homeKitShirt || accent;
            const shirtText = getLuminance(shirtHex) > 0.68 ? "#0f172a" : "#ffffff";
            const gkHex = data.gkKitColor || "#059669";
            const fontStack = '-apple-system, BlinkMacSystemFont, "Segoe UI", Inter, Roboto, Arial, sans-serif';

            const [logoImg, motmImg] = await Promise.all([
                loadCanvasImage(data.clubLogo),
                variant === "motm" ? loadCanvasImage(data.motmImageUrl) : Promise.resolve(null),
            ]);

            // 1. Deep Atmospheric Stadium Background
            const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
            bgGrad.addColorStop(0, "#070B14");
            bgGrad.addColorStop(0.5, "#0B1120");
            bgGrad.addColorStop(1, "#05080F");
            ctx.fillStyle = bgGrad;
            ctx.fillRect(0, 0, W, H);

            // Top Club Colour Spotlight Glow
            const glowGrad = ctx.createRadialGradient(W / 2, 180, 30, W / 2, 220, 760);
            glowGrad.addColorStop(0, `${accent}52`);
            glowGrad.addColorStop(0.55, `${accent}18`);
            glowGrad.addColorStop(1, "rgba(0,0,0,0)");
            ctx.fillStyle = glowGrad;
            ctx.fillRect(0, 0, W, 1100);

            // Top Club Accent Bar
            ctx.fillStyle = accent;
            ctx.fillRect(0, 0, W, 16);

            // Subtle Grid Texture
            ctx.strokeStyle = "rgba(255,255,255,0.025)";
            ctx.lineWidth = 1;
            for (let gx = 0; gx < W; gx += 72) {
                ctx.beginPath();
                ctx.moveTo(gx, 0);
                ctx.lineTo(gx, H);
                ctx.stroke();
            }
            for (let gy = 0; gy < H; gy += 72) {
                ctx.beginPath();
                ctx.moveTo(0, gy);
                ctx.lineTo(W, gy);
                ctx.stroke();
            }

            // 2. Top Club Crest & Header Lockup
            const headerY = 86;
            const badgeSize = 124;
            const badgeX = 76;

            drawRoundedRect(ctx, badgeX, headerY, badgeSize, badgeSize, 28);
            ctx.fillStyle = "rgba(255,255,255,0.07)";
            ctx.fill();
            ctx.strokeStyle = "rgba(255,255,255,0.18)";
            ctx.lineWidth = 2;
            ctx.stroke();

            if (logoImg) {
                const pad = 16;
                const scale = Math.min(
                    (badgeSize - pad * 2) / logoImg.width,
                    (badgeSize - pad * 2) / logoImg.height
                );
                const dw = logoImg.width * scale;
                const dh = logoImg.height * scale;
                ctx.drawImage(
                    logoImg,
                    badgeX + (badgeSize - dw) / 2,
                    headerY + (badgeSize - dh) / 2,
                    dw,
                    dh
                );
            } else {
                ctx.fillStyle = accent;
                drawRoundedRect(ctx, badgeX + 12, headerY + 12, badgeSize - 24, badgeSize - 24, 20);
                ctx.fill();
                ctx.fillStyle = "#ffffff";
                ctx.font = `900 44px ${fontStack}`;
                ctx.textAlign = "center";
                ctx.textBaseline = "middle";
                ctx.fillText(getInitials(data.clubName), badgeX + badgeSize / 2, headerY + badgeSize / 2);
            }

            // Club Name & Competition beside badge
            ctx.textAlign = "left";
            ctx.textBaseline = "alphabetic";
            ctx.fillStyle = accent;
            ctx.font = `800 22px ${fontStack}`;
            const kickerText = (
                [data.squadName || "First Team", data.competition || "Matchday"].filter(Boolean).join("  •  ")
            ).toUpperCase();
            ctx.fillText(kickerText, badgeX + badgeSize + 28, headerY + 42, W - (badgeX + badgeSize + 104));

            ctx.fillStyle = "#FFFFFF";
            ctx.font = `900 46px ${fontStack}`;
            ctx.fillText(data.clubName || "Our Club FC", badgeX + badgeSize + 28, headerY + 95, W - (badgeX + badgeSize + 104));

            const metaParts = [
                data.dateLabel,
                data.kickOffTime ? `KO ${data.kickOffTime}` : null,
                data.venue,
            ].filter(Boolean);
            if (metaParts.length > 0) {
                ctx.fillStyle = "#94A3B8";
                ctx.font = `600 22px ${fontStack}`;
                ctx.fillText(metaParts.join("  •  "), badgeX + badgeSize + 28, headerY + 126, W - (badgeX + badgeSize + 104));
            }

            // =================================================================
            // VARIANT A: STARTING XI (9:16 PITCH GRAPHIC)
            // =================================================================
            if (variant === "starting_xi") {
                // Title Strip
                drawRoundedRect(ctx, 76, 248, W - 152, 114, 24);
                ctx.fillStyle = "rgba(255,255,255,0.05)";
                ctx.fill();
                ctx.strokeStyle = "rgba(255,255,255,0.12)";
                ctx.lineWidth = 2;
                ctx.stroke();

                ctx.textAlign = "left";
                ctx.fillStyle = "#FFFFFF";
                ctx.font = `900 44px ${fontStack}`;
                ctx.fillText("STARTING XI", 108, 318);

                ctx.textAlign = "right";
                ctx.fillStyle = "#E2E8F0";
                ctx.font = `800 28px ${fontStack}`;
                const oppLabel = data.opponent
                    ? `${data.isHome === false ? "@ " : "vs "}${data.opponent}`
                    : data.formationLabel || "Matchday Squad";
                ctx.fillText(oppLabel, W - 108, 314, 520);

                // Pitch Container
                const pitchX = 76;
                const pitchY = 392;
                const pitchW = W - 152;
                const pitchH = 1120;

                drawRoundedRect(ctx, pitchX, pitchY, pitchW, pitchH, 32);
                const grassGrad = ctx.createLinearGradient(0, pitchY, 0, pitchY + pitchH);
                grassGrad.addColorStop(0, "#14532D");
                grassGrad.addColorStop(0.5, "#166534");
                grassGrad.addColorStop(1, "#14532D");
                ctx.fillStyle = grassGrad;
                ctx.fill();

                // Mowing Stripes
                ctx.save();
                drawRoundedRect(ctx, pitchX, pitchY, pitchW, pitchH, 32);
                ctx.clip();
                for (let sy = pitchY; sy < pitchY + pitchH; sy += 112) {
                    ctx.fillStyle = "rgba(255,255,255,0.045)";
                    ctx.fillRect(pitchX, sy, pitchW, 56);
                }
                ctx.restore();

                // Pitch Lines
                ctx.strokeStyle = "rgba(255,255,255,0.34)";
                ctx.lineWidth = 3;
                drawRoundedRect(ctx, pitchX + 28, pitchY + 28, pitchW - 56, pitchH - 56, 16);
                ctx.stroke();

                // Halfway line & circle
                ctx.beginPath();
                ctx.moveTo(pitchX + 28, pitchY + pitchH / 2);
                ctx.lineTo(pitchX + pitchW - 28, pitchY + pitchH / 2);
                ctx.stroke();

                ctx.beginPath();
                ctx.arc(pitchX + pitchW / 2, pitchY + pitchH / 2, 110, 0, Math.PI * 2);
                ctx.stroke();

                // Penalty areas
                const boxW = 420;
                const boxH = 150;
                ctx.strokeRect(pitchX + (pitchW - boxW) / 2, pitchY + 28, boxW, boxH);
                ctx.strokeRect(pitchX + (pitchW - boxW) / 2, pitchY + pitchH - 28 - boxH, boxW, boxH);

                // Player Tokens
                const tokens = data.pitchTokens || [];
                tokens.forEach((tok) => {
                    const cx = pitchX + (tok.x / 100) * pitchW;
                    const cy = pitchY + (tok.y / 100) * pitchH;
                    const r = 42;

                    // Shadow
                    ctx.beginPath();
                    ctx.arc(cx, cy + 5, r, 0, Math.PI * 2);
                    ctx.fillStyle = "rgba(0,0,0,0.38)";
                    ctx.fill();

                    // Circle Shirt Token
                    ctx.beginPath();
                    ctx.arc(cx, cy, r, 0, Math.PI * 2);
                    ctx.fillStyle = tok.isGK ? gkHex : shirtHex;
                    ctx.fill();
                    ctx.lineWidth = 4;
                    ctx.strokeStyle = "#FFFFFF";
                    ctx.stroke();

                    // Shirt Number
                    ctx.fillStyle = tok.isGK ? "#FFFFFF" : shirtText;
                    ctx.font = `900 30px ${fontStack}`;
                    ctx.textAlign = "center";
                    ctx.textBaseline = "middle";
                    ctx.fillText(String(tok.number), cx, cy + 1);

                    // Captain Badge
                    if (tok.isCaptain) {
                        ctx.beginPath();
                        ctx.arc(cx + 30, cy - 28, 15, 0, Math.PI * 2);
                        ctx.fillStyle = "#F59E0B";
                        ctx.fill();
                        ctx.lineWidth = 2.5;
                        ctx.strokeStyle = "#FFFFFF";
                        ctx.stroke();
                        ctx.fillStyle = "#0F172A";
                        ctx.font = `900 16px ${fontStack}`;
                        ctx.fillText("C", cx + 30, cy - 27);
                    }

                    // Name Pill
                    ctx.font = `800 22px ${fontStack}`;
                    const labelStr = tok.name || tok.role;
                    const textW = Math.min(220, ctx.measureText(labelStr).width + 28);
                    drawRoundedRect(ctx, cx - textW / 2, cy + r + 8, textW, 36, 12);
                    ctx.fillStyle = "rgba(9, 13, 22, 0.88)";
                    ctx.fill();
                    ctx.fillStyle = "#FFFFFF";
                    ctx.textBaseline = "middle";
                    ctx.fillText(labelStr, cx, cy + r + 26, textW - 16);
                });

                // Substitutes Box
                const subsY = pitchY + pitchH + 28;
                drawRoundedRect(ctx, 76, subsY, W - 152, 200, 24);
                ctx.fillStyle = "rgba(255,255,255,0.045)";
                ctx.fill();
                ctx.strokeStyle = "rgba(255,255,255,0.1)";
                ctx.lineWidth = 2;
                ctx.stroke();

                ctx.textAlign = "left";
                ctx.textBaseline = "alphabetic";
                ctx.fillStyle = accent;
                ctx.font = `800 21px ${fontStack}`;
                ctx.fillText(
                    `SUBSTITUTES${data.formationLabel ? `  •  SHAPE ${data.formationLabel}` : ""}`,
                    108,
                    subsY + 46
                );

                const subsText =
                    data.substitutes && data.substitutes.length > 0
                        ? data.substitutes.join("   •   ")
                        : "Substitutes to be confirmed";
                ctx.fillStyle = "#F1F5F9";
                ctx.font = `700 25px ${fontStack}`;
                const subLines = wrapCanvasLines(ctx, subsText, W - 216, 3);
                subLines.forEach((line, idx) => {
                    ctx.fillText(line, 108, subsY + 92 + idx * 36);
                });
            }

            // =================================================================
            // VARIANT B: FULL-TIME RESULT (9:16 BROADCAST SCORELINE CARD)
            // =================================================================
            if (variant === "full_time") {
                const outcome = data.resultOutcome || "Win";
                const pillBg =
                    outcome === "Win" ? "#10B981" : outcome === "Draw" ? "#F59E0B" : accent;

                // FULL-TIME Pill
                drawRoundedRect(ctx, W / 2 - 170, 280, 340, 64, 32);
                ctx.fillStyle = pillBg;
                ctx.fill();
                ctx.fillStyle = "#FFFFFF";
                ctx.font = `900 28px ${fontStack}`;
                ctx.textAlign = "center";
                ctx.textBaseline = "middle";
                ctx.fillText("FULL-TIME", W / 2, 313);

                // Giant Broadcast Scoreboard Card
                const boardY = 390;
                const boardH = 600;
                drawRoundedRect(ctx, 76, boardY, W - 152, boardH, 36);
                ctx.fillStyle = "rgba(255,255,255,0.05)";
                ctx.fill();
                ctx.strokeStyle = "rgba(255,255,255,0.14)";
                ctx.lineWidth = 2.5;
                ctx.stroke();

                const homeIsUs = data.isHome !== false;
                const leftName = homeIsUs ? data.clubName : data.opponent;
                const rightName = homeIsUs ? data.opponent : data.clubName;
                const leftGoals = homeIsUs ? (data.clubGoals ?? 0) : (data.opponentGoals ?? 0);
                const rightGoals = homeIsUs ? (data.opponentGoals ?? 0) : (data.clubGoals ?? 0);

                // Left Crest / Monogram
                const leftCx = 260;
                const rightCx = W - 260;
                const crestCy = boardY + 195;

                const drawTeamBadge = (cx: number, isOurs: boolean, nameStr: string) => {
                    drawRoundedRect(ctx, cx - 84, crestCy - 84, 168, 168, 36);
                    ctx.fillStyle = isOurs ? `${accent}26` : "rgba(255,255,255,0.06)";
                    ctx.fill();
                    ctx.strokeStyle = isOurs ? accent : "rgba(255,255,255,0.18)";
                    ctx.lineWidth = 3;
                    ctx.stroke();

                    if (isOurs && logoImg) {
                        const scale = Math.min(126 / logoImg.width, 126 / logoImg.height);
                        const dw = logoImg.width * scale;
                        const dh = logoImg.height * scale;
                        ctx.drawImage(logoImg, cx - dw / 2, crestCy - dh / 2, dw, dh);
                    } else {
                        ctx.fillStyle = "#FFFFFF";
                        ctx.font = `900 56px ${fontStack}`;
                        ctx.textAlign = "center";
                        ctx.textBaseline = "middle";
                        ctx.fillText(getInitials(nameStr), cx, crestCy + 2);
                    }

                    ctx.fillStyle = "#FFFFFF";
                    ctx.font = `800 30px ${fontStack}`;
                    const lines = wrapCanvasLines(ctx, nameStr || "Club", 300, 2);
                    lines.forEach((ln, i) => {
                        ctx.fillText(ln, cx, crestCy + 132 + i * 36);
                    });
                };

                drawTeamBadge(leftCx, homeIsUs, leftName);
                drawTeamBadge(rightCx, !homeIsUs, rightName);

                // Giant Score Numbers
                ctx.fillStyle = "#FFFFFF";
                ctx.font = `900 132px ${fontStack}`;
                ctx.textAlign = "center";
                ctx.textBaseline = "middle";
                ctx.fillText(`${leftGoals} - ${rightGoals}`, W / 2, boardY + 465);

                // Scorers / Assists / MOTM Panel
                const detailsY = boardY + boardH + 44;
                drawRoundedRect(ctx, 76, detailsY, W - 152, 660, 32);
                ctx.fillStyle = "rgba(255,255,255,0.04)";
                ctx.fill();
                ctx.strokeStyle = "rgba(255,255,255,0.1)";
                ctx.lineWidth = 2;
                ctx.stroke();

                let cursorY = detailsY + 76;
                ctx.textAlign = "left";
                ctx.textBaseline = "alphabetic";

                ctx.fillStyle = accent;
                ctx.font = `800 24px ${fontStack}`;
                ctx.fillText("GOALSCORERS", 116, cursorY);
                cursorY += 44;

                ctx.fillStyle = "#FFFFFF";
                ctx.font = `700 32px ${fontStack}`;
                const scorerLines = wrapCanvasLines(
                    ctx,
                    data.goalscorers?.trim() || "No club goalscorers logged",
                    W - 232,
                    3
                );
                scorerLines.forEach((ln) => {
                    ctx.fillText(ln, 116, cursorY);
                    cursorY += 44;
                });

                if (data.assists?.trim()) {
                    cursorY += 34;
                    ctx.fillStyle = "#38BDF8";
                    ctx.font = `800 23px ${fontStack}`;
                    ctx.fillText("ASSISTS", 116, cursorY);
                    cursorY += 42;

                    ctx.fillStyle = "#E2E8F0";
                    ctx.font = `700 28px ${fontStack}`;
                    const assistLines = wrapCanvasLines(ctx, data.assists.trim(), W - 232, 2);
                    assistLines.forEach((ln) => {
                        ctx.fillText(ln, 116, cursorY);
                        cursorY += 40;
                    });
                }

                if (data.motmName?.trim()) {
                    drawRoundedRect(ctx, 112, detailsY + 510, W - 224, 108, 22);
                    ctx.fillStyle = "rgba(245, 158, 11, 0.14)";
                    ctx.fill();
                    ctx.strokeStyle = "rgba(245, 158, 11, 0.45)";
                    ctx.lineWidth = 2;
                    ctx.stroke();

                    ctx.fillStyle = "#FBBF24";
                    ctx.font = `900 23px ${fontStack}`;
                    ctx.fillText("★ MAN OF THE MATCH", 144, detailsY + 554);

                    ctx.fillStyle = "#FFFFFF";
                    ctx.font = `900 34px ${fontStack}`;
                    ctx.fillText(data.motmName.trim(), 144, detailsY + 596, W - 290);
                }
            }

            // =================================================================
            // VARIANT C: MAN OF THE MATCH (9:16 SPOTLIGHT PLAYER CARD)
            // =================================================================
            if (variant === "motm") {
                // Gold Spotlight Glow
                const goldGlow = ctx.createRadialGradient(W / 2, 860, 40, W / 2, 860, 620);
                goldGlow.addColorStop(0, "rgba(245, 158, 11, 0.28)");
                goldGlow.addColorStop(1, "rgba(0,0,0,0)");
                ctx.fillStyle = goldGlow;
                ctx.fillRect(0, 300, W, 1200);

                // Header Pill
                drawRoundedRect(ctx, W / 2 - 240, 276, 480, 68, 34);
                ctx.fillStyle = "#F59E0B";
                ctx.fill();
                ctx.fillStyle = "#0F172A";
                ctx.font = `900 28px ${fontStack}`;
                ctx.textAlign = "center";
                ctx.textBaseline = "middle";
                ctx.fillText("★  MAN OF THE MATCH  ★", W / 2, 311);

                // Hero Player Card Frame
                const cardX = 100;
                const cardY = 396;
                const cardW = W - 200;
                const cardH = 1040;

                drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 44);
                const cardGrad = ctx.createLinearGradient(0, cardY, 0, cardY + cardH);
                cardGrad.addColorStop(0, "rgba(255,255,255,0.08)");
                cardGrad.addColorStop(1, "rgba(15,23,42,0.92)");
                ctx.fillStyle = cardGrad;
                ctx.fill();
                ctx.strokeStyle = "rgba(245, 158, 11, 0.55)";
                ctx.lineWidth = 3.5;
                ctx.stroke();

                // Player Photo or Large Custom Kit Jersey Graphic
                const centerY = cardY + 370;
                if (motmImg) {
                    ctx.save();
                    ctx.beginPath();
                    ctx.arc(W / 2, centerY, 220, 0, Math.PI * 2);
                    ctx.clip();
                    const scale = Math.max(440 / motmImg.width, 440 / motmImg.height);
                    const dw = motmImg.width * scale;
                    const dh = motmImg.height * scale;
                    ctx.drawImage(motmImg, W / 2 - dw / 2, centerY - dh / 2, dw, dh);
                    ctx.restore();

                    ctx.beginPath();
                    ctx.arc(W / 2, centerY, 220, 0, Math.PI * 2);
                    ctx.lineWidth = 8;
                    ctx.strokeStyle = "#F59E0B";
                    ctx.stroke();
                } else {
                    // Giant Club Jersey Emblem
                    ctx.beginPath();
                    ctx.arc(W / 2, centerY, 220, 0, Math.PI * 2);
                    ctx.fillStyle = shirtHex;
                    ctx.fill();
                    ctx.lineWidth = 8;
                    ctx.strokeStyle = "#F59E0B";
                    ctx.stroke();

                    ctx.fillStyle = shirtText;
                    ctx.font = `900 138px ${fontStack}`;
                    ctx.textAlign = "center";
                    ctx.textBaseline = "middle";
                    const displayBadgeText = data.motmNumber
                        ? `#${data.motmNumber}`
                        : getInitials(data.motmName || data.clubName);
                    ctx.fillText(String(displayBadgeText), W / 2, centerY + 6);
                }

                // Player Name & Position
                ctx.textAlign = "center";
                ctx.textBaseline = "alphabetic";
                ctx.fillStyle = "#FBBF24";
                ctx.font = `800 28px ${fontStack}`;
                ctx.fillText(
                    (data.motmPosition ? `${data.motmPosition}  •  ` : "") + (data.clubName || "CLUBFLOW"),
                    W / 2,
                    cardY + 695
                );

                ctx.fillStyle = "#FFFFFF";
                ctx.font = `900 68px ${fontStack}`;
                ctx.fillText(data.motmName || "Player of the Match", W / 2, cardY + 778, cardW - 96);

                // Match Context Box inside Card
                drawRoundedRect(ctx, cardX + 56, cardY + 840, cardW - 112, 140, 26);
                ctx.fillStyle = "rgba(0,0,0,0.38)";
                ctx.fill();

                const hasScore =
                    typeof data.clubGoals === "number" && typeof data.opponentGoals === "number";
                const matchLine = hasScore
                    ? `${data.clubName}  ${data.clubGoals} - ${data.opponentGoals}  ${data.opponent}`
                    : `vs ${data.opponent || "Opposition"}`;
                ctx.fillStyle = "#FFFFFF";
                ctx.font = `800 32px ${fontStack}`;
                ctx.fillText(matchLine, W / 2, cardY + 902, cardW - 160);

                ctx.fillStyle = "#94A3B8";
                ctx.font = `600 24px ${fontStack}`;
                ctx.fillText(
                    [data.competition || "Matchday", data.dateLabel].filter(Boolean).join("  •  "),
                    W / 2,
                    cardY + 948,
                    cardW - 160
                );
            }

            // =================================================================
            // #17: SUBTLE "BUILT ON CLUBFLOW.ORG.UK" FREE-TIER WATERMARK
            // =================================================================
            if (showWatermark) {
                const wmW = 470;
                const wmH = 62;
                const wmX = (W - wmW) / 2;
                const wmY = H - 116;

                drawRoundedRect(ctx, wmX, wmY, wmW, wmH, 31);
                ctx.fillStyle = "rgba(15, 23, 42, 0.88)";
                ctx.fill();
                ctx.strokeStyle = "rgba(255, 255, 255, 0.16)";
                ctx.lineWidth = 2;
                ctx.stroke();

                // Small Crimson CF Pill
                drawRoundedRect(ctx, wmX + 16, wmY + 13, 36, 36, 10);
                ctx.fillStyle = "#E11D48";
                ctx.fill();
                ctx.fillStyle = "#FFFFFF";
                ctx.font = `900 17px ${fontStack}`;
                ctx.textAlign = "center";
                ctx.textBaseline = "middle";
                ctx.fillText("CF", wmX + 34, wmY + 32);

                ctx.textAlign = "left";
                ctx.fillStyle = "#E2E8F0";
                ctx.font = `700 22px ${fontStack}`;
                ctx.fillText("Built with ", wmX + 68, wmY + 32);
                const bw = ctx.measureText("Built with ").width;
                ctx.fillStyle = "#FFFFFF";
                ctx.font = `900 22px ${fontStack}`;
                ctx.fillText("ClubFlow.org.uk", wmX + 68 + bw, wmY + 32);
            }

            setPreviewUrl(canvas.toDataURL("image/png"));
        } finally {
            setIsRendering(false);
        }
    }, [open, variant, data, showWatermark]);

    useEffect(() => {
        renderStoryGraphic();
    }, [renderStoryGraphic]);

    const getFileName = () => {
        const cleanClub = (data.clubName || "clubflow").toLowerCase().replace(/[^a-z0-9]+/g, "-");
        const cleanOpp = (data.opponent || "matchday").toLowerCase().replace(/[^a-z0-9]+/g, "-");
        return `${cleanClub}-${variant}-vs-${cleanOpp}.png`;
    };

    const handleDownload = () => {
        if (!previewUrl) return;
        const link = document.createElement("a");
        link.download = getFileName();
        link.href = previewUrl;
        link.click();
    };

    const handleShareOrCopy = async () => {
        if (!previewUrl) return;
        try {
            const res = await fetch(previewUrl);
            const blob = await res.blob();
            const file = new File([blob], getFileName(), { type: "image/png" });

            if (typeof navigator !== "undefined" && navigator.canShare && navigator.canShare({ files: [file] })) {
                await navigator.share({
                    files: [file],
                    title: `${data.clubName} — Matchday Graphic`,
                });
                return;
            }

            if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
                await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
                setCopiedImg(true);
                setTimeout(() => setCopiedImg(false), 2500);
                return;
            }

            handleDownload();
        } catch {
            handleDownload();
        }
    };

    const variantMeta: Record<SocialGraphicVariant, { label: string; icon: any }> = {
        starting_xi: { label: "Starting XI", icon: ShieldHalf },
        full_time: { label: "Full-Time Score", icon: Trophy },
        motm: { label: "Man of the Match", icon: Award },
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-lg bg-surface-1 border-border rounded-2xl p-4 sm:p-6 text-foreground max-h-[94dvh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle className="text-lg font-black flex items-center gap-2">
                        <Sparkles className="h-4 w-4 text-brand" />
                        9:16 Social Graphic Studio
                    </DialogTitle>
                    <DialogDescription className="text-xs text-muted-foreground">
                        Sized for Instagram Stories, WhatsApp Status &amp; TikTok (1080 × 1920) in your club colours.
                    </DialogDescription>
                </DialogHeader>

                {allowedVariants.length > 1 && (
                    <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-surface-2 border border-border">
                        {allowedVariants.map((v) => {
                            const Icon = variantMeta[v].icon;
                            const active = variant === v;
                            return (
                                <button
                                    key={v}
                                    type="button"
                                    onClick={() => setVariant(v)}
                                    className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                                        active
                                            ? "bg-foreground text-background shadow-2xs"
                                            : "text-muted-foreground hover:text-foreground"
                                    }`}
                                >
                                    <Icon className="h-3.5 w-3.5 shrink-0" />
                                    <span className="truncate">{variantMeta[v].label}</span>
                                </button>
                            );
                        })}
                    </div>
                )}

                {/* 9:16 Live Canvas Preview */}
                <div className="relative mx-auto w-full max-w-[270px] aspect-[9/16] rounded-2xl overflow-hidden border border-border bg-slate-950 shadow-xl flex items-center justify-center">
                    {isRendering || !previewUrl ? (
                        <div className="flex flex-col items-center gap-2 text-slate-400">
                            <Loader2 className="h-6 w-6 animate-spin text-brand" />
                            <span className="text-xs font-semibold">Rendering club graphic...</span>
                        </div>
                    ) : (
                        <img
                            src={previewUrl}
                            alt="9:16 Matchday Social Card Preview"
                            className="w-full h-full object-contain"
                        />
                    )}
                </div>

                {/* Watermark Status Row (#17) */}
                <div className="rounded-xl bg-surface-2 border border-border px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
                    {isPaidPlan ? (
                        <>
                            <span className="text-muted-foreground font-medium">
                                Show &ldquo;Built with ClubFlow&rdquo; badge
                            </span>
                            <input
                                type="checkbox"
                                checked={includeWatermarkPaidToggle}
                                onChange={(e) => setIncludeWatermarkPaidToggle(e.target.checked)}
                                className="h-4 w-4 accent-red-600 cursor-pointer"
                            />
                        </>
                    ) : (
                        <>
                            <span className="text-muted-foreground">
                                Includes subtle <strong className="text-foreground">Built with ClubFlow</strong> footer
                            </span>
                            <Badge variant="outline" className="text-[10px] shrink-0">
                                Free Trial
                            </Badge>
                        </>
                    )}
                </div>

                <div className="grid grid-cols-2 gap-2.5 pt-1">
                    <Button
                        type="button"
                        variant="outline"
                        disabled={!previewUrl || isRendering}
                        onClick={handleShareOrCopy}
                        className="h-11 rounded-xl font-bold text-xs"
                    >
                        {copiedImg ? (
                            <>
                                <Check className="h-4 w-4 mr-1.5 text-emerald-500" /> Copied Image!
                            </>
                        ) : (
                            <>
                                <Share2 className="h-4 w-4 mr-1.5" /> Share / Copy
                            </>
                        )}
                    </Button>

                    <Button
                        type="button"
                        disabled={!previewUrl || isRendering}
                        onClick={handleDownload}
                        className="h-11 rounded-xl bg-brand hover:bg-brand/90 text-white font-bold text-xs"
                    >
                        <Download className="h-4 w-4 mr-1.5" /> Download 9:16 PNG
                    </Button>
                </div>
            </DialogContent>
        </Dialog>
    );
}
