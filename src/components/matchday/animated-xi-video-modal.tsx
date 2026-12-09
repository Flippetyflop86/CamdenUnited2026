"use client";

import React, { useEffect, useRef, useState, useCallback, useMemo } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Download, RotateCcw, Video, Share2, Loader2, ArrowUpDown, Hash } from "lucide-react";

export interface AnimatedPitchSlotItem {
    index: number;
    number: string | number;
    fullName: string;
    positionLabel: string;
    unitOrder: number; // 0 = GK, 1 = DEF, 2 = MID, 3 = FWD
    isGk: boolean;
    isCaptain: boolean;
    isViceCaptain?: boolean;
    kitColor: string;
    baseX: number;
    baseY: number;
}

export type WalkoutOrderMode = "positional" | "numerical";

interface AnimatedXiVideoModalProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    clubName: string;
    clubLogo?: string;
    primaryColor?: string;
    opponentName?: string;
    isHome?: boolean;
    competition?: string;
    matchDateLabel?: string;
    kickoffTime?: string;
    venueLabel?: string;
    formationName: string;
    slots: AnimatedPitchSlotItem[];
    benchFullNames: string[];
}

// Logical 1080x1920 supersampled at 1.5x -> 1620x2880 (2.5K QHD+ 9:16)
const LOGICAL_W = 1080;
const LOGICAL_H = 1920;
const RENDER_SCALE = 1.5;
const CANVAS_W = Math.round(LOGICAL_W * RENDER_SCALE); // 1620
const CANVAS_H = Math.round(LOGICAL_H * RENDER_SCALE); // 2880
const FONT_STACK =
    'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif';

function easeOutCubic(t: number): number {
    const c = Math.max(0, Math.min(1, t));
    return 1 - Math.pow(1 - c, 3);
}

function easeOutQuart(t: number): number {
    const c = Math.max(0, Math.min(1, t));
    return 1 - Math.pow(1 - c, 4);
}

function parseHexRgb(hexColor: string): { r: number; g: number; b: number } {
    const clean = (hexColor || "").replace("#", "").trim();
    const full =
        clean.length === 3
            ? clean
                  .split("")
                  .map((ch) => ch + ch)
                  .join("")
            : clean;
    if (full.length !== 6) return { r: 16, g: 185, b: 129 };
    const r = parseInt(full.slice(0, 2), 16);
    const g = parseInt(full.slice(2, 4), 16);
    const b = parseInt(full.slice(4, 6), 16);
    if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) {
        return { r: 16, g: 185, b: 129 };
    }
    return { r, g, b };
}

function adjustHexBrightness(hexColor: string, delta: number): string {
    const { r, g, b } = parseHexRgb(hexColor);
    const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
    return `rgb(${clamp(r + delta)}, ${clamp(g + delta)}, ${clamp(b + delta)})`;
}

function getReadableTextOnHex(hexColor: string): { fill: string; outline: string } {
    const { r, g, b } = parseHexRgb(hexColor);
    const yiq = (r * 299 + g * 587 + b * 114) / 1000;
    return yiq >= 145
        ? { fill: "#070b14", outline: "rgba(255,255,255,0.4)" }
        : { fill: "#ffffff", outline: "rgba(0,0,0,0.5)" };
}

function wrapBenchText(
    ctx: CanvasRenderingContext2D,
    names: string[],
    maxWidth: number
): string[] {
    const lines: string[] = [];
    let current = "";
    for (const name of names) {
        const candidate = current ? `${current}  •  ${name}` : name;
        if (ctx.measureText(candidate).width <= maxWidth) {
            current = candidate;
        } else {
            if (current) lines.push(current);
            current = name;
        }
    }
    if (current) lines.push(current);
    return lines;
}

function fitTextToWidth(
    ctx: CanvasRenderingContext2D,
    text: string,
    maxWidth: number,
    maxFontPx: number,
    minFontPx: number,
    weight = 900
): number {
    let size = maxFontPx;
    while (size > minFontPx) {
        ctx.font = `${weight} ${size}px ${FONT_STACK}`;
        if (ctx.measureText(text).width <= maxWidth) return size;
        size -= 1;
    }
    return minFontPx;
}

