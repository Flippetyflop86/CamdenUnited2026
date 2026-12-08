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
    normalTrainingTime: string | null;
    normalMatchday: string | null;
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
    normalTrainingTime: null,
    normalMatchday: null,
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

        if (!user || !clubId) {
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
                        normalTrainingTime: data.normal_training_time || parsedOnboardingState.normalTrainingTime || null,
                        normalMatchday: data.normal_matchday || parsedOnboardingState.normalMatchday || null,
                        selectedPriorities: resolvedPriorities,
                        firstValueActionCompletedAt:
                            data.first_value_action_completed_at || parsedOnboardingState.firstValueActionCompletedAt || null,
                        firstValueActionType: parsedOnboardingState.firstValueActionType || null,
                        leagueUrl: data.league_url || null,
                        leaguePosition: data.league_position || null,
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
                        contractsEnabled: data.contracts_enabled !== undefined ? !!data.contracts_enabled : false,
                        subsEnabled: data.subs_enabled !== undefined ? !!data.subs_enabled : true,
                        measurementUnit: data.measurement_unit || "metric",
                        defaultHomeKickOff: data.default_home_kick_off || parsedOnboardingState.defaultHomeKickOff || "14:00",
                        defaultTrainingVenue: data.default_training_venue || null,
                        preferredSurface: data.preferred_surface || null,
                        primaryKit: data.primary_kit || null,
                        secondaryKit: data.secondary_kit || null,
                        seasonStart: data.season_start || null,
                        seasonEnd: data.season_end || null,
                        defaultCompetition: data.default_competition || parsedOnboardingState.defaultCompetition || "League",
                        timezone: data.timezone || "Europe/London",
                        lastImportHistory: data.last_import_history || null,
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
    }, [user, clubId, authLoading]);

    // Automatic background League & Fixture Sync (#22) — ensures fresh Saturday 5:30 PM standings/results & clears expired injury return dates
    useEffect(() => {
        if (!isLoaded || !user || !clubId || !settings.leagueUrl || typeof window === "undefined") {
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
        const isOver12HoursOld = !lastUpdatedMs || now.getTime() - lastUpdatedMs > 12 * 60 * 60 * 1000;

        // Saturday >= 17:30 local time check (results typically published by 5:30 PM Saturday)
        const isSaturdayAfter530 =
            now.getDay() === 6 &&
            (now.getHours() > 17 || (now.getHours() === 17 && now.getMinutes() >= 30));
        const saturday530Cutoff = new Date(now);
        saturday530Cutoff.setHours(17, 30, 0, 0);
        const needsSaturday530Sync =
            isSaturdayAfter530 && lastUpdatedMs < saturday530Cutoff.getTime();

        if (!isOver12HoursOld && !needsSaturday530Sync) {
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
            normalTrainingTime:
                newSettings.normalTrainingTime !== undefined
                    ? newSettings.normalTrainingTime
                    : settings.normalTrainingTime ?? null,
            normalMatchday:
                newSettings.normalMatchday !== undefined
                    ? newSettings.normalMatchday
                    : settings.normalMatchday ?? null,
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

    const primaryHex = settings.primaryColor || "#dc2626";
    const isLightPrimary = (() => {
        const clean = primaryHex.replace("#", "");
        if (clean.length !== 6) return false;
        const r = parseInt(clean.slice(0, 2), 16);
        const g = parseInt(clean.slice(2, 4), 16);
        const b = parseInt(clean.slice(4, 6), 16);
        if (isNaN(r) || isNaN(g) || isNaN(b)) return false;
        return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.68;
    })();
    const isNearWhitePrimary = (() => {
        const clean = primaryHex.replace("#", "");
        if (clean.length !== 6) return false;
        const r = parseInt(clean.slice(0, 2), 16);
        const g = parseInt(clean.slice(2, 4), 16);
        const b = parseInt(clean.slice(4, 6), 16);
        if (isNaN(r) || isNaN(g) || isNaN(b)) return false;
        return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.85;
    })();

    // #2 Dynamic Full-Site Club Colour Theme (HSL CSS Variable Sync with Accessibility Clamping)
    const dynamicBrandTokens = (() => {
        const clean = primaryHex.replace("#", "").trim();
        if (clean.length !== 6) return null;
        const rRaw = parseInt(clean.slice(0, 2), 16);
        const gRaw = parseInt(clean.slice(2, 4), 16);
        const bRaw = parseInt(clean.slice(4, 6), 16);
        if (isNaN(rRaw) || isNaN(gRaw) || isNaN(bRaw)) return null;

        const lum = (0.299 * rRaw + 0.587 * gRaw + 0.114 * bRaw) / 255;
        // If club kit is pure white / very pale grey, fall back to crisp royal slate navy so buttons & text stay 100% readable
        if (lum > 0.88 && Math.max(rRaw, gRaw, bRaw) - Math.min(rRaw, gRaw, bRaw) < 35) {
            return {
                lightBrand: "222 47% 24%",
                lightHover: "222 47% 18%",
                lightSubtle: "222 35% 94%",
                darkBrand: "217 85% 60%",
                darkHover: "217 85% 53%",
                darkSubtle: "217 45% 20%",
            };
        }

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
        const sPct = Math.round(Math.max(s * 100, max === min ? 0 : 42));
        // Clamp lightness so white text on buttons & coloured text on white cards always pass contrast
        const lightL = Math.round(Math.min(48, Math.max(24, l * 100)));
        const darkL = Math.round(Math.min(64, Math.max(48, l * 100)));

        return {
            lightBrand: `${hDeg} ${sPct}% ${lightL}%`,
            lightHover: `${hDeg} ${sPct}% ${Math.max(16, lightL - 7)}%`,
            lightSubtle: `${hDeg} ${Math.min(60, sPct)}% 95%`,
            darkBrand: `${hDeg} ${Math.max(50, sPct)}% ${darkL}%`,
            darkHover: `${hDeg} ${Math.max(50, sPct)}% ${Math.max(38, darkL - 7)}%`,
            darkSubtle: `${hDeg} ${Math.min(50, sPct)}% 18%`,
        };
    })();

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
                    ${dynamicBrandTokens ? `
                    :root {
                        --primary: ${dynamicBrandTokens.lightBrand};
                        --cf-brand: ${dynamicBrandTokens.lightBrand};
                        --cf-brand-hover: ${dynamicBrandTokens.lightHover};
                        --cf-brand-subtle: ${dynamicBrandTokens.lightSubtle};
                        --cf-brand-foreground: 0 0% 100%;
                    }
                    .dark {
                        --primary: ${dynamicBrandTokens.darkBrand};
                        --cf-brand: ${dynamicBrandTokens.darkBrand};
                        --cf-brand-hover: ${dynamicBrandTokens.darkHover};
                        --cf-brand-subtle: ${dynamicBrandTokens.darkSubtle};
                        --cf-brand-foreground: 0 0% 100%;
                    }
                    ` : ""}
                    .bg-red-600 { background-color: ${settings.primaryColor} !important; color: ${isLightPrimary ? "#0f172a" : "#ffffff"} !important; ${isNearWhitePrimary ? "border: 1px solid #cbd5e1 !important;" : ""} }
                    .hover\\:bg-red-700:hover { background-color: ${getDarkerColor(settings.primaryColor, isNearWhitePrimary ? 8 : 15)} !important; color: ${isLightPrimary ? "#0f172a" : "#ffffff"} !important; }
                    .text-red-600, .text-red-500 { color: ${isNearWhitePrimary ? "#0f172a" : settings.primaryColor} !important; }
                    .border-red-500, .border-red-600 { border-color: ${isNearWhitePrimary ? "#94a3b8" : settings.primaryColor} !important; }
                    .focus\\:ring-red-500:focus, .focus-visible\\:ring-red-500:focus-visible { --tw-ring-color: ${isNearWhitePrimary ? "#64748b" : settings.primaryColor} !important; }
                    .shadow-red-900\\/50 { --tw-shadow-color: ${settings.primaryColor}40 !important; }
                `}} />
            )}
            {children}
        </ClubContext.Provider>
    );
}

export function useClub() {
    const context = useContext(ClubContext);
    if (context === undefined) {
        throw new Error("useClub must be used within a ClubProvider");
    }
    return context;
}

