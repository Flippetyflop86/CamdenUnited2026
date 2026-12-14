"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
    Sparkles,
    Search,
    ArrowRight,
    ShieldHalf,
    Zap,
    Trophy,
    Loader2,
    RefreshCw,
    Check,
    Plus,
    TrendingUp,
    ChevronDown,
    Trash2,
} from "lucide-react";
import { VisualScoutingCard } from "@/components/scouting/visual-scouting-card";
import { normalizeClubBadgeKey } from "@/components/scouting/club-badge";
import { useAuth } from "@/context/auth-context";
import { useClub } from "@/context/club-context";
import { supabase } from "@/lib/supabase";
import type {
    ScoutDivisionTeamItem,
    ScoutOppositionReportData,
} from "@/app/api/public/scout-opposition/route";

interface SavedLeagueEntry {
    id: string;
    leagueName: string;
    sourceUrl: string;
    updatedAt: string;
    teams: ScoutDivisionTeamItem[];
}

function makeLeagueId(sourceUrl: string, leagueName: string): string {
    const cleanUrl = String(sourceUrl || "")
        .trim()
        .toLowerCase()
        .replace(/^https?:\/\/(www\.)?/, "")
        .replace(/\/+$/, "");
    const cleanName = normalizeClubBadgeKey(leagueName);
    return `${cleanName || "league"}__${cleanUrl.slice(0, 120)}`;
}

