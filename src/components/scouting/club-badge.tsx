"use client";

import React, { useId, useRef, useState } from "react";
import { Camera } from "lucide-react";

export function normalizeClubBadgeKey(teamName: string): string {
    return String(teamName || "")
        .toLowerCase()
        .replace(/&/g, " and ")
        .replace(/\b(?:f\.?c\.?|a\.?f\.?c\.?|football\s+club)\b/gi, " ")
        .replace(/[^a-z0-9]+/g, " ")
        .trim()
        .replace(/\s+/g, "_");
}

export function getClubInitials(teamName: string): string {
    const cleaned = String(teamName || "")
        .replace(/\([^)]*\)/g, " ")
        .replace(/\b(?:f\.?c\.?|a\.?f\.?c\.?|1st|2nd|3rd|xi|mens?|team|club)\b/gi, " ")
        .replace(/[^A-Za-z0-9\s]/g, " ")
        .trim();
    const words = cleaned.split(/\s+/).filter(Boolean);
    if (words.length === 0) return "FC";
    if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
    return `${words[0][0]}${words[1][0]}`.toUpperCase();
}

export interface HeraldicPalette {
    primary: string;
    secondary: string;
    trim: string;
    pattern: "stripes" | "halves" | "sash" | "solid";
}

const HERALDIC_PALETTES: Array<Omit<HeraldicPalette, "pattern">> = [
    { primary: "#dc2626", secondary: "#f8fafc", trim: "#fbbf24" }, // Red & White
    { primary: "#1d4ed8", secondary: "#f8fafc", trim: "#93c5fd" }, // Royal Blue & White
    { primary: "#7f1d1d", secondary: "#38bdf8", trim: "#fcd34d" }, // Claret & Sky Blue
    { primary: "#047857", secondary: "#f8fafc", trim: "#6ee7b7" }, // Emerald & White
    { primary: "#0f172a", secondary: "#f59e0b", trim: "#fde68a" }, // Navy & Amber Gold
    { primary: "#dc2626", secondary: "#111827", trim: "#fca5a5" }, // Red & Black
    { primary: "#6d28d9", secondary: "#fbbf24", trim: "#ddd6fe" }, // Purple & Gold
    { primary: "#0284c7", secondary: "#0f172a", trim: "#7dd3fc" }, // Sky Blue & Navy
    { primary: "#eab308", secondary: "#1e3a8a", trim: "#fef08a" }, // Yellow & Royal Blue
    { primary: "#15803d", secondary: "#facc15", trim: "#bbf7d0" }, // Green & Gold
];

const PATTERNS: HeraldicPalette["pattern"][] = ["stripes", "halves", "sash", "solid"];

export function getClubShieldDesign(teamName: string): HeraldicPalette {
    const key = normalizeClubBadgeKey(teamName) || "club";
    let hash = 0;
    for (let i = 0; i < key.length; i++) {
        hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
    }
    const base = HERALDIC_PALETTES[hash % HERALDIC_PALETTES.length];
    const pattern = PATTERNS[(hash >>> 4) % PATTERNS.length];
    return { ...base, pattern };
}

export async function resizeBadgeFileToDataUrl(file: File, maxDim = 128): Promise<string> {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(new Error("Could not read image file."));
        reader.onload = () => {
            const img = new Image();
            img.onerror = () => reject(new Error("Invalid image format."));
            img.onload = () => {
                const canvas = document.createElement("canvas");
                canvas.width = maxDim;
                canvas.height = maxDim;
                const ctx = canvas.getContext("2d");
                if (!ctx) {
                    reject(new Error("Canvas unavailable."));
                    return;
                }
                ctx.clearRect(0, 0, maxDim, maxDim);
                const scale = Math.min(maxDim / img.width, maxDim / img.height);
                const drawW = img.width * scale;
                const drawH = img.height * scale;
                const dx = (maxDim - drawW) / 2;
                const dy = (maxDim - drawH) / 2;
                ctx.drawImage(img, dx, dy, drawW, drawH);
                resolve(canvas.toDataURL("image/png"));
            };
            img.src = String(reader.result || "");
        };
        reader.readAsDataURL(file);
    });
}

