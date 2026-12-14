"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { useAuth } from "./auth-context";

export interface MatchdayConfirmDefaults {
    stadiumAddress?: string;
    surfaceType?: string;
    refFee?: string;
    paymentMethod?: string;
    dietaryDetails?: string;
    kitColors?: string;
    meetTimeOffset?: string;
    meetTimeExact?: string;
    refName?: string;
    pollMeetLocation?: string;
    pollAdditionalNotes?: string;
    pollIncludeOpponent?: boolean;
    pollIncludeCompetition?: boolean;
    pollIncludeVenue?: boolean;
    pollIncludeKickoff?: boolean;
    pollIncludeMeetTime?: boolean;
}

export interface ClubSettings {
    name: string;
    logo: string | null;
    primaryColor: string;
    secondaryColor: string;
    financeStartingBalance?: number;
    isOnboarded: boolean;
    onboardingStep: number;
    onboardingCompletedAt: string | null;
    onboardingRole: string | null;
    location: string | null;
    normalTrainingDay: string | null;
    normalTrainingDays?: string[];
    normalTrainingTime: string | null;
    normalMatchday: string | null;
    normalSelectionDay?: string | null;
    selectedPriorities: string[];
    firstValueActionCompletedAt: string | null;
    firstValueActionType: string | null;
    leagueUrl: string | null;
    leaguePosition: number | null;
    squads: string[];
    homeKitShirt: string;
    homeKitShorts: string;
    homeKitSocks: string;
    awayKitShirt: string;
    awayKitShorts: string;
    awayKitSocks: string;
    sponsorLogo: string | null;
    monthlySubs: number;
    finesEnabled: boolean;
    homeGround: string | null;
    foundingYear: number | null;
    twitterUrl: string | null;
    instagramUrl: string | null;
    whatsappPollMessage: string | null;
    fineCategories: { name: string, amount: number }[];
    notificationsEnabled: boolean;
    notificationEmail: string | null;
    trainingLocation: string | null;
    registrationFee?: number;
    trainingFeePerSession?: number;
    contractsEnabled: boolean;
    subsEnabled: boolean;
    measurementUnit?: "metric" | "imperial";
    defaultHomeKickOff?: string | null;
    defaultTrainingVenue?: string | null;
    preferredSurface?: string | null;
    primaryKit?: string | null;
    secondaryKit?: string | null;
    seasonStart?: string | null;
    seasonEnd?: string | null;
    defaultCompetition?: string | null;
    timezone?: string;
    lastImportHistory?: any;
    useMatchdayNumbering: boolean;
    enabledMatchFormats: ("5v5" | "7v7" | "9v9" | "11v11")[];
    equalPlayTimeEnabled: boolean;
    defaultMatchDuration: number;
    matchdayConfirmDefaults?: MatchdayConfirmDefaults;
    gkKitColor?: string;
    clubMode?: "adult" | "youth";
    autoCreateWeeklyTraining?: boolean;
    homeMeetOffsetMinutes?: number;
    awayMeetOffsetMinutes?: number;
    matchdayRulesNote?: string;
    defaultMatchSubsAmount?: number;
    pinnedNavHrefs?: string[];
    savedScoutDivision?: {
        leagueName: string;
        sourceUrl: string;
        updatedAt: string;
        teams: Array<{
            position: number;
            teamName: string;
            played: number;
            won?: number;
            drawn?: number;
            lost?: number;
            goalsFor?: number;
            goalsAgainst?: number;
            goalDifference: number;
            points: number;
            ppg?: number;
            ppgRank?: number | null;
            teamUrl: string | null;
            badgeUrl?: string | null;
        }>;
    } | null;
    savedScoutLeagues?: Array<{
        id: string;
        leagueName: string;
        sourceUrl: string;
        updatedAt: string;
        teams: Array<{
            position: number;
            teamName: string;
            played: number;
            won?: number;
            drawn?: number;
            lost?: number;
            goalsFor?: number;
            goalsAgainst?: number;
            goalDifference: number;
            points: number;
            ppg?: number;
            ppgRank?: number | null;
            teamUrl: string | null;
            badgeUrl?: string | null;
        }>;
    }>;
    activeScoutLeagueId?: string | null;
    clubBadges?: Record<string, string>;
}

interface ClubContextType {
    settings: ClubSettings;
    isLoaded: boolean;
    activeSquad: string;
    setActiveSquad: (squad: string) => void;
    updateSettings: (newSettings: Partial<ClubSettings>, pagePermissions?: string[]) => Promise<void>;
}

const defaultSettings: ClubSettings = {
    name: "My Club",
    logo: null,
    primaryColor: "#ef4444", // red-500
    secondaryColor: "#0f172a", // slate-900
    isOnboarded: false,
    onboardingStep: 1,
    onboardingCompletedAt: null,
    onboardingRole: null,
    location: null,
    normalTrainingDay: null,
    normalTrainingDays: [],
    normalTrainingTime: null,
    normalMatchday: null,
    normalSelectionDay: null,
    selectedPriorities: [],
    firstValueActionCompletedAt: null,
    firstValueActionType: null,
    leagueUrl: null,
    leaguePosition: null,
    squads: ["First Team"],
    homeKitShirt: "#ffffff",
    homeKitShorts: "#ffffff",
    homeKitSocks: "#ffffff",
    awayKitShirt: "#000000",
    awayKitShorts: "#000000",
    awayKitSocks: "#000000",
    sponsorLogo: null,
    monthlySubs: 0,
    finesEnabled: false,
    homeGround: null,
    foundingYear: null,
    twitterUrl: null,
    instagramUrl: null,
    whatsappPollMessage: null,
    fineCategories: [
        { name: "Yellow Card", amount: 10 },
        { name: "Red Card", amount: 25 },
        { name: "Late to Match", amount: 5 }
    ],
    notificationsEnabled: false,
    notificationEmail: null,
    trainingLocation: null,
    financeStartingBalance: 0,
    registrationFee: 0,
    trainingFeePerSession: 0,
    contractsEnabled: false,
    subsEnabled: true,
    measurementUnit: "metric",
    defaultHomeKickOff: "15:00",
    defaultTrainingVenue: null,
    preferredSurface: null,
    primaryKit: null,
    secondaryKit: null,
    seasonStart: null,
    seasonEnd: null,
    defaultCompetition: "League",
    timezone: "Europe/London",
    lastImportHistory: null,
    useMatchdayNumbering: false,
    enabledMatchFormats: ["11v11"],
    equalPlayTimeEnabled: false,
    defaultMatchDuration: 90,
    matchdayConfirmDefaults: {},
    gkKitColor: "#10b981",
    clubMode: "adult",
    autoCreateWeeklyTraining: false,
    homeMeetOffsetMinutes: 60,
    awayMeetOffsetMinutes: 75,
    matchdayRulesNote: "",
    defaultMatchSubsAmount: 5,
    pinnedNavHrefs: [],
    savedScoutDivision: null,
    savedScoutLeagues: [],
    activeScoutLeagueId: null,
    clubBadges: {},
};

const ClubContext = createContext<ClubContextType | undefined>(undefined);

