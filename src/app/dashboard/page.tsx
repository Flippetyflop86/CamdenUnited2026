"use client";

import { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Match, Player } from "@/types";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
    Users,
    Trophy,
    CalendarDays,
    RefreshCw,
    Check,
    Clock,
    Shield,
    ShieldAlert,
    Shirt,
    Target,
    MapPin,
    Award,
    AlertCircle,
    CheckCircle2,
    Calendar,
    Copy,
    ArrowRight,
    Sparkles,
    Zap,
    Flame,
    Home,
    Plane,
    HeartPulse,
    ShieldHalf,
    Link2,
    Share2,
    Plus,
    Minus,
    Loader2,
    X
} from "lucide-react";
import { useClub, getAccessibleClubPalette } from "@/context/club-context";
import { useAuth } from "@/context/auth-context";
import { canAccessSubsPayments } from "@/lib/feature-flags";
import { supabase, fetchScopedMatchPlayerStats } from "@/lib/supabase";
import { formatPlayerName, isFormerPlayer, evaluatePlayerAutoReturn } from "@/lib/utils";
import {
    parseStatTextString,
    buildMatchScoreline,
    formatClubScoreline,
    parseMatchScoreline,
    extractLineupFromRawNotes
} from "@/lib/match-stats-sync";
import { calculateMeetTime, resolveFixtureKickoffTime, resolveFullMatchAddress } from "@/lib/whatsapp-utils";
import { WeeklyFootballCalendar } from "@/components/calendar/WeeklyFootballCalendar";
import { trackAnalyticsEvent } from "@/lib/analytics";
import {
    SocialGraphicModal,
    SocialGraphicVariant,
} from "@/components/social/social-graphic-modal";

type MatchRsvpCounts = {
    available: number;
    maybe: number;
    unavailable: number;
    total: number;
};

type DashboardMatch = Match & {
    rawNotes?: string;
    motm?: string;
    eventToken?: string;
    rsvpCounts?: MatchRsvpCounts;
    respondedPlayerIds?: string[];
};

type StandingsRow = {
    position: number;
    team_name: string;
    played: number;
    won: number;
    drawn: number;
    lost: number;
    goals_for?: number;
    goals_against?: number;
    goal_difference: number;
    points: number;
    is_our_club?: boolean;
    form?: ("W" | "D" | "L")[];
};