export async function drawClubBadgeOnCanvas(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    size: number,
    teamName: string,
    badgeUrl?: string | null
): Promise<void> {
    if (badgeUrl) {
        try {
            const loaded = await new Promise<HTMLImageElement | null>((resolve) => {
                const img = new Image();
                if (!badgeUrl.startsWith("data:")) {
                    img.crossOrigin = "anonymous";
                }
                const timer = setTimeout(() => resolve(null), 2200);
                img.onload = () => {
                    clearTimeout(timer);
                    resolve(img);
                };
                img.onerror = () => {
                    clearTimeout(timer);
                    resolve(null);
                };
                img.src = badgeUrl;
            });

            if (loaded && loaded.width > 0 && loaded.height > 0) {
                ctx.save();
                ctx.beginPath();
                ctx.roundRect(x, y, size, size, Math.round(size * 0.22));
                ctx.fillStyle = "rgba(15, 23, 42, 0.92)";
                ctx.fill();
                ctx.lineWidth = 2;
                ctx.strokeStyle = "rgba(148, 163, 184, 0.32)";
                ctx.stroke();

                const pad = Math.round(size * 0.1);
                const inner = size - pad * 2;
                const scale = Math.min(inner / loaded.width, inner / loaded.height);
                const dw = loaded.width * scale;
                const dh = loaded.height * scale;
                ctx.drawImage(loaded, x + (size - dw) / 2, y + (size - dh) / 2, dw, dh);
                ctx.restore();
                return;
            }
        } catch {}
    }

    // Fallback: Draw crisp Heraldic Football Shield on Canvas
    const design = getClubShieldDesign(teamName);
    const initials = getClubInitials(teamName);

    const traceShield = () => {
        const w = size;
        const h = size;
        ctx.beginPath();
        ctx.moveTo(x + w * 0.5, y + h * 0.05);
        ctx.lineTo(x + w * 0.9, y + h * 0.16);
        ctx.lineTo(x + w * 0.88, y + h * 0.56);
        ctx.quadraticCurveTo(x + w * 0.85, y + h * 0.82, x + w * 0.5, y + h * 0.96);
        ctx.quadraticCurveTo(x + w * 0.15, y + h * 0.82, x + w * 0.12, y + h * 0.56);
        ctx.lineTo(x + w * 0.1, y + h * 0.16);
        ctx.closePath();
    };

    ctx.save();
    traceShield();
    ctx.clip();

    ctx.fillStyle = design.primary;
    ctx.fillRect(x, y, size, size);

    ctx.fillStyle = design.secondary;
    if (design.pattern === "halves") {
        ctx.fillRect(x + size * 0.5, y, size * 0.5, size);
    } else if (design.pattern === "stripes") {
        ctx.fillRect(x + size * 0.24, y, size * 0.16, size);
        ctx.fillRect(x + size * 0.6, y, size * 0.16, size);
    } else if (design.pattern === "sash") {
        ctx.beginPath();
        ctx.moveTo(x, y + size * 0.72);
        ctx.lineTo(x + size * 0.78, y);
        ctx.lineTo(x + size, y + size * 0.18);
        ctx.lineTo(x + size * 0.22, y + size);
        ctx.closePath();
        ctx.fill();
    }

    // Center dark crest band for crisp monogram legibility
    ctx.fillStyle = "rgba(15, 23, 42, 0.84)";
    ctx.fillRect(x, y + size * 0.34, size, size * 0.33);

    ctx.fillStyle = "#ffffff";
    ctx.font = `900 ${Math.round(size * 0.28)}px -apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(initials, x + size * 0.5, y + size * 0.51);
    ctx.restore();

    ctx.save();
    traceShield();
    ctx.lineWidth = Math.max(2, size * 0.045);
    ctx.strokeStyle = design.trim;
    ctx.stroke();
    ctx.restore();
}

interface ClubBadgeProps {
    teamName: string;
    badgeUrl?: string | null;
    size?: "sm" | "md" | "lg" | "xl";
    editable?: boolean;
    onUploadBadge?: (teamName: string, dataUrl: string) => void;
    showUploadLabel?: boolean;
}

export function ClubBadge({
    teamName,
    badgeUrl,
    size = "md",
    editable = false,
    onUploadBadge,
    showUploadLabel = false,
}: ClubBadgeProps) {
    const [failedUrl, setFailedUrl] = useState<string | null>(null);
    const inputRef = useRef<HTMLInputElement | null>(null);
    const clipId = useId().replace(/:/g, "");

    const dimClass =
        size === "sm"
            ? "w-8 h-8"
            : size === "lg"
              ? "w-12 h-12"
              : size === "xl"
                ? "w-16 h-16"
                : "w-10 h-10";

    const design = getClubShieldDesign(teamName);
    const initials = getClubInitials(teamName);
    const validImgUrl = badgeUrl && badgeUrl !== failedUrl ? badgeUrl : null;

    const handleTriggerFile = (e: React.MouseEvent) => {
        e.preventDefault();
        e.stopPropagation();
        inputRef.current?.click();
    };

    const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
        e.stopPropagation();
        const file = e.target.files?.[0];
        e.target.value = "";
        if (!file || !onUploadBadge) return;
        try {
            const dataUrl = await resizeBadgeFileToDataUrl(file, 128);
            setFailedUrl(null);
            onUploadBadge(teamName, dataUrl);
        } catch {}
    };

    return (
        <div className="inline-flex items-center gap-2 shrink-0">
            <div className={`relative ${dimClass} shrink-0 group/badge select-none`}>
                {validImgUrl ? (
                    <div className="w-full h-full rounded-xl bg-slate-900/90 border border-slate-700/80 p-1 flex items-center justify-center overflow-hidden shadow-sm">
                        <img
                            src={validImgUrl}
                            alt={`${teamName} badge`}
                            onError={() => setFailedUrl(validImgUrl)}
                            className="w-full h-full object-contain"
                        />
                    </div>
                ) : (
                    <svg
                        viewBox="0 0 64 64"
                        className="w-full h-full drop-shadow-sm"
                        aria-label={`${teamName} crest`}
                    >
                        <defs>
                            <clipPath id={`shield-${clipId}`}>
                                <path d="M32 4 L57 11 L55 36 Q53 52 32 61 Q11 52 9 36 L7 11 Z" />
                            </clipPath>
                        </defs>
                        <g clipPath={`url(#shield-${clipId})`}>
                            <rect x="0" y="0" width="64" height="64" fill={design.primary} />
                            {design.pattern === "halves" && (
                                <rect x="32" y="0" width="32" height="64" fill={design.secondary} />
                            )}
                            {design.pattern === "stripes" && (
                                <>
                                    <rect x="15" y="0" width="10" height="64" fill={design.secondary} />
                                    <rect x="39" y="0" width="10" height="64" fill={design.secondary} />
                                </>
                            )}
                            {design.pattern === "sash" && (
                                <polygon
                                    points="0,48 50,0 64,12 14,64"
                                    fill={design.secondary}
                                />
                            )}
                            <rect
                                x="0"
                                y="22"
                                width="64"
                                height="21"
                                fill="rgba(15, 23, 42, 0.86)"
                            />
                            <text
                                x="32"
                                y="33.5"
                                textAnchor="middle"
                                dominantBaseline="central"
                                fill="#ffffff"
                                fontSize="17"
                                fontWeight="900"
                                fontFamily="system-ui, -apple-system, sans-serif"
                            >
                                {initials}
                            </text>
                        </g>
                        <path
                            d="M32 4 L57 11 L55 36 Q53 52 32 61 Q11 52 9 36 L7 11 Z"
                            fill="none"
                            stroke={design.trim}
                            strokeWidth="2.6"
                        />
                    </svg>
                )}

                {editable && onUploadBadge && (
                    <>
                        <input
                            ref={inputRef}
                            type="file"
                            accept="image/png,image/jpeg,image/webp,image/svg+xml"
                            onClick={(e) => e.stopPropagation()}
                            onChange={handleFileChange}
                            className="hidden"
                        />
                        <button
                            type="button"
                            onClick={handleTriggerFile}
                            title={`Upload custom badge for ${teamName}`}
                            className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-slate-900 hover:bg-emerald-500 text-slate-300 hover:text-slate-950 border border-slate-600 flex items-center justify-center opacity-0 group-hover/badge:opacity-100 focus:opacity-100 transition-all shadow-md"
                        >
                            <Camera className="h-2.5 w-2.5" />
                        </button>
                    </>
                )}
            </div>

            {editable && onUploadBadge && showUploadLabel && (
                <button
                    type="button"
                    onClick={handleTriggerFile}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-800/85 hover:bg-slate-700 border border-slate-700 text-[11px] font-bold text-slate-300 hover:text-white transition-colors"
                >
                    <Camera className="h-3 w-3 text-emerald-400" />
                    {validImgUrl ? "Change Badge" : "Add Badge"}
                </button>
            )}
        </div>
    );
}