function extractCleanUrlFromText(raw: string): string {
    const trimmed = String(raw || "").trim();
    if (!trimmed) return "";
    const mdMatch = trimmed.match(/\[[^\]]*\]\((https?:\/\/[^)\s"'<>]+)\)/i);
    if (mdMatch?.[1]) return mdMatch[1].trim().replace(/\/+$/, "");
    const urlMatch = trimmed.match(/https?:\/\/[^\s)"'\]<>]+/i);
    if (urlMatch?.[0]) return urlMatch[0].trim().replace(/[)\],;]+$/, "").replace(/\/+$/, "");
    return trimmed.replace(/\/+$/, "");
}

function extractUrlFromClipboardEvent(
    e: React.ClipboardEvent<HTMLInputElement | HTMLTextAreaElement>
): string | null {
    const plain = (e.clipboardData?.getData("text/plain") || "").trim();
    if (/^https?:\/\/\S+$/i.test(plain)) {
        return plain.replace(/\/+$/, "");
    }
    const html = e.clipboardData?.getData("text/html") || "";
    if (html) {
        const hrefMatch = html.match(/href=["'](https?:\/\/[^"'\s<>]+)["']/i);
        if (hrefMatch?.[1]) {
            return hrefMatch[1].replace(/&amp;/gi, "&").trim().replace(/\/+$/, "");
        }
    }
    const mdOrEmbedded = extractCleanUrlFromText(plain);
    if (/^https?:\/\//i.test(mdOrEmbedded)) {
        return mdOrEmbedded;
    }
    const uriList = (e.clipboardData?.getData("text/uri-list") || "")
        .split(/\r?\n/)
        .map((l) => l.trim())
        .find((l) => l && !l.startsWith("#") && /^https?:\/\//i.test(l));
    if (uriList) {
        return uriList.replace(/\/+$/, "");
    }
    return null;
}

function normalizeLeagueUrl(url: string): string {
    return String(url || "")
        .trim()
        .toLowerCase()
        .replace(/^https?:\/\/(www\.)?/, "")
        .replace(/\/+$/, "");
}

/** Mitoo links carry a stable DivisionID + LeagueCode, however the page was reached */
function leagueCodeKey(url: string): string | null {
    const div = /[?&]divisionid=(\d+)/i.exec(url || "")?.[1];
    const code = /[?&]leaguecode=([a-z0-9]+)/i.exec(url || "")?.[1];
    return div && code ? `mitoo:${code.toLowerCase()}:${div}` : null;
}

function teamKeySet(teams: Array<{ teamName: string }>): Set<string> {
    return new Set((teams || []).map((t) => normalizeClubBadgeKey(t.teamName)).filter(Boolean));
}

/**
 * Two saved searches are the same league if they share a Mitoo division code, the same link,
 * or (most reliably) are essentially the same list of clubs — even when the link or league
 * name was written differently the second time.
 */
function isSameLeague(
    a: { sourceUrl: string; leagueName: string; teams: Array<{ teamName: string }> },
    b: { sourceUrl: string; leagueName: string; teams: Array<{ teamName: string }> }
): boolean {
    const codeA = leagueCodeKey(a.sourceUrl);
    const codeB = leagueCodeKey(b.sourceUrl);
    if (codeA && codeB) return codeA === codeB;
    if (normalizeLeagueUrl(a.sourceUrl) && normalizeLeagueUrl(a.sourceUrl) === normalizeLeagueUrl(b.sourceUrl)) {
        return true;
    }
    const setA = teamKeySet(a.teams);
    const setB = teamKeySet(b.teams);
    const smaller = Math.min(setA.size, setB.size);
    const larger = Math.max(setA.size, setB.size);
    if (smaller >= 4 && smaller / larger >= 0.6) {
        let shared = 0;
        setA.forEach((k) => {
            if (setB.has(k)) shared++;
        });
        return shared / smaller >= 0.75;
    }
    // Tiny / unknown rosters: fall back to identical league name
    const nameA = normalizeClubBadgeKey(a.leagueName);
    return Boolean(nameA) && nameA === normalizeClubBadgeKey(b.leagueName);
}

/** True when a saved club list is really several divisions stuck together (positions restart) */
function isMixedDivisionList(teams: Array<{ position: number }>): boolean {
    let prev = 0;
    let segments = 1;
    let currentLen = 0;
    const lens: number[] = [];
    for (const t of teams) {
        const pos = Number(t.position) || 0;
        if (currentLen > 0 && pos > 0 && pos <= prev) {
            lens.push(currentLen);
            segments++;
            currentLen = 0;
        }
        currentLen++;
        if (pos > 0) prev = pos;
    }
    lens.push(currentLen);
    return segments >= 2 && lens.filter((n) => n >= 4).length >= 2;
}

function isSeoNoiseTitle(title: string): boolean {
    return /\b(news,\s*fixtures,\s*scores|scores,\s*results\s*&|season\s+archives)\b/i.test(title || "");
}

function chooseBetterLeagueTitle(a: string, b: string): string {
    const cleanA = (a || "").trim();
    const cleanB = (b || "").trim();
    if (!cleanA) return cleanB;
    if (!cleanB) return cleanA;
    const aNoise = isSeoNoiseTitle(cleanA);
    const bNoise = isSeoNoiseTitle(cleanB);
    if (aNoise && !bNoise) return cleanB;
    if (bNoise && !aNoise) return cleanA;
    return cleanB.length >= cleanA.length ? cleanB : cleanA;
}

/** Keeps the first (most recent) entry of each league and folds any duplicates into it */
function dedupeLeagues(list: SavedLeagueEntry[]): SavedLeagueEntry[] {
    const kept: SavedLeagueEntry[] = [];
    for (const entry of list) {
        const idx = kept.findIndex((k) => isSameLeague(k, entry));
        if (idx === -1) {
            kept.push(entry);
            continue;
        }
        const k = kept[idx];
        kept[idx] = {
            ...k,
            leagueName: chooseBetterLeagueTitle(k.leagueName, entry.leagueName),
            teams: k.teams.length >= entry.teams.length ? k.teams : entry.teams,
        };
    }
    return kept;
}

function isSameClubName(a: string, b: string): boolean {
    const ka = normalizeClubBadgeKey(a);
    const kb = normalizeClubBadgeKey(b);
    if (!ka || !kb) return false;
    return ka === kb;
}

function normalizeSavedTeamList(rawTeams: any[]): ScoutDivisionTeamItem[] {
    return (rawTeams || []).map((t: any, idx: number) => ({
        position: t.position || idx + 1,
        teamName: t.teamName,
        played: t.played || 0,
        won: t.won ?? 0,
        drawn: t.drawn ?? 0,
        lost: t.lost ?? 0,
        goalsFor: t.goalsFor ?? 0,
        goalsAgainst: t.goalsAgainst ?? 0,
        goalDifference: t.goalDifference || 0,
        points: t.points || 0,
        ppg:
            typeof t.ppg === "number"
                ? t.ppg
                : t.played > 0
                  ? Math.round((t.points / t.played) * 100) / 100
                  : 0,
        ppgRank: t.ppgRank ?? null,
        teamUrl: t.teamUrl || null,
        badgeUrl: t.badgeUrl || null,
    }));
}

export default function OppositionScoutPage() {
    const { user, clubId } = useAuth();
    const { settings, isLoaded: clubLoaded, updateSettings } = useClub();

    const [urlInput, setUrlInput] = useState("");
    const [showUrlBar, setShowUrlBar] = useState(true);
    const [leagueMenuOpen, setLeagueMenuOpen] = useState(false);
    const [sortBy, setSortBy] = useState<"table" | "ppg">("table");
    const [isLoading, setIsLoading] = useState(false);
    const [activeLoadingTeam, setActiveLoadingTeam] = useState<string | null>(null);
    const [loadingStepText, setLoadingStepText] = useState("Connecting to league...");
    const [errorMsg, setErrorMsg] = useState<string | null>(null);
    const [report, setReport] = useState<ScoutOppositionReportData | null>(null);
    const [savedLeagues, setSavedLeagues] = useState<SavedLeagueEntry[]>([]);
    const [activeLeagueId, setActiveLeagueId] = useState<string | null>(null);
    const [badgeMap, setBadgeMap] = useState<Record<string, string>>({});
    const [isSavingToReports, setIsSavingToReports] = useState(false);
    const [savedToReportsSuccess, setSavedToReportsSuccess] = useState(false);
    const [divisionChoices, setDivisionChoices] = useState<{
        leagueName: string;
        divisions: Array<{
            slug: string;
            label: string;
            leagueName: string;
            sourceUrl: string;
            teamCount: number;
            teams: ScoutDivisionTeamItem[];
        }>;
    } | null>(null);
    const [cleanupNote, setCleanupNote] = useState<string | null>(null);

    const cardAnchorRef = useRef<HTMLDivElement | null>(null);
    const dropdownRef = useRef<HTMLDivElement | null>(null);
    const urlInputRef = useRef<HTMLInputElement | null>(null);
    const userOpenedUrlBarRef = useRef(false);
    const autoSyncedRef = useRef(false);
    const hydratedCrestsSetRef = useRef<Set<string>>(new Set());
    const savedLeaguesRef = useRef<SavedLeagueEntry[]>([]);

    const storageScope = clubId || "public";
    const leaguesStorageKey = `clubflow_scout_leagues_v2_${storageScope}`;
    const activeLeagueStorageKey = `clubflow_scout_active_league_v2_${storageScope}`;
    const legacyDivisionStorageKey = `clubflow_scout_division_v1_${storageScope}`;
    const badgesStorageKey = `clubflow_club_badges_v2_${storageScope}`;
    const autoSeedOffKey = `clubflow_scout_autoseed_off_${storageScope}`;
    const addOpenSessionKey = `clubflow_scout_add_open_${storageScope}`;
    const urlDraftSessionKey = `clubflow_scout_url_draft_${storageScope}`;

    useEffect(() => {
        savedLeaguesRef.current = savedLeagues;
    }, [savedLeagues]);

    const activeDivision = useMemo(() => {
        if (savedLeagues.length === 0) return null;
        return savedLeagues.find((l) => l.id === activeLeagueId) || savedLeagues[0];
    }, [activeLeagueId, savedLeagues]);

    // Close league dropdown on outside click
    useEffect(() => {
        const handleOutside = (e: MouseEvent) => {
            if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
                setLeagueMenuOpen(false);
            }
        };
        if (leagueMenuOpen) {
            document.addEventListener("mousedown", handleOutside);
        }
        return () => document.removeEventListener("mousedown", handleOutside);
    }, [leagueMenuOpen]);

    const closeAddLeagueBar = useCallback(() => {
        userOpenedUrlBarRef.current = false;
        setShowUrlBar(false);
        if (typeof window !== "undefined") {
            try {
                sessionStorage.removeItem(addOpenSessionKey);
                sessionStorage.removeItem(urlDraftSessionKey);
            } catch {}
        }
    }, [addOpenSessionKey, urlDraftSessionKey]);

    const openAddLeagueBar = useCallback(() => {
        userOpenedUrlBarRef.current = true;
        setUrlInput("");
        setErrorMsg(null);
        setShowUrlBar(true);
        if (typeof window !== "undefined") {
            try {
                sessionStorage.setItem(addOpenSessionKey, "1");
                sessionStorage.removeItem(urlDraftSessionKey);
            } catch {}
        }
        setTimeout(() => {
            urlInputRef.current?.focus();
        }, 30);
    }, [addOpenSessionKey, urlDraftSessionKey]);

    const persistLeaguesList = useCallback(
        (nextList: SavedLeagueEntry[], nextActiveId: string | null, options?: { keepUrlBarState?: boolean }) => {
            setSavedLeagues(nextList);
            setActiveLeagueId(nextActiveId);
            if (!options?.keepUrlBarState) {
                if (nextList.length > 0) {
                    closeAddLeagueBar();
                } else {
                    setShowUrlBar(true);
                }
            }

            const activeObj =
                nextList.find((l) => l.id === nextActiveId) || nextList[0] || null;

            if (typeof window !== "undefined") {
                try {
                    localStorage.setItem(leaguesStorageKey, JSON.stringify(nextList));
                    if (nextActiveId) {
                        localStorage.setItem(activeLeagueStorageKey, nextActiveId);
                    } else {
                        localStorage.removeItem(activeLeagueStorageKey);
                    }
                    if (activeObj) {
                        localStorage.setItem(legacyDivisionStorageKey, JSON.stringify(activeObj));
                    } else {
                        localStorage.removeItem(legacyDivisionStorageKey);
                    }
                } catch {}
            }

            if (user && clubId) {
                updateSettings({
                    savedScoutLeagues: nextList,
                    activeScoutLeagueId: nextActiveId,
                    savedScoutDivision: activeObj
                        ? {
                              leagueName: activeObj.leagueName,
                              sourceUrl: activeObj.sourceUrl,
                              updatedAt: activeObj.updatedAt,
                              teams: activeObj.teams,
                          }
                        : null,
                }).catch(() => {});
            }
        },
        [
            activeLeagueStorageKey,
            closeAddLeagueBar,
            clubId,
            leaguesStorageKey,
            legacyDivisionStorageKey,
            updateSettings,
            user,
        ]
    );

    const upsertSavedLeague = useCallback(
        (entry: Omit<SavedLeagueEntry, "id">, options?: { keepUrlBarState?: boolean }) => {
            const prev = savedLeaguesRef.current;
            const matchIdx = prev.findIndex((l) => isSameLeague(l, entry));
            const existingEntry = matchIdx >= 0 ? prev[matchIdx] : null;

            const fullEntry: SavedLeagueEntry = {
                ...entry,
                id: existingEntry ? existingEntry.id : makeLeagueId(entry.sourceUrl, entry.leagueName),
                leagueName: existingEntry
                    ? chooseBetterLeagueTitle(existingEntry.leagueName, entry.leagueName)
                    : entry.leagueName,
            };

            const nextList = dedupeLeagues([
                fullEntry,
                ...prev.filter((_, idx) => idx !== matchIdx),
            ]).slice(0, 12);

            savedLeaguesRef.current = nextList;
            try {
                localStorage.removeItem(autoSeedOffKey);
            } catch {}
            persistLeaguesList(nextList, fullEntry.id, options);
        },
        [autoSeedOffKey, persistLeaguesList]
    );

    const handleSelectSavedLeague = (league: SavedLeagueEntry) => {
        setLeagueMenuOpen(false);
        setReport(null);
        setErrorMsg(null);
        persistLeaguesList(savedLeagues, league.id);
    };

    const handleDeleteSavedLeague = (leagueId: string, e: React.MouseEvent) => {
        e.preventDefault();
        e.stopPropagation();
        const remaining = savedLeagues.filter((l) => l.id !== leagueId);
        const nextActive =
            activeDivision?.id === leagueId
                ? remaining[0]?.id || null
                : activeDivision?.id || remaining[0]?.id || null;

        if (activeDivision?.id === leagueId) {
            setReport(null);
        }
        if (remaining.length === 0) {
            setLeagueMenuOpen(false);
            setUrlInput("");
            try {
                localStorage.setItem(autoSeedOffKey, "1");
            } catch {}
        }
        savedLeaguesRef.current = remaining;
        persistLeaguesList(remaining, nextActive);
    };

    const handleUploadClubBadge = useCallback(
        (teamName: string, dataUrl: string) => {
            const key = normalizeClubBadgeKey(teamName);
            if (!key) return;
            setBadgeMap((prev) => {
                const next = { ...prev, [key]: dataUrl };
                if (typeof window !== "undefined") {
                    try {
                        localStorage.setItem(badgesStorageKey, JSON.stringify(next));
                    } catch {}
                }
                if (user && clubId) {
                    updateSettings({
                        clubBadges: {
                            ...(settings.clubBadges || {}),
                            [key]: dataUrl,
                        },
                    }).catch(() => {});
                }
                return next;
            });
        },
        [badgesStorageKey, clubId, settings.clubBadges, updateSettings, user]
    );

    // 1. Hydrate saved leagues list & custom badges from ClubSettings + localStorage
    useEffect(() => {
        if (typeof window === "undefined") return;

        // Badges
        let initialBadges: Record<string, string> = {};
        try {
            const rawLocalBadges = localStorage.getItem(badgesStorageKey);
            if (rawLocalBadges) {
                const parsed = JSON.parse(rawLocalBadges);
                if (parsed && typeof parsed === "object") {
                    initialBadges = { ...parsed };
                }
            }
        } catch {}
        if (settings.clubBadges && typeof settings.clubBadges === "object") {
            initialBadges = { ...initialBadges, ...settings.clubBadges };
        }
        if (settings.name && settings.logo) {
            const ownKey = normalizeClubBadgeKey(settings.name);
            if (ownKey && !initialBadges[ownKey]) {
                initialBadges[ownKey] = settings.logo;
            }
        }
        setBadgeMap((prev) => ({ ...prev, ...initialBadges }));

        // Saved Leagues List (settings.savedScoutLeagues -> localStorage v2 -> migrate legacy v1)
        let loadedList: SavedLeagueEntry[] = [];
        if (
            Array.isArray(settings.savedScoutLeagues) &&
            settings.savedScoutLeagues.length > 0
        ) {
            loadedList = settings.savedScoutLeagues
                .filter((l) => l && Array.isArray(l.teams) && l.teams.length > 0)
                .map((l) => ({
                    id: l.id || makeLeagueId(l.sourceUrl, l.leagueName),
                    leagueName: l.leagueName,
                    sourceUrl: l.sourceUrl,
                    updatedAt: l.updatedAt || new Date().toISOString(),
                    teams: normalizeSavedTeamList(l.teams),
                }));
        }

        if (loadedList.length === 0) {
            try {
                const rawV2 = localStorage.getItem(leaguesStorageKey);
                if (rawV2) {
                    const parsed = JSON.parse(rawV2);
                    if (Array.isArray(parsed) && parsed.length > 0) {
                        loadedList = parsed
                            .filter((l: any) => l && Array.isArray(l.teams) && l.teams.length > 0)
                            .map((l: any) => ({
                                id: l.id || makeLeagueId(l.sourceUrl, l.leagueName),
                                leagueName: l.leagueName,
                                sourceUrl: l.sourceUrl,
                                updatedAt: l.updatedAt || new Date().toISOString(),
                                teams: normalizeSavedTeamList(l.teams),
                            }));
                    }
                }
            } catch {}
        }

        // Migrate single savedScoutDivision if v2 list was empty
        if (loadedList.length === 0) {
            const legacySource =
                settings.savedScoutDivision &&
                Array.isArray(settings.savedScoutDivision.teams) &&
                settings.savedScoutDivision.teams.length > 0
                    ? settings.savedScoutDivision
                    : (() => {
                          try {
                              const rawLegacy = localStorage.getItem(legacyDivisionStorageKey);
                              if (!rawLegacy) return null;
                              const p = JSON.parse(rawLegacy);
                              return p && Array.isArray(p.teams) && p.teams.length > 0 ? p : null;
                          } catch {
                              return null;
                          }
                      })();

            if (legacySource) {
                loadedList = [
                    {
                        id: makeLeagueId(legacySource.sourceUrl, legacySource.leagueName),
                        leagueName: legacySource.leagueName,
                        sourceUrl: legacySource.sourceUrl,
                        updatedAt: legacySource.updatedAt || new Date().toISOString(),
                        teams: normalizeSavedTeamList(legacySource.teams),
                    },
                ];
            }
        }

        const mixedLeagues = loadedList.filter((l) => isMixedDivisionList(l.teams));
        if (mixedLeagues.length > 0) {
            loadedList = loadedList.filter((l) => !isMixedDivisionList(l.teams));
            setCleanupNote(
                `We removed a saved league that had several divisions mixed together (${mixedLeagues
                    .map((l) => l.leagueName)
                    .join(", ")}). Paste the league link again and pick your division.`
            );
        }
        loadedList = dedupeLeagues(loadedList);

        if (loadedList.length > 0) {
            let storedActiveId = settings.activeScoutLeagueId || null;
            if (!storedActiveId) {
                try {
                    storedActiveId = localStorage.getItem(activeLeagueStorageKey);
                } catch {}
            }
            const validActive =
                loadedList.find((l) => l.id === storedActiveId)?.id || loadedList[0].id;

            let wasAddOpen = userOpenedUrlBarRef.current;
            if (!wasAddOpen) {
                try {
                    if (sessionStorage.getItem(addOpenSessionKey) === "1") {
                        wasAddOpen = true;
                        userOpenedUrlBarRef.current = true;
                        const draft = sessionStorage.getItem(urlDraftSessionKey);
                        if (draft) {
                            setUrlInput((prev) => prev || draft);
                        }
                    }
                } catch {}
            }

            setSavedLeagues((prev) => (prev.length > 0 ? prev : loadedList));
            setActiveLeagueId((prev) => prev || validActive);
            setShowUrlBar(wasAddOpen);
        }
    }, [
        activeLeagueStorageKey,
        addOpenSessionKey,
        badgesStorageKey,
        leaguesStorageKey,
        legacyDivisionStorageKey,
        settings.activeScoutLeagueId,
        settings.clubBadges,
        settings.logo,
        settings.name,
        settings.savedScoutDivision,
        settings.savedScoutLeagues,
        urlDraftSessionKey,
    ]);

    // Clean up leagues that were already saved more than once
    useEffect(() => {
        if (savedLeagues.length < 2) return;
        const cleaned = dedupeLeagues(savedLeagues);
        if (cleaned.length === savedLeagues.length) return;
        const currentActive = savedLeagues.find((l) => l.id === activeLeagueId) || null;
        const nextActive =
            (currentActive && cleaned.find((l) => isSameLeague(l, currentActive))?.id) || cleaned[0]?.id || null;
        savedLeaguesRef.current = cleaned;
        persistLeaguesList(cleaned, nextActive, { keepUrlBarState: true });
    }, [activeLeagueId, persistLeaguesList, savedLeagues]);

    // 2. Background crest fetch intentionally disabled (badges omitted for clean IP & club privacy)

    const runScout = useCallback(
        async (targetUrl: string, targetTeamName = "") => {
            const rawTrimmed = extractCleanUrlFromText(targetUrl);
            if (!rawTrimmed) {
                setErrorMsg("Paste your league or division link first.");
                return;
            }
            if (!/^https?:\/\//i.test(rawTrimmed) && /\s/.test(rawTrimmed)) {
                setErrorMsg(
                    "That looked like a page title rather than a web address — copy the full https:// link from your browser address bar and paste it again."
                );
                return;
            }
            const cleanUrl = /^https?:\/\//i.test(rawTrimmed)
                ? rawTrimmed
                : `https://${rawTrimmed}`;

            setErrorMsg(null);
            setSavedToReportsSuccess(false);
            setIsLoading(true);
            setActiveLoadingTeam(targetTeamName || null);
            setLoadingStepText(
                targetTeamName
                    ? `Pulling live updated stats for ${targetTeamName}...`
                    : "Loading division clubs & league standings..."
            );

            const t1 = setTimeout(
                () =>
                    setLoadingStepText(
                        targetTeamName
                            ? `Scanning ${targetTeamName} home/away splits, streaks & goalscorers...`
                            : "Reading full division table & PPG rankings..."
                    ),
                900
            );
            const t2 = setTimeout(
                () => setLoadingStepText("Building opposition scouting card..."),
                1850
            );

            try {
                let res: Response | null = null;
                let data: any = null;
                for (let attempt = 0; attempt < 2; attempt++) {
                    try {
                        res = await fetch("/api/public/scout-opposition", {
                            method: "POST",
                            cache: "no-store",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({
                                url: cleanUrl,
                                targetTeamName: targetTeamName.trim() || undefined,
                                clubNameHint:
                                    user && settings.name && settings.name !== "My Club"
                                        ? settings.name
                                        : undefined,
                            }),
                        });
                        data = await res.json();
                        if (res.ok && data?.success) break;
                        if (res.status < 500 && res.status !== 429) break;
                    } catch {
                        if (attempt === 1) throw new Error("Network error");
                    }
                    if (attempt === 0) {
                        setLoadingStepText("Retrying live league connection...");
                        await new Promise((r) => setTimeout(r, 500));
                    }
                }

                if (!res || !res.ok || !data?.success) {
                    setErrorMsg(
                        data?.error ||
                            "Could not read that league link. Check the URL and try again."
                    );
                    return;
                }

                if (data.mode === "pick_division" && Array.isArray(data.divisions)) {
                    setReport(null);
                    setDivisionChoices({
                        leagueName: data.leagueName || "League",
                        divisions: data.divisions,
                    });
                    return;
                }

                if (data.mode === "pick_team" && Array.isArray(data.teams)) {
                    setDivisionChoices(null);
                    setReport(null);
                    setUrlInput("");
                    upsertSavedLeague({
                        leagueName: data.leagueName || "League Division",
                        sourceUrl: data.sourceUrl || cleanUrl,
                        updatedAt: new Date().toISOString(),
                        teams: data.teams,
                    });

                    const inlineBadges: Record<string, string> = {};
                    for (const t of data.teams as ScoutDivisionTeamItem[]) {
                        if (t.badgeUrl) {
                            inlineBadges[normalizeClubBadgeKey(t.teamName)] = t.badgeUrl;
                        }
                    }
                    if (Object.keys(inlineBadges).length > 0) {
                        setBadgeMap((prev) => ({ ...inlineBadges, ...prev }));
                    }
                    return;
                }

                if (data.report) {
                    const freshReport: ScoutOppositionReportData = data.report;
                    setReport(freshReport);

                    if (freshReport.badgeUrl) {
                        const rKey = normalizeClubBadgeKey(freshReport.teamName);
                        setBadgeMap((prev) =>
                            prev[rKey] ? prev : { ...prev, [rKey]: freshReport.badgeUrl! }
                        );
                    }

                    if (
                        data.division &&
                        Array.isArray(data.division.teams) &&
                        data.division.teams.length > 1
                    ) {
                        upsertSavedLeague({
                            leagueName: data.division.leagueName || freshReport.leagueName,
                            sourceUrl: data.division.sourceUrl || cleanUrl,
                            updatedAt: new Date().toISOString(),
                            teams: data.division.teams,
                        });
                    } else if (activeDivision && (freshReport.played > 0 || freshReport.points > 0)) {
                        const updatedTeams = activeDivision.teams.map((item) =>
                            isSameClubName(item.teamName, freshReport.teamName) &&
                            (freshReport.played > 0 || item.played === 0)
                                ? {
                                      ...item,
                                      position: freshReport.position ?? item.position,
                                      played: freshReport.played,
                                      won: freshReport.won,
                                      drawn: freshReport.drawn,
                                      lost: freshReport.lost,
                                      goalsFor: freshReport.goalsFor,
                                      goalsAgainst: freshReport.goalsAgainst,
                                      goalDifference: freshReport.goalDifference,
                                      points: freshReport.points,
                                      ppg: freshReport.ppg,
                                      ppgRank: freshReport.ppgRank ?? item.ppgRank,
                                  }
                                : item
                        );
                        upsertSavedLeague({
                            leagueName: chooseBetterLeagueTitle(
                                activeDivision.leagueName,
                                freshReport.leagueName
                            ),
                            sourceUrl: activeDivision.sourceUrl,
                            updatedAt: new Date().toISOString(),
                            teams: updatedTeams,
                        });
                    }

                    setTimeout(() => {
                        cardAnchorRef.current?.scrollIntoView({
                            behavior: "smooth",
                            block: "start",
                        });
                    }, 80);
                }
            } catch {
                setErrorMsg("Network error while contacting ClubFlow Opposition Scout.");
            } finally {
                clearTimeout(t1);
                clearTimeout(t2);
                setIsLoading(false);
                setActiveLoadingTeam(null);
            }
        },
        [activeDivision, settings.name, upsertSavedLeague, user]
    );

    const healedLeagueIdsRef = useRef<Set<string>>(new Set());

    // 3. Auto-populate division on first visit if logged-in club already connected settings.leagueUrl during onboarding
    useEffect(() => {
        if (!clubLoaded || autoSyncedRef.current) return;
        if (savedLeagues.length > 0) return;
        try {
            if (localStorage.getItem(autoSeedOffKey) === "1") return;
        } catch {}
        if (user && settings.leagueUrl) {
            autoSyncedRef.current = true;
            setUrlInput(settings.leagueUrl);
            runScout(settings.leagueUrl);
        }
    }, [autoSeedOffKey, clubLoaded, runScout, savedLeagues.length, settings.leagueUrl, user]);

    // 4. Silently self-heal any saved division where an earlier failed scout wiped a club to 0P mid-season or saved an SEO page title
    useEffect(() => {
        if (!activeDivision || !activeDivision.sourceUrl || isLoading) return;
        if (healedLeagueIdsRef.current.has(activeDivision.id)) return;

        const establishedTeams = activeDivision.teams.filter((t) => t.played >= 5).length;
        const hasZeroedMidSeasonClub =
            establishedTeams >= 4 && activeDivision.teams.some((t) => t.played === 0);
        const hasSeoNoiseTitle = /\b(?:news,?\s*fixtures|scores\s*(?:&|and)\s*results)\b/i.test(
            activeDivision.leagueName
        );

        if (!hasZeroedMidSeasonClub && !hasSeoNoiseTitle) return;
        healedLeagueIdsRef.current.add(activeDivision.id);

        let cancelled = false;
        (async () => {
            try {
                const res = await fetch("/api/public/scout-opposition", {
                    method: "POST",
                    cache: "no-store",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ url: activeDivision.sourceUrl }),
                });
                const data = await res.json();
                if (cancelled || !res.ok || !data?.success) return;
                if (data.mode === "pick_team" && Array.isArray(data.teams) && data.teams.length > 1) {
                    upsertSavedLeague(
                        {
                            leagueName: data.leagueName || activeDivision.leagueName,
                            sourceUrl: data.sourceUrl || activeDivision.sourceUrl,
                            updatedAt: new Date().toISOString(),
                            teams: data.teams,
                        },
                        { keepUrlBarState: true }
                    );
                }
            } catch {}
        })();

        return () => {
            cancelled = true;
        };
    }, [activeDivision, isLoading, upsertSavedLeague]);

    // Compute PPG ranks client-side too if an older cached division lacked ppgRank
    const displayTeams = useMemo(() => {
        if (!activeDivision) return [];
        const base = activeDivision.teams.map((t) => {
            const ppg =
                typeof t.ppg === "number"
                    ? t.ppg
                    : t.played > 0
                      ? Math.round((t.points / t.played) * 100) / 100
                      : 0;
            return { ...t, ppg };
        });

        const activeByPpg = [...base]
            .filter((t) => t.played > 0)
            .sort((a, b) => {
                if (Math.abs(b.ppg - a.ppg) > 1e-6) return b.ppg - a.ppg;
                const aGdPg = a.goalDifference / Math.max(1, a.played);
                const bGdPg = b.goalDifference / Math.max(1, b.played);
                if (Math.abs(bGdPg - aGdPg) > 1e-6) return bGdPg - aGdPg;
                return b.points - a.points || b.goalDifference - a.goalDifference;
            });

        const ppgRankByTeam = new Map<string, number>();
        activeByPpg.forEach((t, i) => {
            ppgRankByTeam.set(normalizeClubBadgeKey(t.teamName), i + 1);
        });

        const enriched = base.map((t) => ({
            ...t,
            ppgRank:
                t.played > 0
                    ? t.ppgRank ?? ppgRankByTeam.get(normalizeClubBadgeKey(t.teamName)) ?? null
                    : null,
        }));

        if (sortBy === "ppg") {
            return [...enriched].sort((a, b) => {
                const ra = a.ppgRank ?? 999;
                const rb = b.ppgRank ?? 999;
                return ra - rb || a.position - b.position;
            });
        }
        return [...enriched].sort((a, b) => a.position - b.position);
    }, [activeDivision, sortBy]);

    const handleSaveToOppositionReports = async (scouted: ScoutOppositionReportData) => {
        if (!user) return;
        setIsSavingToReports(true);
        try {
            const { data: existingRows } = await supabase
                .from("opposition_teams")
                .select("*")
                .order("updated_at", { ascending: false });

            const existing = (existingRows || []).find((r: any) =>
                isSameClubName(r.name || "", scouted.teamName)
            );
            const prevNotes =
                existing && existing.notes && typeof existing.notes === "object"
                    ? existing.notes
                    : {};

            const newDangerList = scouted.dangerPlayers.map((dp, idx) => ({
                id: `ai-dm-${Date.now()}-${idx}`,
                number: "",
                name: dp.name,
                position: "",
                foot: "Right",
                strengths:
                    dp.goals > 0
                        ? `${dp.goals} ${dp.goals === 1 ? "goal" : "goals"}${dp.appearances ? ` in ${dp.appearances} apps` : ""} (${dp.goalsPerGame.toFixed(2)}/game)`
                        : `${dp.appearances} apps`,
                weaknesses:
                    dp.yellowCards > 0 || dp.redCards > 0
                        ? `${dp.yellowCards} yellow${dp.yellowCards === 1 ? "" : "s"}${dp.redCards > 0 ? `, ${dp.redCards} red` : ""}`
                        : "",
                notes: dp.tacticalNote,
            }));

            const extraStrengths: string[] = [];
            if (scouted.ppgRank && scouted.ppgRank <= 5) {
                extraStrengths.push(
                    `• #${scouted.ppgRank} in division on Points Per Game (${scouted.ppg.toFixed(2)} PPG).`
                );
            }
            if (scouted.attackRank && scouted.attackRank <= 5) {
                extraStrengths.push(
                    `• #${scouted.attackRank} attack in division (${scouted.goalsFor} goals scored).`
                );
            }
            if (scouted.defenceRank && scouted.defenceRank <= 5) {
                extraStrengths.push(
                    `• #${scouted.defenceRank} defence in division (${scouted.goalsAgainst} goals conceded).`
                );
            }
            if (
                scouted.played >= 3 &&
                scouted.squadIntel &&
                scouted.squadIntel.everPresents.length > 0
            ) {
                extraStrengths.push(
                    `• Ever-present spine: ${scouted.squadIntel.everPresents
                        .map((ep) => `${ep.name} (${ep.appearances} apps)`)
                        .join(", ")}.`
                );
            }

            const mergedStrengths = [
                ...scouted.strengths.map((s) => `• ${s}`),
                ...extraStrengths,
                ...(prevNotes.strengths ? [String(prevNotes.strengths)] : []),
            ]
                .filter(Boolean)
                .join("\n");

            const mergedWeaknesses = [
                ...scouted.weaknesses.map((w) => `• ${w}`),
                ...(prevNotes.weaknesses ? [String(prevNotes.weaknesses)] : []),
            ]
                .filter(Boolean)
                .join("\n");

            const prevDangerList = Array.isArray(prevNotes.dangerMenList)
                ? prevNotes.dangerMenList
                : [];
            const combinedDangerList = [
                ...newDangerList,
                ...prevDangerList.filter(
                    (old: any) =>
                        !newDangerList.some(
                            (n) => n.name.toLowerCase() === String(old?.name || "").toLowerCase()
                        )
                ),
            ];

            const payload = {
                name: existing ? existing.name : scouted.teamName,
                formation: existing?.formation || "4-2-3-1",
                lineup: existing?.lineup || [],
                notes: {
                    ...prevNotes,
                    competition: prevNotes.competition || scouted.leagueName,
                    strengths: mergedStrengths,
                    weaknesses: mergedWeaknesses,
                    dangerMenList: combinedDangerList,
                },
                updated_at: new Date().toISOString(),
            };

            if (existing?.id) {
                const { error } = await supabase
                    .from("opposition_teams")
                    .update(payload)
                    .eq("id", existing.id);
                if (error) throw error;
            } else {
                const { error } = await supabase.from("opposition_teams").insert([payload]);
                if (error) throw error;
            }

            setSavedToReportsSuccess(true);
        } catch (err: any) {
            alert("Could not save to Opposition Reports: " + (err?.message || "Unknown error"));
        } finally {
            setIsSavingToReports(false);
        }
    };

    const handleLoadInstantDemo = () => {
        setErrorMsg(null);
        setSavedToReportsSuccess(false);
        setReport({
            teamName: "Burnham FC",
            leagueName: "Combined Counties Football League — Premier Division North",
            sourceUrl: "https://fulltime.thefa.com",
            position: 4,
            totalTeams: 20,
            ppgRank: 4,
            attackRank: 3,
            defenceRank: 5,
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
            last5: ["W", "W", "W", "D", "W"],
            streakLabel: "7 Games Unbeaten",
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
            vsTopHalf: {
                played: 9,
                won: 3,
                drawn: 2,
                lost: 4,
                goalsFor: 15,
                goalsAgainst: 16,
                ppg: 1.22,
                goalsPerGame: 1.67,
                concededPerGame: 1.78,
                cleanSheets: 1,
            },
            vsBottomHalf: {
                played: 11,
                won: 8,
                drawn: 2,
                lost: 1,
                goalsFor: 31,
                goalsAgainst: 9,
                ppg: 2.36,
                goalsPerGame: 2.82,
                concededPerGame: 0.82,
                cleanSheets: 4,
            },
            restAlert: {
                daysSinceLastMatch: 3,
                wasMidweek: true,
                lastOpponent: "Reading City",
                lastDate: "2026-12-06",
                isShortTurnaround: true,
                label: "Midweek game 3 days ago vs Reading City",
            },
            squadIntel: {
                totalPlayersUsed: 26,
                rotationLabel: "Standard squad size",
                everPresents: [
                    { name: "Callum Reid", appearances: 19 },
                    { name: "Sam Clarke", appearances: 19 },
                    { name: "Leo Mitchell", appearances: 18 },
                ],
                totalYellows: 38,
                totalReds: 2,
                cardsPerGame: 2.0,
            },
            topScorerAvailability: {
                playerName: "Leo Mitchell",
                goals: 14,
                status: "present",
                checkedMatches: 2,
                latestOpponent: "Reading City",
                label: "Leo Mitchell in latest squad vs Reading City",
            },
            recentMatches: [
                {
                    date: "2026-12-05",
                    opponent: "Reading City",
                    isHome: false,
                    goalsFor: 2,
                    goalsAgainst: 1,
                    outcome: "W",
                    scoreLabel: "2-1",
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
                    roleTag: "Top Scorer",
                    tacticalNote: "0.78 goals/game • 30% of team goals • 2Y",
                },
                {
                    name: "Callum Reid",
                    appearances: 19,
                    goals: 8,
                    yellowCards: 4,
                    redCards: 0,
                    goalsPerGame: 0.42,
                    roleTag: "Goalscorer",
                    tacticalNote: "0.42 goals/game • 17% of team goals • 4Y",
                },
                {
                    name: "Marcus Barnes",
                    appearances: 17,
                    goals: 6,
                    yellowCards: 1,
                    redCards: 0,
                    goalsPerGame: 0.35,
                    roleTag: "Goalscorer",
                    tacticalNote: "0.35 goals/game • 13% of team goals • 1Y",
                },
            ],
            disciplineTarget: {
                name: "Dan O'Connor",
                appearances: 17,
                goals: 2,
                yellowCards: 6,
                redCards: 1,
                goalsPerGame: 0.12,
                roleTag: "Most Booked",
                tacticalNote: "17 apps • 6 yellows, 1 red",
            },
            threatTier: "TOP HALF",
            threatScore: 81,
            headlineVerdict:
                "Stronger at home (2.30 PPG) than away (1.40 PPG), conceding 1.60 goals per away game.",
            strengths: [
                "Average 2.30 goals scored per game (46 goals in 20 league matches).",
                "Top two scorers (Leo Mitchell 14G, Callum Reid 8G) account for 22 goals (48% of all-comps total).",
                "Home record: 7W-2D-1L (2.30 PPG, 2.70 goals/game).",
            ],
            weaknesses: [
                "Drop from 2.30 PPG at home to 1.40 PPG away (4W-2D-4L on the road).",
                "Concede 1.60 goals per away game (16 conceded in 10 away trips).",
                "Only 1.22 PPG against top-half sides (3W-2D-4L).",
            ],
        });
    };

    return (
        <div className="space-y-5 pb-12">
            {/* Native ClubFlow Page Header & League Input */}
            <div className="rounded-2xl bg-surface-1 border border-border p-5 sm:p-6 shadow-xs space-y-4">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div className="space-y-1">
                        <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-brand/10 border border-brand/25 text-brand text-[11px] font-extrabold uppercase tracking-wider">
                            <Sparkles className="h-3 w-3" />
                            Opposition Scout
                        </div>
                        <h1 className="text-xl sm:text-2xl font-black tracking-tight text-foreground leading-tight">
                            Paste Link to Your League.{" "}
                            <span className="text-brand">Get Opposition Scouting Cards.</span>
                        </h1>
                        <p className="text-xs sm:text-sm text-muted-foreground font-medium max-w-2xl">
                            Enter your FA Full-Time or Football Mitoo league link once — ClubFlow
                            saves your searched leagues so you can switch divisions in one click and
                            pull live updated stats whenever you tap an opponent.
                        </p>
                    </div>

                    {activeDivision && !showUrlBar && (
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <button
                                type="button"
                                disabled={isLoading}
                                onClick={() => runScout(activeDivision.sourceUrl)}
                                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-surface-2 hover:bg-accent border border-border text-xs font-extrabold text-foreground transition-all disabled:opacity-60"
                            >
                                <RefreshCw
                                    className={`h-3.5 w-3.5 text-brand ${isLoading && !activeLoadingTeam ? "animate-spin" : ""}`}
                                />
                                Refresh Division
                            </button>
                            <button
                                type="button"
                                onClick={openAddLeagueBar}
                                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-brand hover:bg-brand-hover text-brand-foreground text-xs font-extrabold transition-all shadow-xs"
                            >
                                <Plus className="h-3.5 w-3.5" />
                                Add Another League
                            </button>
                        </div>
                    )}
                </div>

                {/* Single Clean League URL Input Bar */}
                {(showUrlBar || !activeDivision) && (
                    <div className="pt-1 space-y-2.5">
                        <form
                            onSubmit={(e) => {
                                e.preventDefault();
                                runScout(urlInput);
                            }}
                            className="flex flex-col sm:flex-row gap-2.5"
                        >
                            <div className="relative flex-1">
                                <Search className="h-4 w-4 text-muted-foreground absolute left-3.5 top-1/2 -translate-y-1/2" />
                                <input
                                    ref={urlInputRef}
                                    type="text"
                                    inputMode="url"
                                    value={urlInput}
                                    onPaste={(e) => {
                                        const extracted = extractUrlFromClipboardEvent(e);
                                        if (extracted) {
                                            e.preventDefault();
                                            setUrlInput(extracted);
                                            if (typeof window !== "undefined" && userOpenedUrlBarRef.current) {
                                                try {
                                                    sessionStorage.setItem(urlDraftSessionKey, extracted);
                                                } catch {}
                                            }
                                        }
                                    }}
                                    onChange={(e) => {
                                        const val = e.target.value;
                                        setUrlInput(val);
                                        if (typeof window !== "undefined" && userOpenedUrlBarRef.current) {
                                            try {
                                                sessionStorage.setItem(urlDraftSessionKey, val);
                                            } catch {}
                                        }
                                    }}
                                    placeholder="Paste FA Full-Time, Football Mitoo, or Isthmian / Pitching In league link..."
                                    className="w-full h-11 pl-10 pr-4 rounded-xl bg-background border border-border text-sm font-semibold text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-brand/40 focus:border-brand"
                                />
                            </div>
                            <button
                                type="submit"
                                disabled={isLoading}
                                className="h-11 px-5 rounded-xl bg-brand hover:bg-brand-hover text-brand-foreground font-extrabold text-sm flex items-center justify-center gap-2 shrink-0 shadow-xs transition-all disabled:opacity-60"
                            >
                                {isLoading && !activeLoadingTeam ? (
                                    <>
                                        <Loader2 className="h-4 w-4 animate-spin" />
                                        Loading League...
                                    </>
                                ) : (
                                    <>
                                        <Zap className="h-4 w-4" />
                                        Save &amp; Load League
                                    </>
                                )}
                            </button>
                        </form>

                        <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs">
                            <span className="text-muted-foreground font-medium">
                                Supports FA Full-Time, Football Mitoo &amp; Pitching In (Isthmian / NPL / Southern) — saved automatically to your Saved Leagues dropdown.
                            </span>
                            <div className="flex items-center gap-3">
                                {activeDivision && (
                                    <button
                                        type="button"
                                        onClick={closeAddLeagueBar}
                                        className="text-muted-foreground hover:text-foreground font-bold"
                                    >
                                        Hide URL Bar
                                    </button>
                                )}
                                <button
                                    type="button"
                                    onClick={handleLoadInstantDemo}
                                    className="text-brand hover:underline font-extrabold underline-offset-2"
                                >
                                    ⚡ Preview Demo Card
                                </button>
                            </div>
                        </div>

                        {errorMsg && (
                            <div className="rounded-xl bg-rose-500/10 border border-rose-500/35 px-3.5 py-2.5 text-xs font-bold text-rose-700 dark:text-rose-300">
                                {errorMsg}
                            </div>
                        )}
                    </div>
                )}

                {!showUrlBar && errorMsg && (
                    <div className="rounded-xl bg-rose-500/10 border border-rose-500/35 px-3.5 py-2.5 text-xs font-bold text-rose-700 dark:text-rose-300">
                        {errorMsg}
                    </div>
                )}
            </div>

            {cleanupNote && (
                <div className="rounded-xl bg-amber-500/10 border border-amber-500/35 px-3.5 py-2.5 text-xs font-semibold text-amber-800 dark:text-amber-300 flex items-start justify-between gap-3">
                    <span>{cleanupNote}</span>
                    <button
                        type="button"
                        onClick={() => setCleanupNote(null)}
                        className="font-bold shrink-0"
                    >
                        Got it ✕
                    </button>
                </div>
            )}

            {divisionChoices && (
                <div className="rounded-2xl bg-surface-1 border border-brand/40 p-5 sm:p-6 space-y-3 shadow-xs">
                    <div className="space-y-1">
                        <p className="text-[11px] font-black uppercase tracking-widest text-brand">
                            {divisionChoices.leagueName}
                        </p>
                        <h3 className="text-base sm:text-lg font-black text-foreground">
                            This league has {divisionChoices.divisions.length} divisions — which one is yours?
                        </h3>
                        <p className="text-xs text-muted-foreground">
                            We&apos;ll only save and show the clubs from the division you pick.
                        </p>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                        {divisionChoices.divisions.map((d) => (
                            <button
                                key={d.slug}
                                type="button"
                                onClick={() => {
                                    upsertSavedLeague({
                                        leagueName: d.leagueName,
                                        sourceUrl: d.sourceUrl,
                                        updatedAt: new Date().toISOString(),
                                        teams: d.teams,
                                    });
                                    setDivisionChoices(null);
                                    setUrlInput("");
                                    setReport(null);
                                }}
                                className="text-left p-3.5 rounded-xl border border-border bg-surface-2/60 hover:border-brand/50 hover:bg-surface-2 transition-colors"
                            >
                                <div className="text-sm font-extrabold text-foreground">{d.label}</div>
                                <div className="text-[11px] text-muted-foreground mt-0.5">
                                    {d.teamCount} clubs
                                </div>
                            </button>
                        ))}
                    </div>
                    <button
                        type="button"
                        onClick={() => setDivisionChoices(null)}
                        className="text-xs font-semibold text-muted-foreground hover:text-foreground underline"
                    >
                        Cancel
                    </button>
                </div>
            )}

            {/* Remembered Season Division Roster + Saved Leagues Clickable Dropdown */}
            {activeDivision && displayTeams.length > 0 && (
                <div className="rounded-2xl bg-surface-1 border border-border p-5 sm:p-6 space-y-4 shadow-xs">
                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                        <div className="space-y-1.5 min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-brand/10 border border-brand/25 text-[10px] font-black uppercase tracking-widest text-brand">
                                    <Check className="h-3 w-3" />
                                    Saved Leagues ({savedLeagues.length}) • {displayTeams.length} Clubs
                                </span>
                                <span className="text-[11px] font-medium text-muted-foreground">
                                    Click the league selector below to switch or remove saved searches
                                </span>
                            </div>

                            {/* Clickable Saved Leagues Dropdown Switcher */}
                            <div ref={dropdownRef} className="relative inline-block max-w-full">
                                <button
                                    type="button"
                                    onClick={() => setLeagueMenuOpen((o) => !o)}
                                    className="inline-flex items-center gap-2.5 px-3.5 py-2 rounded-xl bg-surface-2/80 hover:bg-accent border border-border hover:border-brand/50 text-left transition-all max-w-full group"
                                >
                                    <Trophy className="h-4 w-4 text-brand shrink-0" />
                                    <span className="text-base sm:text-lg font-black text-foreground tracking-tight truncate">
                                        {activeDivision.leagueName}
                                    </span>
                                    <ChevronDown
                                        className={`h-4 w-4 text-muted-foreground group-hover:text-foreground shrink-0 transition-transform ${
                                            leagueMenuOpen ? "rotate-180" : ""
                                        }`}
                                    />
                                </button>

                                {leagueMenuOpen && (
                                    <div className="absolute left-0 mt-2 w-[min(92vw,460px)] rounded-2xl bg-popover border border-border shadow-xl z-30 overflow-hidden">
                                        <div className="px-3.5 py-2.5 border-b border-border bg-surface-2/50 flex items-center justify-between">
                                            <span className="text-[11px] font-black uppercase tracking-wider text-muted-foreground">
                                                Your Saved Leagues ({savedLeagues.length})
                                            </span>
                                            <span className="text-[11px] text-muted-foreground font-medium">
                                                Tap a league to switch • Remove to delete it
                                            </span>
                                        </div>

                                        <div className="max-h-72 overflow-y-auto divide-y divide-border">
                                            {savedLeagues.map((lg) => {
                                                const isCurrent = lg.id === activeDivision.id;
                                                return (
                                                    <div
                                                        key={lg.id}
                                                        className={`flex items-center justify-between gap-2 px-3.5 py-2.5 transition-colors ${
                                                            isCurrent
                                                                ? "bg-brand/8"
                                                                : "hover:bg-accent/60"
                                                        }`}
                                                    >
                                                        <button
                                                            type="button"
                                                            onClick={() => handleSelectSavedLeague(lg)}
                                                            className="flex-1 min-w-0 text-left flex items-center gap-2.5"
                                                        >
                                                            <div
                                                                className={`w-2 h-2 rounded-full shrink-0 ${
                                                                    isCurrent
                                                                        ? "bg-brand"
                                                                        : "bg-muted-foreground/40"
                                                                }`}
                                                            />
                                                            <div className="min-w-0">
                                                                <div className="text-xs sm:text-sm font-extrabold text-foreground truncate">
                                                                    {lg.leagueName}
                                                                </div>
                                                                <div className="text-[11px] font-medium text-muted-foreground">
                                                                    {lg.teams.length} clubs saved
                                                                    {isCurrent ? " • Active default" : ""}
                                                                </div>
                                                            </div>
                                                        </button>

                                                        <button
                                                            type="button"
                                                            onClick={(e) =>
                                                                handleDeleteSavedLeague(lg.id, e)
                                                            }
                                                            title={`Remove ${lg.leagueName} from saved searches`}
                                                            className="inline-flex items-center gap-1 px-2 py-1.5 rounded-xl text-[11px] font-bold text-muted-foreground hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-500/10 transition-colors shrink-0"
                                                        >
                                                            <Trash2 className="h-3.5 w-3.5" />
                                                            <span className="hidden sm:inline">Remove</span>
                                                        </button>
                                                    </div>
                                                );
                                            })}
                                        </div>

                                        <div className="p-2.5 bg-surface-2/60 border-t border-border">
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setLeagueMenuOpen(false);
                                                    setUrlInput("");
                                                    setShowUrlBar(true);
                                                }}
                                                className="w-full py-2 px-3 rounded-xl bg-brand hover:bg-brand-hover text-brand-foreground text-xs font-extrabold flex items-center justify-center gap-1.5 transition-all"
                                            >
                                                <Plus className="h-3.5 w-3.5" />
                                                Search &amp; Save Another League
                                            </button>
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>

                        {/* Table Position vs PPG Ranking Sort Toggle */}
                        <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-surface-2 border border-border self-start lg:self-auto shrink-0">
                            <button
                                type="button"
                                onClick={() => setSortBy("table")}
                                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-extrabold transition-all ${
                                    sortBy === "table"
                                        ? "bg-brand text-brand-foreground shadow-xs"
                                        : "text-muted-foreground hover:text-foreground"
                                }`}
                            >
                                <Trophy className="h-3.5 w-3.5" />
                                League Table
                            </button>
                            <button
                                type="button"
                                onClick={() => setSortBy("ppg")}
                                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-extrabold transition-all ${
                                    sortBy === "ppg"
                                        ? "bg-brand text-brand-foreground shadow-xs"
                                        : "text-muted-foreground hover:text-foreground"
                                }`}
                            >
                                <TrendingUp className="h-3.5 w-3.5" />
                                PPG Ranking
                            </button>
                        </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                        {displayTeams.map((t) => {
                            const isSelected = Boolean(
                                report && isSameClubName(report.teamName, t.teamName)
                            );
                            const isTeamLoading = Boolean(
                                isLoading &&
                                    activeLoadingTeam &&
                                    isSameClubName(activeLoadingTeam, t.teamName)
                            );
                            const ppgOutperformsTable = Boolean(
                                t.ppgRank && t.position - t.ppgRank >= 2
                            );

                            return (
                                <button
                                    key={`${t.position}-${t.teamName}`}
                                    type="button"
                                    disabled={isLoading}
                                    onClick={() =>
                                        runScout(
                                            t.teamUrl || activeDivision.sourceUrl,
                                            t.teamName
                                        )
                                    }
                                    className={`flex items-center justify-between gap-2.5 p-3.5 rounded-xl border text-left transition-all group disabled:opacity-70 ${
                                        isSelected
                                            ? "bg-brand/8 border-brand shadow-xs"
                                            : "bg-surface-2/45 hover:bg-surface-2 border-border hover:border-brand/45"
                                    }`}
                                >
                                    <div className="min-w-0">
                                        <div className="flex items-center gap-2">
                                            <span
                                                className={`w-7 h-7 rounded-lg text-xs font-black flex items-center justify-center shrink-0 transition-colors ${
                                                    isSelected
                                                        ? "bg-brand text-brand-foreground"
                                                        : "bg-surface-1 border border-border text-foreground group-hover:bg-brand group-hover:text-brand-foreground group-hover:border-brand"
                                                }`}
                                            >
                                                {sortBy === "ppg"
                                                    ? t.ppgRank ?? t.position
                                                    : t.position}
                                            </span>
                                            <span className="text-xs sm:text-sm font-extrabold text-foreground truncate">
                                                {t.teamName}
                                            </span>
                                        </div>

                                        <div className="flex flex-wrap items-center gap-1.5 mt-1.5 pl-9 text-[11px] font-semibold text-muted-foreground">
                                            <span>
                                                {t.points} pts ({t.played}P)
                                            </span>
                                            {t.played > 0 && (
                                                <>
                                                    <span>•</span>
                                                    <span className="font-bold text-foreground">
                                                        {t.ppg.toFixed(2)} PPG
                                                    </span>
                                                </>
                                            )}
                                            {t.ppgRank && (
                                                <span
                                                    className={`px-1.5 py-0.5 rounded text-[10px] font-black ${
                                                        ppgOutperformsTable
                                                            ? "bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30"
                                                            : "bg-surface-1 border border-border text-muted-foreground"
                                                    }`}
                                                    title={
                                                        ppgOutperformsTable
                                                            ? `Games in hand: #${t.ppgRank} on PPG vs #${t.position} in table`
                                                            : `Ranked #${t.ppgRank} on Points Per Game`
                                                    }
                                                >
                                                    #{t.ppgRank} PPG
                                                </span>
                                            )}
                                        </div>
                                    </div>

                                    <div className="shrink-0">
                                        {isTeamLoading ? (
                                            <Loader2 className="h-4 w-4 text-brand animate-spin" />
                                        ) : (
                                            <span className="text-[11px] font-extrabold text-brand opacity-80 group-hover:opacity-100">
                                                Scout →
                                            </span>
                                        )}
                                    </div>
                                </button>
                            );
                        })}
                    </div>
                </div>
            )}

            {/* Native ClubFlow Loading State */}
            {isLoading && (
                <div
                    ref={cardAnchorRef}
                    className="max-w-xl mx-auto rounded-2xl bg-surface-1 border border-border p-7 text-center space-y-3 shadow-xs"
                >
                    <div className="mx-auto w-12 h-12 rounded-full bg-brand/10 border-2 border-brand flex items-center justify-center animate-pulse">
                        <Sparkles className="h-5 w-5 text-brand" />
                    </div>
                    <p className="text-base font-black text-foreground">{loadingStepText}</p>
                    <p className="text-xs text-muted-foreground">
                        Pulling live league table, PPG rank, full-season streak, home/away splits
                        &amp; player appearances…
                    </p>
                </div>
            )}

            {/* Visual Scouting Card Output */}
            {!isLoading && report && (
                <div ref={cardAnchorRef} className="scroll-mt-6">
                    <VisualScoutingCard
                        report={report}
                        clubName={settings.name}
                        onSaveToReports={handleSaveToOppositionReports}
                        isSaving={isSavingToReports}
                        savedSuccess={savedToReportsSuccess}
                    />
                </div>
            )}
        </div>
    );
}
