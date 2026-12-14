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
    ChevronDown,
    ChevronUp,
    Copy,
    Eye,
    ExternalLink,
    Flame,
    Loader2,
    MessageSquare,
    RefreshCw,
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

type PreviewAnalyticsEvent = {
    id: string;
    visitorId: string;
    recipientTag?: string | null;
    channel: string;
    device: string;
    location?: string | null;
    action: string;
    timestamp: string;
};

type SavedPreviewSummary = {
    id: string;
    clubName: string;
    primaryColor: string;
    competition?: string;
    leaguePosition?: number | null;
    teamsCount: number;
    fixturesCount: number;
    createdAt: string;
    analytics?: {
        totalOpens: number;
        uniqueVisitors: number;
        claimClicks: number;
        lastOpenedAt: string | null;
        events: PreviewAnalyticsEvent[];
    };
};

function formatActionLabel(action: string): string {
    switch (action) {
        case "opened":
            return "Opened preview";
        case "viewed_scout":
            return "Scouted an opponent";
        case "viewed_budget":
            return "Viewed Playing Budget tab";
        case "viewed_fixtures":
            return "Clicked Fixtures & WhatsApp tab";
        case "viewed_matchday":
            return "Clicked Matchday XI board";
        case "copied_poll":
            return "Copied sample WhatsApp poll";
        case "clicked_claim":
            return "🔥 Clicked Reserve for January";
        default:
            return action;
    }
}

function formatRelativeTime(iso: string | null | undefined): string {
    if (!iso) return "";
    const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
    if (diffSec < 60) return "just now";
    const mins = Math.floor(diffSec / 60);
    if (mins < 60) return `${mins}m ago`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `${hrs}h ago`;
    const days = Math.floor(hrs / 24);
    return `${days}d ago`;
}