export function AnimatedXiVideoModal({
    open,
    onOpenChange,
    clubName,
    clubLogo,
    primaryColor = "#10b981",
    opponentName,
    isHome = true,
    competition = "MATCHDAY",
    matchDateLabel,
    kickoffTime,
    venueLabel,
    formationName,
    slots,
    benchFullNames,
}: AnimatedXiVideoModalProps) {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const logoImgRef = useRef<HTMLImageElement | null>(null);
    const animFrameRef = useRef<number | null>(null);
    const startTimeRef = useRef<number>(0);

    const [orderMode, setOrderMode] = useState<WalkoutOrderMode>("positional");
    const [isRecording, setIsRecording] = useState<boolean>(false);
    const [recordProgress, setRecordProgress] = useState<number>(0);

    useEffect(() => {
        if (!clubLogo) {
            logoImgRef.current = null;
            return;
        }
        const img = new Image();
        img.crossOrigin = "anonymous";
        img.onload = () => {
            logoImgRef.current = img;
        };
        img.src = clubLogo;
    }, [clubLogo]);

    // Ordered top-to-bottom player list (Positional GK->DEF->MID->FWD vs Numerical 1->99)
    const orderedSlots = useMemo(() => {
        const copy = [...slots];
        if (orderMode === "numerical") {
            return copy.sort((a, b) => {
                const numA = parseInt(String(a.number), 10);
                const numB = parseInt(String(b.number), 10);
                const validA = Number.isNaN(numA) ? 999 : numA;
                const validB = Number.isNaN(numB) ? 999 : numB;
                if (validA !== validB) return validA - validB;
                return a.index - b.index;
            });
        }
        // Positional order: GK -> DEF -> MID -> FWD, then depth (top to bottom), then right-to-left flank (screen left to right)
        return copy.sort((a, b) => {
            if (a.unitOrder !== b.unitOrder) return a.unitOrder - b.unitOrder;
            if (Math.abs(a.baseY - b.baseY) > 6) return a.baseY - b.baseY;
            return a.baseX - b.baseX;
        });
    }, [slots, orderMode]);

    const totalDurationSec = 5.2;

    const renderBroadcastFrame = useCallback(
        (ctx: CanvasRenderingContext2D, elapsedSec: number) => {
            ctx.save();
            ctx.setTransform(RENDER_SCALE, 0, 0, RENDER_SCALE, 0, 0);
            ctx.imageSmoothingEnabled = true;
            ctx.imageSmoothingQuality = "high";

            const W = LOGICAL_W;
            const H = LOGICAL_H;
            const brandRgb = parseHexRgb(primaryColor || "#10b981");

            // 1. Deep Broadcast Obsidian-Navy Background
            const bgGrad = ctx.createLinearGradient(0, 0, W * 0.4, H);
            bgGrad.addColorStop(0, "#040814");
            bgGrad.addColorStop(0.45, "#0a1326");
            bgGrad.addColorStop(1, "#040711");
            ctx.fillStyle = bgGrad;
            ctx.fillRect(0, 0, W, H);

            // Subtle Architectural Diagonal Broadcast Ribbons
            ctx.save();
            ctx.strokeStyle = "rgba(148, 163, 184, 0.045)";
            ctx.lineWidth = 2;
            for (let d = -600; d < H + 400; d += 96) {
                ctx.beginPath();
                ctx.moveTo(0, d);
                ctx.lineTo(W, d - 340);
                ctx.stroke();
            }
            ctx.restore();

            // Sweeping Club-Colour & Stadium Gold Ambient Spotlights
            const pulse = Math.sin(elapsedSec * 1.4) * 0.06;
            const topGlow = ctx.createRadialGradient(
                W * (0.22 + pulse),
                110,
                20,
                W * 0.25,
                240,
                780
            );
            topGlow.addColorStop(
                0,
                `rgba(${brandRgb.r}, ${brandRgb.g}, ${brandRgb.b}, 0.28)`
            );
            topGlow.addColorStop(0.55, "rgba(56, 189, 248, 0.07)");
            topGlow.addColorStop(1, "rgba(4, 8, 20, 0)");
            ctx.fillStyle = topGlow;
            ctx.fillRect(0, 0, W, 1100);

            const goldGlow = ctx.createRadialGradient(
                W * (0.82 - pulse),
                160,
                20,
                W * 0.8,
                300,
                720
            );
            goldGlow.addColorStop(0, "rgba(251, 191, 36, 0.17)");
            goldGlow.addColorStop(1, "rgba(4, 8, 20, 0)");
            ctx.fillStyle = goldGlow;
            ctx.fillRect(0, 0, W, 1100);

            // Faint Oversized Watermark Crest Behind Player List
            if (logoImgRef.current) {
                ctx.save();
                ctx.globalAlpha = 0.045;
                const wmSize = 720;
                ctx.beginPath();
                ctx.arc(W / 2, H * 0.52, wmSize / 2, 0, Math.PI * 2);
                ctx.clip();
                ctx.drawImage(
                    logoImgRef.current,
                    W / 2 - wmSize / 2,
                    H * 0.52 - wmSize / 2,
                    wmSize,
                    wmSize
                );
                ctx.restore();
            }

            // Top Broadcast Accent Bar
            const topBar = ctx.createLinearGradient(0, 0, W, 0);
            topBar.addColorStop(0, primaryColor || "#10b981");
            topBar.addColorStop(0.5, "#34d399");
            topBar.addColorStop(1, "#fbbf24");
            ctx.fillStyle = topBar;
            ctx.fillRect(0, 0, W, 14);

            // 2. Broadcast Header Block (0.0s -> 0.6s)
            const headerEase = easeOutCubic(elapsedSec / 0.55);
            ctx.save();
            ctx.globalAlpha = headerEase;
            ctx.translate(0, (1 - headerEase) * -26);

            const padX = 64;
            const crestR = 52;
            const crestX = padX + crestR;
            const crestY = 122;

            // Club Crest Circle on Top-Left of Header
            ctx.save();
            ctx.beginPath();
            ctx.arc(crestX, crestY, crestR + 6, 0, Math.PI * 2);
            ctx.strokeStyle = "rgba(52, 211, 153, 0.72)";
            ctx.lineWidth = 3;
            ctx.stroke();

            ctx.beginPath();
            ctx.arc(crestX, crestY, crestR, 0, Math.PI * 2);
            ctx.fillStyle = "#0f172a";
            ctx.fill();
            ctx.clip();
            if (logoImgRef.current) {
                ctx.drawImage(
                    logoImgRef.current,
                    crestX - crestR,
                    crestY - crestR,
                    crestR * 2,
                    crestR * 2
                );
            } else {
                ctx.fillStyle = "#34d399";
                ctx.font = `900 44px ${FONT_STACK}`;
                ctx.textAlign = "center";
                ctx.textBaseline = "middle";
                ctx.fillText((clubName || "C").charAt(0).toUpperCase(), crestX, crestY + 2);
            }
            ctx.restore();

            // Header Typography next to Crest
            const titleLeft = crestX + crestR + 28;
            const maxHeaderTextW = W - titleLeft - padX;

            ctx.textAlign = "left";
            ctx.textBaseline = "alphabetic";
            ctx.fillStyle = "#34d399";
            ctx.font = `900 20px ${FONT_STACK}`;
            const eyebrow = [
                "STARTING LINEUP",
                (competition || "MATCHDAY").toUpperCase(),
            ]
                .filter(Boolean)
                .join("  •  ");
            ctx.fillText(eyebrow, titleLeft, 92);

            // Club / Fixture Title
            const mainTitle = opponentName
                ? isHome
                    ? `${clubName.toUpperCase()} vs ${opponentName.toUpperCase()}`
                    : `${opponentName.toUpperCase()} vs ${clubName.toUpperCase()}`
                : clubName.toUpperCase();
            const titleFontPx = fitTextToWidth(ctx, mainTitle, maxHeaderTextW, 46, 26, 900);
            ctx.font = `900 ${titleFontPx}px ${FONT_STACK}`;
            ctx.fillStyle = "#ffffff";
            ctx.fillText(mainTitle, titleLeft, 142);

            // Date / KO / Venue / Formation Subtitle Strip
            const metaItems = [
                matchDateLabel ? matchDateLabel.toUpperCase() : "",
                kickoffTime ? `KO ${kickoffTime}` : "",
                venueLabel ? venueLabel.toUpperCase().slice(0, 24) : "",
                formationName ? `${formationName}` : "",
            ].filter(Boolean);
            ctx.font = `700 19px ${FONT_STACK}`;
            ctx.fillStyle = "#94a3b8";
            ctx.fillText(metaItems.join("   •   "), titleLeft, 176);

            // Divider rule under header
            const divGrad = ctx.createLinearGradient(padX, 0, W - padX, 0);
            divGrad.addColorStop(0, "rgba(52, 211, 153, 0.65)");
            divGrad.addColorStop(0.5, "rgba(148, 163, 184, 0.25)");
            divGrad.addColorStop(1, "rgba(251, 191, 36, 0.45)");
            ctx.fillStyle = divGrad;
            ctx.fillRect(padX, 206, W - padX * 2, 2.5);
            ctx.restore();

            // 3. Top-to-Bottom Vertical Player Rows Cascade
            const count = Math.max(1, orderedSlots.length);
            const hasBench = benchFullNames.length > 0;
            const listTopY = 232;
            const listBottomY = hasBench ? 1590 : 1740;
            const availH = listBottomY - listTopY;
            const gapY = count >= 11 ? 12 : 16;
            const rowH = Math.min(108, Math.floor((availH - gapY * (count - 1)) / count));
            const rowW = W - padX * 2;

            orderedSlots.forEach((slot, idx) => {
                const appearAt = 0.38 + idx * 0.125;
                const localT = (elapsedSec - appearAt) / 0.46;
                if (localT <= 0) return;

                const ease = easeOutQuart(localT);
                const alpha = easeOutCubic(localT);
                const slideX = (1 - ease) * -68;
                const ry = Math.round(listTopY + idx * (rowH + gapY));
                const rx = Math.round(padX + slideX);

                ctx.save();
                ctx.globalAlpha = alpha;

                // Row Card Shadow & Dark Frosted Slate Body
                ctx.save();
                ctx.shadowColor = "rgba(0, 0, 0, 0.5)";
                ctx.shadowBlur = 18;
                ctx.shadowOffsetY = 6;

                const rowBg = ctx.createLinearGradient(rx, ry, rx + rowW, ry + rowH);
                if (slot.isCaptain) {
                    rowBg.addColorStop(0, "rgba(30, 41, 59, 0.96)");
                    rowBg.addColorStop(1, "rgba(23, 32, 51, 0.94)");
                } else {
                    rowBg.addColorStop(0, "rgba(15, 23, 42, 0.94)");
                    rowBg.addColorStop(1, "rgba(11, 18, 34, 0.92)");
                }
                ctx.fillStyle = rowBg;
                ctx.beginPath();
                ctx.roundRect(rx, ry, rowW, rowH, 20);
                ctx.fill();
                ctx.restore();

                // Clip interior accents inside row card
                ctx.save();
                ctx.beginPath();
                ctx.roundRect(rx, ry, rowW, rowH, 20);
                ctx.clip();

                // Left Kit-Coloured Vertical Accent Bar
                ctx.fillStyle = slot.kitColor || "#facc15";
                ctx.fillRect(rx, ry, 10, rowH);

                // Subtle arrival light sheen sweeping across row
                if (localT > 0.05 && localT < 1.35) {
                    const sweepT = (localT - 0.05) / 1.3;
                    const sx = rx + sweepT * (rowW + 260) - 180;
                    const sheen = ctx.createLinearGradient(sx - 90, ry, sx + 90, ry + rowH);
                    sheen.addColorStop(0, "rgba(255, 255, 255, 0)");
                    sheen.addColorStop(0.5, "rgba(255, 255, 255, 0.11)");
                    sheen.addColorStop(1, "rgba(255, 255, 255, 0)");
                    ctx.fillStyle = sheen;
                    ctx.fillRect(rx, ry, rowW, rowH);
                }
                ctx.restore();

                // Row Border Stroke
                ctx.strokeStyle = slot.isCaptain
                    ? "rgba(251, 191, 36, 0.65)"
                    : "rgba(148, 163, 184, 0.22)";
                ctx.lineWidth = slot.isCaptain ? 2.5 : 1.8;
                ctx.beginPath();
                ctx.roundRect(rx, ry, rowW, rowH, 20);
                ctx.stroke();

                // Kit-Coloured Number Shield Block
                const badgeH = Math.min(72, rowH - 22);
                const badgeW = Math.round(badgeH * 1.12);
                const badgeX = rx + 26;
                const badgeY = Math.round(ry + (rowH - badgeH) / 2);

                const kitGrad = ctx.createLinearGradient(
                    badgeX,
                    badgeY,
                    badgeX,
                    badgeY + badgeH
                );
                kitGrad.addColorStop(0, adjustHexBrightness(slot.kitColor, 24));
                kitGrad.addColorStop(0.5, slot.kitColor || "#facc15");
                kitGrad.addColorStop(1, adjustHexBrightness(slot.kitColor, -28));

                ctx.fillStyle = kitGrad;
                ctx.beginPath();
                ctx.roundRect(badgeX, badgeY, badgeW, badgeH, 14);
                ctx.fill();

                ctx.lineWidth = 2.2;
                ctx.strokeStyle = "rgba(255, 255, 255, 0.48)";
                ctx.stroke();

                const numContrast = getReadableTextOnHex(slot.kitColor);
                const numFontPx = Math.round(badgeH * 0.48);
                ctx.font = `900 ${numFontPx}px ${FONT_STACK}`;
                ctx.textAlign = "center";
                ctx.textBaseline = "middle";
                ctx.lineWidth = 2.8;
                ctx.strokeStyle = numContrast.outline;
                ctx.strokeText(
                    String(slot.number),
                    badgeX + badgeW / 2,
                    badgeY + badgeH / 2 + 1
                );
                ctx.fillStyle = numContrast.fill;
                ctx.fillText(
                    String(slot.number),
                    badgeX + badgeW / 2,
                    badgeY + badgeH / 2 + 1
                );

                // Position Pill on Far Right
                const posText = slot.positionLabel.toUpperCase();
                const posPillW = 92;
                const posPillH = 42;
                const posPillX = rx + rowW - posPillW - 22;
                const posPillY = Math.round(ry + (rowH - posPillH) / 2);

                ctx.fillStyle = slot.isGk
                    ? "rgba(16, 185, 129, 0.16)"
                    : "rgba(30, 41, 59, 0.92)";
                ctx.strokeStyle = slot.isGk
                    ? "rgba(52, 211, 153, 0.45)"
                    : "rgba(148, 163, 184, 0.28)";
                ctx.lineWidth = 1.8;
                ctx.beginPath();
                ctx.roundRect(posPillX, posPillY, posPillW, posPillH, 12);
                ctx.fill();
                ctx.stroke();

                ctx.fillStyle = slot.isGk ? "#6ee7b7" : "#cbd5e1";
                ctx.font = `900 19px ${FONT_STACK}`;
                ctx.textAlign = "center";
                ctx.textBaseline = "middle";
                ctx.fillText(posText, posPillX + posPillW / 2, posPillY + posPillH / 2 + 0.5);

                // Player FULL NAME in Crisp Large Typography
                const nameLeftX = badgeX + badgeW + 26;
                const captainReserveW = slot.isCaptain ? 132 : slot.isViceCaptain ? 74 : 0;
                const maxNameW = posPillX - nameLeftX - 20 - captainReserveW;
                const fullDisplay = (slot.fullName || slot.positionLabel).trim();

                const nameFontPx = fitTextToWidth(
                    ctx,
                    fullDisplay,
                    Math.max(220, maxNameW),
                    36,
                    22,
                    900
                );
                ctx.font = `900 ${nameFontPx}px ${FONT_STACK}`;
                ctx.fillStyle = "#ffffff";
                ctx.textAlign = "left";
                ctx.textBaseline = "middle";
                const midRowY = ry + rowH / 2 + 0.5;
                ctx.fillText(fullDisplay, nameLeftX, midRowY);

                // Captain / Vice-Captain Broadcast Pill Next to Full Name
                if (slot.isCaptain || slot.isViceCaptain) {
                    const measuredNameW = ctx.measureText(fullDisplay).width;
                    const capTag = slot.isCaptain ? "CAPTAIN" : "VC";
                    ctx.font = `900 15px ${FONT_STACK}`;
                    const capW = Math.round(ctx.measureText(capTag).width + 26);
                    const capH = 30;
                    const capX = Math.min(
                        posPillX - capW - 14,
                        Math.round(nameLeftX + measuredNameW + 16)
                    );
                    const capY = Math.round(midRowY - capH / 2);

                    ctx.fillStyle = slot.isCaptain ? "#fbbf24" : "#e2e8f0";
                    ctx.beginPath();
                    ctx.roundRect(capX, capY, capW, capH, 9);
                    ctx.fill();

                    ctx.fillStyle = "#090d16";
                    ctx.textAlign = "center";
                    ctx.textBaseline = "middle";
                    ctx.fillText(capTag, capX + capW / 2, capY + capH / 2 + 0.5);
                }

                ctx.restore();
            });

            // 4. Substitutes Full-Name Panel + ClubFlow Watermark Footer
            const benchAppearAt = 0.38 + orderedSlots.length * 0.11;
            const footerEase = easeOutCubic((elapsedSec - benchAppearAt) / 0.5);
            ctx.save();
            ctx.globalAlpha = footerEase;

            if (hasBench) {
                const benchBoxY = 1612;
                const benchBoxH = 164;
                ctx.fillStyle = "rgba(15, 23, 42, 0.92)";
                ctx.strokeStyle = "rgba(148, 163, 184, 0.25)";
                ctx.lineWidth = 2;
                ctx.beginPath();
                ctx.roundRect(padX, benchBoxY, W - padX * 2, benchBoxH, 20);
                ctx.fill();
                ctx.stroke();

                ctx.textAlign = "left";
                ctx.textBaseline = "alphabetic";
                ctx.fillStyle = "#34d399";
                ctx.font = `900 17px ${FONT_STACK}`;
                ctx.fillText("SUBSTITUTES", padX + 26, benchBoxY + 36);

                ctx.font = `800 22px ${FONT_STACK}`;
                ctx.fillStyle = "#f1f5f9";
                const wrappedBench = wrapBenchText(
                    ctx,
                    benchFullNames,
                    W - padX * 2 - 52
                ).slice(0, 3);
                wrappedBench.forEach((ln, lIdx) => {
                    ctx.fillText(ln, padX + 26, benchBoxY + 74 + lIdx * 34);
                });
            }

            // Broadcast Watermark Footer
            ctx.textAlign = "center";
            ctx.textBaseline = "alphabetic";
            ctx.fillStyle = "#94a3b8";
            ctx.font = `900 20px ${FONT_STACK}`;
            ctx.fillText("⚡ BUILT WITH CLUBFLOW  •  CLUBFLOW.ORG.UK", W / 2, 1852);
            ctx.restore();

            ctx.restore();
        },
        [
            benchFullNames,
            clubName,
            competition,
            formationName,
            isHome,
            kickoffTime,
            matchDateLabel,
            opponentName,
            orderedSlots,
            primaryColor,
            venueLabel,
        ]
    );

    // Live 60fps Preview Loop
    useEffect(() => {
        if (!open || isRecording) return;
        const canvas = canvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext("2d", { alpha: false });
        if (!ctx) return;

        startTimeRef.current = performance.now();
        let active = true;

        const tick = (now: number) => {
            if (!active) return;
            const rawSec = (now - startTimeRef.current) / 1000;
            const loopedSec = rawSec % (totalDurationSec + 1.0);
            renderBroadcastFrame(ctx, Math.min(loopedSec, totalDurationSec));
            animFrameRef.current = requestAnimationFrame(tick);
        };

        animFrameRef.current = requestAnimationFrame(tick);
        return () => {
            active = false;
            if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
        };
    }, [open, isRecording, renderBroadcastFrame, totalDurationSec]);

    const handleRestartPreview = () => {
        startTimeRef.current = performance.now();
    };

    const handleRecordAndDownload = async (shareAfter = false) => {
        const canvas = canvasRef.current;
        if (!canvas || isRecording) return;
        const ctx = canvas.getContext("2d", { alpha: false });
        if (!ctx) return;

        setIsRecording(true);
        setRecordProgress(0);

        const mimeCandidates = [
            { mime: "video/mp4;codecs=avc1.640034", ext: "mp4" },
            { mime: "video/mp4;codecs=avc1.42E01E", ext: "mp4" },
            { mime: "video/mp4", ext: "mp4" },
            { mime: "video/webm;codecs=vp9", ext: "webm" },
            { mime: "video/webm;codecs=vp8", ext: "webm" },
            { mime: "video/webm", ext: "webm" },
        ];
        const chosen =
            mimeCandidates.find(
                (c) =>
                    typeof MediaRecorder !== "undefined" &&
                    MediaRecorder.isTypeSupported(c.mime)
            ) || { mime: "video/webm", ext: "webm" };

        try {
            const stream = canvas.captureStream(60);
            const chunks: BlobPart[] = [];
            const recorder = new MediaRecorder(stream, {
                mimeType: chosen.mime,
                videoBitsPerSecond: 24_000_000,
            });

            recorder.ondataavailable = (e) => {
                if (e.data && e.data.size > 0) chunks.push(e.data);
            };

            const finishedPromise = new Promise<Blob>((resolve) => {
                recorder.onstop = () => {
                    resolve(new Blob(chunks, { type: chosen.mime }));
                };
            });

            recorder.start(100);
            const recStart = performance.now();
            const durationMs = totalDurationSec * 1000;

            await new Promise<void>((resolve) => {
                const step = (now: number) => {
                    const elapsedMs = now - recStart;
                    const sec = Math.min(totalDurationSec, elapsedMs / 1000);
                    renderBroadcastFrame(ctx, sec);
                    setRecordProgress(
                        Math.min(100, Math.round((elapsedMs / durationMs) * 100))
                    );
                    if (elapsedMs < durationMs) {
                        requestAnimationFrame(step);
                    } else {
                        resolve();
                    }
                };
                requestAnimationFrame(step);
            });

            recorder.stop();
            stream.getTracks().forEach((t) => t.stop());

            const videoBlob = await finishedPromise;

            const safeClub = (clubName || "clubflow")
                .toLowerCase()
                .replace(/[^a-z0-9]+/g, "-")
                .replace(/^-|-$/g, "");
            const fileName = `${safeClub}-starting-xi-${orderMode}.${chosen.ext}`;
            const file = new File([videoBlob], fileName, { type: videoBlob.type });

            if (
                shareAfter &&
                typeof navigator !== "undefined" &&
                navigator.canShare &&
                navigator.canShare({ files: [file] })
            ) {
                await navigator.share({
                    title: `${clubName} Starting XI`,
                    text: `${clubName} Starting XI${opponentName ? ` vs ${opponentName}` : ""}`,
                    files: [file],
                });
            } else {
                const url = URL.createObjectURL(videoBlob);
                const a = document.createElement("a");
                a.href = url;
                a.download = fileName;
                a.click();
                setTimeout(() => URL.revokeObjectURL(url), 4000);
            }
        } catch (err) {
            console.error("Failed to record animated XI video:", err);
        } finally {
            setIsRecording(false);
            startTimeRef.current = performance.now();
        }
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-xl bg-[#070d1a] text-white border-slate-800 p-4 sm:p-5">
                <DialogHeader>
                    <DialogTitle className="flex items-center justify-between gap-2 text-base sm:text-lg font-black text-white">
                        <span className="flex items-center gap-2">
                            <Video className="h-5 w-5 text-emerald-400" />
                            Starting XI Walk-Out Video
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-400/35 text-emerald-300 text-[10px] font-black uppercase tracking-wider">
                            2K Ultra-Crisp • 9:16
                        </span>
                    </DialogTitle>
                </DialogHeader>

                <div className="space-y-3.5">
                    {/* Order Switcher (Positional vs Numerical) + Replay */}
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-slate-900/90 border border-slate-800 p-2">
                        <div className="inline-flex items-center gap-1 p-0.5 rounded-xl bg-slate-950 border border-slate-800">
                            <button
                                type="button"
                                disabled={isRecording}
                                onClick={() => {
                                    setOrderMode("positional");
                                    startTimeRef.current = performance.now();
                                }}
                                className={`px-3 py-1.5 rounded-lg text-xs font-black transition-all flex items-center gap-1.5 ${
                                    orderMode === "positional"
                                        ? "bg-emerald-500 text-slate-950 shadow-sm"
                                        : "text-slate-400 hover:text-white"
                                }`}
                            >
                                <ArrowUpDown className="h-3.5 w-3.5" />
                                Positional (GK → FWD)
                            </button>
                            <button
                                type="button"
                                disabled={isRecording}
                                onClick={() => {
                                    setOrderMode("numerical");
                                    startTimeRef.current = performance.now();
                                }}
                                className={`px-3 py-1.5 rounded-lg text-xs font-black transition-all flex items-center gap-1.5 ${
                                    orderMode === "numerical"
                                        ? "bg-emerald-500 text-slate-950 shadow-sm"
                                        : "text-slate-400 hover:text-white"
                                }`}
                            >
                                <Hash className="h-3.5 w-3.5" />
                                Numerical (1 → 11)
                            </button>
                        </div>

                        <button
                            type="button"
                            onClick={handleRestartPreview}
                            disabled={isRecording}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-extrabold text-slate-300 hover:text-white disabled:opacity-50"
                        >
                            <RotateCcw className="h-3.5 w-3.5 text-emerald-400" />
                            Replay
                        </button>
                    </div>

                    {/* 9:16 Vertical 2.5K Supersampled Broadcast Canvas Preview */}
                    <div className="relative mx-auto w-full max-w-[335px] sm:max-w-[360px] aspect-[9/16] max-h-[62vh] rounded-2xl overflow-hidden border-2 border-slate-700/90 shadow-2xl bg-[#040814]">
                        <canvas
                            ref={canvasRef}
                            width={CANVAS_W}
                            height={CANVAS_H}
                            className="w-full h-full object-contain block"
                        />
                        {isRecording && (
                            <div className="absolute inset-x-3 top-3 rounded-xl bg-slate-950/90 border border-emerald-400/50 px-3 py-2 flex items-center justify-between text-xs font-black text-emerald-300 shadow-lg">
                                <span className="flex items-center gap-1.5">
                                    <span className="w-2 h-2 rounded-full bg-rose-500 animate-ping" />
                                    Encoding 2K 60fps HD…
                                </span>
                                <span>{recordProgress}%</span>
                            </div>
                        )}
                    </div>

                    {/* Download & Share Buttons */}
                    <div className="flex flex-col sm:flex-row gap-2">
                        <Button
                            type="button"
                            disabled={isRecording}
                            onClick={() => handleRecordAndDownload(false)}
                            className="flex-1 h-11 rounded-xl bg-gradient-to-r from-emerald-400 to-teal-400 hover:from-emerald-300 hover:to-teal-300 text-slate-950 font-black text-xs sm:text-sm shadow-lg"
                        >
                            {isRecording ? (
                                <>
                                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                                    Exporting 2K Video ({recordProgress}%)...
                                </>
                            ) : (
                                <>
                                    <Download className="h-4 w-4 mr-2" />
                                    Download 2K HD Video
                                </>
                            )}
                        </Button>

                        <Button
                            type="button"
                            variant="outline"
                            disabled={isRecording}
                            onClick={() => handleRecordAndDownload(true)}
                            className="h-11 rounded-xl border-slate-700 bg-slate-900 hover:bg-slate-800 text-white font-extrabold text-xs px-4"
                        >
                            <Share2 className="h-4 w-4 mr-1.5 text-emerald-400" />
                            Share
                        </Button>
                    </div>
                </div>
            </DialogContent>
        </Dialog>
    );
}