export default function DashboardPage() {
    const router = useRouter();
    const { settings, updateSettings, activeSquad } = useClub();
    const { clubId, user } = useAuth();
    const hasPrivatePaymentsAccess = canAccessSubsPayments(user?.email);

    const [matches, setMatches] = useState<DashboardMatch[]>([]);
    const [players, setPlayers] = useState<Player[]>([]);
    const [matchPlayerStats, setMatchPlayerStats] = useState<any[]>([]);
    const [nextMatch, setNextMatch] = useState<DashboardMatch | null>(null);
    const [isSyncing, setIsSyncing] = useState(false);
    const [timeLeft, setTimeLeft] = useState<{ days: number; hours: number; minutes: number } | null>(null);

    const [trainingSessions, setTrainingSessions] = useState<any[]>([]);
    const [paymentRequests, setPaymentRequests] = useState<any[]>([]);
    const [dismissedPriorities, setDismissedPriorities] = useState<string[]>([]);
    const [standingsTable, setStandingsTable] = useState<StandingsRow[]>([]);
    const [hasLeagueTeamsInDb, setHasLeagueTeamsInDb] = useState<boolean>(false);
    const [isInitialLoaded, setIsInitialLoaded] = useState<boolean>(false);
    const [copiedWhatsApp, setCopiedWhatsApp] = useState<"match" | "training" | null>(null);
    const [copiedRsvpLink, setCopiedRsvpLink] = useState<"match" | "training" | null>(null);
    const [copiedChaseNudge, setCopiedChaseNudge] = useState<boolean>(false);
    const [copiedRefPack, setCopiedRefPack] = useState<boolean>(false);
    const [hideSetupChecklist, setHideSetupChecklist] = useState<boolean>(false);
    const [oppositionTeams, setOppositionTeams] = useState<any[]>([]);
    const [leagueTeams, setLeagueTeams] = useState<any[]>([]);
    const [savedXis, setSavedXis] = useState<any[]>([]);
    const [isWelcomeArrival, setIsWelcomeArrival] = useState<boolean>(false);
    const [celebrationBanner, setCelebrationBanner] = useState<{ title: string; subtitle: string } | null>(null);

    // #6 Full-Time Whistle quick post-match logger state
    const [ftMatchId, setFtMatchId] = useState<string | null>(null);
    const [ftOurGoals, setFtOurGoals] = useState<number>(0);
    const [ftOppGoals, setFtOppGoals] = useState<number>(0);
    const [ftGoalscorers, setFtGoalscorers] = useState<string>("");
    const [ftAssists, setFtAssists] = useState<string>("");
    const [ftMotm, setFtMotm] = useState<string>("");
    const [isSavingFtResult, setIsSavingFtResult] = useState<boolean>(false);
    const [dismissedFtMatchIds, setDismissedFtMatchIds] = useState<string[]>([]);
    const [justLoggedMatchId, setJustLoggedMatchId] = useState<string | null>(null);

    // #9 1-Tap Confirm This Week's Training state
    const [isConfirmingWeeklyTraining, setIsConfirmingWeeklyTraining] = useState<boolean>(false);

    // #16 & #17 9:16 Social Graphic Modal state
    const [socialModalOpen, setSocialModalOpen] = useState<boolean>(false);
    const [socialModalVariant, setSocialModalVariant] = useState<SocialGraphicVariant>("full_time");
    const [socialTargetMatchId, setSocialTargetMatchId] = useState<string | null>(null);

    // Tunnel Walkout Grand Finale Toast state
    const [dugoutWalkoutToast, setDugoutWalkoutToast] = useState<{
        clubName: string;
        gafferTitle: string;
        primaryColor: string;
        logo: string | null;
    } | null>(null);

    useEffect(() => {
        if (typeof window === "undefined") return;
        let autoHideTimer: ReturnType<typeof setTimeout> | null = null;
        try {
            const params = new URLSearchParams(window.location.search);
            const hasWelcome = params.get("welcome") === "1";
            const hasWalkout = params.get("walkout") === "1";

            if (hasWelcome) {
                setIsWelcomeArrival(true);
                params.delete("welcome");
            }
            if (hasWalkout) {
                params.delete("walkout");
            }
            if (hasWelcome || hasWalkout) {
                const cleanSearch = params.toString();
                const nextUrl = `${window.location.pathname}${cleanSearch ? `?${cleanSearch}` : ""}`;
                window.history.replaceState({}, "", nextUrl);
            }

            const rawToast = sessionStorage.getItem("clubflow_dugout_walkout_toast");
            if (rawToast || hasWalkout) {
                sessionStorage.removeItem("clubflow_dugout_walkout_toast");
                const parsed = rawToast ? JSON.parse(rawToast) : {};
                const roleLower = String(parsed?.role || settings.onboardingRole || "").toLowerCase();
                let gafferTitle = "Gaffer";
                if (roleLower.includes("secretar")) gafferTitle = "Secretary";
                else if (roleLower.includes("chair")) gafferTitle = "Chair";
                else if (roleLower.includes("coach") && !roleLower.includes("manager")) gafferTitle = "Coach";

                setDugoutWalkoutToast({
                    clubName: String(parsed?.clubName || settings.name || "Your Club"),
                    gafferTitle,
                    primaryColor: String(parsed?.primaryColor || settings.primaryColor || "#e11d48"),
                    logo: parsed?.logo || settings.logo || null,
                });

                autoHideTimer = setTimeout(() => {
                    setDugoutWalkoutToast(null);
                }, 8500);
            }
        } catch {}

        return () => {
            if (autoHideTimer) clearTimeout(autoHideTimer);
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => {
        if (!clubId) return;
        supabase
            .from("opposition_teams")
            .select("*")
            .eq("club_id", clubId)
            .then(({ data }) => {
                if (data) setOppositionTeams(data);
            });
        supabase
            .from("league_teams")
            .select("*")
            .eq("club_id", clubId)
            .then(({ data }) => {
                if (data) {
                    setLeagueTeams(data);
                    if (data.length > 0) setHasLeagueTeamsInDb(true);
                }
            });
    }, [clubId]);

    useEffect(() => {
        if (typeof window === "undefined") return;
        const key = clubId ? `clubflow_setup_checklist_dismissed_${clubId}` : "clubflow_setup_checklist_dismissed";
        if (localStorage.getItem(key) === "true") {
            setHideSetupChecklist(true);
        }
    }, [clubId]);

    const handleDismissSetupChecklist = () => {
        setHideSetupChecklist(true);
        if (typeof window !== "undefined") {
            const key = clubId ? `clubflow_setup_checklist_dismissed_${clubId}` : "clubflow_setup_checklist_dismissed";
            localStorage.setItem(key, "true");
        }
    };

    // Load standings table from localStorage, settings, or Supabase LEAGUE_TABLE_CACHE
    useEffect(() => {
        if (typeof window === "undefined") return;
        const normalizeRows = (rows: any[]): StandingsRow[] =>
            rows
                .filter((r) => r && (r.team_name || r.team))
                .map((r, idx) => ({
                    position: Number(r.position ?? r.pos ?? idx + 1),
                    team_name: String(r.team_name || r.team || "Club"),
                    played: Number(r.played ?? 0),
                    won: Number(r.won ?? 0),
                    drawn: Number(r.drawn ?? 0),
                    lost: Number(r.lost ?? 0),
                    goals_for: Number(r.goals_for ?? r.gf ?? 0),
                    goals_against: Number(r.goals_against ?? r.ga ?? 0),
                    goal_difference: Number(r.goal_difference ?? r.gd ?? 0),
                    points: Number(r.points ?? r.pts ?? 0),
                    is_our_club: Boolean(r.is_our_club),
                    form: Array.isArray(r.form) ? r.form : undefined,
                }));

        const loadStandings = async () => {
            if (!clubId) {
                setStandingsTable([]);
                return;
            }
            try {
                const scopedKey = `clubflow_league_table_${clubId}`;
                const raw = localStorage.getItem(scopedKey);
                if (raw) {
                    const parsed = JSON.parse(raw);
                    if (Array.isArray(parsed) && parsed.length > 0) {
                        const normalized = normalizeRows(parsed);
                        if (normalized.length > 0) {
                            setStandingsTable(normalized);
                            return;
                        }
                    }
                }
                if (
                    settings.lastImportHistory?.leagueTable &&
                    Array.isArray(settings.lastImportHistory.leagueTable) &&
                    settings.lastImportHistory.leagueTable.length > 0
                ) {
                    const normalized = normalizeRows(settings.lastImportHistory.leagueTable);
                    if (normalized.length > 0) {
                        setStandingsTable(normalized);
                        localStorage.setItem(scopedKey, JSON.stringify(normalized));
                        return;
                    }
                }

                // Fallback 1: Check Supabase documents for LEAGUE_TABLE_CACHE
                let docQuery = supabase
                    .from("documents")
                    .select("url")
                    .eq("category", "LEAGUE_TABLE_CACHE");
                if (clubId) {
                    docQuery = docQuery.eq("club_id", clubId);
                }
                const { data: docData } = await docQuery.maybeSingle();
                if (docData?.url) {
                    const parsedDoc = JSON.parse(docData.url);
                    const rows = Array.isArray(parsedDoc)
                        ? parsedDoc
                        : Array.isArray(parsedDoc?.standings)
                        ? parsedDoc.standings
                        : [];
                    if (rows.length > 0) {
                        const normalized = normalizeRows(rows);
                        if (normalized.length > 0) {
                            setStandingsTable(normalized);
                            localStorage.setItem(scopedKey, JSON.stringify(normalized));
                            return;
                        }
                    }
                }

                // Fallback 2: Check if league_teams have already been populated in Supabase
                let teamsQuery = supabase
                    .from("league_teams")
                    .select("id", { count: "exact", head: true });
                if (clubId) {
                    teamsQuery = teamsQuery.eq("club_id", clubId);
                }
                const { count } = await teamsQuery;
                if ((count || 0) > 0) {
                    setHasLeagueTeamsInDb(true);
                }
            } catch (e) {
                // Ignore parse error
            }
        };
        loadStandings();
    }, [clubId, settings.lastImportHistory]);

    useEffect(() => {
        fetchData();

        if (typeof window !== "undefined") {
            const today = new Date().toISOString().split("T")[0];
            const priorityKey = clubId
                ? `clubflow_dismissed_priorities_${clubId}_${today}`
                : `clubflow_dismissed_priorities_${today}`;
            const saved = localStorage.getItem(priorityKey);
            if (saved) {
                try {
                    setDismissedPriorities(JSON.parse(saved));
                } catch (e) {}
            } else {
                setDismissedPriorities([]);
            }
        }

        const clubFilter = clubId ? `club_id=eq.${clubId}` : undefined;
        const channels = [
            supabase.channel(`dashboard:matches:${clubId || 'default'}`).on('postgres_changes', { event: '*', schema: 'public', table: 'matches', ...(clubFilter ? { filter: clubFilter } : {}) }, fetchMatches),
            supabase.channel(`dashboard:players:${clubId || 'default'}`).on('postgres_changes', { event: '*', schema: 'public', table: 'players', ...(clubFilter ? { filter: clubFilter } : {}) }, fetchSquad),
            supabase.channel(`dashboard:training:${clubId || 'default'}`).on('postgres_changes', { event: '*', schema: 'public', table: 'training_sessions', ...(clubFilter ? { filter: clubFilter } : {}) }, fetchTrainingSessions),
            supabase.channel(`dashboard:xis:${clubId || 'default'}`).on('postgres_changes', { event: '*', schema: 'public', table: 'matchday_xis', ...(clubFilter ? { filter: clubFilter } : {}) }, fetchSavedLineups)
        ];

        channels.forEach(channel => channel.subscribe());

        return () => {
            channels.forEach(channel => supabase.removeChannel(channel));
        };
    }, [clubId]);

    useEffect(() => {
        if (!nextMatch) return;
        const calculateTimeLeft = () => {
            const ko = resolveFixtureKickoffTime(nextMatch.date, nextMatch.time);
            const matchDateTime = new Date(`${nextMatch.date}T${ko}:00`);
            const difference = matchDateTime.getTime() - new Date().getTime();
            if (difference <= 0) {
                setTimeLeft(null);
                return;
            }
            setTimeLeft({
                days: Math.floor(difference / (1000 * 60 * 60 * 24)),
                hours: Math.floor((difference / (1000 * 60 * 60)) % 24),
                minutes: Math.floor((difference / 1000 / 60) % 60)
            });
        };
        calculateTimeLeft();
        const timer = setInterval(calculateTimeLeft, 30000);
        return () => clearInterval(timer);
    }, [nextMatch]);

    const fetchData = async () => {
        const tasks: Promise<any>[] = [
            fetchMatches(),
            fetchSquad(),
            fetchMatchPlayerStats(),
            fetchTrainingSessions(),
            fetchSavedLineups(),
        ];
        if (hasPrivatePaymentsAccess) {
            tasks.push(fetchPaymentRequests());
        }
        await Promise.allSettled(tasks);
        setIsInitialLoaded(true);
    };

    const fetchSavedLineups = async () => {
        const { data } = await supabase.from("matchday_xis").select("id, formation, starters, substitutes").limit(10);
        if (data) setSavedXis(data);
    };

    useEffect(() => {
        if (hasPrivatePaymentsAccess) {
            fetchPaymentRequests();
        } else {
            setPaymentRequests([]);
        }
    }, [clubId, hasPrivatePaymentsAccess]);

    const fetchMatchPlayerStats = async () => {
        const data = await fetchScopedMatchPlayerStats();
        setMatchPlayerStats(data);
    };

    const fetchTrainingSessions = async () => {
        const { data } = await supabase.from('training_sessions').select('*');
        if (data) setTrainingSessions(data);
    };

    const fetchPaymentRequests = async () => {
        const { data } = await supabase.from('player_payment_requests').select('*');
        if (data) setPaymentRequests(data);
    };

    const fetchMatches = async () => {
        const { data } = await supabase.from('matches').select('*');
        if (data) {
            const loadedMatches = data.map((m: any) => {
                const rawNotes = m.notes || "";
                const locationMatch = rawNotes.match(/\[Location: (.*?)\]/);
                const rawLocation = locationMatch ? locationMatch[1] : "";
                const location = resolveFullMatchAddress({
                    isHome: Boolean(m.is_home),
                    opponent: m.opponent,
                    location: rawLocation,
                    rawNotes,
                    homeGround: settings.homeGround,
                    defaultStadiumAddress: settings.matchdayConfirmDefaults?.stadiumAddress,
                    clubName: settings.name
                });

                const surfaceMatch = rawNotes.match(/\[Surface: (.*?)\]/);
                const surface = surfaceMatch ? surfaceMatch[1] : "4G";

                const motmMatch = rawNotes.match(/\[MOTM:\s*(.*?)\]/i);
                const motm = motmMatch ? motmMatch[1].trim() : undefined;

                // Parse public 1-tap RSVP responses stored in [AVAILABILITY: [...]]
                const rsvpCounts: MatchRsvpCounts = {
                    available: 0,
                    maybe: 0,
                    unavailable: 0,
                    total: 0,
                };
                const respondedPlayerIds: string[] = [];
                const availabilityMatch = rawNotes.match(/\[AVAILABILITY:\s*(\[[\s\S]*?\])\s*\]/);
                if (availabilityMatch?.[1]) {
                    try {
                        const parsedRsvps = JSON.parse(availabilityMatch[1]);
                        if (Array.isArray(parsedRsvps)) {
                            parsedRsvps.forEach((entry: any) => {
                                if (entry?.playerId) respondedPlayerIds.push(String(entry.playerId));
                                if (entry?.status === "Available") rsvpCounts.available += 1;
                                else if (entry?.status === "Maybe") rsvpCounts.maybe += 1;
                                else if (entry?.status === "Unavailable") rsvpCounts.unavailable += 1;
                            });
                            rsvpCounts.total =
                                rsvpCounts.available + rsvpCounts.maybe + rsvpCounts.unavailable;
                        }
                    } catch {}
                }

                let cleanNotes = rawNotes;
                if (cleanNotes.includes("[Lineup: ")) {
                    const endIdx = cleanNotes.indexOf("}]");
                    if (endIdx !== -1) {
                        cleanNotes = cleanNotes.substring(endIdx + 2);
                    }
                }
                cleanNotes = cleanNotes
                    .replace(/\[AVAILABILITY:\s*\[[\s\S]*?\]\s*\]\n?/g, "")
                    .replace(/\[Location: .*?\]\n?/g, "")
                    .replace(/\[Surface: .*?\]\n?/g, "")
                    .replace(/\[MOTM:.*?\]\n?/gi, "")
                    .trim();

                const normalizedTime = resolveFixtureKickoffTime(m.date, m.time);
                if (normalizedTime !== (m.time || "").trim().slice(0, 5)) {
                    supabase.from('matches').update({ time: normalizedTime }).eq('id', m.id).then(() => {});
                }

                return {
                    id: m.id,
                    eventToken: m.event_token || m.id,
                    date: m.date,
                    time: normalizedTime,
                    opponent: m.opponent,
                    isHome: m.is_home,
                    competition: m.competition,
                    scoreline: m.scoreline,
                    result: m.result,
                    goalscorers: m.goalscorers,
                    assists: m.assists,
                    notes: cleanNotes,
                    rawNotes,
                    motm,
                    rsvpCounts,
                    respondedPlayerIds,
                    surface,
                    location
                };
            });
            setMatches(loadedMatches);

            const todayStr = new Date().toISOString().split("T")[0];
            const upcoming = loadedMatches
                .filter(m => m.result === "Pending" && m.date >= todayStr)
                .sort((a, b) => a.date.localeCompare(b.date));

            setNextMatch(upcoming[0] || null);
        }
    };

    const fetchSquad = async () => {
        const [{ data }, { data: mRows }] = await Promise.all([
            supabase
                .from('players')
                .select('id, first_name, last_name, position, squad, image_url, date_of_birth, appearances, goals, assists, nickname, use_nickname, medical_status, holiday_end, is_contracted, contract_end_date, weight, height, notes'),
            supabase.from('matches').select('date, result, competition'),
        ]);

        const todayIso = new Date().toISOString().split("T")[0];
        const completedCompetitiveDates = (mRows || [])
            .filter((m: any) => {
                if (!m.result || m.result === "Pending") return false;
                const comp = String(m.competition || "").toLowerCase();
                return !comp.includes("friendly") && !comp.includes("trial") && !comp.includes("pre-season");
            })
            .map((m: any) => String(m.date || "").slice(0, 10))
            .filter(Boolean);

        if (data) {
            const filteredPlayers = data.filter((p: any) => !isFormerPlayer(p));

            const mapped: Player[] = filteredPlayers.map((p: any) => {
                const autoEval = evaluatePlayerAutoReturn({
                    medicalStatus: p.medical_status,
                    notes: p.notes,
                    holidayEnd: p.holiday_end,
                    todayIso,
                    completedCompetitiveMatchDates: completedCompetitiveDates,
                });
                if (autoEval.shouldAutoClear) {
                    supabase
                        .from("players")
                        .update({
                            medical_status: "Available",
                            availability: true,
                            notes: autoEval.cleanedNotes,
                            holiday_start: null,
                            holiday_end: null,
                        })
                        .eq("id", p.id)
                        .then(() => {});
                }
                const effectiveStatus = autoEval.shouldAutoClear
                    ? "Available"
                    : p.medical_status || "Available";

                const matchInjury = p.notes ? p.notes.match(/\[INJURY:(.*?)\]/) : null;
                const injuryType = matchInjury ? matchInjury[1] : undefined;

                const matchDuration = p.notes ? p.notes.match(/\[OUT_DURATION:(.*?)\]/) : null;
                const injuryDuration = matchDuration ? matchDuration[1] : undefined;

                const matchSuspensionReason = p.notes ? p.notes.match(/\[SUSPENSION_REASON:(.*?)\]/) : null;
                const suspensionReason = matchSuspensionReason ? matchSuspensionReason[1] : undefined;

                const matchSuspensionDuration = p.notes ? p.notes.match(/\[SUSPENSION_DURATION:(.*?)\]/) : null;
                const suspensionDuration =
                    effectiveStatus === "Suspended"
                        ? autoEval.suspensionProgressLabel ||
                          (matchSuspensionDuration ? matchSuspensionDuration[1] : undefined)
                        : undefined;

                return {
                    id: p.id,
                    firstName: p.first_name,
                    lastName: p.last_name,
                    position: p.position,
                    squad: p.squad,
                    squadNumber: 0,
                    age: 0,
                    nationality: "",
                    dateOfBirth: p.date_of_birth,
                    medicalStatus: effectiveStatus,
                    contractExpiry: p.contract_end_date || "",
                    availability: effectiveStatus === "Available",
                    appearances: p.appearances || 0,
                    goals: p.goals || 0,
                    assists: p.assists || 0,
                    nickname: p.nickname || "",
                    useNickname: p.use_nickname || false,
                    imageUrl: p.image_url,
                    injuryType,
                    injuryDuration,
                    suspensionReason,
                    suspensionDuration
                };
            });
            setPlayers(mapped);
        }
    };

    const syncFixturesForDashboard = async (
        targetUrl: string,
        teamPageUrl?: string | null,
        divisionHint?: string,
        inlineMatches?: any[]
    ) => {
        if (!targetUrl || !clubId) return;
        try {
            const fixRes = await fetch('/api/sync-fixtures', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    url: targetUrl,
                    teamPageUrl: teamPageUrl || undefined,
                    divisionHint: divisionHint || settings.defaultCompetition || undefined,
                    clubName: settings.name || 'ClubFlow',
                    clubId,
                }),
            });
            const fixData = await fixRes.json().catch(() => null);
            const incoming = [
                ...(Array.isArray(fixData?.matches) ? fixData.matches : []),
                ...(Array.isArray(inlineMatches) ? inlineMatches : []),
            ];
            if (incoming.length === 0) return;

            const { data: existingRows } = await supabase
                .from('matches')
                .select('id, date, opponent, result, scoreline')
                .eq('club_id', clubId);

            const normOpp = (s: string) =>
                String(s || '')
                    .toLowerCase()
                    .replace(/\b(fc|afc|1st|first|xi)\b/gi, '')
                    .replace(/[^a-z0-9]/g, '')
                    .trim();

            const existingMap = new Map<string, any>();
            for (const em of existingRows || []) {
                const k = `${em.date}__${normOpp(em.opponent) || String(em.opponent || '').toLowerCase().trim()}`;
                existingMap.set(k, em);
            }

            const compFallback = settings.defaultCompetition || divisionHint || 'League';
            const toInsert: any[] = [];
            const toUpdate: Array<{ id: string; result: string; scoreline: string }> = [];

            for (const m of incoming) {
                if (!m?.date || !m?.opponent) continue;
                const k = `${m.date}__${normOpp(m.opponent) || String(m.opponent).toLowerCase().trim()}`;
                const ex = existingMap.get(k);
                if (!ex) {
                    existingMap.set(k, m);
                    toInsert.push({
                        club_id: clubId,
                        date: m.date,
                        time: m.time || '15:00',
                        opponent: m.opponent,
                        is_home: Boolean(m.is_home),
                        result: m.result || 'Pending',
                        scoreline: m.scoreline || null,
                        competition:
                            m.competition === 'League' && compFallback
                                ? compFallback
                                : m.competition || compFallback,
                        notes: m.notes || null,
                    });
                } else if (
                    m.scoreline &&
                    m.result &&
                    m.result !== 'Pending' &&
                    (!ex.scoreline || ex.result === 'Pending')
                ) {
                    toUpdate.push({
                        id: ex.id,
                        result: m.result,
                        scoreline: m.scoreline,
                    });
                }
            }

            if (toInsert.length > 0) {
                await supabase.from('matches').insert(toInsert);
            }
            for (const u of toUpdate) {
                await supabase
                    .from('matches')
                    .update({ result: u.result, scoreline: u.scoreline })
                    .eq('id', u.id);
            }
            if (toInsert.length > 0 || toUpdate.length > 0) {
                await fetchMatches();
            }
        } catch {}
    };

    // Auto-backfill fixtures on Dashboard if club already connected a leagueUrl and matches are currently empty
    useEffect(() => {
        if (!isInitialLoaded || !clubId || !settings.leagueUrl || matches.length > 0 || typeof window === 'undefined') {
            return;
        }
        const guardKey = `clubflow_auto_fix_backfill_${clubId}`;
        if (sessionStorage.getItem(guardKey) === '1') return;
        sessionStorage.setItem(guardKey, '1');
        syncFixturesForDashboard(settings.leagueUrl);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isInitialLoaded, clubId, settings.leagueUrl, matches.length]);

    const syncLeague = async () => {
        if (!settings.leagueUrl) return;
        setIsSyncing(true);
        try {
            const res = await fetch('/api/sync-league', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    url: settings.leagueUrl,
                    clubName: settings.name,
                    clubId,
                    divisionHint: settings.defaultCompetition || undefined,
                })
            });
            const data = await res.json();
            if (data.success) {
                if (Array.isArray(data.standings) && data.standings.length > 0) {
                    setStandingsTable(data.standings);
                    const tableJson = JSON.stringify(data.standings);
                    if (clubId) {
                        localStorage.setItem(`clubflow_league_table_${clubId}`, tableJson);
                    }
                    await updateSettings({
                        leaguePosition: data.position || settings.leaguePosition,
                        lastImportHistory: {
                            ...(settings.lastImportHistory || {}),
                            leagueTable: data.standings,
                            leagueTableSyncedAt: new Date().toISOString()
                        }
                    });
                } else if (data.position) {
                    await updateSettings({ leaguePosition: data.position });
                }
                await syncFixturesForDashboard(
                    data.resolvedUrl || settings.leagueUrl,
                    data.teamPageUrl,
                    data.leagueName,
                    data.matches
                );
            }
        } catch (e) {
            console.error(e);
        } finally {
            setIsSyncing(false);
        }
    };

    // Helper: Fuzzy match team name against league standings to get #position
    const getTeamLeaguePos = (teamName?: string): number | null => {
        if (!teamName || standingsTable.length === 0) return null;
        const clean = (s: string) =>
            (s || "")
                .toLowerCase()
                .replace(/\b(fc|afc|united|utd|city|town|athletic|ath|rovers|wanderers|albion|sc|1st|first|xi|reserves|res)\b/gi, "")
                .replace(/[^a-z0-9]/g, "")
                .trim();
        const target = clean(teamName);
        if (!target) return null;
        const exact = standingsTable.find(r => (r.team_name || "").toLowerCase().trim() === teamName.toLowerCase().trim());
        if (exact) return exact.position;
        const fuzzy = standingsTable.find(r => {
            const c = clean(r.team_name || "");
            return c && (c === target || c.includes(target) || target.includes(c));
        });
        return fuzzy ? fuzzy.position : null;
    };

    const formatDate = (dateStr?: string) => {
        if (!dateStr) return "";
        return new Date(dateStr + "T12:00:00").toLocaleDateString("en-GB", {
            weekday: "short",
            day: "numeric",
            month: "short"
        });
    };

    const ordinal = (pos: number) => {
        const j = pos % 10, k = pos % 100;
        if (j === 1 && k !== 11) return `${pos}st`;
        if (j === 2 && k !== 12) return `${pos}nd`;
        if (j === 3 && k !== 13) return `${pos}rd`;
        return `${pos}th`;
    };

    const ourStandingsRow = useMemo(() => {
        return standingsTable.find(r => r.is_our_club) ||
            (settings.name ? standingsTable.find(r => (r.team_name || "").toLowerCase().includes(settings.name.toLowerCase())) : undefined);
    }, [standingsTable, settings.name]);

    const currentPosNumber = ourStandingsRow?.position || settings.leaguePosition || null;
    const displayLeaguePosition = currentPosNumber ? ordinal(currentPosNumber) : "Unranked";

    // 3-Row Mini League Table Slice around our club
    const miniTableRows = useMemo(() => {
        if (standingsTable.length === 0) return [];
        const sorted = [...standingsTable].sort((a, b) => a.position - b.position);
        const ourIdx = sorted.findIndex(r => r.is_our_club || (settings.name && (r.team_name || "").toLowerCase().includes(settings.name.toLowerCase())));
        if (ourIdx <= 0) return sorted.slice(0, 3);
        if (ourIdx >= sorted.length - 1) return sorted.slice(Math.max(0, sorted.length - 3));
        return sorted.slice(ourIdx - 1, ourIdx + 2);
    }, [standingsTable, settings.name]);

    // Availability & Unavailable Players (#2)
    const availablePlayers = players.filter(p => (p.medicalStatus || "Available") === "Available");
    const injuredPlayers = players.filter(p => p.medicalStatus === "Injured" || p.medicalStatus === "Doubtful");
    const suspendedPlayers = players.filter(p => p.medicalStatus === "Suspended");
    const holidayPlayers = players.filter(p => p.medicalStatus === "Holiday");
    const unavailablePlayers = [...injuredPlayers, ...suspendedPlayers, ...holidayPlayers];

    // Completed competitive matches + Home/Away Split (#4 + Addition #4)
    const completedMatches = useMemo(() => {
        return matches
            .filter(m => {
                if (!m.result || m.result === "Pending") return false;
                const comp = (m.competition || "").toLowerCase();
                return !comp.includes("friendly") && !comp.includes("pre-season") && !comp.includes("trial");
            })
            .sort((a, b) => b.date.localeCompare(a.date));
    }, [matches]);

    const lastMatch = useMemo(() => {
        const allCompleted = matches
            .filter(m => m.result && m.result !== "Pending")
            .sort((a, b) => b.date.localeCompare(a.date));
        return allCompleted[0] || null;
    }, [matches]);

    const homeAwayStats = useMemo(() => {
        const calc = (list: typeof completedMatches) => {
            const p = list.length;
            const w = list.filter(m => m.result === "Win").length;
            const d = list.filter(m => m.result === "Draw").length;
            const l = p - w - d;
            const pts = w * 3 + d;
            const ppg = p > 0 ? (pts / p).toFixed(2) : "0.00";
            let gf = 0;
            let ga = 0;
            list.forEach(m => {
                const parsed = parseMatchScoreline(m.scoreline, Boolean(m.isHome));
                if (parsed) {
                    gf += parsed.clubGoals;
                    ga += parsed.opponentGoals;
                }
            });
            const gd = gf - ga;
            return { p, w, d, l, pts, ppg, gf, ga, gd };
        };
        return {
            overall: calc(completedMatches),
            home: calc(completedMatches.filter(m => m.isHome)),
            away: calc(completedMatches.filter(m => !m.isHome))
        };
    }, [completedMatches]);

    // Recent 5 Form (chronological left-to-right)
    const recentForm = useMemo(() => {
        return [...completedMatches].slice(0, 5).reverse();
    }, [completedMatches]);

    // Next Training Session
    const nextTrainingSession = useMemo(() => {
        const todayStr = new Date().toISOString().split('T')[0];
        const upcoming = trainingSessions
            .filter(s => s.date >= todayStr)
            .sort((a, b) => a.date.localeCompare(b.date));
        return upcoming[0] || null;
    }, [trainingSessions]);

    // Season Leaderboards (#3): Top Scorer, Top Assists, Most MOTM (or G+A), Top Training Attendance %
    const leaderboards = useMemo(() => {
        // Build match lookup map (exclude friendlies/trials unless no competitive matches exist)
        const competitiveMatchIds = new Set<string>();
        const allMatchIds = new Set<string>();
        matches.forEach(m => {
            allMatchIds.add(m.id);
            const comp = (m.competition || "").toLowerCase();
            if (!comp.includes("friendly") && !comp.includes("pre-season") && !comp.includes("trial")) {
                competitiveMatchIds.add(m.id);
            }
        });
        const validMatchIds = competitiveMatchIds.size > 0 ? competitiveMatchIds : allMatchIds;

        // Track per-player stats aggregated across valid matches
        const statTotals = new Map<string, { goals: number; assists: number; apps: number }>();
        const matchesWithDbGoals = new Set<string>();
        const matchesWithDbAssists = new Set<string>();

        matchPlayerStats.forEach((s: any) => {
            if (!validMatchIds.has(s.match_id)) return;
            const cur = statTotals.get(s.player_id) || { goals: 0, assists: 0, apps: 0 };
            if (s.participation_type !== "UNUSED_SUB") {
                cur.apps += 1;
            }
            const g = Number(s.goals || 0);
            const a = Number(s.assists || 0);
            if (g > 0) matchesWithDbGoals.add(s.match_id);
            if (a > 0) matchesWithDbAssists.add(s.match_id);
            cur.goals += g;
            cur.assists += a;
            statTotals.set(s.player_id, cur);
        });

        // Also parse m.goalscorers and m.assists text strings for any match where match_player_stats didn't record them
        const simpleRefs = players.map(p => ({
            id: p.id,
            firstName: p.firstName,
            lastName: p.lastName,
            nickname: p.nickname,
            useNickname: p.useNickname
        }));

        matches.forEach(m => {
            if (!validMatchIds.has(m.id)) return;
            if (m.goalscorers && !matchesWithDbGoals.has(m.id)) {
                const parsedGoals = parseStatTextString(m.goalscorers, simpleRefs);
                parsedGoals.forEach(token => {
                    if (token.playerId) {
                        const cur = statTotals.get(token.playerId) || { goals: 0, assists: 0, apps: 0 };
                        cur.goals += token.count;
                        statTotals.set(token.playerId, cur);
                    }
                });
            }
            if (m.assists && !matchesWithDbAssists.has(m.id)) {
                const parsedAssists = parseStatTextString(m.assists, simpleRefs);
                parsedAssists.forEach(token => {
                    if (token.playerId) {
                        const cur = statTotals.get(token.playerId) || { goals: 0, assists: 0, apps: 0 };
                        cur.assists += token.count;
                        statTotals.set(token.playerId, cur);
                    }
                });
            }
        });

        const enrichedPlayers = players.map(p => {
            const st = statTotals.get(p.id);
            return {
                ...p,
                goals: st ? st.goals : (p.goals || 0),
                assists: st ? st.assists : (p.assists || 0),
                appearances: st ? st.apps : (p.appearances || 0)
            };
        });

        const topScorers = [...enrichedPlayers]
            .filter(p => (p.goals || 0) > 0)
            .sort((a, b) => (b.goals || 0) - (a.goals || 0) || (a.appearances || 0) - (b.appearances || 0));

        const topAssisters = [...enrichedPlayers]
            .filter(p => (p.assists || 0) > 0)
            .sort((a, b) => (b.assists || 0) - (a.assists || 0) || (a.appearances || 0) - (b.appearances || 0));

        const topContributors = [...enrichedPlayers]
            .map(p => ({ ...p, totalGA: (p.goals || 0) + (p.assists || 0) }))
            .filter(p => p.totalGA > 0)
            .sort((a, b) => b.totalGA - a.totalGA || (b.goals || 0) - (a.goals || 0));

        // Count MOTM from match notes [MOTM: ...]
        const motmCounts: Record<string, number> = {};
        matches.forEach(m => {
            if (m.motm) {
                motmCounts[m.motm] = (motmCounts[m.motm] || 0) + 1;
            }
        });
        const motmSorted = Object.entries(motmCounts).sort((a, b) => b[1] - a[1]);

        // Calculate per-player training attendance %
        const playerTrainingStats: { name: string; present: number; total: number; rate: number }[] = [];
        const sessionsWithAttendance = trainingSessions.filter(s => Array.isArray(s.attendance) && s.attendance.length > 0);
        if (sessionsWithAttendance.length > 0) {
            players.forEach(p => {
                let present = 0;
                let total = 0;
                sessionsWithAttendance.forEach(s => {
                    const rec = s.attendance.find((a: any) => a.player_id === p.id || a.playerId === p.id);
                    if (rec) {
                        total++;
                        if (rec.status === "Present" || rec.status === "Late") present++;
                    }
                });
                if (total > 0) {
                    playerTrainingStats.push({
                        name: formatPlayerName(p),
                        present,
                        total,
                        rate: Math.round((present / total) * 100)
                    });
                }
            });
            playerTrainingStats.sort((a, b) => b.rate - a.rate || b.present - a.present);
        }

        // Team average training attendance
        let teamTotalRates = 0;
        let teamSessionCount = 0;
        sessionsWithAttendance.forEach(s => {
            const pres = s.attendance.filter((a: any) => a.status === "Present" || a.status === "Late").length;
            teamTotalRates += (pres / s.attendance.length) * 100;
            teamSessionCount++;
        });
        const teamAvgAttendance = teamSessionCount > 0 ? Math.round(teamTotalRates / teamSessionCount) : 0;

        return {
            topScorer: topScorers[0] || null,
            secondScorer: topScorers[1] || null,
            topScorersList: topScorers.slice(0, 3),
            topAssister: topAssisters[0] || null,
            secondAssister: topAssisters[1] || null,
            topAssistersList: topAssisters.slice(0, 3),
            topContributor: topContributors[0] || null,
            secondContributor: topContributors[1] || null,
            topContributorsList: topContributors.slice(0, 3),
            topMotm: motmSorted[0] ? { name: motmSorted[0][0], count: motmSorted[0][1] } : null,
            secondMotm: motmSorted[1] ? { name: motmSorted[1][0], count: motmSorted[1][1] } : null,
            motmList: motmSorted.slice(0, 3).map(([name, count]) => ({ name, count })),
            topTrainingPlayer: playerTrainingStats[0] || null,
            trainingList: playerTrainingStats.slice(0, 3),
            teamAvgAttendance
        };
    }, [players, matches, matchPlayerStats, trainingSessions]);

    // Needs Attention / Action Items (#1)
    const todayStr = new Date().toISOString().split("T")[0];
    const overduePendingMatches = matches.filter(m => m.result === "Pending" && m.date < todayStr);
    const outstandingInvoices = paymentRequests.filter(r => r.status === "Unpaid" || r.status === "unpaid" || r.status === "Overdue");
    const totalOutstandingAmount = outstandingInvoices.reduce((sum, r) => sum + (r.amount || 0), 0);

    const handleDismissPriority = (id: string) => {
        const updated = [...dismissedPriorities, id];
        setDismissedPriorities(updated);
        const priorityKey = clubId
            ? `clubflow_dismissed_priorities_${clubId}_${todayStr}`
            : `clubflow_dismissed_priorities_${todayStr}`;
        localStorage.setItem(priorityKey, JSON.stringify(updated));
    };

    const isLeagueConnected =
        standingsTable.length > 0 ||
        hasLeagueTeamsInDb ||
        Boolean(settings.leagueUrl) ||
        Boolean(settings.leaguePosition && String(settings.leaguePosition) !== "N/A");

    const actionItems = useMemo(() => {
        const items: { id: string; label: string; sub: string; href: string; tone: "amber" | "rose" | "brand" }[] = [];

        if (overduePendingMatches.length > 0) {
            const latestOverdue = overduePendingMatches[0];
            items.push({
                id: `overdue_${latestOverdue.id}`,
                label: `Log result vs ${latestOverdue.opponent}`,
                sub: `Played ${formatDate(latestOverdue.date)} • Result still marked Pending`,
                href: "/matches",
                tone: "amber"
            });
        }

        if (nextMatch) {
            const hasSavedLineup = nextMatch.rawNotes?.includes("[Lineup: ");
            if (!hasSavedLineup) {
                items.push({
                    id: `xi_${nextMatch.id}`,
                    label: `Open Matchday Planner vs ${nextMatch.opponent}`,
                    sub: `${formatDate(nextMatch.date)} (${nextMatch.isHome ? "Home" : "Away"})`,
                    href: "/matchday-xi",
                    tone: "brand"
                });
            }
        }

        if (unavailablePlayers.length > 0) {
            items.push({
                id: "unavailable_players",
                label: `${unavailablePlayers.length} player${unavailablePlayers.length === 1 ? "" : "s"} unavailable for selection`,
                sub: `${injuredPlayers.length} injured/doubtful • ${suspendedPlayers.length} suspended • ${holidayPlayers.length} away`,
                href: "/squad",
                tone: "rose"
            });
        }

        if (hasPrivatePaymentsAccess && totalOutstandingAmount > 0) {
            items.push({
                id: "unpaid_subs",
                label: `£${totalOutstandingAmount} in unpaid player subs`,
                sub: `${outstandingInvoices.length} open payment request${outstandingInvoices.length === 1 ? "" : "s"}`,
                href: "/player-payments",
                tone: "amber"
            });
        }

        if (isInitialLoaded && !isLeagueConnected) {
            items.push({
                id: "connect_league",
                label: "Connect your League Table",
                sub: "Sync live standings & opposition league positions",
                href: "/league",
                tone: "brand"
            });
        }

        return items.filter(item => !dismissedPriorities.includes(item.id));
    }, [overduePendingMatches, nextMatch, unavailablePlayers.length, injuredPlayers.length, suspendedPlayers.length, holidayPlayers.length, hasPrivatePaymentsAccess, totalOutstandingAmount, outstandingInvoices.length, isInitialLoaded, isLeagueConnected, dismissedPriorities]);

    // 1-Tap WhatsApp Copy & Passwordless RSVP Link Helpers (#7)
    const getOrigin = () =>
        typeof window !== "undefined" ? window.location.origin : "https://www.clubflow.org.uk";

    const copyMatchForWhatsApp = async () => {
        if (!nextMatch) return;
        const fullVenueAddress = resolveFullMatchAddress({
            isHome: Boolean(nextMatch.isHome),
            opponent: nextMatch.opponent,
            location: nextMatch.location,
            rawNotes: nextMatch.rawNotes,
            homeGround: settings.homeGround,
            defaultStadiumAddress: settings.matchdayConfirmDefaults?.stadiumAddress,
            clubName: settings.name
        });
        const venueType = nextMatch.isHome ? "Home" : "Away";
        const meetOffset = nextMatch.isHome
            ? settings.homeMeetOffsetMinutes || 60
            : settings.awayMeetOffsetMinutes || 75;
        const meetTimeStr = nextMatch.time ? calculateMeetTime(nextMatch.time, -meetOffset) : "";
        const savedRules = (
            settings.matchdayRulesNote ||
            settings.matchdayConfirmDefaults?.pollAdditionalNotes ||
            ""
        ).trim();
        const rsvpUrl = `${getOrigin()}/respond/${nextMatch.eventToken || nextMatch.id}`;
        const text = [
            `⚽ *NEXT MATCH — ${(settings.name || "CLUBFLOW").toUpperCase()}*`,
            `🆚 *Opposition:* ${nextMatch.opponent} (${nextMatch.isHome ? "HOME" : "AWAY"})`,
            `🏆 *Competition:* ${nextMatch.competition || "League"}`,
            `📅 *Date:* ${formatDate(nextMatch.date)}`,
            `⏰ *Kick-Off:* ${nextMatch.time || "TBC"}${meetTimeStr ? ` (Meet ${meetTimeStr})` : ""}`,
            `📍 *Venue (${venueType}):* ${fullVenueAddress} (${nextMatch.surface || "4G"})`,
            savedRules ? `📌 *Note:* ${savedRules}` : "",
            ``,
            `👇 *Tap once to mark In / Maybe / Out (no login):*`,
            rsvpUrl
        ]
            .filter(Boolean)
            .join("\n");

        try {
            await navigator.clipboard.writeText(text);
            setCopiedWhatsApp("match");
            setTimeout(() => setCopiedWhatsApp(null), 2500);
        } catch (e) {}
    };

    const copyMatchRsvpLink = async () => {
        if (!nextMatch) return;
        const rsvpUrl = `${getOrigin()}/respond/${nextMatch.eventToken || nextMatch.id}`;
        const text = `⚽ *${settings.name || "ClubFlow"} vs ${nextMatch.opponent}* (${formatDate(nextMatch.date)} • ${nextMatch.time || "TBC"})\nTap to mark your availability (no login needed):\n${rsvpUrl}`;
        try {
            await navigator.clipboard.writeText(text);
            setCopiedRsvpLink("match");
            setTimeout(() => setCopiedRsvpLink(null), 2500);
        } catch {}
    };

    // #12 1-Tap "Chase Non-Responders" WhatsApp Nudge
    const nonResponderMatchPlayers = useMemo(() => {
        if (!nextMatch || players.length === 0) return [];
        const respondedSet = new Set(nextMatch.respondedPlayerIds || []);
        return availablePlayers.filter((p) => !respondedSet.has(p.id));
    }, [nextMatch, players.length, availablePlayers]);

    const copyChaseNonResponders = async () => {
        if (!nextMatch || nonResponderMatchPlayers.length === 0) return;
        const rsvpUrl = `${getOrigin()}/respond/${nextMatch.eventToken || nextMatch.id}`;
        const names = nonResponderMatchPlayers.map((p) => formatPlayerName(p)).join(", ");
        const text = [
            `⏳ *AVAILABILITY CHASE — ${(settings.name || "CLUBFLOW").toUpperCase()} vs ${nextMatch.opponent}* (${formatDate(nextMatch.date)})`,
            ``,
            `Still waiting on (${nonResponderMatchPlayers.length}): ${names}`,
            ``,
            `👇 Tap once to confirm In / Maybe / Out (takes 5 seconds, no login):`,
            rsvpUrl,
        ].join("\n");
        try {
            await navigator.clipboard.writeText(text);
            setCopiedChaseNudge(true);
            setTimeout(() => setCopiedChaseNudge(false), 2500);
        } catch {}
    };

    // #13 1-Click Away Secretary & Referee Match Confirmation Pack
    const copyRefAndOppositionConfirmation = async () => {
        if (!nextMatch) return;
        const fullVenueAddress = resolveFullMatchAddress({
            isHome: Boolean(nextMatch.isHome),
            opponent: nextMatch.opponent,
            location: nextMatch.location,
            rawNotes: nextMatch.rawNotes,
            homeGround: settings.homeGround,
            defaultStadiumAddress: settings.matchdayConfirmDefaults?.stadiumAddress,
            clubName: settings.name,
        });
        const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(fullVenueAddress)}`;
        const surfaceStr = nextMatch.surface || settings.preferredSurface || "4G";
        const footwearRule =
            /4g|3g|astro|artificial/i.test(surfaceStr)
                ? "Moulded studs / AG boots only (no metal studs)"
                : "Standard grass boots";
        const refFeeNote = settings.matchdayConfirmDefaults?.refFee
            ? `💷 *Match Official Fee:* ${settings.matchdayConfirmDefaults.refFee}${
                  settings.matchdayConfirmDefaults?.paymentMethod
                      ? ` (${settings.matchdayConfirmDefaults.paymentMethod})`
                      : ""
              }`
            : "";

        const describeHexColor = (hex?: string | null) => {
            const h = (hex || "").toLowerCase();
            if (!h) return "Club colours";
            if (h.includes("dc2626") || h.includes("e11d48") || h.includes("ef4444")) return "Red";
            if (h.includes("2563eb") || h.includes("1d4ed8")) return "Royal Blue";
            if (h.includes("0284c7") || h.includes("38bdf8")) return "Sky Blue";
            if (h.includes("16a34a") || h.includes("10b981")) return "Green";
            if (h.includes("eab308") || h.includes("f59e0b")) return "Yellow / Amber";
            if (h.includes("f8fafc") || h.includes("ffffff")) return "White";
            if (h.includes("0f172a") || h.includes("000000") || h.includes("1e293b")) return "Navy / Black";
            if (h.includes("7c2d12")) return "Claret";
            return hex || "Club colours";
        };

        const activeKitLabel = nextMatch.isHome
            ? describeHexColor(settings.homeKitShirt || settings.primaryColor)
            : describeHexColor(settings.awayKitShirt);
        const gkLabel = describeHexColor(settings.gkKitColor || "#10b981");

        const text = nextMatch.isHome
            ? [
                  `📋 *OFFICIAL MATCH CONFIRMATION — ${(settings.name || "HOME CLUB").toUpperCase()}*`,
                  ``,
                  `⚽ *Fixture:* ${settings.name || "Home"} vs ${nextMatch.opponent}`,
                  `🏆 *Competition:* ${nextMatch.competition || settings.defaultCompetition || "League"}`,
                  `📅 *Date:* ${formatDate(nextMatch.date)}`,
                  `⏰ *Kick-Off:* ${nextMatch.time || settings.defaultHomeKickOff || "15:00"}`,
                  `🏟️ *Venue:* ${fullVenueAddress}`,
                  `🗺️ *Google Maps:* ${mapsUrl}`,
                  `🌱 *Surface & Footwear:* ${surfaceStr} — ${footwearRule}`,
                  `👕 *${settings.name || "Home"} Kit:* ${activeKitLabel} Outfield / ${gkLabel} GK`,
                  refFeeNote,
                  ``,
                  `Please reply to confirm receipt & your team kit colours. Safe travels! 🤝`,
              ]
                  .filter(Boolean)
                  .join("\n")
            : [
                  `🚌 *AWAY MATCH TRAVEL & LOGISTICS — ${(settings.name || "CLUBFLOW").toUpperCase()}*`,
                  `⚽ *Fixture:* ${nextMatch.opponent} vs ${settings.name || "Away"}`,
                  `🏆 *Competition:* ${nextMatch.competition || "League"}`,
                  `📅 *Date:* ${formatDate(nextMatch.date)}`,
                  `⏰ *Kick-Off:* ${nextMatch.time || "TBC"} (Meet ${
                      nextMatch.time
                          ? calculateMeetTime(nextMatch.time, -(settings.awayMeetOffsetMinutes || 75))
                          : "TBC"
                  })`,
                  `📍 *Away Venue:* ${fullVenueAddress}`,
                  `🗺️ *Google Maps:* ${mapsUrl}`,
                  `👕 *Away Strip:* ${activeKitLabel} Outfield / ${gkLabel} GK`,
              ].join("\n");

        try {
            await navigator.clipboard.writeText(text);
            setCopiedRefPack(true);
            setTimeout(() => setCopiedRefPack(false), 2500);
        } catch {}
    };

    const copyTrainingForWhatsApp = async () => {
        if (!nextTrainingSession) return;
        const rsvpUrl = `${getOrigin()}/respond/${nextTrainingSession.event_token || nextTrainingSession.id}`;
        const text = [
            `🏃 *NEXT TRAINING — ${(settings.name || "CLUBFLOW").toUpperCase()}*`,
            `🎯 *Focus:* ${nextTrainingSession.focus || nextTrainingSession.topic || "Team Training Session"}`,
            `📅 *Date:* ${formatDate(nextTrainingSession.date)}`,
            `⏰ *Time:* ${nextTrainingSession.time || "TBC"}`,
            `📍 *Location:* ${nextTrainingSession.location || "Training Ground"}${nextTrainingSession.surface ? ` (${nextTrainingSession.surface})` : ""}`,
            ``,
            `👇 *Tap to confirm attendance (no login):*`,
            rsvpUrl
        ].join("\n");

        try {
            await navigator.clipboard.writeText(text);
            setCopiedWhatsApp("training");
            setTimeout(() => setCopiedWhatsApp(null), 2500);
        } catch (e) {}
    };

    const copyTrainingRsvpLink = async () => {
        if (!nextTrainingSession) return;
        const rsvpUrl = `${getOrigin()}/respond/${nextTrainingSession.event_token || nextTrainingSession.id}`;
        const text = `🏃 *${settings.name || "ClubFlow"} Training* (${formatDate(nextTrainingSession.date)} • ${nextTrainingSession.time || "TBC"})\nTap once to confirm attendance:\n${rsvpUrl}`;
        try {
            await navigator.clipboard.writeText(text);
            setCopiedRsvpLink("training");
            setTimeout(() => setCopiedRsvpLink(null), 2500);
        } catch {}
    };

    // #6 Full-Time Whistle: Detect most recent Pending match whose kick-off + 1h45m has passed
    const fullTimeWhistleMatch = useMemo(() => {
        const nowMs = Date.now();
        const eligible = matches
            .filter((m) => {
                if (m.result !== "Pending") return false;
                if (dismissedFtMatchIds.includes(m.id)) return false;
                const ko = resolveFixtureKickoffTime(m.date, m.time);
                const dt = new Date(`${m.date}T${ko}:00`);
                if (isNaN(dt.getTime())) {
                    return m.date < todayStr;
                }
                return dt.getTime() + 105 * 60 * 1000 <= nowMs;
            })
            .sort((a, b) => b.date.localeCompare(a.date));
        return eligible[0] || null;
    }, [matches, dismissedFtMatchIds, todayStr]);

    useEffect(() => {
        if (!fullTimeWhistleMatch) return;
        if (ftMatchId !== fullTimeWhistleMatch.id) {
            setFtMatchId(fullTimeWhistleMatch.id);
            setFtOurGoals(0);
            setFtOppGoals(0);
            setFtGoalscorers(fullTimeWhistleMatch.goalscorers || "");
            setFtAssists(fullTimeWhistleMatch.assists || "");
            setFtMotm(fullTimeWhistleMatch.motm || "");
        }
    }, [fullTimeWhistleMatch, ftMatchId]);

    const appendPlayerToStatList = (current: string, playerName: string): string => {
        const trimmed = (current || "").trim();
        if (!trimmed) return playerName;
        const parts = trimmed
            .split(",")
            .map((p) => p.trim())
            .filter(Boolean);
        let incremented = false;
        const updated = parts.map((item) => {
            const matchCount = item.match(/^(.*?)\s*\((\d+)\)$/);
            const baseName = (matchCount ? matchCount[1] : item).trim();
            if (baseName.toLowerCase() === playerName.toLowerCase()) {
                incremented = true;
                const count = matchCount ? parseInt(matchCount[2], 10) + 1 : 2;
                return `${baseName} (${count})`;
            }
            return item;
        });
        if (!incremented) {
            updated.push(playerName);
        }
        return updated.join(", ");
    };

    const handleSaveFullTimeResult = async () => {
        if (!fullTimeWhistleMatch || isSavingFtResult) return;
        setIsSavingFtResult(true);
        try {
            const isHome = Boolean(fullTimeWhistleMatch.isHome);
            const scoreline = buildMatchScoreline(
                isHome ? ftOurGoals : ftOppGoals,
                isHome ? ftOppGoals : ftOurGoals
            );
            const resultOutcome: "Win" | "Draw" | "Loss" =
                ftOurGoals > ftOppGoals ? "Win" : ftOurGoals < ftOppGoals ? "Loss" : "Draw";

            let updatedNotes = (fullTimeWhistleMatch.rawNotes || "")
                .replace(/\[MOTM:.*?\]\n?/gi, "")
                .trim();
            if (ftMotm.trim()) {
                updatedNotes = `${updatedNotes}\n[MOTM: ${ftMotm.trim()}]`.trim();
            }

            const { error } = await supabase
                .from("matches")
                .update({
                    scoreline,
                    result: resultOutcome,
                    goalscorers: ftGoalscorers.trim() || null,
                    assists: ftAssists.trim() || null,
                    notes: updatedNotes || null,
                })
                .eq("id", fullTimeWhistleMatch.id);

            if (error) throw error;

            setJustLoggedMatchId(fullTimeWhistleMatch.id);
            trackAnalyticsEvent("full_time_whistle_logged", {
                clubId: clubId || undefined,
                userId: user?.id,
                properties: {
                    match_id: fullTimeWhistleMatch.id,
                    result: resultOutcome,
                    has_motm: Boolean(ftMotm.trim()),
                },
            });
            await fetchMatches();
        } catch (err) {
            console.error("Failed to save Full-Time result:", err);
        } finally {
            setIsSavingFtResult(false);
        }
    };

    // #9 Start-of-Week 1-Tap "Confirm This Week's Training" slot calculator (supports 1, 2, 3+ training days)
    const upcomingRoutineTrainingSlots = useMemo(() => {
        const rawDays =
            Array.isArray(settings.normalTrainingDays) && settings.normalTrainingDays.length > 0
                ? settings.normalTrainingDays
                : String(settings.normalTrainingDay || "")
                      .split(",")
                      .map((s) => s.trim())
                      .filter(Boolean);
        const weekdayMap: Record<string, number> = {
            Sunday: 0,
            Monday: 1,
            Tuesday: 2,
            Wednesday: 3,
            Thursday: 4,
            Friday: 5,
            Saturday: 6,
        };
        const validDays = rawDays.filter((d) => d !== "Flexible" && weekdayMap[d] !== undefined);
        if (validDays.length === 0) return [];

        const now = new Date();
        const currentWeekday = now.getDay();
        const timeStr = settings.normalTrainingTime || "19:30";

        const slots = validDays
            .map((dayName) => {
                const delta = (weekdayMap[dayName] - currentWeekday + 7) % 7;
                const targetDate = new Date(now);
                targetDate.setDate(now.getDate() + delta);
                const yyyy = targetDate.getFullYear();
                const mm = String(targetDate.getMonth() + 1).padStart(2, "0");
                const dd = String(targetDate.getDate()).padStart(2, "0");
                return {
                    dayName,
                    delta,
                    dateStr: `${yyyy}-${mm}-${dd}`,
                    timeStr,
                };
            })
            .sort((a, b) => a.delta - b.delta);

        return slots;
    }, [settings.normalTrainingDay, settings.normalTrainingDays, settings.normalTrainingTime]);

    const nextRoutineTrainingSlot = upcomingRoutineTrainingSlots[0] || null;

    const handleConfirmWeeklyTraining = async () => {
        if (!nextRoutineTrainingSlot || isConfirmingWeeklyTraining) return;
        setIsConfirmingWeeklyTraining(true);
        try {
            const payload = {
                ...(clubId ? { club_id: clubId } : {}),
                date: nextRoutineTrainingSlot.dateStr,
                time: nextRoutineTrainingSlot.timeStr,
                location:
                    settings.trainingLocation ||
                    settings.homeGround ||
                    "Training Ground",
                squad: activeSquad || settings.squads?.[0] || "First Team",
                topic: "Team Training Session",
                attendance: [],
                notes: "",
            };
            const { error } = await supabase.from("training_sessions").insert([payload]);
            if (error) throw error;

            trackAnalyticsEvent("weekly_training_one_tap_confirmed", {
                clubId: clubId || undefined,
                userId: user?.id,
                properties: {
                    training_day: nextRoutineTrainingSlot.dayName,
                    date: nextRoutineTrainingSlot.dateStr,
                },
            });
            await fetchTrainingSessions();
        } catch (err) {
            console.error("Failed to confirm weekly training:", err);
        } finally {
            setIsConfirmingWeeklyTraining(false);
        }
    };

    // #15 "Set & Forget" Auto-Recurring Weekly Training — creates ALL selected training days for the upcoming 7-day window
    useEffect(() => {
        if (
            !isInitialLoaded ||
            !clubId ||
            !settings.autoCreateWeeklyTraining ||
            upcomingRoutineTrainingSlots.length === 0 ||
            typeof window === "undefined"
        ) {
            return;
        }

        const slotsToEnsure = upcomingRoutineTrainingSlots.filter((slot) => {
            const guardKey = `clubflow_auto_train_${clubId}_${slot.dateStr}`;
            return localStorage.getItem(guardKey) !== "1";
        });
        if (slotsToEnsure.length === 0) return;

        slotsToEnsure.forEach((slot) => {
            localStorage.setItem(`clubflow_auto_train_${clubId}_${slot.dateStr}`, "1");
        });

        (async () => {
            try {
                const candidateDates = slotsToEnsure.map((s) => s.dateStr);
                const { data: existing } = await supabase
                    .from("training_sessions")
                    .select("date")
                    .eq("club_id", clubId)
                    .in("date", candidateDates);

                const existingDateSet = new Set(
                    (existing || []).map((r: any) => String(r.date || "").slice(0, 10))
                );
                const rowsToInsert = slotsToEnsure
                    .filter((slot) => !existingDateSet.has(slot.dateStr))
                    .map((slot) => ({
                        club_id: clubId,
                        date: slot.dateStr,
                        time: slot.timeStr,
                        location:
                            settings.trainingLocation ||
                            settings.homeGround ||
                            "Training Ground",
                        squad: activeSquad || settings.squads?.[0] || "First Team",
                        topic: "Team Training Session",
                        attendance: [],
                        notes: "",
                    }));

                if (rowsToInsert.length > 0) {
                    await supabase.from("training_sessions").insert(rowsToInsert);
                    await fetchTrainingSessions();
                }
            } catch {}
        })();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [
        isInitialLoaded,
        clubId,
        settings.autoCreateWeeklyTraining,
        upcomingRoutineTrainingSlots,
    ]);

    // #16 & #17 9:16 Social Graphic Modal launcher & payload
    const openSocialModalForMatch = (matchId: string, variant: SocialGraphicVariant) => {
        setSocialTargetMatchId(matchId);
        setSocialModalVariant(variant);
        setSocialModalOpen(true);
    };

    const socialTargetMatch = useMemo(() => {
        if (socialTargetMatchId) {
            const found = matches.find((m) => m.id === socialTargetMatchId);
            if (found) return found;
        }
        return lastMatch;
    }, [socialTargetMatchId, matches, lastMatch]);

    const socialModalData = useMemo(() => {
        const m = socialTargetMatch;
        const parsedScore = m ? parseMatchScoreline(m.scoreline, Boolean(m.isHome)) : null;
        const matchedMotmPlayer =
            m?.motm
                ? players.find(
                      (p) =>
                          formatPlayerName(p).toLowerCase() === m.motm?.toLowerCase() ||
                          `${p.firstName} ${p.lastName}`.toLowerCase() === m.motm?.toLowerCase()
                  )
                : undefined;

        return {
            clubName: settings.name || "ClubFlow FC",
            clubLogo: settings.logo || null,
            squadName: activeSquad || settings.squads?.[0] || "First Team",
            primaryColor: settings.primaryColor || "#e11d48",
            homeKitShirt: settings.homeKitShirt || settings.primaryColor || "#e11d48",
            gkKitColor: "#10b981",
            opponent: m?.opponent || "Opposition",
            isHome: Boolean(m?.isHome),
            competition: m?.competition || settings.defaultCompetition || "League",
            dateLabel: m?.date ? formatDate(m.date) : "",
            kickOffTime: m?.time || "",
            venue: m?.location || settings.homeGround || "",
            clubGoals: parsedScore?.clubGoals ?? 0,
            opponentGoals: parsedScore?.opponentGoals ?? 0,
            resultOutcome: (m?.result as any) || "Pending",
            goalscorers: m?.goalscorers || "",
            assists: m?.assists || "",
            motmName: m?.motm || "",
            motmPosition: matchedMotmPlayer?.position || "",
            motmNumber: matchedMotmPlayer?.squadNumber || null,
            motmImageUrl: matchedMotmPlayer?.imageUrl || null,
        };
    }, [socialTargetMatch, players, settings, activeSquad]);

    const nextOppPos = getTeamLeaguePos(nextMatch?.opponent);
    const lastOppPos = getTeamLeaguePos(lastMatch?.opponent);

    const nextOpponentScoutBrief = useMemo(() => {
        if (!nextMatch?.opponent || oppositionTeams.length === 0) return null;
        const cleanOpp = nextMatch.opponent.toLowerCase().replace(/\b(fc|afc|1st|first)\b/g, "").replace(/[^a-z0-9]/g, "").trim();
        const found = oppositionTeams.find(t => {
            const cleanT = (t.name || "").toLowerCase().replace(/\b(fc|afc|1st|first)\b/g, "").replace(/[^a-z0-9]/g, "").trim();
            return cleanT && cleanOpp && (cleanT === cleanOpp || cleanT.includes(cleanOpp) || cleanOpp.includes(cleanT));
        });
        if (!found) return null;
        const raw = found.notes && typeof found.notes === "object" ? found.notes : {};
        const strengths = (raw.strengths || "").trim();
        const weaknesses = (raw.weaknesses || "").trim();
        const dangerMen = (raw.dangerMen || "").trim();
        const voiceNotesCount = Array.isArray(raw.voiceNotes) ? raw.voiceNotes.length : 0;
        if (!strengths && !weaknesses && !dangerMen && voiceNotesCount === 0 && !found.formation) return null;
        return {
            formation: found.formation || "4-2-3-1",
            strengths,
            weaknesses,
            dangerMen,
            voiceNotesCount,
        };
    }, [nextMatch?.opponent, oppositionTeams]);

    const getClubInitials = (name?: string | null) => {
        if (!name) return "FC";
        const words = name
            .replace(/\b(fc|afc|sc|1st|first|xi)\b/gi, "")
            .trim()
            .split(/\s+/)
            .filter(Boolean);
        if (words.length === 0) return name.slice(0, 2).toUpperCase();
        if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
        return (words[0][0] + words[1][0]).toUpperCase();
    };

    const getOpponentBadgeUrl = (teamName?: string | null): string | null => {
        if (!teamName) return null;
        const norm = (s: string) =>
            (s || "")
                .toLowerCase()
                .replace(/\b(fc|afc|united|utd|city|town|athletic|ath|rovers|wanderers|albion|sc|1st|first|xi|reserves|res)\b/gi, "")
                .replace(/[^a-z0-9]/g, "")
                .trim();
        const target = norm(teamName);
        const matchInLeague = leagueTeams.find(t => {
            const candidateName = String(t.name || t.team_name || "");
            if (candidateName.toLowerCase().trim() === teamName.toLowerCase().trim()) return true;
            const c = norm(candidateName);
            return c.length >= 3 && target.length >= 3 && (c === target || c.includes(target) || target.includes(c));
        });
        if (matchInLeague?.badge_url || matchInLeague?.logo_url) {
            return matchInLeague.badge_url || matchInLeague.logo_url;
        }
        const matchInOpp = oppositionTeams.find(t => {
            const candidateName = String(t.name || "");
            if (candidateName.toLowerCase().trim() === teamName.toLowerCase().trim()) return true;
            const c = norm(candidateName);
            return c.length >= 3 && target.length >= 3 && (c === target || c.includes(target) || target.includes(c));
        });
        return matchInOpp?.badge_url || matchInOpp?.logo_url || null;
    };

    const nextOppBadgeUrl = useMemo(
        () => getOpponentBadgeUrl(nextMatch?.opponent),
        [nextMatch?.opponent, leagueTeams, oppositionTeams]
    );

    const nextMatchReadiness = useMemo(() => {
        if (!nextMatch) return { startersCount: 0, subsCount: 0, formation: null as string | null, scoutReady: false };
        const extracted = extractLineupFromRawNotes(nextMatch.rawNotes || "");
        const parsed = extracted.parsedLineup;
        let startersCount = 0;
        let subsCount = 0;
        let formation: string | null = null;
        if (parsed && typeof parsed === "object") {
            formation = parsed.formation || null;
            if (parsed.starters && typeof parsed.starters === "object") {
                startersCount = Object.values(parsed.starters).filter((v: any) => Boolean(v && String(v).trim())).length;
            }
            if (Array.isArray(parsed.substitutes)) {
                subsCount = parsed.substitutes.filter((v: any) => Boolean(v && String(v).trim())).length;
            } else if (parsed.substitutes && typeof parsed.substitutes === "object") {
                subsCount = Object.values(parsed.substitutes).filter((v: any) => Boolean(v && String(v).trim())).length;
            }
        }
        return {
            startersCount: Math.min(11, startersCount),
            subsCount,
            formation,
            scoutReady: Boolean(nextOpponentScoutBrief),
        };
    }, [nextMatch, nextOpponentScoutBrief]);

    const seasonSummaryRecord = useMemo(() => {
        if (ourStandingsRow && ourStandingsRow.played > 0) {
            return {
                played: ourStandingsRow.played,
                won: ourStandingsRow.won,
                drawn: ourStandingsRow.drawn,
                lost: ourStandingsRow.lost,
                gd: ourStandingsRow.goal_difference,
                pts: ourStandingsRow.points,
            };
        }
        if (homeAwayStats.overall.p > 0) {
            return {
                played: homeAwayStats.overall.p,
                won: homeAwayStats.overall.w,
                drawn: homeAwayStats.overall.d,
                lost: homeAwayStats.overall.l,
                gd: homeAwayStats.overall.gd,
                pts: homeAwayStats.overall.pts,
            };
        }
        return null;
    }, [ourStandingsRow, homeAwayStats.overall]);

    const clubPalette = useMemo(
        () => getAccessibleClubPalette(settings.primaryColor),
        [settings.primaryColor]
    );
    const clubAccentHex = clubPalette.buttonBgHex;
    const clubAccentTextHex = clubPalette.buttonTextHex;
    const clubShirtHex = /^#[0-9A-Fa-f]{6}$/.test(settings.homeKitShirt || "")
        ? settings.homeKitShirt
        : clubAccentHex;

    const getRowStreakBadges = (row: StandingsRow) => {
        const fullForm = Array.isArray(row.form) ? row.form : [];
        let trailingWins = 0;
        for (let i = fullForm.length - 1; i >= 0; i--) {
            if (fullForm[i] === "W") trailingWins++;
            else break;
        }
        if (row.played > 0 && row.won === row.played && row.drawn === 0 && row.lost === 0) {
            trailingWins = Math.max(trailingWins, row.won);
        }
        let trailingUnbeaten = 0;
        for (let i = fullForm.length - 1; i >= 0; i--) {
            if (fullForm[i] === "W" || fullForm[i] === "D") trailingUnbeaten++;
            else break;
        }
        if (row.played > 0 && row.lost === 0 && row.won + row.drawn === row.played) {
            trailingUnbeaten = Math.max(trailingUnbeaten, row.played);
        }
        return {
            winStreak: trailingWins >= 4 ? `🔥 ${trailingWins}W` : null,
            unbeatenStreak: trailingUnbeaten >= 5 && trailingUnbeaten > trailingWins ? `🛡️ ${trailingUnbeaten} Unbeaten` : null,
        };
    };

    const hasAnySavedLineup = useMemo(() => {
        const fromMatchNotes = matches.some((m) => {
            if (!m.rawNotes || !m.rawNotes.includes("[Lineup: ")) return false;
            const parsed = extractLineupFromRawNotes(m.rawNotes).parsedLineup;
            if (!parsed?.starters || typeof parsed.starters !== "object") return false;
            return Object.values(parsed.starters).some((v: any) => Boolean(v && String(v).trim()));
        });
        if (fromMatchNotes) return true;

        return savedXis.some((row) => {
            if (!row?.starters || typeof row.starters !== "object") return false;
            return Object.values(row.starters).some((v: any) => Boolean(v && String(v).trim()));
        });
    }, [matches, savedXis]);

    const unassignedPositionCount = useMemo(
        () =>
            players.filter((p) => {
                const up = (p.position || "").toUpperCase().trim();
                return !up || ["TBC", "UNASSIGNED", "UNKNOWN", "NONE", "-", "?"].includes(up);
            }).length,
        [players]
    );

    const setupChecklistSteps = useMemo(
        () => [
            {
                id: "squad",
                label:
                    players.length === 0
                        ? "Add players to squad"
                        : unassignedPositionCount > 0
                          ? "Add player positions"
                          : "Complete your squad",
                sublabel:
                    players.length === 0
                        ? "Add or bulk-import players"
                        : unassignedPositionCount > 0
                          ? `${unassignedPositionCount} of ${players.length} need positions`
                          : `${players.length} ${players.length === 1 ? "player" : "players"} positioned`,
                done: players.length > 0 && unassignedPositionCount === 0,
                href: players.length > 0 ? "/squad" : "/squad?add=true",
            },
            {
                id: "fixtures",
                label: "Add your next fixture",
                sublabel: nextMatch
                    ? `vs ${nextMatch.opponent}`
                    : matches.length > 0
                      ? `${matches.length} ${matches.length === 1 ? "fixture" : "fixtures"} logged`
                      : "Put your next match in the diary",
                done: matches.length > 0,
                href: matches.length > 0 ? "/matches" : "/matches?add=true",
            },
            {
                id: "training",
                label: "Schedule training",
                sublabel: nextTrainingSession
                    ? `${formatDate(nextTrainingSession.date)} • ${nextTrainingSession.time || "TBC"}`
                    : trainingSessions.length > 0
                      ? `${trainingSessions.length} ${trainingSessions.length === 1 ? "session" : "sessions"} logged`
                      : settings.normalTrainingDay && settings.normalTrainingDay !== "Flexible"
                        ? `Usual: ${settings.normalTrainingDay}${settings.normalTrainingTime ? ` ${settings.normalTrainingTime}` : ""}`
                        : "Plan your next session",
                done: trainingSessions.length > 0,
                href: trainingSessions.length > 0 ? "/training" : "/training?add=true",
            },
            {
                id: "lineup",
                label: "Create your first lineup",
                sublabel: hasAnySavedLineup ? "Saved on tactics board" : "Pick your starting XI",
                done: hasAnySavedLineup,
                href: "/matchday-xi",
            },
        ],
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [
            players.length,
            unassignedPositionCount,
            matches.length,
            nextMatch,
            trainingSessions.length,
            nextTrainingSession,
            hasAnySavedLineup,
            settings.normalTrainingDay,
            settings.normalTrainingTime,
        ]
    );

    const completedSetupCount = setupChecklistSteps.filter((s) => s.done).length;

    // Personalised Step 9 "First Meaningful Action" — always prioritises "Add players to squad" -> "Add player positions" first
    const recommendedFirstAction = useMemo(() => {
        const priorities = settings.selectedPriorities || [];
        const roleLower = (settings.onboardingRole || "").toLowerCase();

        const squadAction = {
            id: "squad",
            title: "Add players to squad",
            description:
                "Add or bulk-import your players so you can organise selection, track availability and prepare for matchday.",
            ctaLabel: "Add players to squad",
            href: "/squad?add=true",
            icon: Users,
        };

        const positionsAction = {
            id: "positions",
            title: "Add player positions",
            description:
                unassignedPositionCount === players.length
                    ? `Assign positions to your ${players.length} ${players.length === 1 ? "player" : "players"} so your tactics board and selection lists are ready.`
                    : `${unassignedPositionCount} of your ${players.length} squad players still need positions assigned.`,
            ctaLabel: "Add player positions",
            href: "/squad",
            icon: Shirt,
        };

        if (players.length === 0) {
            return squadAction;
        }
        if (unassignedPositionCount > 0) {
            return positionsAction;
        }

        const lineupAction = {
            id: "lineup",
            title: "Build your first starting XI",
            description:
                `Put your ${players.length} ${players.length === 1 ? "player" : "players"} onto the Matchday Planner and shape your formation.`,
            ctaLabel: "Build starting XI",
            href: "/matchday-xi",
            icon: ShieldHalf,
        };

        const trainingAction = {
            id: "training",
            title: "Create your first training session",
            description:
                settings.normalTrainingDay && settings.normalTrainingDay !== "Flexible"
                    ? `Schedule your next ${settings.normalTrainingDay}${
                          settings.normalTrainingTime ? ` (${settings.normalTrainingTime})` : ""
                      } session so you can track attendance.`
                    : "Put your next training session in the calendar and track who is turning up.",
            ctaLabel: "Schedule training",
            href: "/training?add=true",
            icon: CalendarDays,
        };

        const fixtureAction = {
            id: "fixture",
            title: "Add your next fixture",
            description:
                settings.defaultCompetition && settings.defaultCompetition !== "League"
                    ? `Add your next ${settings.defaultCompetition} fixture to unlock your matchday countdown and WhatsApp team briefing.`
                    : "Add your next upcoming match to unlock your matchday countdown and selection tools.",
            ctaLabel: "Add next fixture",
            href: "/matches?add=true",
            icon: Calendar,
        };

        const oppositionAction = {
            id: "opposition",
            title: "Prepare for your next opposition",
            description: nextMatch
                ? `Log key threats, formation and set-piece notes ahead of ${nextMatch.opponent}.`
                : "Record scouting notes, formations and danger men for teams in your division.",
            ctaLabel: "Open Opposition Reports",
            href: "/opposition",
            icon: Target,
        };

        // 1. Honour explicit user-selected priorities in order (once squad & player positions are complete)
        for (const p of priorities) {
            if (p === "starting_xi" && !hasAnySavedLineup) {
                return lineupAction;
            }
            if (p === "training" && trainingSessions.length === 0) {
                return trainingAction;
            }
            if (p === "opposition") {
                if (matches.length === 0) return fixtureAction;
                if (oppositionTeams.length === 0) return oppositionAction;
            }
            if ((p === "availability" || p === "performance" || p === "club_management") && matches.length === 0) {
                return fixtureAction;
            }
        }

        // 2. Tie-break using selected club role if no priority matched
        if (roleLower.includes("coach") && trainingSessions.length === 0) return trainingAction;
        if (roleLower.includes("secretary") && matches.length === 0) return fixtureAction;
        if (roleLower.includes("manager") && !hasAnySavedLineup) return lineupAction;

        // 3. Natural progressive onboarding fallback
        if (matches.length === 0) return fixtureAction;
        if (trainingSessions.length === 0) return trainingAction;
        if (!hasAnySavedLineup) return lineupAction;

        return null;
    }, [
        settings.selectedPriorities,
        settings.onboardingRole,
        settings.normalTrainingDay,
        settings.normalTrainingTime,
        settings.defaultCompetition,
        players.length,
        unassignedPositionCount,
        matches.length,
        trainingSessions.length,
        hasAnySavedLineup,
        oppositionTeams.length,
        nextMatch,
    ]);

    // Role-Tailored Dashboard Quick Strip driven by Step 3 onboarding role
    const roleToolkit = useMemo(() => {
        const rawRole = (settings.onboardingRole || "First-team manager").trim();
        const roleLower = rawRole.toLowerCase();

        type RoleQuickAction = {
            id: string;
            label: string;
            sub: string;
            icon: any;
            href?: string;
            onClick?: () => void;
        };

        if (roleLower.includes("secretary")) {
            const actions: RoleQuickAction[] = [
                {
                    id: "sec_fixtures",
                    label: "Fixtures & Venues",
                    sub: nextMatch
                        ? `Next: ${formatDate(nextMatch.date)} vs ${nextMatch.opponent}`
                        : `${matches.length} ${matches.length === 1 ? "fixture" : "fixtures"} in diary`,
                    href: matches.length > 0 ? "/matches" : "/matches?add=true",
                    icon: Calendar,
                },
                {
                    id: "sec_rsvp",
                    label: "1-Tap Squad RSVP",
                    sub: nextMatch
                        ? copiedRsvpLink === "match"
                            ? "WhatsApp RSVP link copied!"
                            : `${nextMatch.rsvpCounts?.total || 0} replies • Copy check-in link`
                        : "Add fixture to share RSVP link",
                    ...(nextMatch
                        ? { onClick: copyMatchRsvpLink }
                        : { href: "/matches?add=true" }),
                    icon: Link2,
                },
                {
                    id: "sec_league",
                    label: "League Table Sync",
                    sub: currentPosNumber
                        ? `Currently ${ordinal(currentPosNumber)} in division`
                        : "Connect live division standings",
                    href: "/league",
                    icon: Trophy,
                },
                {
                    id: "sec_docs",
                    label: "Club Documents",
                    sub: "League forms, policies & admin records",
                    href: "/documents",
                    icon: Shield,
                },
            ];
            return { title: "Club Secretary Desk", roleBadge: rawRole, actions };
        }

        if (roleLower.includes("coach") && !roleLower.includes("manager")) {
            const actions: RoleQuickAction[] = [
                {
                    id: "coach_training",
                    label: nextTrainingSession ? "Pitchside Register" : "Schedule Training",
                    sub: nextTrainingSession
                        ? `${formatDate(nextTrainingSession.date)} • ${nextTrainingSession.time || "TBC"}`
                        : "Put your next session in the diary",
                    href: nextTrainingSession
                        ? `/training/${nextTrainingSession.id}`
                        : "/training?add=true",
                    icon: CalendarDays,
                },
                {
                    id: "coach_streaks",
                    label: "Commitment Streaks",
                    sub:
                        leaderboards.teamAvgAttendance > 0
                            ? `${leaderboards.teamAvgAttendance}% squad avg attendance`
                            : "Track 🔥 3+ training streaks",
                    href: "/training",
                    icon: Flame,
                },
                {
                    id: "coach_tactics",
                    label: "Tactics & Shape",
                    sub: nextMatchReadiness.formation
                        ? `Active shape: ${nextMatchReadiness.formation}`
                        : "Plan formations & set-pieces",
                    href: nextMatch ? `/matchday-xi?match=${nextMatch.id}` : "/matchday-xi",
                    icon: ShieldHalf,
                },
                {
                    id: "coach_squad",
                    label: "Player Development",
                    sub: `${players.length} squad players • Goals & minutes`,
                    href: "/squad",
                    icon: Users,
                },
            ];
            return { title: "Coaching & Pitchside Desk", roleBadge: rawRole, actions };
        }

        if (roleLower.includes("administrator") || roleLower.includes("admin")) {
            const teamCount = (settings.squads || ["First Team"]).length;
            const actions: RoleQuickAction[] = [
                {
                    id: "admin_squads",
                    label: "Teams & Squads",
                    sub: `${teamCount} ${teamCount === 1 ? "team" : "teams"} • ${players.length} registered players`,
                    href: "/squad",
                    icon: Users,
                },
                {
                    id: "admin_staff",
                    label: "Staff & Permissions",
                    sub: "Invite coaches, managers & secretaries",
                    href: "/staff",
                    icon: Shield,
                },
                {
                    id: "admin_fixtures",
                    label: "Club Fixture List",
                    sub: `${matches.length} scheduled matches across club`,
                    href: "/matches",
                    icon: Calendar,
                },
                {
                    id: "admin_settings",
                    label: "Club Identity & Kit",
                    sub: "Badge, colours, squads & defaults",
                    href: "/admin",
                    icon: Shirt,
                },
            ];
            return { title: "Club Administration Desk", roleBadge: rawRole, actions };
        }

        // First-team manager (or custom role e.g. Player-Manager / Chairman)
        const deskTitle =
            rawRole === "First-team manager" ? "First-Team Manager Desk" : `${rawRole} Desk`;
        const actions: RoleQuickAction[] = [
            {
                id: "mgr_xi",
                label: "Matchday Planner",
                sub: nextMatch
                    ? `${nextMatchReadiness.startersCount}/11 picked vs ${nextMatch.opponent}`
                    : "Pick Starting XI & print wall sheet",
                href: nextMatch ? `/matchday-xi?match=${nextMatch.id}` : "/matchday-xi",
                icon: ShieldHalf,
            },
            {
                id: "mgr_scout",
                label: "Opposition Brief",
                sub: nextOpponentScoutBrief
                    ? `${nextOpponentScoutBrief.formation} scout report ready ✓`
                    : nextMatch
                      ? `Log danger men for ${nextMatch.opponent}`
                      : "Scouting notes & opposition threats",
                href: nextMatch
                    ? `/opposition?team=${encodeURIComponent(nextMatch.opponent)}`
                    : "/opposition",
                icon: Target,
            },
            {
                id: "mgr_fitness",
                label: "Squad Fitness",
                sub: `${availablePlayers.length}/${players.length} fit • ${unavailablePlayers.length} unavailable`,
                href: "/squad",
                icon: HeartPulse,
            },
            {
                id: "mgr_social",
                label: "9:16 Matchday Card",
                sub: lastMatch
                    ? `Share vs ${lastMatch.opponent} to IG / WhatsApp`
                    : "Export 9:16 Story team sheet",
                ...(lastMatch
                    ? { onClick: () => openSocialModalForMatch(lastMatch.id, "full_time") }
                    : { href: "/matchday-xi" }),
                icon: Share2,
            },
        ];
        return { title: deskTitle, roleBadge: rawRole, actions };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [
        settings.onboardingRole,
        settings.squads,
        nextMatch,
        matches.length,
        copiedRsvpLink,
        currentPosNumber,
        nextTrainingSession,
        leaderboards.teamAvgAttendance,
        nextMatchReadiness.formation,
        nextMatchReadiness.startersCount,
        nextOpponentScoutBrief,
        players.length,
        availablePlayers.length,
        unavailablePlayers.length,
        lastMatch,
    ]);

    // Track `dashboard_first_view` once per club and detect/celebrate genuine `first_value_action`
    useEffect(() => {
        if (!isInitialLoaded || !clubId || !user?.id || typeof window === "undefined") return;

        trackAnalyticsEvent("dashboard_first_view", {
            clubId,
            userId: user.id,
            onceKey: `dashboard_first_view_${clubId}`,
            onceScope: "persistent",
            properties: {
                players_count: players.length,
                matches_count: matches.length,
                trainings_count: trainingSessions.length,
                has_lineup: hasAnySavedLineup,
                completed_setup_steps: completedSetupCount,
                selected_priorities: settings.selectedPriorities || [],
            },
        });

        // Evaluate post-onboarding first value action & celebration for newly onboarded clubs
        if (!settings.onboardingCompletedAt) return;

        const dismissCelebrationKey = `clubflow_first_action_celebrated_dismissed_${clubId}`;
        const baselineKey = `clubflow_post_onboard_baseline_${clubId}`;
        let baseline = {
            playersCount: players.length,
            matchesCount: 0,
            trainingsCount: 0,
            hasLineup: false,
            oppositionCount: 0,
        };

        try {
            const rawBase = localStorage.getItem(baselineKey);
            if (rawBase) {
                baseline = { ...baseline, ...JSON.parse(rawBase) };
            } else {
                const initialSnap = {
                    playersCount: players.length,
                    matchesCount: matches.length,
                    trainingsCount: trainingSessions.length,
                    hasLineup: hasAnySavedLineup,
                    oppositionCount: oppositionTeams.length,
                };
                localStorage.setItem(baselineKey, JSON.stringify(initialSnap));
                baseline = initialSnap;
            }
        } catch {}

        const celebrationCopyByAction: Record<string, { title: string; subtitle: string }> = {
            lineup: {
                title: "First starting XI saved — your tactics board is live!",
                subtitle: "You can refine your lineup, assign set-piece takers and export your matchday sheet anytime.",
            },
            training: {
                title: "First training session scheduled!",
                subtitle: "Your session is on the calendar — copy your WhatsApp briefing or take attendance pitchside.",
            },
            fixture: {
                title: "First fixture in the diary!",
                subtitle: "Your matchday countdown and selection readiness tracker are now active on your dashboard.",
            },
            squad: {
                title: "Your squad is taking shape!",
                subtitle: `${players.length} ${players.length === 1 ? "player is" : "players are"} now ready for training registers and matchday selection.`,
            },
            opposition: {
                title: "First opposition report logged!",
                subtitle: "Your scouting brief will surface automatically ahead of kick-off.",
            },
        };

        if (settings.firstValueActionCompletedAt && settings.firstValueActionType) {
            if (localStorage.getItem(dismissCelebrationKey) !== "true") {
                const msg = celebrationCopyByAction[settings.firstValueActionType];
                if (msg) setCelebrationBanner(msg);
            }
            return;
        }

        let detectedAction: string | null = null;
        if (hasAnySavedLineup && !baseline.hasLineup) {
            detectedAction = "lineup";
        } else if (trainingSessions.length > baseline.trainingsCount) {
            detectedAction = "training";
        } else if (matches.length > baseline.matchesCount) {
            detectedAction = "fixture";
        } else if (oppositionTeams.length > baseline.oppositionCount) {
            detectedAction = "opposition";
        } else if (players.length > baseline.playersCount) {
            detectedAction = "squad";
        }

        if (detectedAction) {
            const nowIso = new Date().toISOString();
            const msg = celebrationCopyByAction[detectedAction];
            if (msg && localStorage.getItem(dismissCelebrationKey) !== "true") {
                setCelebrationBanner(msg);
            }

            trackAnalyticsEvent("first_value_action", {
                clubId,
                userId: user.id,
                onceKey: `first_value_action_${clubId}`,
                onceScope: "persistent",
                properties: {
                    action_type: detectedAction,
                    players_count: players.length,
                    selected_priorities: settings.selectedPriorities || [],
                },
            });

            updateSettings({
                firstValueActionCompletedAt: nowIso,
                firstValueActionType: detectedAction,
            }).catch(() => {});
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [
        isInitialLoaded,
        clubId,
        user?.id,
        players.length,
        matches.length,
        trainingSessions.length,
        hasAnySavedLineup,
        oppositionTeams.length,
        completedSetupCount,
        settings.onboardingCompletedAt,
        settings.firstValueActionCompletedAt,
        settings.firstValueActionType,
    ]);

    const handleDismissCelebration = () => {
        setCelebrationBanner(null);
        if (typeof window !== "undefined" && clubId) {
            try {
                localStorage.setItem(`clubflow_first_action_celebrated_dismissed_${clubId}`, "true");
            } catch {}
        }
    };

    const showOnboardingHubPanel =
        isInitialLoaded &&
        !hideSetupChecklist &&
        (isWelcomeArrival || completedSetupCount < 4);

    const welcomeClubDisplayName = (
        settings.name && settings.name.trim() && settings.name.trim() !== "My Club"
            ? settings.name.trim()
            : "your club"
    );

    const weeklyRoutineSummary = useMemo(() => {
        const parts: string[] = [];
        if (settings.squads && settings.squads[0]) {
            parts.push(settings.squads[0]);
        }
        if (settings.defaultCompetition && settings.defaultCompetition !== "League") {
            parts.push(settings.defaultCompetition);
        }
        if (settings.normalTrainingDay) {
            parts.push(
                settings.normalTrainingDay === "Flexible"
                    ? "Flexible training"
                    : `Training ${settings.normalTrainingDay}${
                          settings.normalTrainingTime ? ` ${settings.normalTrainingTime}` : ""
                      }`
            );
        }
        if (settings.normalMatchday) {
            parts.push(`Matchday ${settings.normalMatchday}`);
        }
        return parts.join(" • ");
    }, [
        settings.squads,
        settings.defaultCompetition,
        settings.normalTrainingDay,
        settings.normalTrainingTime,
        settings.normalMatchday,
    ]);

    return (
        <div className="w-full max-w-full overflow-x-hidden min-w-0 pb-24 md:pb-12">
            {/* ========================================================= */}
            {/* TUNNEL WALKOUT & KICK-OFF WHISTLE DUGOUT ARRIVAL TOAST    */}
            {/* ========================================================= */}
            {dugoutWalkoutToast && (
                <div className="fixed top-4 right-4 left-4 sm:left-auto sm:w-[420px] z-[95] animate-in fade-in slide-in-from-top-4 duration-300">
                    <div
                        className="relative overflow-hidden rounded-2xl border border-white/15 bg-[#0b0f19] text-white p-4 shadow-2xl flex items-start gap-3.5"
                        style={{
                            backgroundImage: `radial-gradient(ellipse at top right, ${dugoutWalkoutToast.primaryColor}55 0%, transparent 65%)`,
                        }}
                    >
                        <div
                            className="absolute inset-x-0 top-0 h-1"
                            style={{ backgroundColor: dugoutWalkoutToast.primaryColor }}
                        />
                        {dugoutWalkoutToast.logo ? (
                            <div className="h-11 w-11 rounded-xl bg-white/10 border border-white/15 p-1.5 flex items-center justify-center shrink-0">
                                <img
                                    src={dugoutWalkoutToast.logo}
                                    alt={dugoutWalkoutToast.clubName}
                                    className="h-full w-full object-contain"
                                />
                            </div>
                        ) : (
                            <div
                                className="h-11 w-11 rounded-xl flex items-center justify-center shrink-0 shadow-md"
                                style={{
                                    backgroundColor: getAccessibleClubPalette(dugoutWalkoutToast.primaryColor).buttonBgHex,
                                    color: getAccessibleClubPalette(dugoutWalkoutToast.primaryColor).buttonTextHex,
                                }}
                            >
                                <Trophy className="h-5 w-5" />
                            </div>
                        )}
                        <div className="min-w-0 flex-1">
                            <p className="text-[10px] font-extrabold uppercase tracking-widest text-amber-300">
                                Kick-Off Whistle • Dugout Live
                            </p>
                            <p className="text-sm font-black text-white leading-snug mt-0.5">
                                Welcome to the dugout, {dugoutWalkoutToast.gafferTitle} — {dugoutWalkoutToast.clubName} is live!
                            </p>
                            <p className="text-xs text-zinc-300 mt-0.5 leading-relaxed">
                                Your custom kit colours, tactics board and matchday tools are ready.
                            </p>
                        </div>
                        <button
                            type="button"
                            onClick={() => setDugoutWalkoutToast(null)}
                            className="p-1 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 transition-colors shrink-0 cursor-pointer"
                            aria-label="Dismiss welcome toast"
                        >
                            <X className="h-4 w-4" />
                        </button>
                    </div>
                </div>
            )}

            <div className="max-w-7xl mx-auto flex flex-col gap-4 md:gap-6">

                {/* ========================================================= */}
                {/* GENUINE FIRST VALUE ACTION CELEBRATION BANNER             */}
                {/* ========================================================= */}
                {celebrationBanner && (
                    <div className="rounded-2xl border border-emerald-500/35 bg-emerald-500/10 px-4 py-3.5 flex items-start sm:items-center justify-between gap-3">
                        <div className="flex items-start sm:items-center gap-3 min-w-0">
                            <div className="h-9 w-9 rounded-xl bg-emerald-500 text-white flex items-center justify-center shrink-0 shadow-2xs">
                                <CheckCircle2 className="h-5 w-5" />
                            </div>
                            <div className="min-w-0">
                                <p className="text-sm font-extrabold text-foreground">
                                    {celebrationBanner.title}
                                </p>
                                <p className="text-xs text-muted-foreground mt-0.5">
                                    {celebrationBanner.subtitle}
                                </p>
                            </div>
                        </div>
                        <button
                            type="button"
                            onClick={handleDismissCelebration}
                            className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground shrink-0"
                            aria-label="Dismiss milestone message"
                        >
                            <X className="h-4 w-4" />
                        </button>
                    </div>
                )}

                {/* ========================================================= */}
                {/* STEP 8 & 9: PERSONALISED WELCOME, CHECKLIST & NEXT ACTION */}
                {/* ========================================================= */}
                {showOnboardingHubPanel && (
                    <div className="bg-surface-1 border border-border rounded-2xl p-4 md:p-6 shadow-xs space-y-4">
                        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                            <div className="space-y-1 min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                    <h2 className="text-lg md:text-xl font-black text-foreground tracking-tight">
                                        Welcome to ClubFlow, {welcomeClubDisplayName}.
                                    </h2>
                                    <Badge className="bg-brand/15 text-brand border-brand/30 text-[10px] font-extrabold">
                                        {completedSetupCount}/4 Setup Complete
                                    </Badge>
                                </div>
                                <p className="text-xs sm:text-sm text-muted-foreground">
                                    {weeklyRoutineSummary
                                        ? `${weeklyRoutineSummary} — complete the remaining steps below whenever you're ready.`
                                        : "Your club workspace is live. Complete the steps below at your own pace."}
                                </p>
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                                <Link href="/onboarding?rerun=1">
                                    <Button size="sm" variant="outline" className="h-8 text-xs font-bold">
                                        Edit preferences
                                    </Button>
                                </Link>
                                <Button
                                    size="sm"
                                    variant="ghost"
                                    onClick={handleDismissSetupChecklist}
                                    className="h-8 text-xs text-muted-foreground hover:text-foreground"
                                >
                                    Dismiss
                                </Button>
                            </div>
                        </div>

                        {/* Priority-Personalised First Meaningful Action Card (Step 9) */}
                        {recommendedFirstAction && (
                            <div
                                className="rounded-xl border border-brand/30 p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                                style={{
                                    backgroundImage: `radial-gradient(ellipse at top left, ${clubAccentHex}18 0%, transparent 70%)`,
                                }}
                            >
                                <div className="flex items-start gap-3 min-w-0">
                                    <div
                                        className="h-10 w-10 rounded-xl flex items-center justify-center shrink-0 shadow-2xs"
                                        style={{
                                            backgroundColor: clubAccentHex,
                                            color: clubAccentTextHex,
                                            ...(clubPalette.useDarkForeground
                                                ? { boxShadow: "inset 0 0 0 1px rgba(15, 23, 42, 0.16)" }
                                                : {}),
                                        }}
                                    >
                                        <recommendedFirstAction.icon className="h-5 w-5" />
                                    </div>
                                    <div className="min-w-0">
                                        <span className="text-[10px] font-extrabold uppercase tracking-wider text-brand">
                                            Recommended Next Step
                                        </span>
                                        <h3 className="text-sm sm:text-base font-extrabold text-foreground">
                                            {recommendedFirstAction.title}
                                        </h3>
                                        <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">
                                            {recommendedFirstAction.description}
                                        </p>
                                    </div>
                                </div>

                                <Link
                                    href={recommendedFirstAction.href}
                                    className="h-10 px-4 rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-1.5 shrink-0 shadow-xs transition-opacity hover:opacity-95"
                                    style={{
                                        backgroundColor: clubAccentHex,
                                        color: clubAccentTextHex,
                                        ...(clubPalette.useDarkForeground
                                            ? { boxShadow: "inset 0 0 0 1px rgba(15, 23, 42, 0.16)" }
                                            : {}),
                                    }}
                                >
                                    {recommendedFirstAction.ctaLabel}
                                    <ArrowRight className="h-3.5 w-3.5" />
                                </Link>
                            </div>
                        )}

                        {/* Genuine Data-Verified 4-Step Setup Checklist */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                            {setupChecklistSteps.map((item) => (
                                <Link
                                    key={item.id}
                                    href={item.href}
                                    className={`flex items-center justify-between gap-2 p-3 rounded-xl border transition-all ${
                                        item.done
                                            ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-600 dark:text-emerald-400"
                                            : "bg-surface-2 border-border text-foreground hover:border-brand/40"
                                    }`}
                                >
                                    <div className="flex items-start gap-2.5 min-w-0">
                                        {item.done ? (
                                            <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0 mt-0.5" />
                                        ) : (
                                            <Clock className="h-4 w-4 text-muted-foreground shrink-0 mt-0.5" />
                                        )}
                                        <div className="min-w-0">
                                            <p className="text-xs font-extrabold truncate">{item.label}</p>
                                            <p className="text-[11px] opacity-75 truncate mt-0.5">{item.sublabel}</p>
                                        </div>
                                    </div>
                                    <ArrowRight className="h-3.5 w-3.5 opacity-60 shrink-0" />
                                </Link>
                            ))}
                        </div>
                    </div>
                )}

                {/* ========================================================= */}
                {/* TOP HEADER: CLUB-BRANDED HERO BANNER & SEASON PULSE       */}
                {/* ========================================================= */}
                <div
                    className="relative overflow-hidden bg-surface-1 border border-border rounded-2xl p-4 md:p-6 shadow-xs"
                    style={{
                        backgroundImage: `radial-gradient(ellipse at top left, ${clubAccentHex}1c 0%, transparent 58%)`,
                    }}
                >
                    {/* Top Club-Colour Accent Strip */}
                    <div
                        className="absolute inset-x-0 top-0 h-1"
                        style={{
                            background: `linear-gradient(90deg, ${clubAccentHex} 0%, ${clubAccentHex}66 45%, transparent 100%)`,
                        }}
                    />

                    <div className="relative flex flex-col xl:flex-row xl:items-center justify-between gap-4">
                        {/* Club Identity + Season Record + Recent Form */}
                        <div className="flex items-start sm:items-center gap-3.5 md:gap-4 min-w-0">
                            {settings.logo ? (
                                <div className="relative shrink-0">
                                    <img
                                        src={settings.logo}
                                        alt={settings.name}
                                        className="h-14 w-14 md:h-16 md:w-16 object-contain rounded-2xl bg-surface-2/90 p-1.5 border border-border shadow-sm"
                                    />
                                </div>
                            ) : (
                                <div
                                    className="h-14 w-14 md:h-16 md:w-16 rounded-2xl border border-brand/30 flex items-center justify-center shrink-0 shadow-sm font-black text-base md:text-lg text-brand bg-brand/10"
                                >
                                    {getClubInitials(settings.name)}
                                </div>
                            )}

                            <div className="min-w-0 flex-1">
                                {/* Matchweek / Countdown Kicker */}
                                <div className="flex items-center gap-2 flex-wrap mb-0.5">
                                    <span className="text-[10px] font-extrabold uppercase tracking-widest text-brand">
                                        {nextMatch
                                            ? timeLeft
                                                ? timeLeft.days === 0
                                                    ? `Matchday Today • ${nextMatch.isHome ? "Home vs" : "Away at"} ${nextMatch.opponent}`
                                                    : `${timeLeft.days}d ${timeLeft.hours}h until ${nextMatch.opponent} (${nextMatch.isHome ? "H" : "A"})`
                                                : `Next Up • ${nextMatch.isHome ? "vs" : "@"} ${nextMatch.opponent}`
                                            : "Club Command Centre"}
                                    </span>
                                    {settings.homeGround && (
                                        <span className="hidden sm:inline-flex items-center gap-1 text-[10px] font-semibold text-muted-foreground">
                                            • <MapPin className="h-2.5 w-2.5 text-muted-foreground" /> {settings.homeGround}
                                        </span>
                                    )}
                                </div>

                                {/* Club Title + Position + Season Record Pill */}
                                <div className="flex items-center gap-2 flex-wrap">
                                    <h1 className="text-xl md:text-2xl font-black text-foreground tracking-tight truncate">
                                        {settings.name || "ClubFlow"}
                                    </h1>
                                    <Link
                                        href="/league"
                                        className="inline-flex items-center gap-1 rounded-full bg-brand/15 text-brand border border-brand/30 px-2.5 py-0.5 text-xs font-extrabold shrink-0 hover:bg-brand/20 transition-colors"
                                    >
                                        <Trophy className="h-3 w-3" />
                                        {displayLeaguePosition}
                                    </Link>
                                    {seasonSummaryRecord && (
                                        <Link
                                            href="/league"
                                            className="inline-flex items-center gap-1.5 rounded-full bg-surface-2/90 border border-border px-2.5 py-0.5 text-[11px] font-bold text-foreground hover:border-brand/40 transition-colors"
                                        >
                                            <span className="text-muted-foreground">{seasonSummaryRecord.played}P</span>
                                            <span>•</span>
                                            <span>
                                                {seasonSummaryRecord.won}W {seasonSummaryRecord.drawn}D {seasonSummaryRecord.lost}L
                                            </span>
                                            <span>•</span>
                                            <span className={seasonSummaryRecord.gd > 0 ? "text-emerald-500 font-extrabold" : seasonSummaryRecord.gd < 0 ? "text-rose-500 font-extrabold" : "text-muted-foreground"}>
                                                {seasonSummaryRecord.gd > 0 ? `+${seasonSummaryRecord.gd}` : seasonSummaryRecord.gd} GD
                                            </span>
                                            <span>•</span>
                                            <span className="font-black text-brand">{seasonSummaryRecord.pts} Pts</span>
                                        </Link>
                                    )}
                                </div>

                                {/* Recent 5 Form Pills */}
                                <div className="flex items-center gap-2 mt-2 flex-wrap">
                                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground">
                                        Last 5:
                                    </span>
                                    <div className="inline-flex items-center gap-1">
                                        {recentForm.length > 0 ? (
                                            recentForm.map((m, idx) => {
                                                const badgeStyle =
                                                    m.result === "Win"
                                                        ? "bg-emerald-500 text-white shadow-xs"
                                                        : m.result === "Draw"
                                                            ? "bg-amber-500 text-white shadow-xs"
                                                            : "bg-rose-500 text-white shadow-xs";
                                                const isLatest = idx === recentForm.length - 1;
                                                return (
                                                    <span
                                                        key={m.id}
                                                        title={`${m.result} (${formatClubScoreline(m.scoreline, Boolean(m.isHome))}) ${m.isHome ? "vs" : "@"} ${m.opponent}`}
                                                        className={`inline-flex items-center justify-center w-5 h-5 md:w-6 md:h-6 rounded-md text-[10px] font-black transition-transform hover:scale-105 ${badgeStyle} ${isLatest ? "ring-2 ring-offset-1 ring-offset-background ring-foreground/25" : ""}`}
                                                    >
                                                        {m.result?.[0]}
                                                    </span>
                                                );
                                            })
                                        ) : (
                                            <span className="text-xs text-muted-foreground">No competitive results yet</span>
                                        )}
                                    </div>
                                    <span className="hidden md:inline text-[11px] text-muted-foreground font-medium">
                                        • <strong className="text-emerald-500">{availablePlayers.length}</strong>/{players.length} squad fit
                                    </span>
                                </div>
                            </div>
                        </div>

                        {/* Home vs Away Split Cards */}
                        <div className="grid grid-cols-2 sm:flex sm:items-center gap-2.5 pt-3 xl:pt-0 border-t xl:border-t-0 border-border shrink-0">
                            <div className="flex items-center gap-2.5 bg-surface-2/85 border border-border rounded-xl px-3 py-2.5 min-w-0">
                                <div className="h-8 w-8 rounded-lg bg-emerald-500/15 border border-emerald-500/25 text-emerald-500 flex items-center justify-center shrink-0">
                                    <Home className="h-4 w-4" />
                                </div>
                                <div className="min-w-0">
                                    <div className="flex items-center gap-1.5">
                                        <span className="text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground">
                                            Home
                                        </span>
                                        <span className="text-[10px] font-black px-1.5 py-0 rounded bg-emerald-500/15 text-emerald-500">
                                            {homeAwayStats.home.ppg} PPG
                                        </span>
                                    </div>
                                    <div className="text-xs md:text-sm font-black text-foreground truncate mt-0.5">
                                        {homeAwayStats.home.w}W – {homeAwayStats.home.d}D – {homeAwayStats.home.l}L
                                    </div>
                                </div>
                            </div>

                            <div className="flex items-center gap-2.5 bg-surface-2/85 border border-border rounded-xl px-3 py-2.5 min-w-0">
                                <div className="h-8 w-8 rounded-lg bg-sky-500/15 border border-sky-500/25 text-sky-500 flex items-center justify-center shrink-0">
                                    <Plane className="h-4 w-4" />
                                </div>
                                <div className="min-w-0">
                                    <div className="flex items-center gap-1.5">
                                        <span className="text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground">
                                            Away
                                        </span>
                                        <span className="text-[10px] font-black px-1.5 py-0 rounded bg-sky-500/15 text-sky-500">
                                            {homeAwayStats.away.ppg} PPG
                                        </span>
                                    </div>
                                    <div className="text-xs md:text-sm font-black text-foreground truncate mt-0.5">
                                        {homeAwayStats.away.w}W – {homeAwayStats.away.d}D – {homeAwayStats.away.l}L
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>

                {/* ========================================================= */}
                {/* ROLE-TAILORED QUICK STRIP (STEP 3 PERSONALISATION)        */}
                {/* ========================================================= */}
                <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between px-0.5 gap-2">
                        <span className="text-xs font-extrabold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                            <Sparkles className="h-3.5 w-3.5 text-brand" />
                            {roleToolkit.title}
                        </span>
                        <Link
                            href="/onboarding?rerun=1&step=3"
                            className="text-[11px] font-bold text-muted-foreground hover:text-brand transition-colors"
                        >
                            Role: <span className="text-foreground capitalize">{roleToolkit.roleBadge}</span> (Change)
                        </Link>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                        {roleToolkit.actions.map((act) => {
                            const Icon = act.icon;
                            const inner = (
                                <>
                                    <div className="h-9 w-9 rounded-xl bg-brand/10 border border-brand/25 text-brand flex items-center justify-center shrink-0">
                                        <Icon className="h-4 w-4" />
                                    </div>
                                    <div className="min-w-0 flex-1 text-left">
                                        <p className="text-xs font-extrabold text-foreground truncate group-hover:text-brand transition-colors">
                                            {act.label}
                                        </p>
                                        <p className="text-[11px] text-muted-foreground truncate mt-0.5">
                                            {act.sub}
                                        </p>
                                    </div>
                                    <ArrowRight className="h-3.5 w-3.5 text-muted-foreground group-hover:text-brand shrink-0 transition-colors" />
                                </>
                            );

                            if (act.onClick) {
                                return (
                                    <button
                                        key={act.id}
                                        type="button"
                                        onClick={act.onClick}
                                        className="group flex items-center gap-3 rounded-xl border border-border bg-surface-1 hover:border-brand/40 p-3 transition-all cursor-pointer shadow-2xs"
                                    >
                                        {inner}
                                    </button>
                                );
                            }

                            return (
                                <Link
                                    key={act.id}
                                    href={act.href || "/dashboard"}
                                    className="group flex items-center gap-3 rounded-xl border border-border bg-surface-1 hover:border-brand/40 p-3 transition-all shadow-2xs"
                                >
                                    {inner}
                                </Link>
                            );
                        })}
                    </div>
                </div>

                {/* ========================================================= */}
                {/* #20: 3-TAP MATCHWEEK AUTOPILOT STRIP                      */}
                {/* ========================================================= */}
                {(nextTrainingSession || nextRoutineTrainingSlot || nextMatch) && (
                    <div className="rounded-2xl border border-brand/25 bg-surface-1 p-3.5 md:p-4 shadow-2xs space-y-2.5">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                            <span className="text-[11px] font-extrabold uppercase tracking-wider text-brand flex items-center gap-1.5">
                                <Zap className="h-3.5 w-3.5 fill-brand text-brand" />
                                3-Tap Matchweek Autopilot
                            </span>
                            <span className="text-[11px] text-muted-foreground font-medium">
                                Run your whole week&apos;s WhatsApp &amp; secretary admin in 3 taps
                            </span>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                            {/* Tap 1: Midweek Training */}
                            {nextTrainingSession ? (
                                <button
                                    type="button"
                                    onClick={copyTrainingForWhatsApp}
                                    className="flex items-center justify-between gap-2.5 rounded-xl border border-emerald-500/30 bg-emerald-500/5 hover:bg-emerald-500/10 p-3 text-left transition-colors cursor-pointer"
                                >
                                    <div className="min-w-0">
                                        <span className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-500">
                                            1. Training Ready ✓
                                        </span>
                                        <p className="text-xs font-extrabold text-foreground truncate mt-0.5">
                                            {copiedWhatsApp === "training"
                                                ? "Training Briefing Copied!"
                                                : `Copy ${formatDate(nextTrainingSession.date)} Briefing`}
                                        </p>
                                    </div>
                                    <Copy className="h-4 w-4 text-emerald-500 shrink-0" />
                                </button>
                            ) : nextRoutineTrainingSlot ? (
                                <button
                                    type="button"
                                    disabled={isConfirmingWeeklyTraining}
                                    onClick={handleConfirmWeeklyTraining}
                                    className="flex items-center justify-between gap-2.5 rounded-xl border border-border bg-surface-2/80 hover:border-emerald-500/40 p-3 text-left transition-colors cursor-pointer"
                                >
                                    <div className="min-w-0">
                                        <span className="text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground">
                                            1. Midweek Training
                                        </span>
                                        <p className="text-xs font-extrabold text-foreground truncate mt-0.5">
                                            {isConfirmingWeeklyTraining
                                                ? "Scheduling..."
                                                : `Confirm ${nextRoutineTrainingSlot.dayName} ${nextRoutineTrainingSlot.timeStr}`}
                                        </p>
                                    </div>
                                    <Check className="h-4 w-4 text-emerald-500 shrink-0" />
                                </button>
                            ) : (
                                <Link
                                    href="/training?add=true"
                                    className="flex items-center justify-between gap-2.5 rounded-xl border border-border bg-surface-2/80 hover:border-brand/40 p-3 text-left transition-colors"
                                >
                                    <div className="min-w-0">
                                        <span className="text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground">
                                            1. Midweek Training
                                        </span>
                                        <p className="text-xs font-extrabold text-foreground truncate mt-0.5">
                                            + Schedule This Week&apos;s Session
                                        </p>
                                    </div>
                                    <ArrowRight className="h-4 w-4 text-muted-foreground shrink-0" />
                                </Link>
                            )}

                            {/* Tap 2: Matchday Availability / Chase Non-Responders (#12) */}
                            {nextMatch ? (
                                nonResponderMatchPlayers.length > 0 &&
                                (nextMatch.rsvpCounts?.total || 0) > 0 ? (
                                    <button
                                        type="button"
                                        onClick={copyChaseNonResponders}
                                        className="flex items-center justify-between gap-2.5 rounded-xl border border-amber-500/35 bg-amber-500/5 hover:bg-amber-500/10 p-3 text-left transition-colors cursor-pointer"
                                    >
                                        <div className="min-w-0">
                                            <span className="text-[10px] font-extrabold uppercase tracking-wider text-amber-500">
                                                2. {nextMatch.rsvpCounts?.available || 0} In • Chase Pending
                                            </span>
                                            <p className="text-xs font-extrabold text-foreground truncate mt-0.5">
                                                {copiedChaseNudge
                                                    ? "Chase Nudge Copied!"
                                                    : `Chase ${nonResponderMatchPlayers.length} Non-Responders`}
                                            </p>
                                        </div>
                                        <Users className="h-4 w-4 text-amber-500 shrink-0" />
                                    </button>
                                ) : (
                                    <button
                                        type="button"
                                        onClick={copyMatchForWhatsApp}
                                        className="flex items-center justify-between gap-2.5 rounded-xl border border-brand/30 bg-brand/5 hover:bg-brand/10 p-3 text-left transition-colors cursor-pointer"
                                    >
                                        <div className="min-w-0">
                                            <span className="text-[10px] font-extrabold uppercase tracking-wider text-brand">
                                                2. Matchday RSVP ({nextMatch.opponent})
                                            </span>
                                            <p className="text-xs font-extrabold text-foreground truncate mt-0.5">
                                                {copiedWhatsApp === "match"
                                                    ? "Match RSVP Copied!"
                                                    : "Copy WhatsApp Match RSVP"}
                                            </p>
                                        </div>
                                        <Copy className="h-4 w-4 text-brand shrink-0" />
                                    </button>
                                )
                            ) : (
                                <Link
                                    href="/matches?add=true"
                                    className="flex items-center justify-between gap-2.5 rounded-xl border border-border bg-surface-2/80 hover:border-brand/40 p-3 text-left transition-colors"
                                >
                                    <div className="min-w-0">
                                        <span className="text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground">
                                            2. Matchday Fixture
                                        </span>
                                        <p className="text-xs font-extrabold text-foreground truncate mt-0.5">
                                            + Add Next Match
                                        </p>
                                    </div>
                                    <ArrowRight className="h-4 w-4 text-muted-foreground shrink-0" />
                                </Link>
                            )}

                            {/* Tap 3: Ref & Away Secretary Confirmation Pack (#13) */}
                            {nextMatch ? (
                                <button
                                    type="button"
                                    onClick={copyRefAndOppositionConfirmation}
                                    className="flex items-center justify-between gap-2.5 rounded-xl border border-sky-500/30 bg-sky-500/5 hover:bg-sky-500/10 p-3 text-left transition-colors cursor-pointer"
                                >
                                    <div className="min-w-0">
                                        <span className="text-[10px] font-extrabold uppercase tracking-wider text-sky-500">
                                            3. {nextMatch.isHome ? "Secretary & Ref Pack" : "Away Travel Pack"}
                                        </span>
                                        <p className="text-xs font-extrabold text-foreground truncate mt-0.5">
                                            {copiedRefPack
                                                ? "Confirmation Pack Copied!"
                                                : nextMatch.isHome
                                                  ? "Copy Ref & Away Confirmation"
                                                  : "Copy Away Venue & Map Pin"}
                                        </p>
                                    </div>
                                    <Shield className="h-4 w-4 text-sky-500 shrink-0" />
                                </button>
                            ) : (
                                <Link
                                    href="/league"
                                    className="flex items-center justify-between gap-2.5 rounded-xl border border-border bg-surface-2/80 hover:border-brand/40 p-3 text-left transition-colors"
                                >
                                    <div className="min-w-0">
                                        <span className="text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground">
                                            3. Division Sync
                                        </span>
                                        <p className="text-xs font-extrabold text-foreground truncate mt-0.5">
                                            Connect FA Full-Time / League
                                        </p>
                                    </div>
                                    <Trophy className="h-4 w-4 text-muted-foreground shrink-0" />
                                </Link>
                            )}
                        </div>
                    </div>
                )}

                {/* ========================================================= */}
                {/* #6: POST-MATCH "FULL-TIME WHISTLE" 15-SECOND LOGGER       */}
                {/* ========================================================= */}
                {justLoggedMatchId && !fullTimeWhistleMatch && (
                    <div className="rounded-2xl border border-emerald-500/35 bg-emerald-500/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                            <div className="h-10 w-10 rounded-xl bg-emerald-500 text-white flex items-center justify-center shrink-0">
                                <Trophy className="h-5 w-5" />
                            </div>
                            <div className="min-w-0">
                                <p className="text-sm font-black text-foreground">
                                    Full-Time Result Saved!
                                </p>
                                <p className="text-xs text-muted-foreground">
                                    Share your 9:16 Full-Time or Man of the Match graphic straight to Instagram & WhatsApp.
                                </p>
                            </div>
                        </div>
                        <div className="flex items-center gap-2 flex-wrap shrink-0">
                            <Button
                                type="button"
                                size="sm"
                                onClick={() => openSocialModalForMatch(justLoggedMatchId, "full_time")}
                                className="h-8 text-xs font-extrabold bg-brand hover:bg-brand/90 text-white"
                            >
                                <Share2 className="h-3.5 w-3.5 mr-1.5" />
                                9:16 Full-Time Card
                            </Button>
                            <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => openSocialModalForMatch(justLoggedMatchId, "motm")}
                                className="h-8 text-xs font-extrabold border-amber-500/40 text-amber-500 hover:bg-amber-500/10"
                            >
                                <Award className="h-3.5 w-3.5 mr-1.5" />
                                9:16 MOTM Card
                            </Button>
                            <button
                                type="button"
                                onClick={() => setJustLoggedMatchId(null)}
                                className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground"
                                aria-label="Dismiss post-match share banner"
                            >
                                <X className="h-4 w-4" />
                            </button>
                        </div>
                    </div>
                )}

                {fullTimeWhistleMatch && (
                    <div
                        className="rounded-2xl border border-amber-500/40 bg-surface-1 p-4 md:p-5 shadow-xs space-y-4"
                        style={{
                            backgroundImage:
                                "radial-gradient(ellipse at top right, rgba(245, 158, 11, 0.12) 0%, transparent 65%)",
                        }}
                    >
                        <div className="flex items-start justify-between gap-3">
                            <div>
                                <div className="flex items-center gap-2 flex-wrap">
                                    <span className="inline-flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-widest px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-500 border border-amber-500/30">
                                        <Sparkles className="h-3 w-3" />
                                        Full-Time Whistle
                                    </span>
                                    <span className="text-xs text-muted-foreground font-semibold">
                                        {formatDate(fullTimeWhistleMatch.date)} • {fullTimeWhistleMatch.competition || "League"}
                                    </span>
                                </div>
                                <h2 className="text-base md:text-lg font-black text-foreground mt-1">
                                    Log result {fullTimeWhistleMatch.isHome ? "vs" : "away at"} {fullTimeWhistleMatch.opponent}
                                </h2>
                                <p className="text-xs text-muted-foreground">
                                    Tap in the final score, scorers and MOTM in 15 seconds to update your season stats & unlock your 9:16 result card.
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() =>
                                    setDismissedFtMatchIds((prev) => [...prev, fullTimeWhistleMatch.id])
                                }
                                title="Hide for now"
                                className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground shrink-0"
                            >
                                <X className="h-4 w-4" />
                            </button>
                        </div>

                        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-start">
                            {/* Score Steppers */}
                            <div className="lg:col-span-5 grid grid-cols-2 gap-2.5">
                                <div className="rounded-xl border border-border bg-surface-2/80 p-3 text-center">
                                    <p className="text-[10px] font-extrabold uppercase tracking-wider text-brand truncate">
                                        {settings.name || "Our Club"}
                                    </p>
                                    <div className="flex items-center justify-center gap-3 mt-2">
                                        <button
                                            type="button"
                                            onClick={() => setFtOurGoals((g) => Math.max(0, g - 1))}
                                            className="h-8 w-8 rounded-lg bg-surface-1 border border-border flex items-center justify-center text-foreground hover:border-brand/50"
                                            aria-label="Decrease our goals"
                                        >
                                            <Minus className="h-3.5 w-3.5" />
                                        </button>
                                        <span className="text-2xl font-black font-mono text-foreground w-8">
                                            {ftOurGoals}
                                        </span>
                                        <button
                                            type="button"
                                            onClick={() => setFtOurGoals((g) => g + 1)}
                                            className="h-8 w-8 rounded-lg bg-brand/15 border border-brand/35 flex items-center justify-center text-brand hover:bg-brand/25"
                                            aria-label="Increase our goals"
                                        >
                                            <Plus className="h-3.5 w-3.5" />
                                        </button>
                                    </div>
                                </div>

                                <div className="rounded-xl border border-border bg-surface-2/80 p-3 text-center">
                                    <p className="text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground truncate">
                                        {fullTimeWhistleMatch.opponent}
                                    </p>
                                    <div className="flex items-center justify-center gap-3 mt-2">
                                        <button
                                            type="button"
                                            onClick={() => setFtOppGoals((g) => Math.max(0, g - 1))}
                                            className="h-8 w-8 rounded-lg bg-surface-1 border border-border flex items-center justify-center text-foreground hover:border-foreground/40"
                                            aria-label="Decrease opponent goals"
                                        >
                                            <Minus className="h-3.5 w-3.5" />
                                        </button>
                                        <span className="text-2xl font-black font-mono text-foreground w-8">
                                            {ftOppGoals}
                                        </span>
                                        <button
                                            type="button"
                                            onClick={() => setFtOppGoals((g) => g + 1)}
                                            className="h-8 w-8 rounded-lg bg-surface-1 border border-border flex items-center justify-center text-foreground hover:border-foreground/40"
                                            aria-label="Increase opponent goals"
                                        >
                                            <Plus className="h-3.5 w-3.5" />
                                        </button>
                                    </div>
                                </div>
                            </div>

                            {/* Scorers, Assists & MOTM */}
                            <div className="lg:col-span-7 space-y-2.5">
                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                    <input
                                        type="text"
                                        value={ftGoalscorers}
                                        onChange={(e) => setFtGoalscorers(e.target.value)}
                                        placeholder="Goalscorers (e.g. J. Smith (2))"
                                        className="h-9 rounded-lg border border-border bg-surface-2 px-3 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-brand"
                                    />
                                    <input
                                        type="text"
                                        value={ftAssists}
                                        onChange={(e) => setFtAssists(e.target.value)}
                                        placeholder="Assists (optional)"
                                        className="h-9 rounded-lg border border-border bg-surface-2 px-3 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-brand"
                                    />
                                    <select
                                        value={ftMotm}
                                        onChange={(e) => setFtMotm(e.target.value)}
                                        className="h-9 rounded-lg border border-border bg-surface-2 px-2.5 text-xs text-foreground focus:outline-none focus:border-brand"
                                    >
                                        <option value="">⭐ Select Man of the Match...</option>
                                        {players.map((p) => {
                                            const label = formatPlayerName(p);
                                            return (
                                                <option key={p.id} value={label}>
                                                    {label} ({p.position})
                                                </option>
                                            );
                                        })}
                                    </select>
                                </div>

                                {players.length > 0 && ftOurGoals > 0 && (
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                        <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground mr-1">
                                            Tap scorer:
                                        </span>
                                        {players.slice(0, 14).map((p) => {
                                            const name = formatPlayerName(p);
                                            return (
                                                <button
                                                    key={p.id}
                                                    type="button"
                                                    onClick={() =>
                                                        setFtGoalscorers((cur) => appendPlayerToStatList(cur, name))
                                                    }
                                                    className="px-2 py-0.5 rounded-md bg-surface-2 hover:bg-brand/15 hover:text-brand border border-border text-[11px] font-semibold text-foreground transition-colors"
                                                >
                                                    + {name}
                                                </button>
                                            );
                                        })}
                                    </div>
                                )}

                                <div className="flex items-center justify-end gap-2 pt-1">
                                    <Link
                                        href="/matches"
                                        className="text-xs font-semibold text-muted-foreground hover:text-foreground px-2"
                                    >
                                        Full Match Editor
                                    </Link>
                                    <Button
                                        type="button"
                                        size="sm"
                                        disabled={isSavingFtResult}
                                        onClick={handleSaveFullTimeResult}
                                        className="h-9 px-4 text-xs font-extrabold bg-brand hover:bg-brand/90 text-white"
                                    >
                                        {isSavingFtResult ? (
                                            <>
                                                <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                                                Saving...
                                            </>
                                        ) : (
                                            <>
                                                <Check className="h-3.5 w-3.5 mr-1.5" />
                                                Save Full-Time Result ({ftOurGoals}–{ftOppGoals})
                                            </>
                                        )}
                                    </Button>
                                </div>
                            </div>
                        </div>
                    </div>
                )}

                {/* ========================================================= */}
                {/* #1: NEEDS ATTENTION / MANAGER'S TO-DO STRIP               */}
                {/* ========================================================= */}
                {actionItems.length > 0 && (
                    <div className="flex flex-col gap-2">
                        <div className="flex items-center justify-between px-0.5">
                            <span className="text-xs font-extrabold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                                <AlertCircle className="h-3.5 w-3.5 text-amber-500" />
                                Needs Attention ({actionItems.length})
                            </span>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                            {actionItems.map(item => {
                                const toneClasses =
                                    item.tone === "rose"
                                        ? "border-rose-500/30 bg-rose-500/5"
                                        : item.tone === "amber"
                                            ? "border-amber-500/30 bg-amber-500/5"
                                            : "border-brand/30 bg-brand/5";
                                return (
                                    <div
                                        key={item.id}
                                        className={`flex items-center justify-between gap-2.5 rounded-xl border p-3 transition-colors ${toneClasses}`}
                                    >
                                        <Link href={item.href} className="min-w-0 flex-1 group">
                                            <p className="text-xs font-bold text-foreground truncate group-hover:text-brand transition-colors">
                                                {item.label}
                                            </p>
                                            <p className="text-[11px] text-muted-foreground truncate mt-0.5">
                                                {item.sub}
                                            </p>
                                        </Link>
                                        <div className="flex items-center gap-1 shrink-0">
                                            <Link
                                                href={item.href}
                                                className="h-7 px-2.5 rounded-lg bg-surface-1 border border-border text-[11px] font-bold text-foreground hover:border-brand/40 flex items-center gap-1"
                                            >
                                                Open <ArrowRight className="h-3 w-3" />
                                            </Link>
                                            <button
                                                type="button"
                                                onClick={() => handleDismissPriority(item.id)}
                                                title="Dismiss for today"
                                                className="h-7 w-7 rounded-lg bg-surface-1 border border-border text-muted-foreground hover:text-emerald-500 flex items-center justify-center"
                                            >
                                                <Check className="h-3.5 w-3.5" />
                                            </button>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                )}

                {/* ========================================================= */}
                {/* COLLAPSIBLE 7-DAY "THIS WEEK AT A GLANCE" STRIP           */}
                {/* ========================================================= */}
                <WeeklyFootballCalendar
                    matches={matches}
                    trainings={trainingSessions}
                    title="This Week at a Glance"
                    daysToShow={7}
                    onSelectMatch={(id) => router.push(`/matchday-xi?match=${id}`)}
                />

                {/* ========================================================= */}
                {/* MATCHDAY & TRAINING BRIEFING ROW (3 CARDS)                */}
                {/* Next Match + Next Training + Last Match Quick Recap       */}
                {/* ========================================================= */}
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">

                    {/* CARD A: BROADCAST-STYLE NEXT MATCH + READINESS BAR */}
                    <Card
                        className="relative border-brand/30 bg-surface-1 shadow-xs flex flex-col justify-between overflow-hidden"
                        style={{
                            backgroundImage: `radial-gradient(ellipse at top right, ${clubAccentHex}14 0%, transparent 65%)`,
                        }}
                    >
                        <CardContent className="p-4 md:p-5 flex flex-col justify-between h-full gap-3.5">
                            <div>
                                {/* Header Row */}
                                <div className="flex items-center justify-between gap-2 mb-3">
                                    <span className="text-[11px] font-extrabold uppercase tracking-wider text-brand flex items-center gap-1.5">
                                        <Zap className="h-3.5 w-3.5 fill-brand text-brand" />
                                        Next Matchday
                                    </span>
                                    {nextMatch && (
                                        <div className="flex items-center gap-1.5">
                                            {timeLeft && (
                                                <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-brand/15 text-brand border border-brand/30">
                                                    {timeLeft.days > 0 ? `${timeLeft.days}d ${timeLeft.hours}h` : `${timeLeft.hours}h ${timeLeft.minutes}m`}
                                                </span>
                                            )}
                                            <Badge variant="outline" className="text-[10px] font-bold px-2 py-0 bg-surface-2/60">
                                                {nextMatch.competition || "League"}
                                            </Badge>
                                        </div>
                                    )}
                                </div>

                                {nextMatch ? (
                                    <div className="space-y-3">
                                        {/* Broadcast Crest-vs-Crest Box (Strict Home Left vs Away Right) */}
                                        {(() => {
                                            const ourTeamSide = {
                                                name: settings.name || "Our Club",
                                                logo: settings.logo,
                                                initials: getClubInitials(settings.name),
                                                pos: currentPosNumber,
                                                isOurs: true,
                                            };
                                            const oppTeamSide = {
                                                name: nextMatch.opponent,
                                                logo: nextOppBadgeUrl,
                                                initials: getClubInitials(nextMatch.opponent),
                                                pos: nextOppPos,
                                                isOurs: false,
                                            };
                                            const homeSide = nextMatch.isHome ? ourTeamSide : oppTeamSide;
                                            const awaySide = nextMatch.isHome ? oppTeamSide : ourTeamSide;

                                            return (
                                                <div className="rounded-xl border border-border bg-surface-2/65 p-3">
                                                    <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
                                                        {/* HOME TEAM (ALWAYS LEFT) */}
                                                        <div className="flex flex-col items-center text-center min-w-0">
                                                            <span className="text-[9px] font-extrabold uppercase tracking-widest text-emerald-500 mb-1">
                                                                Home
                                                            </span>
                                                            {homeSide.logo ? (
                                                                <img
                                                                    src={homeSide.logo}
                                                                    alt={homeSide.name}
                                                                    className={`h-10 w-10 object-contain rounded-xl bg-surface-1 p-1 border ${
                                                                        homeSide.isOurs ? "border-brand/40 ring-2 ring-brand/15" : "border-border"
                                                                    }`}
                                                                />
                                                            ) : (
                                                                <div
                                                                    className={`h-10 w-10 rounded-xl flex items-center justify-center text-xs font-black border ${
                                                                        homeSide.isOurs
                                                                            ? "bg-brand/15 text-brand border-brand/35"
                                                                            : "bg-surface-1 text-muted-foreground border-border"
                                                                    }`}
                                                                >
                                                                    {homeSide.initials}
                                                                </div>
                                                            )}
                                                            <span className={`text-xs font-black truncate max-w-full mt-1.5 ${homeSide.isOurs ? "text-brand" : "text-foreground"}`}>
                                                                {homeSide.name}
                                                            </span>
                                                            {homeSide.pos && (
                                                                <span className="text-[10px] font-bold text-muted-foreground">
                                                                    #{homeSide.pos}
                                                                </span>
                                                            )}
                                                        </div>

                                                        {/* CENTRE KICKOFF / VS */}
                                                        <div className="flex flex-col items-center justify-center px-1.5 text-center">
                                                            <span className="text-[10px] font-extrabold uppercase tracking-widest text-muted-foreground">
                                                                {formatDate(nextMatch.date)}
                                                            </span>
                                                            <span className="my-1 px-2.5 py-1 rounded-lg bg-surface-1 border border-border text-sm font-black font-mono text-foreground shadow-2xs">
                                                                {nextMatch.time || "TBC"}
                                                            </span>
                                                            <span className="text-[9px] font-bold uppercase tracking-wider text-muted-foreground">
                                                                {nextMatch.surface || "4G"}
                                                            </span>
                                                        </div>

                                                        {/* AWAY TEAM (ALWAYS RIGHT) */}
                                                        <div className="flex flex-col items-center text-center min-w-0">
                                                            <span className="text-[9px] font-extrabold uppercase tracking-widest text-sky-500 mb-1">
                                                                Away
                                                            </span>
                                                            {awaySide.logo ? (
                                                                <img
                                                                    src={awaySide.logo}
                                                                    alt={awaySide.name}
                                                                    className={`h-10 w-10 object-contain rounded-xl bg-surface-1 p-1 border ${
                                                                        awaySide.isOurs ? "border-brand/40 ring-2 ring-brand/15" : "border-border"
                                                                    }`}
                                                                />
                                                            ) : (
                                                                <div
                                                                    className={`h-10 w-10 rounded-xl flex items-center justify-center text-xs font-black border ${
                                                                        awaySide.isOurs
                                                                            ? "bg-brand/15 text-brand border-brand/35"
                                                                            : "bg-surface-1 text-muted-foreground border-border"
                                                                    }`}
                                                                >
                                                                    {awaySide.initials}
                                                                </div>
                                                            )}
                                                            <span className={`text-xs font-black truncate max-w-full mt-1.5 ${awaySide.isOurs ? "text-brand" : "text-foreground"}`}>
                                                                {awaySide.name}
                                                            </span>
                                                            {awaySide.pos && (
                                                                <span className="text-[10px] font-bold text-muted-foreground">
                                                                    #{awaySide.pos}
                                                                </span>
                                                            )}
                                                        </div>
                                                    </div>

                                                    {nextMatch.location && (
                                                        <div className="mt-2.5 pt-2 border-t border-border/70 flex items-center justify-center gap-1.5 text-[11px] text-muted-foreground">
                                                            <MapPin className="h-3 w-3 text-brand shrink-0" />
                                                            <span className="truncate">{nextMatch.location}</span>
                                                        </div>
                                                    )}
                                                </div>
                                            );
                                        })()}

                                        {/* Matchday Readiness Strip (XI / Bench / Scout Brief) */}
                                        <div className="space-y-1.5">
                                            <div className="flex items-center justify-between text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground px-0.5">
                                                <span>Matchday Readiness</span>
                                                <span className="text-foreground">
                                                    {[
                                                        nextMatchReadiness.startersCount >= 11,
                                                        nextMatchReadiness.subsCount >= 3,
                                                        nextMatchReadiness.scoutReady,
                                                    ].filter(Boolean).length}
                                                    /3 Ready
                                                </span>
                                            </div>
                                            <div className="grid grid-cols-3 gap-1.5">
                                                <Link
                                                    href={`/matchday-xi?match=${nextMatch.id}`}
                                                    className={`rounded-lg border px-2 py-1.5 text-center transition-colors ${
                                                        nextMatchReadiness.startersCount >= 11
                                                            ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-500"
                                                            : nextMatchReadiness.startersCount > 0
                                                                ? "bg-amber-500/10 border-amber-500/30 text-amber-500"
                                                                : "bg-surface-2 border-border text-muted-foreground hover:border-brand/40"
                                                    }`}
                                                >
                                                    <div className="text-[9px] font-bold uppercase tracking-wider opacity-80">Starting XI</div>
                                                    <div className="text-xs font-black mt-0.5">
                                                        {nextMatchReadiness.startersCount}/11 {nextMatchReadiness.startersCount >= 11 ? "✓" : ""}
                                                    </div>
                                                </Link>

                                                <Link
                                                    href={`/matchday-xi?match=${nextMatch.id}`}
                                                    className={`rounded-lg border px-2 py-1.5 text-center transition-colors ${
                                                        nextMatchReadiness.subsCount >= 5
                                                            ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-500"
                                                            : nextMatchReadiness.subsCount > 0
                                                                ? "bg-sky-500/10 border-sky-500/30 text-sky-500"
                                                                : "bg-surface-2 border-border text-muted-foreground hover:border-brand/40"
                                                    }`}
                                                >
                                                    <div className="text-[9px] font-bold uppercase tracking-wider opacity-80">Bench</div>
                                                    <div className="text-xs font-black mt-0.5">
                                                        {nextMatchReadiness.subsCount}/5 {nextMatchReadiness.subsCount >= 5 ? "✓" : ""}
                                                    </div>
                                                </Link>

                                                <Link
                                                    href={`/opposition?team=${encodeURIComponent(nextMatch.opponent)}`}
                                                    className={`rounded-lg border px-2 py-1.5 text-center transition-colors ${
                                                        nextMatchReadiness.scoutReady
                                                            ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-500"
                                                            : "bg-surface-2 border-border text-muted-foreground hover:border-brand/40"
                                                    }`}
                                                >
                                                    <div className="text-[9px] font-bold uppercase tracking-wider opacity-80">Scout</div>
                                                    <div className="text-xs font-black mt-0.5">
                                                        {nextMatchReadiness.scoutReady ? "Ready ✓" : "+ Add"}
                                                    </div>
                                                </Link>
                                            </div>
                                        </div>
                                    </div>
                                ) : (
                                    <div className="py-6 text-center">
                                        <p className="text-sm font-semibold text-muted-foreground">No upcoming fixture scheduled</p>
                                        {settings.normalMatchday && (
                                            <p className="text-[11px] text-muted-foreground mt-0.5">
                                                Usual matchday: {settings.normalMatchday}
                                            </p>
                                        )}
                                        <Link href="/matches?add=true" className="text-xs font-bold text-brand hover:underline mt-1.5 inline-block">
                                            + Add Fixture
                                        </Link>
                                    </div>
                                )}
                            </div>

                            {nextMatch && (
                                <div className="space-y-2 pt-3 border-t border-border">
                                    {nextOpponentScoutBrief && (
                                        <div className="rounded-lg bg-surface-2/80 border border-brand/25 p-2.5 text-[11px] space-y-1">
                                            <div className="flex items-center justify-between gap-2">
                                                <span className="font-extrabold uppercase tracking-wider text-brand text-[10px]">
                                                    🎯 Scout Brief ({nextOpponentScoutBrief.formation})
                                                </span>
                                                {nextOpponentScoutBrief.voiceNotesCount > 0 && (
                                                    <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-brand/15 text-brand">
                                                        🎙️ {nextOpponentScoutBrief.voiceNotesCount} Voice Note{nextOpponentScoutBrief.voiceNotesCount > 1 ? "s" : ""}
                                                    </span>
                                                )}
                                            </div>
                                            {nextOpponentScoutBrief.weaknesses && (
                                                <p className="text-muted-foreground truncate" title={nextOpponentScoutBrief.weaknesses}>
                                                    <strong className="text-emerald-500">Exploit:</strong> {nextOpponentScoutBrief.weaknesses}
                                                </p>
                                            )}
                                            {nextOpponentScoutBrief.dangerMen && (
                                                <p className="text-muted-foreground truncate" title={nextOpponentScoutBrief.dangerMen}>
                                                    <strong className="text-amber-500">Threats:</strong> {nextOpponentScoutBrief.dangerMen}
                                                </p>
                                            )}
                                            {!nextOpponentScoutBrief.weaknesses && nextOpponentScoutBrief.strengths && (
                                                <p className="text-muted-foreground truncate" title={nextOpponentScoutBrief.strengths}>
                                                    <strong className="text-sky-500">Strengths:</strong> {nextOpponentScoutBrief.strengths}
                                                </p>
                                            )}
                                        </div>
                                    )}
                                    <div className="space-y-1.5">
                                        <div className="flex items-center justify-between rounded-lg bg-surface-2/70 border border-border px-2.5 py-1.5 text-[11px]">
                                            <span className="font-bold text-muted-foreground flex items-center gap-1.5">
                                                <Users className="h-3 w-3 text-emerald-500" />
                                                {nextMatch.rsvpCounts && nextMatch.rsvpCounts.total > 0 ? (
                                                    <span>
                                                        <strong className="text-emerald-500">{nextMatch.rsvpCounts.available} In</strong>
                                                        {" • "}
                                                        <strong className="text-amber-500">{nextMatch.rsvpCounts.maybe} ?</strong>
                                                        {" • "}
                                                        <strong className="text-rose-500">{nextMatch.rsvpCounts.unavailable} Out</strong>
                                                    </span>
                                                ) : (
                                                    <span>0 player RSVPs yet</span>
                                                )}
                                            </span>
                                            <button
                                                type="button"
                                                onClick={copyMatchRsvpLink}
                                                className="inline-flex items-center gap-1 font-extrabold text-brand hover:underline"
                                            >
                                                <Link2 className="h-3 w-3" />
                                                {copiedRsvpLink === "match" ? "RSVP Link Copied!" : "1-Tap RSVP Link"}
                                            </button>
                                        </div>
                                        {(nonResponderMatchPlayers.length > 0 || nextMatch) && (
                                            <div className="flex items-center justify-between gap-2 text-[11px] px-0.5">
                                                {nonResponderMatchPlayers.length > 0 ? (
                                                    <button
                                                        type="button"
                                                        onClick={copyChaseNonResponders}
                                                        className="font-bold text-amber-500 hover:underline truncate cursor-pointer"
                                                    >
                                                        {copiedChaseNudge
                                                            ? "✓ Non-responder list copied!"
                                                            : `⏳ Chase ${nonResponderMatchPlayers.length} non-responders`}
                                                    </button>
                                                ) : (
                                                    <span className="text-emerald-500 font-bold">✓ Full squad replied</span>
                                                )}
                                                <button
                                                    type="button"
                                                    onClick={copyRefAndOppositionConfirmation}
                                                    className="font-bold text-sky-500 hover:underline shrink-0 cursor-pointer"
                                                >
                                                    {copiedRefPack
                                                        ? "✓ Pack copied!"
                                                        : nextMatch.isHome
                                                          ? "📋 Ref & Away Pack"
                                                          : "🗺️ Travel & Map Pin"}
                                                </button>
                                            </div>
                                        )}
                                        <div className="grid grid-cols-2 gap-2">
                                            <Button
                                                type="button"
                                                variant="outline"
                                                size="sm"
                                                onClick={copyMatchForWhatsApp}
                                                className="h-8 text-xs font-semibold w-full truncate"
                                            >
                                                <Copy className="h-3.5 w-3.5 mr-1.5 shrink-0 text-emerald-500" />
                                                <span className="truncate">
                                                    {copiedWhatsApp === "match" ? "Copied!" : "WhatsApp Copy"}
                                                </span>
                                            </Button>
                                            <Link
                                                href={`/matchday-xi?match=${nextMatch.id}`}
                                                className="h-8 px-3 rounded-md bg-brand hover:bg-brand/90 text-white text-xs font-bold inline-flex items-center justify-center gap-1 transition-colors"
                                            >
                                                Matchday Planner <ArrowRight className="h-3.5 w-3.5" />
                                            </Link>
                                        </div>
                                    </div>
                                </div>
                            )}
                        </CardContent>
                    </Card>

                    {/* CARD B: NEXT TRAINING + WHATSAPP COPY */}
                    <Card className="border-border bg-surface-1 shadow-xs flex flex-col justify-between overflow-hidden">
                        <CardContent className="p-4 md:p-5 flex flex-col justify-between h-full gap-4">
                            <div>
                                <div className="flex items-center justify-between gap-2 mb-3">
                                    <span className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-500 flex items-center gap-1.5">
                                        <CalendarDays className="h-3.5 w-3.5" />
                                        Next Training
                                    </span>
                                    {nextTrainingSession && (
                                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-500 border border-emerald-500/20">
                                            {nextTrainingSession.attendance?.filter((a: any) => a.status === "Present" || a.status === "Late").length || 0} In
                                            {nextTrainingSession.attendance?.filter((a: any) => a.status === "Absent").length
                                                ? ` • ${nextTrainingSession.attendance.filter((a: any) => a.status === "Absent").length} Out`
                                                : ""}
                                        </span>
                                    )}
                                </div>

                                {nextTrainingSession ? (
                                    <div className="space-y-2.5">
                                        <div className="text-xl md:text-2xl font-black text-foreground tracking-tight truncate">
                                            {nextTrainingSession.focus || nextTrainingSession.topic || "Team Training"}
                                        </div>
                                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground font-medium">
                                            <span className="inline-flex items-center gap-1.5">
                                                <Calendar className="h-3.5 w-3.5 text-emerald-500" />
                                                {formatDate(nextTrainingSession.date)}
                                            </span>
                                            <span className="inline-flex items-center gap-1.5">
                                                <Clock className="h-3.5 w-3.5 text-emerald-500" />
                                                {nextTrainingSession.time || "TBC"}
                                            </span>
                                            <span className="inline-flex items-center gap-1.5 truncate max-w-full">
                                                <MapPin className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
                                                <span className="truncate">{nextTrainingSession.location || "Training Ground"}</span>
                                            </span>
                                        </div>
                                    </div>
                                ) : (
                                    <div className="py-4 text-center space-y-2.5">
                                        <p className="text-sm font-semibold text-muted-foreground">No upcoming session scheduled</p>
                                        {nextRoutineTrainingSlot ? (
                                            <div className="space-y-2">
                                                <p className="text-[11px] text-muted-foreground">
                                                    Usual routine: <strong className="text-foreground">{nextRoutineTrainingSlot.dayName}</strong> at{" "}
                                                    <strong className="text-foreground">{nextRoutineTrainingSlot.timeStr}</strong>
                                                </p>
                                                <Button
                                                    type="button"
                                                    size="sm"
                                                    disabled={isConfirmingWeeklyTraining}
                                                    onClick={handleConfirmWeeklyTraining}
                                                    className="h-8 px-3.5 text-xs font-extrabold bg-emerald-600 hover:bg-emerald-500 text-white shadow-2xs"
                                                >
                                                    {isConfirmingWeeklyTraining ? (
                                                        <>
                                                            <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                                                            Scheduling...
                                                        </>
                                                    ) : (
                                                        <>
                                                            <Check className="h-3.5 w-3.5 mr-1.5" />
                                                            Confirm {formatDate(nextRoutineTrainingSlot.dateStr)} • {nextRoutineTrainingSlot.timeStr}
                                                        </>
                                                    )}
                                                </Button>
                                            </div>
                                        ) : null}
                                        <div>
                                            <Link href="/training?add=true" className="text-xs font-bold text-emerald-500 hover:underline inline-block">
                                                + Custom Training Session
                                            </Link>
                                        </div>
                                    </div>
                                )}
                            </div>

                            {nextTrainingSession && (
                                <div className="space-y-1.5 pt-3 border-t border-border">
                                    <div className="flex items-center justify-between rounded-lg bg-surface-2/70 border border-border px-2.5 py-1.5 text-[11px]">
                                        <span className="text-muted-foreground font-semibold">
                                            Share passwordless squad check-in
                                        </span>
                                        <button
                                            type="button"
                                            onClick={copyTrainingRsvpLink}
                                            className="inline-flex items-center gap-1 font-extrabold text-emerald-500 hover:underline"
                                        >
                                            <Link2 className="h-3 w-3" />
                                            {copiedRsvpLink === "training" ? "Link Copied!" : "1-Tap RSVP Link"}
                                        </button>
                                    </div>
                                    <div className="grid grid-cols-2 gap-2">
                                        <Button
                                            type="button"
                                            variant="outline"
                                            size="sm"
                                            onClick={copyTrainingForWhatsApp}
                                            className="h-8 text-xs font-semibold w-full truncate"
                                        >
                                            <Copy className="h-3.5 w-3.5 mr-1.5 shrink-0 text-emerald-500" />
                                            <span className="truncate">
                                                {copiedWhatsApp === "training" ? "Copied for WhatsApp!" : "WhatsApp Copy"}
                                            </span>
                                        </Button>
                                        <Link
                                            href={`/training/${nextTrainingSession.id}`}
                                            className="h-8 px-3 rounded-md bg-surface-2 hover:bg-accent border border-border text-foreground text-xs font-bold inline-flex items-center justify-center gap-1 transition-colors"
                                        >
                                            Register <ArrowRight className="h-3.5 w-3.5" />
                                        </Link>
                                    </div>
                                </div>
                            )}
                        </CardContent>
                    </Card>

                    {/* CARD C: LAST MATCH QUICK RECAP (Addition #1) */}
                    <Card className="border-border bg-surface-1 shadow-xs flex flex-col justify-between overflow-hidden">
                        <CardContent className="p-4 md:p-5 flex flex-col justify-between h-full gap-4">
                            <div>
                                <div className="flex items-center justify-between gap-2 mb-3">
                                    <span className="text-[11px] font-extrabold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                                        <Award className="h-3.5 w-3.5 text-amber-500" />
                                        Last Match Recap
                                    </span>
                                    {lastMatch && (
                                        <span className={`text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full border ${
                                            lastMatch.result === "Win"
                                                ? "bg-emerald-500/15 text-emerald-500 border-emerald-500/30"
                                                : lastMatch.result === "Draw"
                                                    ? "bg-amber-500/15 text-amber-500 border-amber-500/30"
                                                    : "bg-rose-500/15 text-rose-500 border-rose-500/30"
                                        }`}>
                                            {lastMatch.result}
                                        </span>
                                    )}
                                </div>

                                {lastMatch ? (
                                    <div className="space-y-2">
                                        <div className="flex items-baseline justify-between gap-2">
                                            <div className="flex items-center gap-1.5 min-w-0">
                                                <span className="text-lg md:text-xl font-black text-foreground truncate">
                                                    {lastMatch.isHome ? "vs" : "@"} {lastMatch.opponent}
                                                </span>
                                                {lastOppPos && (
                                                    <span className="text-[11px] font-extrabold px-1.5 py-0.5 rounded bg-surface-2 border border-border text-muted-foreground shrink-0">
                                                        #{lastOppPos}
                                                    </span>
                                                )}
                                            </div>
                                            <span className="text-xl md:text-2xl font-black text-foreground font-mono shrink-0">
                                                {formatClubScoreline(lastMatch.scoreline, Boolean(lastMatch.isHome)) || "—"}
                                            </span>
                                        </div>

                                        <div className="space-y-1 pt-1 text-xs">
                                            {lastMatch.goalscorers ? (
                                                <p className="text-muted-foreground truncate" title={lastMatch.goalscorers}>
                                                    ⚽ <strong className="text-foreground">Goals:</strong> {lastMatch.goalscorers}
                                                </p>
                                            ) : (
                                                <p className="text-muted-foreground text-[11px]">No goalscorers logged</p>
                                            )}
                                            {lastMatch.assists && (
                                                <p className="text-muted-foreground truncate" title={lastMatch.assists}>
                                                    👟 <strong className="text-foreground">Assists:</strong> {lastMatch.assists}
                                                </p>
                                            )}
                                            {lastMatch.motm && (
                                                <p className="text-amber-500 font-bold truncate">
                                                    ⭐ MOTM: {lastMatch.motm}
                                                </p>
                                            )}
                                        </div>
                                    </div>
                                ) : (
                                    <div className="py-6 text-center">
                                        <p className="text-sm font-semibold text-muted-foreground">No completed matches yet</p>
                                    </div>
                                )}
                            </div>

                            <div className="space-y-2 pt-3 border-t border-border text-xs">
                                {lastMatch && (
                                    <div className="grid grid-cols-2 gap-2">
                                        <Button
                                            type="button"
                                            variant="outline"
                                            size="sm"
                                            onClick={() => openSocialModalForMatch(lastMatch.id, "full_time")}
                                            className="h-8 text-xs font-bold w-full truncate"
                                        >
                                            <Share2 className="h-3.5 w-3.5 mr-1.5 shrink-0 text-brand" />
                                            <span className="truncate">9:16 Result Card</span>
                                        </Button>
                                        <Button
                                            type="button"
                                            variant="outline"
                                            size="sm"
                                            onClick={() => openSocialModalForMatch(lastMatch.id, "motm")}
                                            className="h-8 text-xs font-bold w-full truncate"
                                        >
                                            <Award className="h-3.5 w-3.5 mr-1.5 shrink-0 text-amber-500" />
                                            <span className="truncate">9:16 MOTM Card</span>
                                        </Button>
                                    </div>
                                )}
                                <div className="flex items-center justify-between">
                                    <span className="text-muted-foreground font-medium">
                                        {lastMatch ? formatDate(lastMatch.date) : ""}
                                    </span>
                                    <Link href="/matches" className="font-bold text-brand hover:underline inline-flex items-center gap-1">
                                        All Fixtures & Results <ArrowRight className="h-3.5 w-3.5" />
                                    </Link>
                                </div>
                            </div>
                        </CardContent>
                    </Card>
                </div>

                {/* ========================================================= */}
                {/* #3: SEASON LEADERBOARDS AT A GLANCE                       */}
                {/* ========================================================= */}
                <div className="flex flex-col gap-2.5">
                    <div className="flex items-center justify-between px-0.5">
                        <h2 className="text-xs font-extrabold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                            <Flame className="h-3.5 w-3.5 text-brand" />
                            Season Leaderboards
                        </h2>
                        <Link href="/squad" className="text-xs font-bold text-brand hover:underline">
                            Full Squad Stats &rarr;
                        </Link>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 md:gap-4">
                        {/* Top Goalscorer Podium Card */}
                        <div className="min-w-0 overflow-hidden rounded-2xl border border-border bg-surface-1 p-4 flex flex-col justify-between gap-3">
                            <div>
                                <div className="flex items-center justify-between gap-2">
                                    <p className="text-[10px] font-extrabold uppercase tracking-wider text-brand truncate flex items-center gap-1.5">
                                        <Target className="h-3.5 w-3.5 text-brand shrink-0" />
                                        Golden Boot
                                    </p>
                                    <span className="text-[10px] font-bold text-muted-foreground">Goals</span>
                                </div>
                                {leaderboards.topScorer ? (
                                    <div className="mt-2.5 space-y-2.5">
                                        <div className="flex items-center justify-between gap-2 rounded-xl bg-brand/5 border border-brand/20 px-2.5 py-2">
                                            <div className="flex items-center gap-2 min-w-0">
                                                <div
                                                    className="h-7 w-7 rounded-lg border border-border flex items-center justify-center shrink-0 shadow-2xs"
                                                    style={{ backgroundColor: `${clubShirtHex}22` }}
                                                >
                                                    <Shirt className="h-4 w-4 text-brand" />
                                                </div>
                                                <div className="min-w-0">
                                                    <p className="text-xs md:text-sm font-black text-foreground truncate">
                                                        {formatPlayerName(leaderboards.topScorer)}
                                                    </p>
                                                    <p className="text-[10px] text-muted-foreground">
                                                        {leaderboards.topScorer.position} • {leaderboards.topScorer.appearances || 0} apps
                                                    </p>
                                                </div>
                                            </div>
                                            <span className="text-xl md:text-2xl font-black text-brand shrink-0">
                                                {leaderboards.topScorer.goals}
                                            </span>
                                        </div>

                                        <div className="space-y-1.5">
                                            {leaderboards.topScorersList.map((p, idx) => {
                                                const maxG = Math.max(1, leaderboards.topScorer?.goals || 1);
                                                const pct = Math.max(12, Math.round(((p.goals || 0) / maxG) * 100));
                                                return (
                                                    <div key={p.id} className="space-y-0.5">
                                                        <div className="flex items-center justify-between text-[11px]">
                                                            <span className="truncate text-muted-foreground font-medium">
                                                                <strong className={idx === 0 ? "text-brand" : "text-foreground"}>{idx + 1}.</strong>{" "}
                                                                {formatPlayerName(p)}
                                                            </span>
                                                            <span className="font-extrabold text-foreground shrink-0 ml-2">{p.goals}</span>
                                                        </div>
                                                        <div className="h-1.5 w-full rounded-full bg-surface-2 overflow-hidden">
                                                            <div
                                                                className={`h-full rounded-full ${idx === 0 ? "bg-brand" : "bg-brand/45"}`}
                                                                style={{ width: `${pct}%` }}
                                                            />
                                                        </div>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    </div>
                                ) : (
                                    <p className="text-xs text-muted-foreground mt-3">No goals logged yet</p>
                                )}
                            </div>
                        </div>

                        {/* Most Assists Podium Card */}
                        <div className="min-w-0 overflow-hidden rounded-2xl border border-border bg-surface-1 p-4 flex flex-col justify-between gap-3">
                            <div>
                                <div className="flex items-center justify-between gap-2">
                                    <p className="text-[10px] font-extrabold uppercase tracking-wider text-sky-500 truncate flex items-center gap-1.5">
                                        <Sparkles className="h-3.5 w-3.5 text-sky-500 shrink-0" />
                                        Playmaker
                                    </p>
                                    <span className="text-[10px] font-bold text-muted-foreground">Assists</span>
                                </div>
                                {leaderboards.topAssister ? (
                                    <div className="mt-2.5 space-y-2.5">
                                        <div className="flex items-center justify-between gap-2 rounded-xl bg-sky-500/5 border border-sky-500/20 px-2.5 py-2">
                                            <div className="flex items-center gap-2 min-w-0">
                                                <div className="h-7 w-7 rounded-lg bg-sky-500/15 border border-sky-500/25 flex items-center justify-center shrink-0">
                                                    <Shirt className="h-4 w-4 text-sky-500" />
                                                </div>
                                                <div className="min-w-0">
                                                    <p className="text-xs md:text-sm font-black text-foreground truncate">
                                                        {formatPlayerName(leaderboards.topAssister)}
                                                    </p>
                                                    <p className="text-[10px] text-muted-foreground">
                                                        {leaderboards.topAssister.position} • {leaderboards.topAssister.appearances || 0} apps
                                                    </p>
                                                </div>
                                            </div>
                                            <span className="text-xl md:text-2xl font-black text-sky-500 shrink-0">
                                                {leaderboards.topAssister.assists}
                                            </span>
                                        </div>

                                        <div className="space-y-1.5">
                                            {leaderboards.topAssistersList.map((p, idx) => {
                                                const maxA = Math.max(1, leaderboards.topAssister?.assists || 1);
                                                const pct = Math.max(12, Math.round(((p.assists || 0) / maxA) * 100));
                                                return (
                                                    <div key={p.id} className="space-y-0.5">
                                                        <div className="flex items-center justify-between text-[11px]">
                                                            <span className="truncate text-muted-foreground font-medium">
                                                                <strong className={idx === 0 ? "text-sky-500" : "text-foreground"}>{idx + 1}.</strong>{" "}
                                                                {formatPlayerName(p)}
                                                            </span>
                                                            <span className="font-extrabold text-foreground shrink-0 ml-2">{p.assists}</span>
                                                        </div>
                                                        <div className="h-1.5 w-full rounded-full bg-surface-2 overflow-hidden">
                                                            <div
                                                                className={`h-full rounded-full ${idx === 0 ? "bg-sky-500" : "bg-sky-500/45"}`}
                                                                style={{ width: `${pct}%` }}
                                                            />
                                                        </div>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    </div>
                                ) : (
                                    <p className="text-xs text-muted-foreground mt-3">No assists logged yet</p>
                                )}
                            </div>
                        </div>

                        {/* MOTM or Goal Contributions (G+A) Podium Card */}
                        <div className="min-w-0 overflow-hidden rounded-2xl border border-border bg-surface-1 p-4 flex flex-col justify-between gap-3">
                            <div>
                                <div className="flex items-center justify-between gap-2">
                                    <p className="text-[10px] font-extrabold uppercase tracking-wider text-amber-500 truncate flex items-center gap-1.5">
                                        <Award className="h-3.5 w-3.5 text-amber-500 shrink-0" />
                                        {leaderboards.topMotm ? "Man of the Match" : "Goal Contributions"}
                                    </p>
                                    <span className="text-[10px] font-bold text-muted-foreground">
                                        {leaderboards.topMotm ? "Awards" : "G + A"}
                                    </span>
                                </div>

                                {leaderboards.topMotm ? (
                                    <div className="mt-2.5 space-y-2.5">
                                        <div className="flex items-center justify-between gap-2 rounded-xl bg-amber-500/5 border border-amber-500/20 px-2.5 py-2">
                                            <div className="flex items-center gap-2 min-w-0">
                                                <div className="h-7 w-7 rounded-lg bg-amber-500/15 border border-amber-500/25 flex items-center justify-center shrink-0">
                                                    <Award className="h-4 w-4 text-amber-500" />
                                                </div>
                                                <div className="min-w-0">
                                                    <p className="text-xs md:text-sm font-black text-foreground truncate">
                                                        {leaderboards.topMotm.name}
                                                    </p>
                                                    <p className="text-[10px] text-muted-foreground">Season MOTM Leader</p>
                                                </div>
                                            </div>
                                            <span className="text-xl md:text-2xl font-black text-amber-500 shrink-0">
                                                {leaderboards.topMotm.count}
                                            </span>
                                        </div>

                                        <div className="space-y-1.5">
                                            {leaderboards.motmList.map((entry, idx) => {
                                                const maxM = Math.max(1, leaderboards.topMotm?.count || 1);
                                                const pct = Math.max(12, Math.round((entry.count / maxM) * 100));
                                                return (
                                                    <div key={entry.name} className="space-y-0.5">
                                                        <div className="flex items-center justify-between text-[11px]">
                                                            <span className="truncate text-muted-foreground font-medium">
                                                                <strong className={idx === 0 ? "text-amber-500" : "text-foreground"}>{idx + 1}.</strong>{" "}
                                                                {entry.name}
                                                            </span>
                                                            <span className="font-extrabold text-foreground shrink-0 ml-2">{entry.count}</span>
                                                        </div>
                                                        <div className="h-1.5 w-full rounded-full bg-surface-2 overflow-hidden">
                                                            <div
                                                                className={`h-full rounded-full ${idx === 0 ? "bg-amber-500" : "bg-amber-500/45"}`}
                                                                style={{ width: `${pct}%` }}
                                                            />
                                                        </div>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    </div>
                                ) : leaderboards.topContributor ? (
                                    <div className="mt-2.5 space-y-2.5">
                                        <div className="flex items-center justify-between gap-2 rounded-xl bg-amber-500/5 border border-amber-500/20 px-2.5 py-2">
                                            <div className="flex items-center gap-2 min-w-0">
                                                <div className="h-7 w-7 rounded-lg bg-amber-500/15 border border-amber-500/25 flex items-center justify-center shrink-0">
                                                    <Flame className="h-4 w-4 text-amber-500" />
                                                </div>
                                                <div className="min-w-0">
                                                    <p className="text-xs md:text-sm font-black text-foreground truncate">
                                                        {formatPlayerName(leaderboards.topContributor)}
                                                    </p>
                                                    <p className="text-[10px] text-muted-foreground">
                                                        {leaderboards.topContributor.goals}G + {leaderboards.topContributor.assists}A
                                                    </p>
                                                </div>
                                            </div>
                                            <span className="text-xl md:text-2xl font-black text-amber-500 shrink-0">
                                                {leaderboards.topContributor.totalGA}
                                            </span>
                                        </div>

                                        <div className="space-y-1.5">
                                            {leaderboards.topContributorsList.map((p, idx) => {
                                                const maxGA = Math.max(1, leaderboards.topContributor?.totalGA || 1);
                                                const pct = Math.max(12, Math.round((p.totalGA / maxGA) * 100));
                                                return (
                                                    <div key={p.id} className="space-y-0.5">
                                                        <div className="flex items-center justify-between text-[11px]">
                                                            <span className="truncate text-muted-foreground font-medium">
                                                                <strong className={idx === 0 ? "text-amber-500" : "text-foreground"}>{idx + 1}.</strong>{" "}
                                                                {formatPlayerName(p)}
                                                            </span>
                                                            <span className="font-extrabold text-foreground shrink-0 ml-2">{p.totalGA}</span>
                                                        </div>
                                                        <div className="h-1.5 w-full rounded-full bg-surface-2 overflow-hidden">
                                                            <div
                                                                className={`h-full rounded-full ${idx === 0 ? "bg-amber-500" : "bg-amber-500/45"}`}
                                                                style={{ width: `${pct}%` }}
                                                            />
                                                        </div>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    </div>
                                ) : (
                                    <p className="text-xs text-muted-foreground mt-3">No contributions logged yet</p>
                                )}
                            </div>
                        </div>

                        {/* Training Commitment Podium Card */}
                        <div className="min-w-0 overflow-hidden rounded-2xl border border-border bg-surface-1 p-4 flex flex-col justify-between gap-3">
                            <div>
                                <div className="flex items-center justify-between gap-2">
                                    <p className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-500 truncate flex items-center gap-1.5">
                                        <Users className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
                                        Training Leader
                                    </p>
                                    <span className="text-[10px] font-bold text-muted-foreground">
                                        Avg {leaderboards.teamAvgAttendance}%
                                    </span>
                                </div>
                                {leaderboards.topTrainingPlayer ? (
                                    <div className="mt-2.5 space-y-2.5">
                                        <div className="flex items-center justify-between gap-2 rounded-xl bg-emerald-500/5 border border-emerald-500/20 px-2.5 py-2">
                                            <div className="flex items-center gap-2 min-w-0">
                                                <div className="h-7 w-7 rounded-lg bg-emerald-500/15 border border-emerald-500/25 flex items-center justify-center shrink-0">
                                                    <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                                                </div>
                                                <div className="min-w-0">
                                                    <p className="text-xs md:text-sm font-black text-foreground truncate">
                                                        {leaderboards.topTrainingPlayer.name}
                                                    </p>
                                                    <p className="text-[10px] text-muted-foreground">
                                                        {leaderboards.topTrainingPlayer.present}/{leaderboards.topTrainingPlayer.total} sessions
                                                    </p>
                                                </div>
                                            </div>
                                            <span className="text-xl md:text-2xl font-black text-emerald-500 shrink-0">
                                                {leaderboards.topTrainingPlayer.rate}%
                                            </span>
                                        </div>

                                        <div className="space-y-1.5">
                                            {leaderboards.trainingList.map((entry, idx) => (
                                                <div key={entry.name} className="space-y-0.5">
                                                    <div className="flex items-center justify-between text-[11px]">
                                                        <span className="truncate text-muted-foreground font-medium">
                                                            <strong className={idx === 0 ? "text-emerald-500" : "text-foreground"}>{idx + 1}.</strong>{" "}
                                                            {entry.name}
                                                        </span>
                                                        <span className="font-extrabold text-foreground shrink-0 ml-2">{entry.rate}%</span>
                                                    </div>
                                                    <div className="h-1.5 w-full rounded-full bg-surface-2 overflow-hidden">
                                                        <div
                                                            className={`h-full rounded-full ${idx === 0 ? "bg-emerald-500" : "bg-emerald-500/45"}`}
                                                            style={{ width: `${Math.max(12, entry.rate)}%` }}
                                                        />
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                ) : (
                                    <p className="text-xs text-muted-foreground mt-3">Take register in Training</p>
                                )}
                            </div>
                        </div>
                    </div>
                </div>

                {/* ========================================================= */}
                {/* BOTTOM SPLIT: #4 (3-ROW MINI TABLE) & #2 (UNAVAILABLE)    */}
                {/* ========================================================= */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">

                    {/* #4: 3-ROW MINI LEAGUE TABLE CONTEXT */}
                    <Card className="border-border bg-surface-1 shadow-xs overflow-hidden">
                        <CardContent className="p-4 md:p-5 flex flex-col justify-between h-full gap-3">
                            <div className="flex items-center justify-between gap-2">
                                <div>
                                    <h3 className="text-xs font-extrabold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                                        <Trophy className="h-3.5 w-3.5 text-brand" />
                                        League Table Context
                                    </h3>
                                    <p className="text-[11px] text-muted-foreground mt-0.5">
                                        Immediate rivals around your current position
                                    </p>
                                </div>
                                <div className="flex items-center gap-2">
                                    {settings.leagueUrl && (
                                        <Button
                                            type="button"
                                            variant="outline"
                                            size="sm"
                                            disabled={isSyncing}
                                            onClick={syncLeague}
                                            className="h-7 px-2 text-[11px]"
                                        >
                                            <RefreshCw className={`h-3 w-3 mr-1 ${isSyncing ? "animate-spin" : ""}`} />
                                            {isSyncing ? "Syncing" : "Sync"}
                                        </Button>
                                    )}
                                    <Link href="/league" className="text-xs font-bold text-brand hover:underline">
                                        Full Table &rarr;
                                    </Link>
                                </div>
                            </div>

                            {miniTableRows.length > 0 ? (
                                <div className="rounded-xl border border-border overflow-hidden">
                                    <table className="w-full text-xs text-left table-fixed">
                                        <thead className="bg-surface-2 text-[10px] uppercase text-muted-foreground border-b border-border">
                                            <tr>
                                                <th className="w-9 pl-3 py-2 font-bold">#</th>
                                                <th className="py-2 px-2 font-bold">Club</th>
                                                <th className="w-9 py-2 text-center font-bold">P</th>
                                                <th className="w-11 py-2 text-center font-bold">GD</th>
                                                <th className="w-11 pr-3 py-2 text-center font-bold text-foreground">Pts</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {miniTableRows.map((r, i) => {
                                                const isOurs = r.is_our_club || (settings.name && r.team_name.toLowerCase().includes(settings.name.toLowerCase()));
                                                const streaks = getRowStreakBadges(r);
                                                return (
                                                    <tr
                                                        key={i}
                                                        className={`border-b last:border-b-0 border-border ${
                                                            isOurs ? "bg-brand/10 border-l-4 border-l-brand font-bold" : ""
                                                        }`}
                                                    >
                                                        <td className="pl-3 py-2.5 font-bold">{r.position}</td>
                                                        <td className={`py-2.5 px-2 truncate ${isOurs ? "text-brand font-extrabold" : "text-foreground font-medium"}`}>
                                                            <div className="flex items-center gap-1.5 truncate">
                                                                <span className="truncate">{r.team_name}</span>
                                                                {streaks.winStreak && (
                                                                    <span className="inline-flex items-center rounded-full bg-orange-500/15 text-orange-600 dark:text-orange-300 border border-orange-500/35 px-1.5 py-0 text-[9px] font-bold shrink-0">
                                                                        {streaks.winStreak}
                                                                    </span>
                                                                )}
                                                                {streaks.unbeatenStreak && (
                                                                    <span className="inline-flex items-center rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border border-emerald-500/35 px-1.5 py-0 text-[9px] font-bold shrink-0">
                                                                        {streaks.unbeatenStreak}
                                                                    </span>
                                                                )}
                                                            </div>
                                                        </td>
                                                        <td className="py-2.5 text-center text-muted-foreground">{r.played}</td>
                                                        <td className={`py-2.5 text-center font-mono text-[11px] ${
                                                            r.goal_difference > 0 ? "text-emerald-500" : r.goal_difference < 0 ? "text-rose-500" : "text-muted-foreground"
                                                        }`}>
                                                            {r.goal_difference > 0 ? `+${r.goal_difference}` : r.goal_difference}
                                                        </td>
                                                        <td className="pr-3 py-2.5 text-center font-black text-foreground">{r.points}</td>
                                                    </tr>
                                                );
                                            })}
                                        </tbody>
                                    </table>
                                </div>
                            ) : (
                                <div className="rounded-xl border border-dashed border-border p-6 text-center">
                                    <p className="text-xs text-muted-foreground">No league standings connected yet.</p>
                                    <Link href="/league" className="text-xs font-bold text-brand hover:underline mt-1 inline-block">
                                        Connect League Table &rarr;
                                    </Link>
                                </div>
                            )}
                        </CardContent>
                    </Card>

                    {/* #2: WHO'S UNAVAILABLE FOR NEXT MATCH (SEGMENTED AVAILABILITY BAR) */}
                    <Card className="border-border bg-surface-1 shadow-xs overflow-hidden">
                        <CardContent className="p-4 md:p-5 flex flex-col justify-between h-full gap-3.5">
                            <div className="space-y-3">
                                <div className="flex items-center justify-between gap-2">
                                    <div>
                                        <h3 className="text-xs font-extrabold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                                            <HeartPulse className="h-3.5 w-3.5 text-rose-500" />
                                            Squad Availability & Absences
                                        </h3>
                                        <p className="text-[11px] text-muted-foreground mt-0.5">
                                            {players.length > 0
                                                ? `${Math.round((availablePlayers.length / players.length) * 100)}% of active squad ready for selection`
                                                : "Add squad members to track medical & matchday availability"}
                                        </p>
                                    </div>
                                    <Link href="/squad" className="text-xs font-bold text-brand hover:underline shrink-0">
                                        Manage Squad &rarr;
                                    </Link>
                                </div>

                                {/* Multi-Segment Squad Availability Bar */}
                                {players.length > 0 && (
                                    <div className="space-y-2">
                                        <div className="h-3 w-full rounded-full bg-surface-2 border border-border overflow-hidden flex p-0.5 gap-0.5">
                                            {availablePlayers.length > 0 && (
                                                <div
                                                    className="h-full rounded-l-full first:rounded-l-full last:rounded-r-full bg-emerald-500 transition-all"
                                                    style={{ width: `${(availablePlayers.length / players.length) * 100}%` }}
                                                    title={`Available: ${availablePlayers.length}`}
                                                />
                                            )}
                                            {injuredPlayers.length > 0 && (
                                                <div
                                                    className="h-full first:rounded-l-full last:rounded-r-full bg-rose-500 transition-all"
                                                    style={{ width: `${(injuredPlayers.length / players.length) * 100}%` }}
                                                    title={`Injured / Doubtful: ${injuredPlayers.length}`}
                                                />
                                            )}
                                            {suspendedPlayers.length > 0 && (
                                                <div
                                                    className="h-full first:rounded-l-full last:rounded-r-full bg-amber-500 transition-all"
                                                    style={{ width: `${(suspendedPlayers.length / players.length) * 100}%` }}
                                                    title={`Suspended: ${suspendedPlayers.length}`}
                                                />
                                            )}
                                            {holidayPlayers.length > 0 && (
                                                <div
                                                    className="h-full first:rounded-l-full last:rounded-r-full bg-sky-500 transition-all"
                                                    style={{ width: `${(holidayPlayers.length / players.length) * 100}%` }}
                                                    title={`Away / Holiday: ${holidayPlayers.length}`}
                                                />
                                            )}
                                        </div>

                                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                                            <div className="flex items-center justify-between rounded-lg bg-emerald-500/10 border border-emerald-500/25 px-2 py-1 text-[11px]">
                                                <span className="inline-flex items-center gap-1.5 font-bold text-emerald-500">
                                                    <span className="h-2 w-2 rounded-full bg-emerald-500" />
                                                    Fit
                                                </span>
                                                <span className="font-black text-foreground">{availablePlayers.length}</span>
                                            </div>
                                            <div className="flex items-center justify-between rounded-lg bg-rose-500/10 border border-rose-500/25 px-2 py-1 text-[11px]">
                                                <span className="inline-flex items-center gap-1.5 font-bold text-rose-500">
                                                    <span className="h-2 w-2 rounded-full bg-rose-500" />
                                                    Injured
                                                </span>
                                                <span className="font-black text-foreground">{injuredPlayers.length}</span>
                                            </div>
                                            <div className="flex items-center justify-between rounded-lg bg-amber-500/10 border border-amber-500/25 px-2 py-1 text-[11px]">
                                                <span className="inline-flex items-center gap-1.5 font-bold text-amber-500">
                                                    <span className="h-2 w-2 rounded-full bg-amber-500" />
                                                    Suspended
                                                </span>
                                                <span className="font-black text-foreground">{suspendedPlayers.length}</span>
                                            </div>
                                            <div className="flex items-center justify-between rounded-lg bg-sky-500/10 border border-sky-500/25 px-2 py-1 text-[11px]">
                                                <span className="inline-flex items-center gap-1.5 font-bold text-sky-500">
                                                    <span className="h-2 w-2 rounded-full bg-sky-500" />
                                                    Away
                                                </span>
                                                <span className="font-black text-foreground">{holidayPlayers.length}</span>
                                            </div>
                                        </div>
                                    </div>
                                )}
                            </div>

                            {unavailablePlayers.length > 0 ? (
                                <div className="flex flex-col gap-2 max-h-[190px] overflow-y-auto pr-0.5">
                                    {unavailablePlayers.map(p => {
                                        const statusTone =
                                            p.medicalStatus === "Suspended"
                                                ? "bg-amber-500/15 text-amber-500 border-amber-500/30"
                                                : p.medicalStatus === "Holiday"
                                                    ? "bg-sky-500/15 text-sky-500 border-sky-500/30"
                                                    : "bg-rose-500/15 text-rose-500 border-rose-500/30";
                                        const detail =
                                            p.medicalStatus === "Suspended"
                                                ? [p.suspensionReason, p.suspensionDuration].filter(Boolean).join(" • ")
                                                : [p.injuryType, p.injuryDuration].filter(Boolean).join(" • ");

                                        return (
                                            <Link
                                                key={p.id}
                                                href={`/squad/${p.id}`}
                                                className="flex items-center justify-between gap-2 rounded-xl border border-border bg-surface-2/50 hover:bg-surface-2 px-3 py-2 transition-colors min-w-0"
                                            >
                                                <div className="flex items-center gap-2 min-w-0">
                                                    <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-surface-1 border border-border text-muted-foreground shrink-0">
                                                        {p.position}
                                                    </span>
                                                    <div className="min-w-0">
                                                        <p className="text-xs font-bold text-foreground truncate">
                                                            {formatPlayerName(p)}
                                                        </p>
                                                        {detail && (
                                                            <p className="text-[10px] text-muted-foreground truncate">
                                                                {detail}
                                                            </p>
                                                        )}
                                                    </div>
                                                </div>
                                                <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border shrink-0 ${statusTone}`}>
                                                    {p.medicalStatus}
                                                </span>
                                            </Link>
                                        );
                                    })}
                                </div>
                            ) : (
                                <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-5 flex items-center justify-center gap-2.5 text-center">
                                    <CheckCircle2 className="h-5 w-5 text-emerald-500 shrink-0" />
                                    <span className="text-xs font-bold text-emerald-500">
                                        Full Squad Available — 0 Injuries, Suspensions, or Absences
                                    </span>
                                </div>
                            )}
                        </CardContent>
                    </Card>

                </div>
            </div>

            <SocialGraphicModal
                open={socialModalOpen}
                onOpenChange={setSocialModalOpen}
                initialVariant={socialModalVariant}
                allowedVariants={["full_time", "motm"]}
                data={socialModalData}
            />
        </div>
    );
}