import { supabase, unproxiedSupabase } from "@/lib/supabase";

function getDarkerColor(hex: string, percent = 15): string {
    let r = parseInt(hex.slice(1, 3), 16);
    let g = parseInt(hex.slice(3, 5), 16);
    let b = parseInt(hex.slice(5, 7), 16);
    
    r = Math.max(0, Math.floor(r * (1 - percent / 100)));
    g = Math.max(0, Math.floor(g * (1 - percent / 100)));
    b = Math.max(0, Math.floor(b * (1 - percent / 100)));
    
    const toHex = (c: number) => {
        const hexVal = c.toString(16);
        return hexVal.length === 1 ? "0" + hexVal : hexVal;
    };
    return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function generateSecondaryColor(hex: string): string {
    // Simple hue shift + saturation/lightness adjust for secondary complementary color
    let r = parseInt(hex.slice(1, 3), 16);
    let g = parseInt(hex.slice(3, 5), 16);
    let b = parseInt(hex.slice(5, 7), 16);
    
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    let h = 0, s = 0, l = (max + min) / 2;

    if (max !== min) {
        const d = max - min;
        s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
        switch (max) {
            case r: h = (g - b) / d + (g < b ? 6 : 0); break;
            case g: h = (b - r) / d + 2; break;
            case b: h = (r - g) / d + 4; break;
        }
        h /= 6;
    }

    h = (h + 0.5) % 1; // 180 degrees shift
    l = l > 0.5 ? 0.2 : 0.8;
    
    const hue2rgb = (p: number, q: number, t: number) => {
        if (t < 0) t += 1;
        if (t > 1) t -= 1;
        if (t < 1/6) return p + (q - p) * 6 * t;
        if (t < 1/2) return q;
        if (t < 2/3) return p + (q - p) * (2/3 - t) * 6;
        return p;
    };

    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;

    const r2 = Math.round(hue2rgb(p, q, h + 1/3) * 255);
    const g2 = Math.round(hue2rgb(p, q, h) * 255);
    const b2 = Math.round(hue2rgb(p, q, h - 1/3) * 255);

    const toHex = (c: number) => {
        const hexVal = c.toString(16);
        return hexVal.length === 1 ? "0" + hexVal : hexVal;
    };

    return `#${toHex(r2)}${toHex(g2)}${toHex(b2)}`;
}

let extendedOnboardingColsSupported: boolean | null = null;

function isMissingColumnError(err: any): boolean {
    if (!err) return false;
    const code = String(err.code || "");
    const msg = String(err.message || err.details || "").toLowerCase();
    return (
        code === "PGRST204" ||
        code === "42703" ||
        msg.includes("could not find") ||
        msg.includes("schema cache") ||
        (msg.includes("column") && msg.includes("does not exist"))
    );
}

export function ClubProvider({ children }: { children: React.ReactNode }) {
    const { user, clubId, isLoading: authLoading } = useAuth();
    const userId = user?.id || null;
    const [isMounted, setIsMounted] = useState(false);
    const [settings, setSettings] = useState<ClubSettings>(defaultSettings);
    const [isLoaded, setIsLoaded] = useState(false);
    const [loadedClubId, setLoadedClubId] = useState<string | null>(null);
    const [activeSquadState, setActiveSquadState] = useState<string>("First Team");

    const setActiveSquad = (squad: string) => {
        const clean = (squad || "").trim() || "First Team";
        setActiveSquadState(clean);
        if (typeof window !== "undefined") {
            try {
                if (clubId) {
                    localStorage.setItem(`clubflow_active_squad_${clubId}`, clean);
                }
                window.dispatchEvent(new CustomEvent("clubflow-squad-switched", { detail: clean }));
            } catch {}
        }
    };

    useEffect(() => {
        const validSquads = settings.squads && settings.squads.length > 0 ? settings.squads : ["First Team"];
        if (typeof window !== "undefined" && clubId) {
            try {
                const stored = localStorage.getItem(`clubflow_active_squad_${clubId}`);
                if (stored && validSquads.includes(stored)) {
                    setActiveSquadState(stored);
                    return;
                }
            } catch {}
        }
        if (!validSquads.includes(activeSquadState)) {
            setActiveSquadState(validSquads[0]);
        }
    }, [clubId, settings.squads, activeSquadState]);

    useEffect(() => {
        setIsMounted(true);
    }, []);

    // Hydrate cached settings for the active clubId and fetch fresh settings from Supabase
    useEffect(() => {
        let hadCacheForClub = false;
        if (typeof window !== "undefined" && clubId) {
            try {
                const cached = localStorage.getItem(`clubflow_cache_clubSettings_${clubId}`);
                if (cached) {
                    setSettings({ ...defaultSettings, ...JSON.parse(cached) });
                    setLoadedClubId(clubId);
                    setIsLoaded(true);
                    hadCacheForClub = true;
                }
            } catch (e) {}
        }

        if (authLoading) {
            return;
        }

        if (!userId || !clubId) {
            setSettings(defaultSettings);
            setLoadedClubId(null);
            setIsLoaded(true);
            return;
        }

        if (!hadCacheForClub) {
            setIsLoaded(false);
        }

        async function fetchSettings() {
            try {
                const { data, error } = await unproxiedSupabase
                    .from("clubs")
                    .select("*")
                    .eq("id", clubId)
                    .maybeSingle();

                if (error) {
                    const isAbort = (error as any)?.name === "AbortError" || (error as any)?.message?.includes("signal is aborted");
                    if (!isAbort) {
                        console.warn("Warning fetching club settings:", (error as any)?.message || (error as any)?.code || error);
                    }
                }

                if (data) {
                    let parsedEnabledFormats: ("5v5" | "7v7" | "9v9" | "11v11")[] = ["11v11"];
                    let parsedEqualPlayTime = false;
                    let parsedDefaultDuration = 90;
                    let parsedConfirmDefaults: MatchdayConfirmDefaults = {};
                    let parsedOnboardingState: Record<string, any> = {};
                    let cachedLastImportHistory: any = null;
                    let cachedLeagueUrl: string | null = null;
                    let cachedLeaguePosition: number | null = null;

                    if (typeof window !== "undefined" && clubId) {
                        try {
                            const cachedStr = localStorage.getItem(`clubflow_cache_clubSettings_${clubId}`);
                            if (cachedStr) {
                                const cachedObj = JSON.parse(cachedStr);
                                if (Array.isArray(cachedObj.enabledMatchFormats) && cachedObj.enabledMatchFormats.length > 0) {
                                    parsedEnabledFormats = cachedObj.enabledMatchFormats;
                                }
                                if (typeof cachedObj.equalPlayTimeEnabled === "boolean") {
                                    parsedEqualPlayTime = cachedObj.equalPlayTimeEnabled;
                                }
                                if (typeof cachedObj.defaultMatchDuration === "number" && cachedObj.defaultMatchDuration > 0) {
                                    parsedDefaultDuration = cachedObj.defaultMatchDuration;
                                }
                                if (cachedObj.matchdayConfirmDefaults && typeof cachedObj.matchdayConfirmDefaults === "object") {
                                    parsedConfirmDefaults = { ...cachedObj.matchdayConfirmDefaults };
                                }
                                if (cachedObj.lastImportHistory && typeof cachedObj.lastImportHistory === "object") {
                                    cachedLastImportHistory = cachedObj.lastImportHistory;
                                }
                                if (typeof cachedObj.leagueUrl === "string" && cachedObj.leagueUrl.trim()) {
                                    cachedLeagueUrl = cachedObj.leagueUrl.trim();
                                }
                                if (typeof cachedObj.leaguePosition === "number" && cachedObj.leaguePosition > 0) {
                                    cachedLeaguePosition = cachedObj.leaguePosition;
                                }
                            }
                            const standaloneConfirmStr = localStorage.getItem(`clubflow_confirm_defaults_${clubId}`);
                            if (standaloneConfirmStr) {
                                const standaloneConfirm = JSON.parse(standaloneConfirmStr);
                                if (standaloneConfirm && typeof standaloneConfirm === "object") {
                                    parsedConfirmDefaults = { ...parsedConfirmDefaults, ...standaloneConfirm };
                                }
                            }
                        } catch {}
                    }

                    if (data.whatsapp_poll_message) {
                        try {
                            const pollParsed = JSON.parse(data.whatsapp_poll_message);
                            if (pollParsed && typeof pollParsed === "object") {
                                if (pollParsed._matchdayConfig) {
                                    const cfg = pollParsed._matchdayConfig;
                                    if (Array.isArray(cfg.enabledMatchFormats) && cfg.enabledMatchFormats.length > 0) {
                                        parsedEnabledFormats = cfg.enabledMatchFormats;
                                    }
                                    if (typeof cfg.equalPlayTimeEnabled === "boolean") {
                                        parsedEqualPlayTime = cfg.equalPlayTimeEnabled;
                                    }
                                    if (typeof cfg.defaultMatchDuration === "number" && cfg.defaultMatchDuration > 0) {
                                        parsedDefaultDuration = cfg.defaultMatchDuration;
                                    }
                                    if (cfg.confirmDefaults && typeof cfg.confirmDefaults === "object") {
                                        parsedConfirmDefaults = { ...parsedConfirmDefaults, ...cfg.confirmDefaults };
                                    }
                                }
                                if (pollParsed._onboardingState && typeof pollParsed._onboardingState === "object") {
                                    parsedOnboardingState = pollParsed._onboardingState;
                                }
                            }
                        } catch {}
                    }

                    const resolvedIsOnboarded = Boolean(data.is_onboarded);
                    const resolvedOnboardingStep =
                        typeof data.onboarding_step === "number" && data.onboarding_step >= 1
                            ? data.onboarding_step
                            : typeof parsedOnboardingState.onboardingStep === "number" && parsedOnboardingState.onboardingStep >= 1
                              ? parsedOnboardingState.onboardingStep
                              : resolvedIsOnboarded
                                ? 8
                                : 1;

                    const resolvedPriorities =
                        Array.isArray(data.selected_priorities) && data.selected_priorities.length > 0
                            ? data.selected_priorities
                            : Array.isArray(parsedOnboardingState.selectedPriorities)
                              ? parsedOnboardingState.selectedPriorities
                              : [];

                    const loadedSettings: ClubSettings = {
                        name: data.name || "My Club",
                        logo: data.logo || null,
                        primaryColor: data.primary_color || "#ef4444",
                        secondaryColor: data.secondary_color || "#0f172a",
                        isOnboarded: resolvedIsOnboarded,
                        onboardingStep: resolvedOnboardingStep,
                        onboardingCompletedAt: data.onboarding_completed_at || parsedOnboardingState.onboardingCompletedAt || null,
                        onboardingRole: data.onboarding_role || parsedOnboardingState.onboardingRole || null,
                        location: data.location || parsedOnboardingState.location || null,
                        normalTrainingDay: data.normal_training_day || parsedOnboardingState.normalTrainingDay || null,
                        normalTrainingDays: Array.isArray(parsedOnboardingState.normalTrainingDays)
                            ? parsedOnboardingState.normalTrainingDays
                            : (data.normal_training_day || parsedOnboardingState.normalTrainingDay || "")
                                  .split(",")
                                  .map((s: string) => s.trim())
                                  .filter(Boolean),
                        normalTrainingTime: data.normal_training_time || parsedOnboardingState.normalTrainingTime || null,
                        normalMatchday: data.normal_matchday || parsedOnboardingState.normalMatchday || null,
                        normalSelectionDay: parsedOnboardingState.normalSelectionDay || null,
                        selectedPriorities: resolvedPriorities,
                        firstValueActionCompletedAt:
                            data.first_value_action_completed_at || parsedOnboardingState.firstValueActionCompletedAt || null,
                        firstValueActionType: parsedOnboardingState.firstValueActionType || null,
                        leagueUrl: data.league_url || cachedLeagueUrl || null,
                        leaguePosition: data.league_position || cachedLeaguePosition || null,
                        squads: data.squads || ["First Team"],
                        homeKitShirt: data.home_kit_shirt || "#ffffff",
                        homeKitShorts: data.home_kit_shorts || "#ffffff",
                        homeKitSocks: data.home_kit_socks || "#ffffff",
                        awayKitShirt: data.away_kit_shirt || "#000000",
                        awayKitShorts: data.away_kit_shorts || "#000000",
                        awayKitSocks: data.away_kit_socks || "#000000",
                        sponsorLogo: data.sponsor_logo || null,
                        monthlySubs: data.monthly_subs || 0,
                        finesEnabled: data.fines_enabled || false,
                        homeGround: data.home_ground || null,
                        foundingYear: data.founding_year || null,
                        twitterUrl: data.twitter_url || null,
                        instagramUrl: data.instagram_url || null,
                        whatsappPollMessage: data.whatsapp_poll_message || null,
                        fineCategories: data.fine_categories || defaultSettings.fineCategories,
                        notificationsEnabled: data.notifications_enabled || false,
                        notificationEmail: data.notification_email || null,
                        trainingLocation: data.training_location || null,
                        financeStartingBalance: data.finance_starting_balance || 0,
                        registrationFee: Number(data.registration_fee) || 0,
                        trainingFeePerSession: Number(data.training_fee_per_session) || 0,
                        contractsEnabled:
                            data.contracts_enabled !== undefined && data.contracts_enabled !== null
                                ? Boolean(data.contracts_enabled)
                                : Boolean(parsedOnboardingState.contractsEnabled),
                        subsEnabled: data.subs_enabled !== undefined ? !!data.subs_enabled : true,
                        measurementUnit: data.measurement_unit || "metric",
                        defaultHomeKickOff: data.default_home_kick_off || parsedOnboardingState.defaultHomeKickOff || "15:00",
                        defaultTrainingVenue: data.default_training_venue || null,
                        preferredSurface: data.preferred_surface || null,
                        primaryKit: data.primary_kit || null,
                        secondaryKit: data.secondary_kit || null,
                        seasonStart: data.season_start || null,
                        seasonEnd: data.season_end || null,
                        defaultCompetition: data.default_competition || parsedOnboardingState.defaultCompetition || "League",
                        timezone: data.timezone || "Europe/London",
                        lastImportHistory: data.last_import_history || cachedLastImportHistory || null,
                        useMatchdayNumbering: data.use_matchday_numbering || false,
                        enabledMatchFormats: parsedEnabledFormats,
                        equalPlayTimeEnabled: parsedEqualPlayTime,
                        defaultMatchDuration: parsedDefaultDuration,
                        matchdayConfirmDefaults: parsedConfirmDefaults,
                        gkKitColor: parsedOnboardingState.gkKitColor || "#10b981",
                        clubMode: parsedOnboardingState.clubMode === "youth" ? "youth" : "adult",
                        autoCreateWeeklyTraining: Boolean(parsedOnboardingState.autoCreateWeeklyTraining),
                        homeMeetOffsetMinutes:
                            typeof parsedOnboardingState.homeMeetOffsetMinutes === "number"
                                ? parsedOnboardingState.homeMeetOffsetMinutes
                                : 60,
                        awayMeetOffsetMinutes:
                            typeof parsedOnboardingState.awayMeetOffsetMinutes === "number"
                                ? parsedOnboardingState.awayMeetOffsetMinutes
                                : 75,
                        matchdayRulesNote:
                            typeof parsedOnboardingState.matchdayRulesNote === "string"
                                ? parsedOnboardingState.matchdayRulesNote
                                : parsedConfirmDefaults.pollAdditionalNotes || "",
                        defaultMatchSubsAmount:
                            typeof parsedOnboardingState.defaultMatchSubsAmount === "number"
                                ? parsedOnboardingState.defaultMatchSubsAmount
                                : 5,
                        pinnedNavHrefs: Array.isArray(parsedOnboardingState.pinnedNavHrefs)
                            ? parsedOnboardingState.pinnedNavHrefs
                            : [],
                        savedScoutDivision:
                            parsedOnboardingState.savedScoutDivision &&
                            typeof parsedOnboardingState.savedScoutDivision === "object"
                                ? parsedOnboardingState.savedScoutDivision
                                : null,
                        savedScoutLeagues: Array.isArray(parsedOnboardingState.savedScoutLeagues)
                            ? parsedOnboardingState.savedScoutLeagues
                            : [],
                        activeScoutLeagueId:
                            typeof parsedOnboardingState.activeScoutLeagueId === "string"
                                ? parsedOnboardingState.activeScoutLeagueId
                                : null,
                        clubBadges:
                            parsedOnboardingState.clubBadges &&
                            typeof parsedOnboardingState.clubBadges === "object"
                                ? parsedOnboardingState.clubBadges
                                : {},
                    };
                    setSettings(loadedSettings);
                    if (typeof window !== 'undefined' && clubId) {
                        try {
                            localStorage.setItem(`clubflow_cache_clubSettings_${clubId}`, JSON.stringify(loadedSettings));
                        } catch (e) {}
                    }
                }
            } catch (err) {
                console.error("Error loading settings:", err);
            } finally {
                setLoadedClubId(clubId);
                setIsLoaded(true);
            }
        }

        fetchSettings();
    }, [userId, clubId, authLoading]);

    // Automatic background League & Fixture Sync (#22) — ensures fresh Saturday 5:30 PM standings/results & clears expired injury return dates
    useEffect(() => {
        if (!isLoaded || !userId || !clubId || !settings.leagueUrl || typeof window === "undefined") {
            return;
        }

        const syncGuardKey = `clubflow_auto_league_sync_${clubId}`;
        if (sessionStorage.getItem(syncGuardKey)) {
            return;
        }

        const lastUpdatedIso =
            settings.lastImportHistory?.updatedAt ||
            settings.lastImportHistory?.lastSyncedAt ||
            null;
        const lastUpdatedMs = lastUpdatedIso ? new Date(lastUpdatedIso).getTime() : 0;
        const now = new Date();
        const isStaleSync = !lastUpdatedMs || now.getTime() - lastUpdatedMs > 3 * 60 * 60 * 1000;

        // Saturday >= 17:30 local time check (results typically published by 5:30 PM Saturday)
        const isSaturdayAfter530 =
            now.getDay() === 6 &&
            (now.getHours() > 17 || (now.getHours() === 17 && now.getMinutes() >= 30));
        const saturday530Cutoff = new Date(now);
        saturday530Cutoff.setHours(17, 30, 0, 0);
        const needsSaturday530Sync =
            isSaturdayAfter530 && lastUpdatedMs < saturday530Cutoff.getTime();

        if (!isStaleSync && !needsSaturday530Sync) {
            return;
        }

        sessionStorage.setItem(syncGuardKey, now.toISOString());

        (async () => {
            try {
                const {
                    data: { session },
                } = await unproxiedSupabase.auth.getSession();
                const token = session?.access_token;
                if (!token) return;

                const res = await fetch("/api/cron/league-sync", {
                    method: "POST",
                    headers: {
                        Authorization: `Bearer ${token}`,
                    },
                });
                if (!res.ok) return;

                const { data: refreshed } = await unproxiedSupabase
                    .from("clubs")
                    .select("league_position, last_import_history")
                    .eq("id", clubId)
                    .maybeSingle();

                if (refreshed) {
                    setSettings((prev) => {
                        const next: ClubSettings = {
                            ...prev,
                            leaguePosition: refreshed.league_position || prev.leaguePosition,
                            lastImportHistory: refreshed.last_import_history || prev.lastImportHistory,
                        };
                        try {
                            localStorage.setItem(
                                `clubflow_cache_clubSettings_${clubId}`,
                                JSON.stringify(next)
                            );
                        } catch {}
                        return next;
                    });
                }
            } catch {
                // Silent background refresh; never disrupt the user's session
            }
        })();
    }, [isLoaded, user, clubId, settings.leagueUrl, settings.lastImportHistory]);

    const updateSettings = async (newSettings: Partial<ClubSettings>, pagePermissions?: string[]) => {
        if (newSettings.measurementUnit && typeof window !== "undefined") {
            const unitKey = clubId ? `clubflow_measurement_unit_${clubId}` : "clubflow_measurement_unit";
            localStorage.setItem(unitKey, newSettings.measurementUnit);
            localStorage.setItem("clubflow_measurement_unit", newSettings.measurementUnit);
        }
        let finalSecondaryColor = newSettings.secondaryColor ?? settings.secondaryColor;
        if (newSettings.primaryColor && !newSettings.secondaryColor) {
            finalSecondaryColor = generateSecondaryColor(newSettings.primaryColor);
        }

        const nextEnabledFormats = newSettings.enabledMatchFormats ?? settings.enabledMatchFormats ?? ["11v11"];
        const nextEqualPlayTime = newSettings.equalPlayTimeEnabled ?? settings.equalPlayTimeEnabled ?? false;
        const nextDefaultDuration = newSettings.defaultMatchDuration ?? settings.defaultMatchDuration ?? 90;
        const nextConfirmDefaults: MatchdayConfirmDefaults = {
            ...(settings.matchdayConfirmDefaults || {}),
            ...(newSettings.matchdayConfirmDefaults || {})
        };

        if (typeof window !== "undefined" && newSettings.matchdayConfirmDefaults && clubId) {
            try {
                localStorage.setItem(`clubflow_confirm_defaults_${clubId}`, JSON.stringify(nextConfirmDefaults));
            } catch {}
        }

        const nextOnboardingState = {
            onboardingStep: newSettings.onboardingStep ?? settings.onboardingStep ?? 1,
            onboardingCompletedAt:
                newSettings.onboardingCompletedAt !== undefined
                    ? newSettings.onboardingCompletedAt
                    : settings.onboardingCompletedAt ?? null,
            onboardingRole:
                newSettings.onboardingRole !== undefined
                    ? newSettings.onboardingRole
                    : settings.onboardingRole ?? null,
            location:
                newSettings.location !== undefined ? newSettings.location : settings.location ?? null,
            normalTrainingDay:
                newSettings.normalTrainingDay !== undefined
                    ? newSettings.normalTrainingDay
                    : settings.normalTrainingDay ?? null,
            normalTrainingDays:
                newSettings.normalTrainingDays !== undefined
                    ? newSettings.normalTrainingDays
                    : settings.normalTrainingDays ?? [],
            normalTrainingTime:
                newSettings.normalTrainingTime !== undefined
                    ? newSettings.normalTrainingTime
                    : settings.normalTrainingTime ?? null,
            normalMatchday:
                newSettings.normalMatchday !== undefined
                    ? newSettings.normalMatchday
                    : settings.normalMatchday ?? null,
            normalSelectionDay:
                newSettings.normalSelectionDay !== undefined
                    ? newSettings.normalSelectionDay
                    : settings.normalSelectionDay ?? null,
            selectedPriorities: newSettings.selectedPriorities ?? settings.selectedPriorities ?? [],
            firstValueActionCompletedAt:
                newSettings.firstValueActionCompletedAt !== undefined
                    ? newSettings.firstValueActionCompletedAt
                    : settings.firstValueActionCompletedAt ?? null,
            firstValueActionType:
                newSettings.firstValueActionType !== undefined
                    ? newSettings.firstValueActionType
                    : settings.firstValueActionType ?? null,
            defaultCompetition:
                newSettings.defaultCompetition !== undefined
                    ? newSettings.defaultCompetition
                    : settings.defaultCompetition ?? "League",
            defaultHomeKickOff:
                newSettings.defaultHomeKickOff !== undefined
                    ? newSettings.defaultHomeKickOff
                    : settings.defaultHomeKickOff ?? "15:00",
            gkKitColor:
                newSettings.gkKitColor !== undefined
                    ? newSettings.gkKitColor
                    : settings.gkKitColor ?? "#10b981",
            clubMode:
                newSettings.clubMode !== undefined
                    ? newSettings.clubMode
                    : settings.clubMode ?? "adult",
            autoCreateWeeklyTraining:
                newSettings.autoCreateWeeklyTraining !== undefined
                    ? newSettings.autoCreateWeeklyTraining
                    : settings.autoCreateWeeklyTraining ?? false,
            homeMeetOffsetMinutes:
                newSettings.homeMeetOffsetMinutes !== undefined
                    ? newSettings.homeMeetOffsetMinutes
                    : settings.homeMeetOffsetMinutes ?? 60,
            awayMeetOffsetMinutes:
                newSettings.awayMeetOffsetMinutes !== undefined
                    ? newSettings.awayMeetOffsetMinutes
                    : settings.awayMeetOffsetMinutes ?? 75,
            matchdayRulesNote:
                newSettings.matchdayRulesNote !== undefined
                    ? newSettings.matchdayRulesNote
                    : settings.matchdayRulesNote ?? "",
            defaultMatchSubsAmount:
                newSettings.defaultMatchSubsAmount !== undefined
                    ? newSettings.defaultMatchSubsAmount
                    : settings.defaultMatchSubsAmount ?? 5,
            pinnedNavHrefs:
                newSettings.pinnedNavHrefs !== undefined
                    ? newSettings.pinnedNavHrefs
                    : settings.pinnedNavHrefs ?? [],
            savedScoutDivision:
                newSettings.savedScoutDivision !== undefined
                    ? newSettings.savedScoutDivision
                    : settings.savedScoutDivision ?? null,
            savedScoutLeagues:
                newSettings.savedScoutLeagues !== undefined
                    ? newSettings.savedScoutLeagues
                    : settings.savedScoutLeagues ?? [],
            activeScoutLeagueId:
                newSettings.activeScoutLeagueId !== undefined
                    ? newSettings.activeScoutLeagueId
                    : settings.activeScoutLeagueId ?? null,
            clubBadges:
                newSettings.clubBadges !== undefined
                    ? newSettings.clubBadges
                    : settings.clubBadges ?? {},
            contractsEnabled:
                newSettings.contractsEnabled !== undefined
                    ? Boolean(newSettings.contractsEnabled)
                    : Boolean(settings.contractsEnabled),
        };

        // Embed _matchdayConfig and _onboardingState into whatsapp_poll_message JSON so server-side state persists reliably across schema versions
        const rawPollMsg = newSettings.whatsappPollMessage ?? settings.whatsappPollMessage;
        let finalPollMsgObj: Record<string, any> = {};
        if (rawPollMsg) {
            try {
                const parsed = JSON.parse(rawPollMsg);
                if (parsed && typeof parsed === "object") {
                    finalPollMsgObj = { ...parsed };
                } else {
                    finalPollMsgObj = { match: String(rawPollMsg) };
                }
            } catch {
                finalPollMsgObj = { match: String(rawPollMsg) };
            }
        }
        finalPollMsgObj._matchdayConfig = {
            ...(finalPollMsgObj._matchdayConfig || {}),
            enabledMatchFormats: nextEnabledFormats.includes("11v11") ? nextEnabledFormats : ["11v11", ...nextEnabledFormats],
            equalPlayTimeEnabled: nextEqualPlayTime,
            defaultMatchDuration: nextDefaultDuration,
            confirmDefaults: nextConfirmDefaults
        };
        finalPollMsgObj._onboardingState = {
            ...(finalPollMsgObj._onboardingState || {}),
            ...nextOnboardingState,
        };
        const serializedPollMessage = JSON.stringify(finalPollMsgObj);

        // Core guaranteed `clubs` columns
        const coreUpdates: any = {
            name: newSettings.name ?? settings.name,
            logo: newSettings.logo !== undefined ? newSettings.logo : settings.logo,
            primary_color: newSettings.primaryColor ?? settings.primaryColor,
            secondary_color: finalSecondaryColor,
            is_onboarded: newSettings.isOnboarded ?? settings.isOnboarded,
            league_url: newSettings.leagueUrl !== undefined ? newSettings.leagueUrl : settings.leagueUrl,
            league_position: newSettings.leaguePosition !== undefined ? newSettings.leaguePosition : settings.leaguePosition,
            home_kit_shirt: newSettings.homeKitShirt ?? settings.homeKitShirt,
            home_kit_shorts: newSettings.homeKitShorts ?? settings.homeKitShorts,
            home_kit_socks: newSettings.homeKitSocks ?? settings.homeKitSocks,
            away_kit_shirt: newSettings.awayKitShirt ?? settings.awayKitShirt,
            away_kit_shorts: newSettings.awayKitShorts ?? settings.awayKitShorts,
            away_kit_socks: newSettings.awayKitSocks ?? settings.awayKitSocks,
            sponsor_logo: newSettings.sponsorLogo !== undefined ? newSettings.sponsorLogo : settings.sponsorLogo,
            monthly_subs: newSettings.monthlySubs ?? settings.monthlySubs,
            fines_enabled: newSettings.finesEnabled ?? settings.finesEnabled,
            home_ground: newSettings.homeGround !== undefined ? newSettings.homeGround : settings.homeGround,
            founding_year: newSettings.foundingYear !== undefined ? newSettings.foundingYear : settings.foundingYear,
            twitter_url: newSettings.twitterUrl !== undefined ? newSettings.twitterUrl : settings.twitterUrl,
            instagram_url: newSettings.instagramUrl !== undefined ? newSettings.instagramUrl : settings.instagramUrl,
            whatsapp_poll_message: serializedPollMessage,
            fine_categories: newSettings.fineCategories ?? settings.fineCategories,
            notifications_enabled: newSettings.notificationsEnabled ?? settings.notificationsEnabled,
            notification_email: newSettings.notificationEmail !== undefined ? newSettings.notificationEmail : settings.notificationEmail,
            training_location: newSettings.trainingLocation !== undefined ? newSettings.trainingLocation : settings.trainingLocation,
            finance_starting_balance: newSettings.financeStartingBalance ?? settings.financeStartingBalance,
            registration_fee: newSettings.registrationFee ?? settings.registrationFee,
            training_fee_per_session: newSettings.trainingFeePerSession ?? settings.trainingFeePerSession,
            contracts_enabled: newSettings.contractsEnabled ?? settings.contractsEnabled,
            subs_enabled: newSettings.subsEnabled ?? settings.subsEnabled,
            squads: 'squads' in newSettings ? newSettings.squads : settings.squads
        };

        const extendedUpdates: any = {
            ...coreUpdates,
            onboarding_step: nextOnboardingState.onboardingStep,
            onboarding_completed_at: nextOnboardingState.onboardingCompletedAt,
            onboarding_role: nextOnboardingState.onboardingRole,
            location: nextOnboardingState.location,
            normal_training_day: nextOnboardingState.normalTrainingDay,
            normal_training_time: nextOnboardingState.normalTrainingTime,
            normal_matchday: nextOnboardingState.normalMatchday,
            selected_priorities: nextOnboardingState.selectedPriorities,
            first_value_action_completed_at: nextOnboardingState.firstValueActionCompletedAt,
            default_competition: nextOnboardingState.defaultCompetition,
            default_home_kick_off: nextOnboardingState.defaultHomeKickOff,
        };

        // Check if row exists for user's clubId
        let existingId = clubId;
        let existingRowExists = false;

        if (existingId) {
            const { data: dbRow } = await supabase
                .from("clubs")
                .select("id")
                .eq("id", existingId)
                .maybeSingle();
            if (dbRow) {
                existingRowExists = true;
            }
        }

        let error;
        if (existingRowExists && existingId) {
            const payloadToTry = extendedOnboardingColsSupported === false ? coreUpdates : extendedUpdates;
            let { error: updateErr } = await supabase
                .from("clubs")
                .update(payloadToTry)
                .eq("id", existingId);

            if (updateErr && extendedOnboardingColsSupported !== false && isMissingColumnError(updateErr)) {
                extendedOnboardingColsSupported = false;
                const retryRes = await supabase
                    .from("clubs")
                    .update(coreUpdates)
                    .eq("id", existingId);
                updateErr = retryRes.error;
            } else if (!updateErr && extendedOnboardingColsSupported === null) {
                extendedOnboardingColsSupported = true;
            }
            error = updateErr;

            if (!error && pagePermissions && user) {
                const { error: memberUpdateErr } = await supabase
                    .from("club_members")
                    .update({ page_permissions: pagePermissions })
                    .eq("club_id", existingId)
                    .eq("user_id", user.id);
                if (memberUpdateErr) {
                    console.warn("Failed to update page permissions on club_members:", memberUpdateErr);
                }
            }
        } else {
            // No authenticated club membership exists yet. Create a brand new isolated club.
            const payloadToTry = extendedOnboardingColsSupported === false ? coreUpdates : extendedUpdates;
            let { data: newClub, error: insertErr } = await supabase
                .from("clubs")
                .insert([payloadToTry])
                .select("id")
                .maybeSingle();

            if (insertErr && extendedOnboardingColsSupported !== false && isMissingColumnError(insertErr)) {
                extendedOnboardingColsSupported = false;
                const retryInsert = await supabase
                    .from("clubs")
                    .insert([coreUpdates])
                    .select("id")
                    .maybeSingle();
                newClub = retryInsert.data;
                insertErr = retryInsert.error;
            } else if (!insertErr && extendedOnboardingColsSupported === null) {
                extendedOnboardingColsSupported = true;
            }
            
            if (insertErr) {
                error = insertErr;
            } else if (newClub && user) {
                existingId = newClub.id;
                // Create a membership linking the current user to this new club
                const { error: memberErr } = await supabase
                    .from("club_members")
                    .insert([{
                        club_id: newClub.id,
                        user_id: user.id,
                        role: "manager",
                        display_name: user.user_metadata?.full_name || "Manager",
                        page_permissions: pagePermissions || []
                    }]);
                if (memberErr) {
                    console.warn("Failed to automatically link new manager to club:", memberErr);
                }
            } else {
                error = new Error("Failed to initialize new club metadata.");
            }
        }

        // Apply Update to State & Local Cache
        const updated: ClubSettings = {
            ...settings,
            ...newSettings,
            secondaryColor: finalSecondaryColor,
            whatsappPollMessage: serializedPollMessage,
            matchdayConfirmDefaults: nextConfirmDefaults
        };
        setSettings(updated);
        const targetClubKey = existingId || clubId;
        if (typeof window !== "undefined" && targetClubKey) {
            try {
                localStorage.setItem(`clubflow_cache_clubSettings_${targetClubKey}`, JSON.stringify(updated));
            } catch (e) {}
        }

        if (error) {
            const errorObj = error as any;
            const errorMsg = errorObj.message || errorObj.details || JSON.stringify(errorObj);
            console.error("Failed to save settings:", errorMsg, errorObj);
            throw new Error(errorMsg);
        }
    };

    const safeHexColor = /^#[0-9a-fA-F]{3,8}$/.test(String(settings.primaryColor || "").trim())
        ? String(settings.primaryColor).trim()
        : "#dc2626";
    const brandPalette = getAccessibleClubPalette(safeHexColor);

    const effectiveIsLoaded = clubId
        ? isLoaded && loadedClubId === clubId
        : !authLoading && isLoaded;

    return (
        <ClubContext.Provider
            value={{
                settings,
                isLoaded: effectiveIsLoaded,
                activeSquad: activeSquadState,
                setActiveSquad,
                updateSettings,
            }}
        >
            {isMounted && settings.primaryColor && (
                <style dangerouslySetInnerHTML={{ __html: `
                    :root {
                        --primary: ${brandPalette.hsl.lightBrand};
                        --primary-foreground: ${brandPalette.hsl.lightForeground};
                        --cf-brand: ${brandPalette.hsl.lightBrand};
                        --cf-brand-hover: ${brandPalette.hsl.lightHover};
                        --cf-brand-subtle: ${brandPalette.hsl.lightSubtle};
                        --cf-brand-foreground: ${brandPalette.hsl.lightForeground};
                        --cf-brand-text: ${brandPalette.hsl.lightReadableText};
                    }
                    .dark {
                        --primary: ${brandPalette.hsl.darkBrand};
                        --primary-foreground: ${brandPalette.hsl.darkForeground};
                        --cf-brand: ${brandPalette.hsl.darkBrand};
                        --cf-brand-hover: ${brandPalette.hsl.darkHover};
                        --cf-brand-subtle: ${brandPalette.hsl.darkSubtle};
                        --cf-brand-foreground: ${brandPalette.hsl.darkForeground};
                        --cf-brand-text: ${brandPalette.hsl.darkReadableText};
                    }
                    html:not(.dark) .text-brand:not(.bg-brand) {
                        color: hsl(var(--cf-brand-text)) !important;
                    }
                    aside .text-brand:not(.bg-brand), .dark .text-brand:not(.bg-brand) {
                        color: ${brandPalette.textOnDarkHex} !important;
                    }
                    ${brandPalette.useDarkForeground ? `
                    .bg-brand, .bg-primary {
                        color: #0f172a !important;
                        box-shadow: inset 0 0 0 1px rgba(15, 23, 42, 0.16);
                    }
                    .bg-brand.text-white, .bg-primary.text-white, .bg-brand .text-white, .bg-primary .text-white {
                        color: #0f172a !important;
                    }
                    html:not(.dark) [class*="border-brand"] {
                        border-color: hsl(var(--cf-brand-text) / 0.34) !important;
                    }
                    ` : ""}
                    .bg-red-600 { background-color: ${brandPalette.buttonBgHex} !important; color: ${brandPalette.buttonTextHex} !important; ${brandPalette.useDarkForeground ? "box-shadow: inset 0 0 0 1px rgba(15, 23, 42, 0.16);" : ""} }
                    .hover\\:bg-red-700:hover { background-color: ${getDarkerColor(brandPalette.buttonBgHex, 10)} !important; color: ${brandPalette.buttonTextHex} !important; }
                    html:not(.dark) .text-red-600, html:not(.dark) .text-red-500 { color: ${brandPalette.textOnLightHex} !important; }
                    .dark .text-red-600, .dark .text-red-500, aside .text-red-600, aside .text-red-500 { color: ${brandPalette.textOnDarkHex} !important; }
                    .border-red-500, .border-red-600 { border-color: ${brandPalette.textOnLightHex} !important; }
                    .focus\\:ring-red-500:focus, .focus-visible\\:ring-red-500:focus-visible { --tw-ring-color: ${brandPalette.textOnLightHex} !important; }
                    .shadow-red-900\\/50 { --tw-shadow-color: ${brandPalette.buttonBgHex}40 !important; }
                `}} />
            )}
            {children}
        </ClubContext.Provider>
    );
}

export interface AccessibleClubPalette {
    buttonBgHex: string;
    buttonTextHex: string;
    textOnLightHex: string;
    textOnDarkHex: string;
    useDarkForeground: boolean;
    hsl: {
        lightBrand: string;
        lightHover: string;
        lightSubtle: string;
        lightForeground: string;
        lightReadableText: string;
        darkBrand: string;
        darkHover: string;
        darkSubtle: string;
        darkForeground: string;
        darkReadableText: string;
    };
}

function wcagRelLum(r: number, g: number, b: number): number {
    const lin = (c: number) => {
        const v = c / 255;
        return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function hslToRgbTuple(hDeg: number, sPct: number, lPct: number): [number, number, number] {
    const h = (((hDeg % 360) + 360) % 360) / 360;
    const s = Math.max(0, Math.min(100, sPct)) / 100;
    const l = Math.max(0, Math.min(100, lPct)) / 100;
    if (s === 0) {
        const v = Math.round(l * 255);
        return [v, v, v];
    }
    const hue2rgb = (p: number, q: number, t: number) => {
        if (t < 0) t += 1;
        if (t > 1) t -= 1;
        if (t < 1 / 6) return p + (q - p) * 6 * t;
        if (t < 1 / 2) return q;
        if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
        return p;
    };
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    return [
        Math.round(hue2rgb(p, q, h + 1 / 3) * 255),
        Math.round(hue2rgb(p, q, h) * 255),
        Math.round(hue2rgb(p, q, h - 1 / 3) * 255),
    ];
}

function rgbTupleToHex(r: number, g: number, b: number): string {
    const h = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");
    return `#${h(r)}${h(g)}${h(b)}`;
}

/**
 * Perceptual WCAG 2.1 club palette engine:
 * - Bright club colours (Yellow like Rayners Lane FC, Gold, Lime, Sky Blue, Cyan):
 *   keeps vibrant matchday button fills paired with bold #0f172a dark charcoal button text (~10.5:1 contrast),
 *   deepens text-on-white badges/labels into rich golden-amber / ocean-blue (>= 4.7:1 contrast),
 *   and glows brightly on dark surfaces & the dark sidebar.
 * - Pure White / pale grey kits: falls back cleanly to Royal Slate Navy UI chrome so nothing vanishes on white.
 * - Deep / Dark kits (Black, Navy, Claret, Crimson): preserves #ffffff button text and lifts dark-mode/sidebar text.
 */
export function getAccessibleClubPalette(rawHex?: string | null): AccessibleClubPalette {
    const clean = String(rawHex || "#e11d48").replace("#", "").trim();
    const valid = /^[0-9a-fA-F]{6}$/.test(clean) ? clean : "e11d48";
    const rRaw = parseInt(valid.slice(0, 2), 16);
    const gRaw = parseInt(valid.slice(2, 4), 16);
    const bRaw = parseInt(valid.slice(4, 6), 16);

    const Y = wcagRelLum(rRaw, gRaw, bRaw);
    const chroma = Math.max(rRaw, gRaw, bRaw) - Math.min(rRaw, gRaw, bRaw);

    // 1. Pure white / very pale neutral grey kits -> crisp Royal Slate Navy UI accent
    if (Y > 0.76 && chroma < 42) {
        return {
            buttonBgHex: "#1e3a5f",
            buttonTextHex: "#ffffff",
            textOnLightHex: "#1e3a5f",
            textOnDarkHex: "#60a5fa",
            useDarkForeground: false,
            hsl: {
                lightBrand: "214 52% 25%",
                lightHover: "214 52% 19%",
                lightSubtle: "214 38% 95%",
                lightForeground: "0 0% 100%",
                lightReadableText: "214 52% 25%",
                darkBrand: "217 85% 60%",
                darkHover: "217 85% 53%",
                darkSubtle: "217 45% 20%",
                darkForeground: "0 0% 100%",
                darkReadableText: "213 94% 68%",
            },
        };
    }

    // 2. Pitch black / very dark neutral charcoal kits
    if (Y < 0.032 && chroma < 36) {
        return {
            buttonBgHex: "#18181b",
            buttonTextHex: "#ffffff",
            textOnLightHex: "#18181b",
            textOnDarkHex: "#cbd5e1",
            useDarkForeground: false,
            hsl: {
                lightBrand: "240 6% 10%",
                lightHover: "240 6% 18%",
                lightSubtle: "240 6% 94%",
                lightForeground: "0 0% 100%",
                lightReadableText: "240 6% 10%",
                darkBrand: "215 25% 32%",
                darkHover: "215 25% 38%",
                darkSubtle: "215 25% 18%",
                darkForeground: "0 0% 100%",
                darkReadableText: "214 32% 82%",
            },
        };
    }

    // Convert RGB -> HSL
    const r = rRaw / 255;
    const g = gRaw / 255;
    const b = bRaw / 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    let h = 0;
    let s = 0;
    const l = (max + min) / 2;
    if (max !== min) {
        const d = max - min;
        s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
        switch (max) {
            case r:
                h = (g - b) / d + (g < b ? 6 : 0);
                break;
            case g:
                h = (b - r) / d + 2;
                break;
            case b:
                h = (r - g) / d + 4;
                break;
        }
        h /= 6;
    }
    const hDeg = Math.round(h * 360);
    const sPct = Math.round(s * 100);
    const lPct = Math.round(l * 100);

    // 3. Bright / High-Luminance Coloured Kits (Yellow like Rayners Lane FC, Gold, Amber, Lime, Sky Blue, Cyan)
    if (Y > 0.24) {
        // Keep button fill rich and vibrant (preventing pale pastel wash-out on white cards)
        const btnS = Math.min(96, Math.max(sPct, 82));
        const btnL = Y > 0.72 ? Math.min(lPct, 50) : Math.max(44, Math.min(lPct, 54));
        const [bR, bG, bB] = hslToRgbTuple(hDeg, btnS, btnL);
        const buttonBgHex = rgbTupleToHex(bR, bG, bB);

        // Compute readable text/badge shade on white backgrounds (WCAG AA >= 4.7:1, Y <= 0.168).
        // Shift pure yellow hues 7° warmer toward golden-amber as they darken so they never turn olive-khaki.
        const textHue = hDeg >= 44 && hDeg <= 66 ? Math.max(36, hDeg - 8) : hDeg;
        const textSat = Math.min(94, Math.max(sPct, 76));
        let textL = Math.min(lPct, 42);
        while (textL > 16) {
            const [tR, tG, tB] = hslToRgbTuple(textHue, textSat, textL);
            if (wcagRelLum(tR, tG, tB) <= 0.168) break;
            textL -= 1;
        }
        const [ltR, ltG, ltB] = hslToRgbTuple(textHue, textSat, textL);
        const textOnLightHex = rgbTupleToHex(ltR, ltG, ltB);

        // Dark-surface text stays bright & vibrant
        const darkTextS = Math.min(96, Math.max(sPct, 80));
        const darkTextL = Math.max(56, Math.min(lPct, 68));
        const [dtR, dtG, dtB] = hslToRgbTuple(hDeg, darkTextS, darkTextL);
        const textOnDarkHex = rgbTupleToHex(dtR, dtG, dtB);

        return {
            buttonBgHex,
            buttonTextHex: "#0f172a",
            textOnLightHex,
            textOnDarkHex,
            useDarkForeground: true,
            hsl: {
                lightBrand: `${hDeg} ${btnS}% ${btnL}%`,
                lightHover: `${hDeg} ${btnS}% ${Math.max(36, btnL - 6)}%`,
                lightSubtle: `${hDeg} ${Math.min(75, btnS)}% 94%`,
                lightForeground: "222 47% 11%",
                lightReadableText: `${textHue} ${textSat}% ${textL}%`,
                darkBrand: `${hDeg} ${btnS}% ${btnL}%`,
                darkHover: `${hDeg} ${btnS}% ${Math.max(38, btnL - 6)}%`,
                darkSubtle: `${hDeg} ${Math.min(55, btnS)}% 18%`,
                darkForeground: "222 47% 11%",
                darkReadableText: `${hDeg} ${darkTextS}% ${darkTextL}%`,
            },
        };
    }

    // 4. Medium & Deep Coloured Kits (Red, Crimson, Claret, Royal Blue, Navy, Emerald, Purple)
    const btnS = Math.max(sPct, chroma < 15 ? sPct : 45);
    let btnL = Math.min(52, Math.max(18, lPct));
    while (btnL > 18) {
        const [cR, cG, cB] = hslToRgbTuple(hDeg, btnS, btnL);
        if (wcagRelLum(cR, cG, cB) <= 0.182) break;
        btnL -= 1;
    }
    const [mbR, mbG, mbB] = hslToRgbTuple(hDeg, btnS, btnL);
    const buttonBgHex = rgbTupleToHex(mbR, mbG, mbB);

    // Ensure dark-surface / dark-sidebar accent text is lifted cleanly so deep Navy/Claret never disappears
    const darkTextS = Math.max(55, btnS);
    let darkTextL = Math.max(54, lPct);
    while (darkTextL < 74) {
        const [dR, dG, dB] = hslToRgbTuple(hDeg, darkTextS, darkTextL);
        if (wcagRelLum(dR, dG, dB) >= 0.24) break;
        darkTextL += 2;
    }
    const [mdR, mdG, mdB] = hslToRgbTuple(hDeg, darkTextS, darkTextL);
    const textOnDarkHex = rgbTupleToHex(mdR, mdG, mdB);
    const darkBtnL = Math.max(btnL, Math.min(56, lPct + 8));

    return {
        buttonBgHex,
        buttonTextHex: "#ffffff",
        textOnLightHex: buttonBgHex,
        textOnDarkHex,
        useDarkForeground: false,
        hsl: {
            lightBrand: `${hDeg} ${btnS}% ${btnL}%`,
            lightHover: `${hDeg} ${btnS}% ${Math.max(14, btnL - 6)}%`,
            lightSubtle: `${hDeg} ${Math.min(60, btnS)}% 95%`,
            lightForeground: "0 0% 100%",
            lightReadableText: `${hDeg} ${btnS}% ${btnL}%`,
            darkBrand: `${hDeg} ${Math.max(50, btnS)}% ${darkBtnL}%`,
            darkHover: `${hDeg} ${Math.max(50, btnS)}% ${Math.max(34, darkBtnL - 6)}%`,
            darkSubtle: `${hDeg} ${Math.min(50, btnS)}% 18%`,
            darkForeground: "0 0% 100%",
            darkReadableText: `${hDeg} ${darkTextS}% ${darkTextL}%`,
        },
    };
}

export function useClub() {
    const context = useContext(ClubContext);
    if (context === undefined) {
        throw new Error("useClub must be used within a ClubProvider");
    }
    return context;
}

