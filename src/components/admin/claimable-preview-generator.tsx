"use client";

import React, { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
    Check,
    Copy,
    ExternalLink,
    Loader2,
    MessageSquare,
    Sparkles,
    Trophy,
    Zap,
} from "lucide-react";

const KIT_SWATCHES = [
    { label: "Red", hex: "#dc2626" },
    { label: "Royal Blue", hex: "#2563eb" },
    { label: "Yellow", hex: "#facc15" },
    { label: "Emerald", hex: "#059669" },
    { label: "Claret", hex: "#7f1d1d" },
    { label: "Sky Blue", hex: "#0ea5e9" },
    { label: "Navy", hex: "#1e3a8a" },
    { label: "Amber", hex: "#d97706" },
    { label: "Black", hex: "#111827" },
    { label: "Purple", hex: "#7c3aed" },
];

type SavedPreviewSummary = {
    id: string;
    clubName: string;
    primaryColor: string;
    competition?: string;
    leaguePosition?: number | null;
    teamsCount: number;
    fixturesCount: number;
    createdAt: string;
};

export function ClaimablePreviewGenerator() {
    const [targetClubName, setTargetClubName] = useState("");
    const [leagueUrl, setLeagueUrl] = useState("");
    const [competition, setCompetition] = useState("");
    const [location, setLocation] = useState("");
    const [primaryColor, setPrimaryColor] = useState("#dc2626");
    const [awayColor, setAwayColor] = useState("#1e293b");
    const [logoUrl, setLogoUrl] = useState("");
    const [showPasteBox, setShowPasteBox] = useState(false);
    const [rawStandingsPaste, setRawStandingsPaste] = useState("");

    const [isGenerating, setIsGenerating] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [generatedResult, setGeneratedResult] = useState<{
        shareUrl: string;
        clubName: string;
        competition: string;
        teamsCount: number;
        fixturesCount: number;
        leaguePosition: number | null;
        syncNote?: string;
    } | null>(null);

    const [copiedKey, setCopiedKey] = useState<string | null>(null);
    const [history, setHistory] = useState<SavedPreviewSummary[]>([]);

    const loadPreviewHistory = async () => {
        try {
            const {
                data: { session },
            } = await supabase.auth.getSession();
            if (!session?.access_token) return;
            const res = await fetch("/api/public/club-preview", {
                headers: {
                    Authorization: `Bearer ${session.access_token}`,
                },
            });
            const data = await res.json().catch(() => null);
            if (data?.success && Array.isArray(data.previews)) {
                setHistory(data.previews);
            }
        } catch {}
    };

    useEffect(() => {
        loadPreviewHistory();
    }, []);

    const copyText = async (key: string, text: string) => {
        try {
            await navigator.clipboard.writeText(text);
            setCopiedKey(key);
            setTimeout(() => setCopiedKey(null), 2400);
        } catch {}
    };

    const buildOutreachDm = (club: string, comp: string, url: string, teamsCount: number) => {
        const compText = comp && comp !== "League" ? ` ${comp}` : "";
        const tableBit = teamsCount > 0 ? ` with your live${compText} standings, next fixture & matchday planner` : "";
        return `Hi mate — put together a live ClubFlow hub for ${club}${tableBit} ready to test in your kit colours:\n\n${url}\n\nTakes 1 click to claim if it saves you admin time this season — no strings attached!`;
    };

    const handleGenerate = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!targetClubName.trim()) {
            setError("Enter the target club's name first.");
            return;
        }
        setIsGenerating(true);
        setError(null);
        setGeneratedResult(null);

        try {
            const {
                data: { session },
            } = await supabase.auth.getSession();
            if (!session?.access_token) {
                setError("Please sign in again to generate preview links.");
                return;
            }

            const res = await fetch("/api/public/club-preview", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: `Bearer ${session.access_token}`,
                },
                body: JSON.stringify({
                    clubName: targetClubName.trim(),
                    primaryColor,
                    awayColor,
                    logoUrl: logoUrl.trim() || undefined,
                    competition: competition.trim() || undefined,
                    location: location.trim() || undefined,
                    leagueUrl: leagueUrl.trim() || undefined,
                    rawStandingsPaste: rawStandingsPaste.trim() || undefined,
                }),
            });
            const data = await res.json().catch(() => null);
            if (!res.ok || !data?.success) {
                setError(data?.error || "Could not generate preview link.");
                return;
            }

            const p = data.preview;
            setGeneratedResult({
                shareUrl: data.shareUrl,
                clubName: p.clubName,
                competition: p.competition || "League",
                teamsCount: Array.isArray(p.standings) ? p.standings.length : 0,
                fixturesCount: Array.isArray(p.fixtures) ? p.fixtures.length : 0,
                leaguePosition: p.leaguePosition || null,
                syncNote: data.syncNote,
            });
            loadPreviewHistory();
        } catch (err: any) {
            setError(err?.message || "Failed to generate preview.");
        } finally {
            setIsGenerating(false);
        }
    };

    return (
        <div className="space-y-6 max-w-4xl">
            <Card className="border-slate-200 shadow-xs">
                <CardHeader>
                    <div className="flex items-center gap-2 text-emerald-600 text-xs font-bold uppercase tracking-wider">
                        <Zap className="w-4 h-4" />
                        <span>1-Click Outreach Demo Builder</span>
                    </div>
                    <CardTitle className="text-xl">Generate Claimable Club Preview Link</CardTitle>
                    <CardDescription>
                        Spin up a pre-built, zero-login ClubFlow preview for any target club (with their kit colours, live FA Full-Time / Mitoo standings, fixtures, and WhatsApp poll). When their manager clicks <strong>Claim</strong>, everything loads straight into their new workspace.
                    </CardDescription>
                </CardHeader>

                <CardContent>
                    <form onSubmit={handleGenerate} className="space-y-5">
                        {error && (
                            <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-700">
                                {error}
                            </div>
                        )}

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div className="space-y-1.5">
                                <Label htmlFor="previewClubName">Target Club Name *</Label>
                                <Input
                                    id="previewClubName"
                                    value={targetClubName}
                                    onChange={(e) => setTargetClubName(e.target.value)}
                                    placeholder="e.g. Rayners Lane FC"
                                    required
                                />
                            </div>

                            <div className="space-y-1.5">
                                <Label htmlFor="previewLeagueUrl">FA Full-Time or Mitoo URL (Optional)</Label>
                                <Input
                                    id="previewLeagueUrl"
                                    value={leagueUrl}
                                    onChange={(e) => setLeagueUrl(e.target.value)}
                                    placeholder="https://fulltime.thefa.com/table.html?..."
                                />
                            </div>

                            <div className="space-y-1.5">
                                <Label htmlFor="previewCompetition">League / Division Name (Optional)</Label>
                                <Input
                                    id="previewCompetition"
                                    value={competition}
                                    onChange={(e) => setCompetition(e.target.value)}
                                    placeholder="e.g. Combined Counties Premier North"
                                />
                            </div>

                            <div className="space-y-1.5">
                                <Label htmlFor="previewLocation">Home Ground / Area (Optional)</Label>
                                <Input
                                    id="previewLocation"
                                    value={location}
                                    onChange={(e) => setLocation(e.target.value)}
                                    placeholder="e.g. Tithe Farm"
                                />
                            </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
                            <div className="space-y-2">
                                <Label>Club Primary / Home Shirt Colour</Label>
                                <div className="flex flex-wrap items-center gap-1.5">
                                    {KIT_SWATCHES.map((sw) => (
                                        <button
                                            key={sw.hex}
                                            type="button"
                                            onClick={() => setPrimaryColor(sw.hex)}
                                            title={sw.label}
                                            style={{ backgroundColor: sw.hex }}
                                            className={`w-7 h-7 rounded-full border-2 transition-transform ${
                                                primaryColor.toLowerCase() === sw.hex.toLowerCase()
                                                    ? "border-slate-900 scale-110 ring-2 ring-slate-400"
                                                    : "border-white shadow-xs"
                                            }`}
                                        />
                                    ))}
                                    <input
                                        type="color"
                                        value={primaryColor}
                                        onChange={(e) => setPrimaryColor(e.target.value)}
                                        className="w-8 h-8 rounded cursor-pointer border border-slate-200"
                                        title="Custom hex colour"
                                    />
                                </div>
                            </div>

                            <div className="space-y-1.5">
                                <Label htmlFor="previewLogoUrl">Club Badge Image URL (Optional)</Label>
                                <Input
                                    id="previewLogoUrl"
                                    value={logoUrl}
                                    onChange={(e) => setLogoUrl(e.target.value)}
                                    placeholder="https://.../badge.png (leaves clean monogram if blank)"
                                />
                            </div>
                        </div>

                        <div>
                            <button
                                type="button"
                                onClick={() => setShowPasteBox((p) => !p)}
                                className="text-xs font-semibold text-slate-600 hover:text-slate-900 underline"
                            >
                                {showPasteBox
                                    ? "Hide pasted league table rows"
                                    : "+ Optional: Paste copied league table rows directly (instant fallback if FA Full-Time rate-limits)"}
                            </button>
                            {showPasteBox && (
                                <div className="mt-2">
                                    <Textarea
                                        value={rawStandingsPaste}
                                        onChange={(e) => setRawStandingsPaste(e.target.value)}
                                        placeholder="Paste copied standings rows here (Pos, Club, P, W, D, L, GF, GA, GD, Pts)..."
                                        className="min-h-[110px] font-mono text-xs"
                                    />
                                </div>
                            )}
                        </div>

                        <Button
                            type="submit"
                            disabled={isGenerating}
                            className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold h-11 px-6 gap-2"
                        >
                            {isGenerating ? (
                                <>
                                    <Loader2 className="w-4 h-4 animate-spin" />
                                    <span>Building Live Club Preview...</span>
                                </>
                            ) : (
                                <>
                                    <Sparkles className="w-4 h-4" />
                                    <span>1-Click Generate Claimable Club Preview</span>
                                </>
                            )}
                        </Button>
                    </form>

                    {generatedResult && (
                        <div className="mt-6 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 space-y-3.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <div>
                                    <div className="text-sm font-black text-slate-900 flex items-center gap-1.5">
                                        <Trophy className="w-4 h-4 text-emerald-600" />
                                        <span>{generatedResult.clubName} Preview Link Ready!</span>
                                    </div>
                                    <p className="text-xs text-slate-600 mt-0.5">
                                        {generatedResult.teamsCount > 0
                                            ? `${generatedResult.teamsCount} division teams synced${
                                                  generatedResult.leaguePosition
                                                      ? ` (#${generatedResult.leaguePosition})`
                                                      : ""
                                              }`
                                            : "Custom kit & workspace ready"}
                                        {generatedResult.fixturesCount > 0
                                            ? ` • ${generatedResult.fixturesCount} fixtures loaded`
                                            : ""}
                                    </p>
                                </div>

                                <a
                                    href={generatedResult.shareUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-bold text-slate-800 hover:bg-slate-50 shadow-2xs"
                                >
                                    <span>Open Preview</span>
                                    <ExternalLink className="w-3.5 h-3.5" />
                                </a>
                            </div>

                            {generatedResult.syncNote && generatedResult.teamsCount === 0 && (
                                <p className="text-[11px] text-amber-800 bg-amber-100/80 border border-amber-200 rounded-lg px-3 py-2">
                                    Note: Live league scrape returned a browser check — you can paste copied table rows above and click Generate again if you want the full division table inside the preview.
                                </p>
                            )}

                            <div className="flex flex-col sm:flex-row gap-2">
                                <Input
                                    readOnly
                                    value={generatedResult.shareUrl}
                                    className="bg-white font-mono text-xs h-9"
                                />
                                <Button
                                    type="button"
                                    variant="outline"
                                    onClick={() => copyText("url", generatedResult.shareUrl)}
                                    className="h-9 text-xs font-bold gap-1.5 shrink-0 bg-white"
                                >
                                    {copiedKey === "url" ? (
                                        <>
                                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                                            <span>Copied Link!</span>
                                        </>
                                    ) : (
                                        <>
                                            <Copy className="w-3.5 h-3.5" />
                                            <span>Copy Link</span>
                                        </>
                                    )}
                                </Button>
                                <Button
                                    type="button"
                                    onClick={() =>
                                        copyText(
                                            "dm",
                                            buildOutreachDm(
                                                generatedResult.clubName,
                                                generatedResult.competition,
                                                generatedResult.shareUrl,
                                                generatedResult.teamsCount
                                            )
                                        )
                                    }
                                    className="h-9 text-xs font-bold gap-1.5 shrink-0 bg-slate-900 hover:bg-slate-800 text-white"
                                >
                                    {copiedKey === "dm" ? (
                                        <>
                                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                                            <span>Copied Manager DM!</span>
                                        </>
                                    ) : (
                                        <>
                                            <MessageSquare className="w-3.5 h-3.5" />
                                            <span>Copy Ready-to-Send DM</span>
                                        </>
                                    )}
                                </Button>
                            </div>
                        </div>
                    )}
                </CardContent>
            </Card>

            {history.length > 0 && (
                <Card className="border-slate-200 shadow-xs">
                    <CardHeader className="pb-3">
                        <CardTitle className="text-base">Recent Claimable Club Previews ({history.length})</CardTitle>
                        <CardDescription className="text-xs">
                            Re-copy any preview link or outreach DM you&apos;ve generated.
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="divide-y divide-slate-100">
                        {history.map((item) => {
                            const origin =
                                typeof window !== "undefined" ? window.location.origin : "https://www.clubflow.org.uk";
                            const url = `${origin}/claim/${item.id}`;
                            return (
                                <div
                                    key={item.id}
                                    className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                                >
                                    <div className="flex items-center gap-2.5 min-w-0">
                                        <span
                                            style={{ backgroundColor: item.primaryColor || "#dc2626" }}
                                            className="w-3.5 h-3.5 rounded-full border border-slate-300 shrink-0"
                                        />
                                        <div className="min-w-0">
                                            <span className="font-bold text-slate-900">{item.clubName}</span>
                                            <span className="text-slate-500 ml-2">
                                                {item.teamsCount > 0 ? `${item.teamsCount} teams` : "Custom hub"}
                                                {item.fixturesCount > 0 ? ` • ${item.fixturesCount} fixtures` : ""}
                                            </span>
                                        </div>
                                    </div>

                                    <div className="flex items-center gap-1.5">
                                        <Button
                                            type="button"
                                            variant="outline"
                                            size="sm"
                                            onClick={() => copyText(`hist-${item.id}`, url)}
                                            className="h-7 px-2.5 text-[11px] font-semibold gap-1"
                                        >
                                            {copiedKey === `hist-${item.id}` ? (
                                                <>
                                                    <Check className="w-3 h-3 text-emerald-600" />
                                                    <span>Copied</span>
                                                </>
                                            ) : (
                                                <>
                                                    <Copy className="w-3 h-3" />
                                                    <span>Copy Link</span>
                                                </>
                                            )}
                                        </Button>
                                        <Button
                                            type="button"
                                            variant="outline"
                                            size="sm"
                                            onClick={() =>
                                                copyText(
                                                    `dm-${item.id}`,
                                                    buildOutreachDm(
                                                        item.clubName,
                                                        item.competition || "League",
                                                        url,
                                                        item.teamsCount
                                                    )
                                                )
                                            }
                                            className="h-7 px-2.5 text-[11px] font-semibold gap-1"
                                        >
                                            {copiedKey === `dm-${item.id}` ? "Copied DM ✓" : "Copy DM"}
                                        </Button>
                                        <a
                                            href={url}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="inline-flex items-center justify-center h-7 w-7 rounded-md border border-slate-200 text-slate-600 hover:text-slate-900"
                                            title="Open preview"
                                        >
                                            <ExternalLink className="w-3.5 h-3.5" />
                                        </a>
                                    </div>
                                </div>
                            );
                        })}
                    </CardContent>
                </Card>
            )}
        </div>
    );
}