export function ClaimablePreviewGenerator() {
    const [targetClubName, setTargetClubName] = useState("");
    const [recipientName, setRecipientName] = useState("");
    const [leagueUrl, setLeagueUrl] = useState("");
    const [competition, setCompetition] = useState("");
    const [location, setLocation] = useState("");
    const [primaryColor, setPrimaryColor] = useState("#dc2626");
    const [awayColor] = useState("#1e293b");
    const [logoUrl, setLogoUrl] = useState("");
    const [showPasteBox, setShowPasteBox] = useState(false);
    const [rawStandingsPaste, setRawStandingsPaste] = useState("");

    const [isGenerating, setIsGenerating] = useState(false);
    const [refreshingAnalytics, setRefreshingAnalytics] = useState(false);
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
    const [expandedPreviewId, setExpandedPreviewId] = useState<string | null>(null);
    const [rowRecipientTag, setRowRecipientTag] = useState<Record<string, string>>({});

    const loadPreviewHistory = async (showSpinner = false) => {
        if (showSpinner) setRefreshingAnalytics(true);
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
        } catch {} finally {
            if (showSpinner) setRefreshingAnalytics(false);
        }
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

    const buildTrackedUrl = (baseUrl: string, channel?: string, who?: string): string => {
        const cleanWho = (who || "").trim();
        const params = new URLSearchParams();
        if (channel) params.set("src", channel);
        if (cleanWho) params.set("to", cleanWho);
        const qs = params.toString();
        return qs ? `${baseUrl}${baseUrl.includes("?") ? "&" : "?"}${qs}` : baseUrl;
    };

    const buildOutreachDm = (club: string, comp: string, url: string, teamsCount: number) => {
        const compText = comp && comp !== "League" ? ` ${comp}` : "";
        const tableBit =
            teamsCount > 0
                ? ` with your live${compText} standings, next fixture & matchday planner`
                : "";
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
                        <span>1-Click Outreach Demo Builder &amp; Click Tracker</span>
                    </div>
                    <CardTitle className="text-xl">Generate Claimable Club Preview Link</CardTitle>
                    <CardDescription>
                        Spin up a pre-built, zero-login ClubFlow preview for any prospective club (with their kit colours, live FA Full-Time / Mitoo / Isthmian standings, fixtures, and WhatsApp poll) — and track exactly who opens it, from which channel/device, and whether they click <strong>Claim</strong>.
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
                                <Label htmlFor="previewLeagueUrl">League URL (FA Full-Time / Mitoo / Isthmian)</Label>
                                <Input
                                    id="previewLeagueUrl"
                                    value={leagueUrl}
                                    onChange={(e) => setLeagueUrl(e.target.value)}
                                    placeholder="https://fulltime.thefa.com/table.html?..."
                                />
                            </div>

                            <div className="space-y-1.5">
                                <Label htmlFor="previewRecipient">
                                    Who are you sending this to? (Optional — tags click tracking)
                                </Label>
                                <Input
                                    id="previewRecipient"
                                    value={recipientName}
                                    onChange={(e) => setRecipientName(e.target.value)}
                                    placeholder="e.g. Dave (Manager) or @RaynersLaneFC"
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

                            <div className="space-y-1.5">
                                <Label htmlFor="previewLogoUrl">Club Badge Image URL (Optional)</Label>
                                <Input
                                    id="previewLogoUrl"
                                    value={logoUrl}
                                    onChange={(e) => setLogoUrl(e.target.value)}
                                    placeholder="https://.../badge.png (clean initials if blank)"
                                />
                            </div>
                        </div>

                        <div className="space-y-2 pt-1">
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

                        <div>
                            <button
                                type="button"
                                onClick={() => setShowPasteBox((p) => !p)}
                                className="text-xs font-semibold text-slate-600 hover:text-slate-900 underline"
                            >
                                {showPasteBox
                                    ? "Hide pasted league table rows"
                                    : "+ Optional: Paste copied league table rows directly"}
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
                                    href={`${generatedResult.shareUrl}?admin_test=1`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-bold text-slate-800 hover:bg-slate-50 shadow-2xs"
                                    title="Opens in test mode so your own view is not counted as a prospect click"
                                >
                                    <span>Test Preview (Not Counted)</span>
                                    <ExternalLink className="w-3.5 h-3.5" />
                                </a>
                            </div>

                            <Input
                                readOnly
                                value={buildTrackedUrl(generatedResult.shareUrl, undefined, recipientName)}
                                className="bg-white font-mono text-xs h-9"
                            />

                            <div className="flex flex-wrap gap-2">
                                <Button
                                    type="button"
                                    variant="outline"
                                    onClick={() =>
                                        copyText(
                                            "url-x",
                                            buildOutreachDm(
                                                generatedResult.clubName,
                                                generatedResult.competition,
                                                buildTrackedUrl(generatedResult.shareUrl, "x", recipientName),
                                                generatedResult.teamsCount
                                            )
                                        )
                                    }
                                    className="h-9 text-xs font-bold gap-1.5 bg-slate-900 hover:bg-slate-800 text-white border-slate-900"
                                >
                                    {copiedKey === "url-x" ? "✓ Copied X DM!" : "Copy X / Twitter DM (Tracked)"}
                                </Button>

                                <Button
                                    type="button"
                                    variant="outline"
                                    onClick={() =>
                                        copyText(
                                            "url-wa",
                                            buildOutreachDm(
                                                generatedResult.clubName,
                                                generatedResult.competition,
                                                buildTrackedUrl(generatedResult.shareUrl, "whatsapp", recipientName),
                                                generatedResult.teamsCount
                                            )
                                        )
                                    }
                                    className="h-9 text-xs font-bold gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-600"
                                >
                                    {copiedKey === "url-wa" ? "✓ Copied WhatsApp DM!" : "Copy WhatsApp DM (Tracked)"}
                                </Button>

                                <Button
                                    type="button"
                                    variant="outline"
                                    onClick={() =>
                                        copyText(
                                            "url-raw",
                                            buildTrackedUrl(generatedResult.shareUrl, undefined, recipientName)
                                        )
                                    }
                                    className="h-9 text-xs font-bold gap-1.5 bg-white"
                                >
                                    {copiedKey === "url-raw" ? (
                                        <>
                                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                                            <span>Copied Link!</span>
                                        </>
                                    ) : (
                                        <>
                                            <Copy className="w-3.5 h-3.5" />
                                            <span>Copy Link Only</span>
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
                    <CardHeader className="pb-3 flex flex-row items-center justify-between gap-2">
                        <div>
                            <CardTitle className="text-base">
                                Sent Previews &amp; Live Click Tracker ({history.length})
                            </CardTitle>
                            <CardDescription className="text-xs">
                                Track who opened each preview, which channel &amp; device they used, and what they clicked.
                            </CardDescription>
                        </div>
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={refreshingAnalytics}
                            onClick={() => loadPreviewHistory(true)}
                            className="h-8 text-xs font-bold gap-1.5 shrink-0"
                        >
                            <RefreshCw className={`w-3.5 h-3.5 ${refreshingAnalytics ? "animate-spin" : ""}`} />
                            Refresh Clicks
                        </Button>
                    </CardHeader>
                    <CardContent className="divide-y divide-slate-100">
                        {history.map((item) => {
                            const origin =
                                typeof window !== "undefined" ? window.location.origin : "https://www.clubflow.org.uk";
                            const baseUrl = `${origin}/claim/${item.id}`;
                            const stats = item.analytics || {
                                totalOpens: 0,
                                uniqueVisitors: 0,
                                claimClicks: 0,
                                lastOpenedAt: null,
                                events: [],
                            };
                            const isExpanded = expandedPreviewId === item.id;
                            const customWho = rowRecipientTag[item.id] || "";

                            return (
                                <div key={item.id} className="py-3 space-y-2.5 text-xs">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <div className="flex items-center gap-2.5 min-w-0 flex-wrap">
                                            <span
                                                style={{ backgroundColor: item.primaryColor || "#dc2626" }}
                                                className="w-3.5 h-3.5 rounded-full border border-slate-300 shrink-0"
                                            />
                                            <span className="font-extrabold text-slate-900 text-sm">
                                                {item.clubName}
                                            </span>

                                            {stats.totalOpens > 0 ? (
                                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/12 text-emerald-700 font-bold text-[11px]">
                                                    <Eye className="w-3 h-3" />
                                                    {stats.totalOpens} {stats.totalOpens === 1 ? "open" : "opens"} (
                                                    {stats.uniqueVisitors}{" "}
                                                    {stats.uniqueVisitors === 1 ? "person" : "people"})
                                                    {stats.lastOpenedAt
                                                        ? ` • ${formatRelativeTime(stats.lastOpenedAt)}`
                                                        : ""}
                                                </span>
                                            ) : (
                                                <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-500 font-semibold text-[11px]">
                                                    Not opened yet
                                                </span>
                                            )}

                                            {stats.claimClicks > 0 && (
                                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-800 font-extrabold text-[11px]">
                                                    <Flame className="w-3 h-3 text-amber-600" />
                                                    Clicked Claim ({stats.claimClicks})
                                                </span>
                                            )}
                                        </div>

                                        <div className="flex flex-wrap items-center gap-1.5">
                                            <Button
                                                type="button"
                                                variant="outline"
                                                size="sm"
                                                onClick={() =>
                                                    copyText(
                                                        `x-${item.id}`,
                                                        buildOutreachDm(
                                                            item.clubName,
                                                            item.competition || "League",
                                                            buildTrackedUrl(baseUrl, "x", customWho),
                                                            item.teamsCount
                                                        )
                                                    )
                                                }
                                                className="h-7 px-2.5 text-[11px] font-semibold"
                                            >
                                                {copiedKey === `x-${item.id}` ? "✓ X DM" : "Copy X DM"}
                                            </Button>
                                            <Button
                                                type="button"
                                                variant="outline"
                                                size="sm"
                                                onClick={() =>
                                                    copyText(
                                                        `wa-${item.id}`,
                                                        buildOutreachDm(
                                                            item.clubName,
                                                            item.competition || "League",
                                                            buildTrackedUrl(baseUrl, "whatsapp", customWho),
                                                            item.teamsCount
                                                        )
                                                    )
                                                }
                                                className="h-7 px-2.5 text-[11px] font-semibold"
                                            >
                                                {copiedKey === `wa-${item.id}` ? "✓ WhatsApp" : "Copy WhatsApp"}
                                            </Button>
                                            <Button
                                                type="button"
                                                variant="outline"
                                                size="sm"
                                                onClick={() =>
                                                    copyText(
                                                        `hist-${item.id}`,
                                                        buildTrackedUrl(baseUrl, undefined, customWho)
                                                    )
                                                }
                                                className="h-7 px-2.5 text-[11px] font-semibold gap-1"
                                            >
                                                {copiedKey === `hist-${item.id}` ? "Copied ✓" : "Link"}
                                            </Button>
                                            <Button
                                                type="button"
                                                variant="ghost"
                                                size="sm"
                                                onClick={() =>
                                                    setExpandedPreviewId((prev) =>
                                                        prev === item.id ? null : item.id
                                                    )
                                                }
                                                className="h-7 px-2 text-[11px] font-bold gap-1"
                                            >
                                                <span>Clicks ({stats.events?.length || 0})</span>
                                                {isExpanded ? (
                                                    <ChevronUp className="w-3.5 h-3.5" />
                                                ) : (
                                                    <ChevronDown className="w-3.5 h-3.5" />
                                                )}
                                            </Button>
                                            <a
                                                href={`${baseUrl}?admin_test=1`}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="inline-flex items-center justify-center h-7 w-7 rounded-md border border-slate-200 text-slate-600 hover:text-slate-900"
                                                title="Open test preview (not counted as a prospect click)"
                                            >
                                                <ExternalLink className="w-3.5 h-3.5" />
                                            </a>
                                        </div>
                                    </div>

                                    {isExpanded && (
                                        <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3 space-y-2.5">
                                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                                <span className="text-[11px] font-bold text-slate-600">
                                                    Tag a specific person before clicking Copy X DM / Copy WhatsApp / Link:
                                                </span>
                                                <Input
                                                    value={customWho}
                                                    onChange={(e) =>
                                                        setRowRecipientTag((prev) => ({
                                                            ...prev,
                                                            [item.id]: e.target.value,
                                                        }))
                                                    }
                                                    placeholder="e.g. Dave (1st XI Manager)"
                                                    className="h-7 text-xs bg-white sm:w-56"
                                                />
                                            </div>

                                            {!stats.events || stats.events.length === 0 ? (
                                                <p className="text-[11px] text-slate-500 py-2 text-center">
                                                    No prospect clicks yet. Send the tracked X DM or WhatsApp link above and click Refresh Clicks.
                                                </p>
                                            ) : (
                                                <div className="divide-y divide-slate-200/80 rounded-lg border border-slate-200 bg-white overflow-hidden max-h-56 overflow-y-auto">
                                                    {stats.events.map((ev) => (
                                                        <div
                                                            key={ev.id}
                                                            className="px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px]"
                                                        >
                                                            <div className="flex flex-wrap items-center gap-1.5">
                                                                <span className="font-extrabold text-slate-900">
                                                                    {ev.recipientTag || `Visitor #${ev.visitorId.slice(0, 4)}`}
                                                                </span>
                                                                <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-semibold">
                                                                    via {ev.channel}
                                                                </span>
                                                                <span className="text-slate-500">
                                                                    {ev.device}
                                                                    {ev.location ? ` • ${ev.location}` : ""}
                                                                </span>
                                                                <span>—</span>
                                                                <span
                                                                    className={
                                                                        ev.action === "clicked_claim"
                                                                            ? "font-extrabold text-amber-700"
                                                                            : "font-semibold text-emerald-700"
                                                                    }
                                                                >
                                                                    {formatActionLabel(ev.action)}
                                                                </span>
                                                            </div>
                                                            <span className="text-slate-400 shrink-0">
                                                                {new Date(ev.timestamp).toLocaleString("en-GB", {
                                                                    day: "numeric",
                                                                    month: "short",
                                                                    hour: "2-digit",
                                                                    minute: "2-digit",
                                                                })}
                                                            </span>
                                                        </div>
                                                    ))}
                                                </div>
                                            )}
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                    </CardContent>
                </Card>
            )}
        </div>
    );
}
