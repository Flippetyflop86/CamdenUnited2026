"use client";

import React, { useEffect, useState, useMemo, useRef } from "react";
import Link from "next/link";
import { useAuth } from "@/context/auth-context";
import { SUBS_PAYMENTS_COMING_SOON, canAccessSubsPayments } from "@/lib/feature-flags";
import { useClub } from "@/context/club-context";
import { supabase, fetchScopedMatchPlayerStats } from "@/lib/supabase";
import { extractLineupFromRawNotes, parseStatTextString } from "@/lib/match-stats-sync";
import { isFormerPlayer, isPlayerUnder18, parsePlayerU18Safeguarding } from "@/lib/utils";
import {
    calculateClubFlowFee,
    encodePaymentDescription,
    parsePaymentDescription,
} from "@/lib/clubflow-pay";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import {
    CreditCard,
    Plus,
    Copy,
    Check,
    RefreshCw,
    Landmark,
    CheckCircle2,
    Trash2,
    Pencil,
    Sparkles,
    Search,
    Receipt,
    Smartphone,
    Building2,
    Share2,
    Bell,
    ChevronDown,
    ChevronUp,
    Mail,
    UserPlus,
    Loader2,
    Lock,
    Eye,
    ArrowLeft,
    Link2,
    MoreHorizontal,
    MessageCircle,
} from "lucide-react";

interface PaymentRequest {
    id: string;
    player_id: string;
    amount: number;
    description: string;
    status: "Unpaid" | "Paid" | "Void";
    created_at: string;
    paid_at?: string | null;
    stripe_checkout_session_id?: string | null;
}

interface Player {
    id: string;
    user_id?: string | null;
    first_name: string;
    last_name: string;
    position?: string;
    notes?: string;
    email?: string | null;
    status?: string | null;
}

export interface StandardFineRule {
    id: string;
    title: string;
    category: "Subs & Fees" | "Discipline" | "Punctuality" | "Kit & Gear" | "Matchday" | "Custom";
    amount: number;
    emoji: string;
}

interface NamedClubAccount {
    id: string;
    label: string;
    sortCode?: string;
    accountNumber?: string;
}

interface ClubPayoutAccountConfig {
    accountName: string;
    sortCode: string;
    accountNumber: string;
    defaultFeeCoverage: "player" | "club";
    accountHolderType: "individual" | "company" | "non_profit";
    treasurerFirstName: string;
    treasurerLastName: string;
    treasurerEmail: string;
    namedAccounts?: NamedClubAccount[];
    paymentsSkippedInOnboarding?: boolean;
}

interface EventQuickSelectOption {
    id: string;
    label: string;
    playerIds: string[];
    suggestedTitle: string;
}

const DEFAULT_STANDARD_FINES: StandardFineRule[] = [
    { id: "sub-match", title: "Saturday Match Sub", category: "Subs & Fees", amount: 5, emoji: "⚽" },
    { id: "sub-monthly", title: "Monthly Club Subs", category: "Subs & Fees", amount: 25, emoji: "📅" },
    { id: "sub-training", title: "Training Sub", category: "Subs & Fees", amount: 4, emoji: "🏃" },
    { id: "sub-signing", title: "Signing-On Fee", category: "Subs & Fees", amount: 30, emoji: "✍️" },
    { id: "fine-yellow", title: "Yellow Card Fine", category: "Discipline", amount: 5, emoji: "🟨" },
    { id: "fine-red-card", title: "Red Card Fine", category: "Discipline", amount: 20, emoji: "🟥" },
    { id: "fine-late", title: "Late Fine", category: "Punctuality", amount: 5, emoji: "⏰" },
];

function getDefaultDueDateStr(daysAhead = 5): string {
    const d = new Date();
    d.setDate(d.getDate() + daysAhead);
    return d.toISOString().split("T")[0];
}

export default function PlayerPaymentsPage() {
    const { user, clubId, isManager, isLoading: authLoading } = useAuth();
    const { settings } = useClub();
    const hasPrivatePaymentsAccess = canAccessSubsPayments(user?.email);

    const [previewComingSoonView, setPreviewComingSoonView] = useState(false);
    const [loading, setLoading] = useState(true);
    const [connectAccount, setConnectAccount] = useState<string | null>(null);
    const [onboardingComplete, setOnboardingComplete] = useState(false);
    const [connectBanner, setConnectBanner] = useState<"success" | "refresh" | null>(null);
    const [players, setPlayers] = useState<Player[]>([]);
    const [payments, setPayments] = useState<PaymentRequest[]>([]);
    const [eventOptions, setEventOptions] = useState<EventQuickSelectOption[]>([]);

    // Main Clean Navigation & Filters
    const [activeView, setActiveView] = useState<"requests" | "players">("requests");
    const [groupStatusFilter, setGroupStatusFilter] = useState<"ALL" | "OPEN" | "SETTLED">("ALL");
    const [playerFilter, setPlayerFilter] = useState<"ALL" | "OWING" | "REGISTERED">("ALL");
    const [ledgerSearch, setLedgerSearch] = useState("");
    const [activeSquadOnly, setActiveSquadOnly] = useState(true);
    const [expandedGroupKeys, setExpandedGroupKeys] = useState<Record<string, boolean>>({});
    const [groupMemberFilter, setGroupMemberFilter] = useState<
        Record<string, "ALL" | "Unanswered" | "Paid" | "Declined">
    >({});

    // Header Overflow Menu
    const [moreMenuOpen, setMoreMenuOpen] = useState(false);
    const moreMenuRef = useRef<HTMLDivElement>(null);

    // Modals
    const [isRequestModalOpen, setIsRequestModalOpen] = useState(false);
    const [showMoreRequestOptions, setShowMoreRequestOptions] = useState(false);
    const [isShareLinkModalOpen, setIsShareLinkModalOpen] = useState(false);
    const [isInvitePlayersModalOpen, setIsInvitePlayersModalOpen] = useState(false);
    const [isPresetsModalOpen, setIsPresetsModalOpen] = useState(false);
    const [isEditingAccountModal, setIsEditingAccountModal] = useState(false);

    // Shareable Custom-Amount Payment Link Generator State
    const [linkMode, setLinkMode] = useState<"fixed" | "open">("fixed");
    const [linkAmount, setLinkAmount] = useState<string>("5");
    const [linkReason, setLinkReason] = useState<string>("Saturday Match Sub");
    const [copiedCustomLink, setCopiedCustomLink] = useState(false);

    // Spond-Style Player Signup Invites State
    const [clubSignupUrl, setClubSignupUrl] = useState<string>("");
    const [loadingSignupUrl, setLoadingSignupUrl] = useState(false);
    const [copiedSignupUrl, setCopiedSignupUrl] = useState(false);
    const [invitingPlayerId, setInvitingPlayerId] = useState<string | null>(null);
    const [copiedInvitePlayerId, setCopiedInvitePlayerId] = useState<string | null>(null);
    const [sendingBulkInvites, setSendingBulkInvites] = useState(false);

    // Club Payout Account Configuration
    const [payoutAccount, setPayoutAccount] = useState<ClubPayoutAccountConfig>({
        accountName: "",
        sortCode: "",
        accountNumber: "",
        defaultFeeCoverage: "player",
        accountHolderType: "individual",
        treasurerFirstName: "",
        treasurerLastName: "",
        treasurerEmail: "",
        namedAccounts: [],
    });
    const [selectedAccountLabel, setSelectedAccountLabel] = useState<string>("");
    const [newExtraAccountName, setNewExtraAccountName] = useState<string>("");
    const [copiedBankDetails, setCopiedBankDetails] = useState(false);

    // Presets / Fine Rules
    const [fineRules, setFineRules] = useState<StandardFineRule[]>(DEFAULT_STANDARD_FINES);
    const [isAddRuleOpen, setIsAddRuleOpen] = useState(false);
    const [editingRule, setEditingRule] = useState<StandardFineRule | null>(null);
    const [ruleForm, setRuleForm] = useState<{
        title: string;
        category: StandardFineRule["category"];
        amount: string;
        emoji: string;
    }>({
        title: "",
        category: "Subs & Fees",
        amount: "5",
        emoji: "⚽",
    });

    // Spond-Style Payment Request Creation State
    const [description, setDescription] = useState<string>("");
    const [requirement, setRequirement] = useState<"required" | "optional">("required");
    const [basePrice, setBasePrice] = useState<string>("5");
    const [dueDate, setDueDate] = useState<string>(() => getDefaultDueDateStr(5));
    const [feeCoverage, setFeeCoverage] = useState<"player" | "club">("player");
    const [selectedPlayerIds, setSelectedPlayerIds] = useState<string[]>([]);
    const [playerPickerSearch, setPlayerPickerSearch] = useState("");
    const [autoNotifyPlayers, setAutoNotifyPlayers] = useState<boolean>(true);
    const [creating, setCreating] = useState(false);

    // Feedback & Action states
    const [feedbackBanner, setFeedbackBanner] = useState<string | null>(null);
    const [remindingGroupKey, setRemindingGroupKey] = useState<string | null>(null);
    const [copiedId, setCopiedId] = useState<string | null>(null);
    const [copiedGroupKey, setCopiedGroupKey] = useState<string | null>(null);
    const [copiedPlayerLinkId, setCopiedPlayerLinkId] = useState<string | null>(null);
    const [onboardingLoading, setOnboardingLoading] = useState(false);
    const [syncingStripe, setSyncingStripe] = useState(false);
    const [syncingCardFines, setSyncingCardFines] = useState(false);

    // Embedded Stripe Connect Onboarding Modal & Treasurer Handoff state
    const [isEmbeddedStripeOpen, setIsEmbeddedStripeOpen] = useState(false);
    const [embeddedStripeLoading, setEmbeddedStripeLoading] = useState(false);
    const embeddedContainerRef = useRef<HTMLDivElement>(null);
    const [invitingTreasurer, setInvitingTreasurer] = useState(false);
    const [treasurerInviteLink, setTreasurerInviteLink] = useState<string | null>(null);
    const [copiedTreasurerLink, setCopiedTreasurerLink] = useState(false);

    const storageKey = clubId ? `clubflow-standard-fines-${clubId}` : "clubflow-standard-fines-default";
    const accountStorageKey = clubId ? `clubflow-payout-account-${clubId}` : "clubflow-payout-account-default";

    useEffect(() => {
        const handleOutside = (e: MouseEvent) => {
            if (moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) {
                setMoreMenuOpen(false);
            }
        };
        if (moreMenuOpen) document.addEventListener("mousedown", handleOutside);
        return () => document.removeEventListener("mousedown", handleOutside);
    }, [moreMenuOpen]);

    const showFeedback = (msg: string) => {
        setFeedbackBanner(msg);
        setTimeout(() => setFeedbackBanner(null), 5500);
    };

    const persistConfigToSupabase = async (
        nextRules: StandardFineRule[],
        nextAcct: ClubPayoutAccountConfig
    ) => {
        if (!clubId) return;
        try {
            const payload = JSON.stringify({
                fineRules: nextRules,
                payoutAccount: nextAcct,
                updatedAt: new Date().toISOString(),
            });
            const { data: existingDoc } = await supabase
                .from("documents")
                .select("id")
                .eq("club_id", clubId)
                .eq("category", "CLUB_FINES_CONFIG")
                .maybeSingle();

            if (existingDoc?.id) {
                await supabase
                    .from("documents")
                    .update({ url: payload, name: "ClubFlow Pay Config" })
                    .eq("id", existingDoc.id);
            } else {
                await supabase.from("documents").insert({
                    club_id: clubId,
                    name: "ClubFlow Pay Config",
                    type: "JSON",
                    category: "CLUB_FINES_CONFIG",
                    url: payload,
                });
            }
        } catch {}
    };

    useEffect(() => {
        try {
            const raw = localStorage.getItem(storageKey);
            if (raw) {
                const parsed = JSON.parse(raw);
                if (Array.isArray(parsed) && parsed.length > 0) {
                    setFineRules(parsed);
                }
            }
        } catch {}

        try {
            const rawAcct = localStorage.getItem(accountStorageKey);
            if (rawAcct) {
                const parsedAcct = JSON.parse(rawAcct);
                const loadedName = parsedAcct.accountName || `${settings.name || "Club"} Main Account`;
                setPayoutAccount({
                    accountName: loadedName,
                    sortCode: parsedAcct.sortCode || "",
                    accountNumber: parsedAcct.accountNumber || parsedAcct.accountNumberLast4 || "",
                    defaultFeeCoverage: parsedAcct.defaultFeeCoverage === "club" ? "club" : "player",
                    accountHolderType: parsedAcct.accountHolderType || "individual",
                    treasurerFirstName: parsedAcct.treasurerFirstName || "",
                    treasurerLastName: parsedAcct.treasurerLastName || "",
                    treasurerEmail: parsedAcct.treasurerEmail || "",
                    namedAccounts: Array.isArray(parsedAcct.namedAccounts) ? parsedAcct.namedAccounts : [],
                });
                setFeeCoverage(parsedAcct.defaultFeeCoverage === "club" ? "club" : "player");
            } else {
                setPayoutAccount(prev => ({
                    ...prev,
                    accountName: `${settings.name || "Club"} Main Account`,
                }));
            }
        } catch {}
    }, [storageKey, accountStorageKey, settings.name]);

    const formattedPrimaryAccountLabel = useMemo(() => {
        const baseName = payoutAccount.accountName || `${settings.name || "Club"} Main Account`;
        const details: string[] = [];
        if (payoutAccount.sortCode) details.push(`SC: ${payoutAccount.sortCode}`);
        if (payoutAccount.accountNumber) details.push(`Acc: ${payoutAccount.accountNumber}`);
        if (details.length > 0) {
            return `${baseName} (${details.join(" • ")})`;
        }
        return baseName;
    }, [payoutAccount, settings.name]);

    const availableAccounts = useMemo(() => {
        const list: string[] = [formattedPrimaryAccountLabel];
        for (const extra of payoutAccount.namedAccounts || []) {
            const extraDetails: string[] = [];
            if (extra.sortCode) extraDetails.push(`SC: ${extra.sortCode}`);
            if (extra.accountNumber) extraDetails.push(`Acc: ${extra.accountNumber}`);
            const formatted =
                extraDetails.length > 0 ? `${extra.label} (${extraDetails.join(" • ")})` : extra.label;
            if (formatted && !list.includes(formatted)) {
                list.push(formatted);
            }
        }
        if (list.length === 1) {
            list.push(`${settings.name || "Club"} Social & Fines Pot`);
        }
        return list;
    }, [formattedPrimaryAccountLabel, payoutAccount.namedAccounts, settings.name]);

    useEffect(() => {
        if (!selectedAccountLabel || !availableAccounts.includes(selectedAccountLabel)) {
            setSelectedAccountLabel(availableAccounts[0] || formattedPrimaryAccountLabel);
        }
    }, [availableAccounts, selectedAccountLabel, formattedPrimaryAccountLabel]);

    const saveFineRules = (nextRules: StandardFineRule[]) => {
        setFineRules(nextRules);
        try {
            localStorage.setItem(storageKey, JSON.stringify(nextRules));
        } catch {}
        persistConfigToSupabase(nextRules, payoutAccount);
    };

    const savePayoutAccountConfig = (nextConfig: ClubPayoutAccountConfig) => {
        setPayoutAccount(nextConfig);
        setFeeCoverage(nextConfig.defaultFeeCoverage);
        try {
            localStorage.setItem(accountStorageKey, JSON.stringify(nextConfig));
        } catch {}
        persistConfigToSupabase(fineRules, nextConfig);
        setIsEditingAccountModal(false);
    };

    useEffect(() => {
        if (authLoading) return;
        if (!hasPrivatePaymentsAccess) {
            setLoading(false);
            return;
        }
        if (!clubId) {
            setLoading(false);
            return;
        }
        const searchParams = new URLSearchParams(window.location.search);
        const connectParam = searchParams.get("connect");
        const openBankParam = searchParams.get("openBankSetup");
        if (connectParam === "success") {
            setConnectBanner("success");
        } else if (connectParam === "refresh") {
            setConnectBanner("refresh");
        }
        if (openBankParam === "1") {
            setIsEditingAccountModal(true);
        }
        loadData(connectParam === "success" || connectParam === "refresh");
    }, [clubId, authLoading, hasPrivatePaymentsAccess]);

    const loadData = async (forceVerifyConnect = false) => {
        setLoading(true);
        try {
            const { data: remoteCfg } = await supabase
                .from("documents")
                .select("url")
                .eq("club_id", clubId)
                .eq("category", "CLUB_FINES_CONFIG")
                .maybeSingle();

            if (remoteCfg?.url) {
                try {
                    const parsedRemote = JSON.parse(remoteCfg.url);
                    if (Array.isArray(parsedRemote.fineRules) && parsedRemote.fineRules.length > 0) {
                        setFineRules(parsedRemote.fineRules);
                        localStorage.setItem(storageKey, JSON.stringify(parsedRemote.fineRules));
                    }
                    if (parsedRemote.payoutAccount) {
                        setPayoutAccount(prev => ({
                            ...prev,
                            ...parsedRemote.payoutAccount,
                        }));
                        localStorage.setItem(accountStorageKey, JSON.stringify(parsedRemote.payoutAccount));
                    }
                } catch {}
            }

            const { data: clubData } = await supabase
                .from("clubs")
                .select("stripe_connect_account_id, stripe_connect_onboarding_completed")
                .eq("id", clubId)
                .single();

            if (clubData) {
                setConnectAccount(clubData.stripe_connect_account_id);
                setOnboardingComplete(clubData.stripe_connect_onboarding_completed || false);

                if (
                    clubData.stripe_connect_account_id &&
                    (!clubData.stripe_connect_onboarding_completed || forceVerifyConnect)
                ) {
                    fetch("/api/checkout/verify-payment", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ clubId }),
                    })
                        .then(r => r.json())
                        .then(res => {
                            if (res.onboardingComplete) setOnboardingComplete(true);
                        })
                        .catch(() => {});
                }
            }

            const [{ data: playersData }, { data: paymentsData }, { data: recentMatches }, { data: recentTraining }] =
                await Promise.all([
                    supabase
                        .from("players")
                        .select("*")
                        .eq("club_id", clubId)
                        .order("first_name", { ascending: true }),
                    supabase
                        .from("player_payment_requests")
                        .select("*")
                        .eq("club_id", clubId)
                        .order("created_at", { ascending: false }),
                    supabase
                        .from("matches")
                        .select("id, date, opponent, notes")
                        .eq("club_id", clubId)
                        .order("date", { ascending: false })
                        .limit(8),
                    supabase
                        .from("training_sessions")
                        .select("id, date, topic, attendance")
                        .eq("club_id", clubId)
                        .order("date", { ascending: false })
                        .limit(6),
                ]);

            if (playersData) setPlayers(playersData as Player[]);
            if (paymentsData) setPayments(paymentsData as PaymentRequest[]);

            // Build 1-click Spond-style "Create payment from Match / Training" options
            const quickEvents: EventQuickSelectOption[] = [];
            for (const m of recentMatches || []) {
                const ids = new Set<string>();
                const lineup = extractLineupFromRawNotes(m.notes || "");
                if (lineup?.parsedLineup) {
                    Object.values(lineup.parsedLineup.startingXI || {}).forEach((pid: any) => {
                        if (pid && typeof pid === "string") ids.add(pid);
                    });
                    Object.values(lineup.parsedLineup.substitutes || {}).forEach((pid: any) => {
                        if (pid && typeof pid === "string") ids.add(pid);
                    });
                }
                if (ids.size === 0 && m.notes) {
                    const availMatch = m.notes.match(/\[AVAILABILITY:\s*(.*?)\s*\]/);
                    if (availMatch && availMatch[1]) {
                        try {
                            const parsedAvail = JSON.parse(availMatch[1]);
                            parsedAvail
                                .filter((a: any) => a.status === "Available")
                                .forEach((a: any) => {
                                    if (a.playerId) ids.add(a.playerId);
                                });
                        } catch {}
                    }
                }
                if (ids.size > 0) {
                    const dateStr = new Date(m.date).toLocaleDateString("en-GB", {
                        day: "numeric",
                        month: "short",
                    });
                    quickEvents.push({
                        id: `match-${m.id}`,
                        label: `Match vs ${m.opponent} (${dateStr}) • ${ids.size} players`,
                        playerIds: Array.from(ids),
                        suggestedTitle: `Match Sub vs ${m.opponent} (${dateStr})`,
                    });
                }
            }

            for (const t of recentTraining || []) {
                const att = Array.isArray(t.attendance) ? t.attendance : [];
                const presentIds = att
                    .filter((a: any) => a.status === "Present" || a.status === "Late")
                    .map((a: any) => a.playerId)
                    .filter(Boolean);
                if (presentIds.length > 0) {
                    const dateStr = new Date(t.date).toLocaleDateString("en-GB", {
                        day: "numeric",
                        month: "short",
                    });
                    quickEvents.push({
                        id: `train-${t.id}`,
                        label: `Training: ${t.topic || "Session"} (${dateStr}) • ${presentIds.length} attended`,
                        playerIds: presentIds,
                        suggestedTitle: `Training Sub (${dateStr})`,
                    });
                }
            }
            setEventOptions(quickEvents);
        } catch (error) {
            console.error("Error loading Payments:", error);
        } finally {
            setLoading(false);
        }
    };

    const ensureClubSignupLink = async (): Promise<string> => {
        if (clubSignupUrl) return clubSignupUrl;
        setLoadingSignupUrl(true);
        try {
            const {
                data: { session },
            } = await supabase.auth.getSession();
            const headers: Record<string, string> = { "Content-Type": "application/json" };
            if (session?.access_token) headers["Authorization"] = `Bearer ${session.access_token}`;
            const res = await fetch("/api/player/invite", {
                method: "POST",
                headers,
                body: JSON.stringify({ mode: "club_link" }),
            }).then(r => r.json());
            if (res?.signupUrl) {
                setClubSignupUrl(res.signupUrl);
                return res.signupUrl;
            }
        } catch {} finally {
            setLoadingSignupUrl(false);
        }
        return "";
    };

    useEffect(() => {
        if (isInvitePlayersModalOpen && !clubSignupUrl) {
            ensureClubSignupLink();
        }
    }, [isInvitePlayersModalOpen]);

    const handleCopyPersonalInvite = async (player: Player, viaWhatsApp = false) => {
        setInvitingPlayerId(player.id);
        try {
            const {
                data: { session },
            } = await supabase.auth.getSession();
            const headers: Record<string, string> = { "Content-Type": "application/json" };
            if (session?.access_token) headers["Authorization"] = `Bearer ${session.access_token}`;
            const res = await fetch("/api/player/invite", {
                method: "POST",
                headers,
                body: JSON.stringify({
                    playerId: player.id,
                    email: player.email || undefined,
                }),
            }).then(r => r.json());

            if (res?.activationUrl) {
                if (viaWhatsApp) {
                    const msg = `⚽ *${settings.name || "Club"} — Join ClubFlow*\n\nHi ${player.first_name}, tap below to set up your ClubFlow player account to pay subs/fines, confirm availability, and view fixtures:\n🔗 ${res.activationUrl}`;
                    window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, "_blank");
                } else {
                    navigator.clipboard.writeText(res.activationUrl);
                    setCopiedInvitePlayerId(player.id);
                    setTimeout(() => setCopiedInvitePlayerId(null), 2200);
                    showFeedback(
                        res.emailSent
                            ? `Invite emailed to ${player.first_name} & link copied!`
                            : `Copied ${player.first_name}'s signup link — paste on WhatsApp!`
                    );
                }
            }
        } catch {
            showFeedback("Could not create invite link right now.");
        } finally {
            setInvitingPlayerId(null);
        }
    };

    const handleSendAllEmailInvites = async () => {
        if (!clubId) return;
        setSendingBulkInvites(true);
        try {
            const {
                data: { session },
            } = await supabase.auth.getSession();
            const headers: Record<string, string> = { "Content-Type": "application/json" };
            if (session?.access_token) headers["Authorization"] = `Bearer ${session.access_token}`;
            const res = await fetch("/api/player/bulk-invite", {
                method: "POST",
                headers,
                body: JSON.stringify({ clubId }),
            }).then(r => r.json());
            showFeedback(res?.message || "Sent email invites to players with email addresses.");
            loadData();
        } catch {
            showFeedback("Could not send bulk email invites right now.");
        } finally {
            setSendingBulkInvites(false);
        }
    };

    const eligiblePlayers = useMemo(() => {
        return players.filter(p => !activeSquadOnly || !isFormerPlayer(p.notes));
    }, [players, activeSquadOnly]);

    const registeredAccountCount = useMemo(() => {
        return eligiblePlayers.filter(p => Boolean(p.user_id || p.status === "Registered")).length;
    }, [eligiblePlayers]);

    const filteredPickerPlayers = useMemo(() => {
        if (!playerPickerSearch.trim()) return eligiblePlayers;
        const q = playerPickerSearch.toLowerCase();
        return eligiblePlayers.filter(
            p =>
                `${p.first_name} ${p.last_name}`.toLowerCase().includes(q) ||
                (p.position || "").toLowerCase().includes(q)
        );
    }, [eligiblePlayers, playerPickerSearch]);

    const isFineRequest = useMemo(() => {
        return /\b(fine|yellow\s+card|red\s+card|sin\s+bin|late|no[\-\s]?show|dissent)\b/i.test(description);
    }, [description]);

    useEffect(() => {
        if (!isFineRequest) return;
        setSelectedPlayerIds(prev =>
            prev.filter(pid => {
                const pl = eligiblePlayers.find(p => p.id === pid);
                return pl ? !isPlayerUnder18(pl, settings.clubMode) : true;
            })
        );
    }, [isFineRequest, eligiblePlayers, settings.clubMode]);

    const togglePlayerSelection = (playerId: string) => {
        const target = eligiblePlayers.find(p => p.id === playerId);
        if (isFineRequest && target && isPlayerUnder18(target, settings.clubMode)) {
            return;
        }
        setSelectedPlayerIds(prev =>
            prev.includes(playerId) ? prev.filter(id => id !== playerId) : [...prev, playerId]
        );
    };

    const handleSelectAllFilteredPlayers = () => {
        const selectable = isFineRequest
            ? filteredPickerPlayers.filter(p => !isPlayerUnder18(p, settings.clubMode))
            : filteredPickerPlayers;
        const ids = selectable.map(p => p.id);
        const allSelected = ids.length > 0 && ids.every(id => selectedPlayerIds.includes(id));
        if (allSelected) {
            setSelectedPlayerIds(prev => prev.filter(id => !ids.includes(id)));
        } else {
            setSelectedPlayerIds(prev => Array.from(new Set([...prev, ...ids])));
        }
    };

    const handleSelectFromEvent = (eventOptionId: string) => {
        if (!eventOptionId) return;
        const opt = eventOptions.find(e => e.id === eventOptionId);
        if (!opt) return;
        const validSet = new Set(
            eligiblePlayers
                .filter(p => !isFineRequest || !isPlayerUnder18(p, settings.clubMode))
                .map(p => p.id)
        );
        const matched = opt.playerIds.filter(id => validSet.has(id));
        setSelectedPlayerIds(matched);
        if (!description.trim()) {
            setDescription(opt.suggestedTitle);
        }
    };

    const handleCreatePaymentRequests = async (e: React.FormEvent) => {
        e.preventDefault();
        if (selectedPlayerIds.length === 0) {
            alert("Select at least one player.");
            return;
        }
        if (!basePrice || Number(basePrice) <= 0 || !description.trim()) {
            alert("Enter what the payment is for and a valid amount.");
            return;
        }

        setCreating(true);
        try {
            const batchId = `b_${Date.now().toString(36)}`;
            const cleanTitle = description.trim();
            const activeAccount = selectedAccountLabel || formattedPrimaryAccountLabel;

            const encodedDescription = encodePaymentDescription(cleanTitle, {
                dueDate: dueDate || undefined,
                feeCoverage,
                payoutAccountLabel: activeAccount,
                requirement,
                batchId,
            });

            const safeRecipientIds = isFineRequest
                ? selectedPlayerIds.filter(pid => {
                      const pl = eligiblePlayers.find(p => p.id === pid);
                      return pl ? !isPlayerUnder18(pl, settings.clubMode) : true;
                  })
                : selectedPlayerIds;

            if (safeRecipientIds.length === 0) {
                alert("Under-18 players are protected from fines. Select an adult player or switch to Match Subs.");
                setCreating(false);
                return;
            }

            const rowsToInsert = safeRecipientIds.map(pid => ({
                club_id: clubId,
                player_id: pid,
                amount: parseFloat(basePrice),
                description: encodedDescription,
                status: "Unpaid",
            }));

            const { data, error } = await supabase
                .from("player_payment_requests")
                .insert(rowsToInsert)
                .select();

            if (error) throw error;

            let createdRows = (data || []) as PaymentRequest[];
            let notifNote = "";

            if (createdRows.length > 0 && autoNotifyPlayers) {
                try {
                    const {
                        data: { session },
                    } = await supabase.auth.getSession();
                    const headers: Record<string, string> = { "Content-Type": "application/json" };
                    if (session?.access_token) headers["Authorization"] = `Bearer ${session.access_token}`;

                    const notifyRes = await fetch("/api/payments/notify", {
                        method: "POST",
                        headers,
                        body: JSON.stringify({
                            paymentIds: createdRows.map(r => r.id),
                            mode: "initial",
                        }),
                    }).then(r => r.json());

                    if (Array.isArray(notifyRes?.updatedRows)) {
                        const updatedMap = new Map<string, string>(
                            notifyRes.updatedRows.map((u: any) => [u.id, u.description])
                        );
                        createdRows = createdRows.map(row =>
                            updatedMap.has(row.id)
                                ? { ...row, description: updatedMap.get(row.id)! }
                                : row
                        );
                    }

                    if (typeof notifyRes?.sentCount === "number" && notifyRes.sentCount > 0) {
                        notifNote = ` • ${notifyRes.sentCount} notified by email`;
                    }
                } catch {}
            }

            if (createdRows.length > 0) {
                setPayments(prev => [...createdRows, ...prev]);
                setExpandedGroupKeys(prev => ({ ...prev, [batchId]: true }));
                setSelectedPlayerIds([]);
                setDescription("");
                setIsRequestModalOpen(false);
                setActiveView("requests");
                showFeedback(
                    `Requested "${cleanTitle}" (£${Number(basePrice).toFixed(2)}) from ${
                        createdRows.length
                    } player${createdRows.length === 1 ? "" : "s"}${notifNote}.`
                );
            }
        } catch (err: any) {
            alert("Error creating payment request: " + err.message);
        } finally {
            setCreating(false);
        }
    };

    const handleRemindPayments = async (paymentIds: string[], groupKey?: string) => {
        if (paymentIds.length === 0) return;
        if (groupKey) setRemindingGroupKey(groupKey);

        try {
            const {
                data: { session },
            } = await supabase.auth.getSession();
            const headers: Record<string, string> = { "Content-Type": "application/json" };
            if (session?.access_token) headers["Authorization"] = `Bearer ${session.access_token}`;

            const res = await fetch("/api/payments/notify", {
                method: "POST",
                headers,
                body: JSON.stringify({ paymentIds, mode: "reminder" }),
            }).then(r => r.json());

            if (Array.isArray(res?.updatedRows)) {
                const map = new Map<string, string>(res.updatedRows.map((u: any) => [u.id, u.description]));
                setPayments(prev =>
                    prev.map(p => (map.has(p.id) ? { ...p, description: map.get(p.id)! } : p))
                );
            }

            const sent = res?.sentCount || 0;
            if (sent > 0) {
                showFeedback(`Sent payment reminder to ${sent} player${sent === 1 ? "" : "s"}.`);
            } else {
                showFeedback("No email on file for those players — use WhatsApp Unpaid to share the 1-tap pay link.");
            }
        } catch {
            showFeedback("Could not send email reminders right now.");
        } finally {
            setRemindingGroupKey(null);
        }
    };

    const handleMarkAsPaidManual = async (payment: PaymentRequest) => {
        const paidAt = new Date().toISOString();
        setPayments(prev =>
            prev.map(p => (p.id === payment.id ? { ...p, status: "Paid", paid_at: paidAt } : p))
        );
        try {
            const { error } = await supabase
                .from("player_payment_requests")
                .update({ status: "Paid", paid_at: paidAt })
                .eq("id", payment.id);
            if (error) throw error;

            const meta = parsePaymentDescription(payment.description);
            await supabase.from("finance_transactions").insert([
                {
                    club_id: clubId,
                    date: paidAt.split("T")[0],
                    description: `${meta.cleanDescription} (Marked Paid)`,
                    amount: Number(payment.amount),
                    type: "Income",
                    category: "Player Fees",
                },
            ]);
        } catch {
            loadData();
        }
    };

    const handleDeletePayment = async (id: string) => {
        if (!confirm("Remove this player from the payment request?")) return;
        setPayments(prev => prev.filter(p => p.id !== id));
        try {
            const { error } = await supabase.from("player_payment_requests").delete().eq("id", id);
            if (error) throw error;
        } catch {
            loadData();
        }
    };

    const handleDeleteEntireGroup = async (ids: string[], title: string) => {
        if (!confirm(`Delete "${title}" (${ids.length} players)?`)) return;
        setPayments(prev => prev.filter(p => !ids.includes(p.id)));
        try {
            const { error } = await supabase.from("player_payment_requests").delete().in("id", ids);
            if (error) throw error;
        } catch {
            loadData();
        }
    };

    const loadConnectJsSdk = (): Promise<any> => {
        return new Promise((resolve, reject) => {
            if (typeof window === "undefined") return reject(new Error("Browser required"));
            if ((window as any).StripeConnect) return resolve((window as any).StripeConnect);
            const existing = document.querySelector('script[src="https://connect-js.stripe.com/v1.0/connect.js"]');
            if (existing) {
                existing.addEventListener("load", () => resolve((window as any).StripeConnect));
                existing.addEventListener("error", () => reject(new Error("Failed to load Stripe Connect SDK")));
                return;
            }
            const script = document.createElement("script");
            script.src = "https://connect-js.stripe.com/v1.0/connect.js";
            script.async = true;
            script.onload = () => resolve((window as any).StripeConnect);
            script.onerror = () => reject(new Error("Failed to load Stripe Connect SDK"));
            document.head.appendChild(script);
        });
    };

    const handleConnectStripe = async (opts?: { resetAccount?: boolean; action?: "onboarding" | "dashboard" }) => {
        setOnboardingLoading(true);
        try {
            const updatedAcct = { ...payoutAccount, paymentsSkippedInOnboarding: false };
            setPayoutAccount(updatedAcct);
            try {
                localStorage.setItem(accountStorageKey, JSON.stringify(updatedAcct));
            } catch {}

            const {
                data: { session },
            } = await supabase.auth.getSession();
            const headers: Record<string, string> = { "Content-Type": "application/json" };
            if (session?.access_token) headers["Authorization"] = `Bearer ${session.access_token}`;

            const action = opts?.action || "onboarding";
            const res = await fetch("/api/checkout/connect-onboarding", {
                method: "POST",
                headers,
                body: JSON.stringify({
                    clubId,
                    accountHolderType: updatedAcct.accountHolderType,
                    treasurerFirstName: updatedAcct.treasurerFirstName,
                    treasurerLastName: updatedAcct.treasurerLastName,
                    treasurerEmail: updatedAcct.treasurerEmail,
                    resetAccount: opts?.resetAccount,
                    action,
                    preferEmbedded: action === "onboarding",
                }),
            });
            const data = await res.json();

            if (data.embedded && data.clientSecret && data.publishableKey) {
                setIsEditingAccountModal(false);
                setIsEmbeddedStripeOpen(true);
                setEmbeddedStripeLoading(true);
                try {
                    const StripeConnect = await loadConnectJsSdk();
                    const instance = StripeConnect.init({
                        publishableKey: data.publishableKey,
                        fetchClientSecret: async () => data.clientSecret,
                    });
                    const onboardingEl = instance.create("account-onboarding");
                    if (typeof onboardingEl.setOnExit === "function") {
                        onboardingEl.setOnExit(async () => {
                            setIsEmbeddedStripeOpen(false);
                            const verifyRes = await fetch("/api/checkout/verify-payment", {
                                method: "POST",
                                headers: { "Content-Type": "application/json" },
                                body: JSON.stringify({ clubId }),
                            })
                                .then(r => r.json())
                                .catch(() => null);
                            if (verifyRes?.onboardingComplete) {
                                setOnboardingComplete(true);
                                setConnectBanner("success");
                            }
                            loadData(true);
                        });
                    }
                    setTimeout(() => {
                        if (embeddedContainerRef.current) {
                            embeddedContainerRef.current.innerHTML = "";
                            embeddedContainerRef.current.appendChild(onboardingEl);
                        }
                        setEmbeddedStripeLoading(false);
                    }, 60);
                    return;
                } catch {
                    setIsEmbeddedStripeOpen(false);
                    setEmbeddedStripeLoading(false);
                    const fallbackRes = await fetch("/api/checkout/connect-onboarding", {
                        method: "POST",
                        headers,
                        body: JSON.stringify({
                            clubId,
                            accountHolderType: updatedAcct.accountHolderType,
                            action,
                            preferEmbedded: false,
                        }),
                    }).then(r => r.json());
                    if (fallbackRes?.url) {
                        window.location.href = fallbackRes.url;
                        return;
                    }
                }
            }

            if (data.url) {
                window.location.href = data.url;
            } else {
                alert(data.error || "Failed to start Stripe payout account onboarding.");
            }
        } catch {
            alert("An error occurred starting Stripe onboarding.");
        } finally {
            setOnboardingLoading(false);
        }
    };

    const handleInviteTreasurer = async () => {
        const email = payoutAccount.treasurerEmail.trim();
        const fullName =
            `${payoutAccount.treasurerFirstName} ${payoutAccount.treasurerLastName}`.trim() || "Club Treasurer";
        if (!email) {
            alert("Enter your Treasurer's email address first.");
            return;
        }
        setInvitingTreasurer(true);
        try {
            const {
                data: { session },
            } = await supabase.auth.getSession();
            const headers: Record<string, string> = { "Content-Type": "application/json" };
            if (session?.access_token) headers["Authorization"] = `Bearer ${session.access_token}`;
            const res = await fetch("/api/payments/invite-treasurer", {
                method: "POST",
                headers,
                body: JSON.stringify({
                    clubId,
                    clubName: settings.name,
                    treasurerName: fullName,
                    treasurerEmail: email,
                }),
            }).then(r => r.json());

            if (res?.inviteUrl) {
                setTreasurerInviteLink(res.inviteUrl);
                savePayoutAccountConfig(payoutAccount);
                showFeedback(
                    res.emailSent
                        ? `Sent Treasurer bank-setup invite to ${email}!`
                        : `Created Treasurer invite link for ${fullName}.`
                );
            } else {
                alert(res?.error || "Could not send Treasurer invite.");
            }
        } catch {
            alert("Could not send Treasurer invite right now.");
        } finally {
            setInvitingTreasurer(false);
        }
    };

    const handleSyncWithStripe = async () => {
        setSyncingStripe(true);
        try {
            if (clubId) {
                const res = await fetch("/api/checkout/verify-payment", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ clubId }),
                })
                    .then(r => r.json())
                    .catch(() => null);
                if (res?.onboardingComplete) setOnboardingComplete(true);
            }

            const unpaidWithSession = payments.filter(
                p => p.status === "Unpaid" && p.stripe_checkout_session_id
            );
            for (const p of unpaidWithSession) {
                await fetch("/api/checkout/verify-payment", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ paymentId: p.id }),
                }).catch(() => {});
            }
            await loadData();
        } finally {
            setSyncingStripe(false);
        }
    };

    const handleSyncMatchdayCardFines = async () => {
        if (!clubId) return;
        setSyncingCardFines(true);
        try {
            const [{ data: matchesData }, statsRows] = await Promise.all([
                supabase
                    .from("matches")
                    .select("id, date, opponent, yellow_cards, red_cards")
                    .eq("club_id", clubId)
                    .order("date", { ascending: false }),
                fetchScopedMatchPlayerStats({ playerIds: players.map(p => p.id) }),
            ]);

            const yellowRule =
                fineRules.find(r => r.title.toLowerCase().includes("yellow")) || {
                    amount: 5,
                    emoji: "🟨",
                    title: "Yellow Card",
                };
            const redRule =
                fineRules.find(r => r.title.toLowerCase().includes("red")) || {
                    amount: 20,
                    emoji: "🟥",
                    title: "Red Card",
                };

            const newPayloads: any[] = [];
            const existingKeys = new Set(
                payments.map(
                    p => `${p.player_id}::${parsePaymentDescription(p.description).cleanDescription.toLowerCase()}`
                )
            );

            for (const m of matchesData || []) {
                const matchLabel = `vs ${m.opponent} (${m.date})`;
                const ycMap = new Map<string, number>();
                const rcMap = new Map<string, number>();

                for (const st of statsRows || []) {
                    if (st.match_id === m.id) {
                        if (Number(st.yellow_cards) > 0) ycMap.set(st.player_id, Number(st.yellow_cards));
                        if (Number(st.red_cards) > 0) rcMap.set(st.player_id, Number(st.red_cards));
                    }
                }
                if (ycMap.size === 0 && m.yellow_cards) {
                    const tokens = parseStatTextString(m.yellow_cards, players as any);
                    tokens.forEach(t => {
                        if (t.playerId) ycMap.set(t.playerId, (ycMap.get(t.playerId) || 0) + (t.count || 1));
                    });
                }
                if (rcMap.size === 0 && m.red_cards) {
                    const tokens = parseStatTextString(m.red_cards, players as any);
                    tokens.forEach(t => {
                        if (t.playerId) rcMap.set(t.playerId, (rcMap.get(t.playerId) || 0) + (t.count || 1));
                    });
                }

                ycMap.forEach((count, pid) => {
                    const cleanReason = `${yellowRule.emoji} ${yellowRule.title} (${matchLabel})`;
                    const key = `${pid}::${cleanReason.toLowerCase()}`;
                    if (!existingKeys.has(key)) {
                        existingKeys.add(key);
                        newPayloads.push({
                            club_id: clubId,
                            player_id: pid,
                            amount: Number(yellowRule.amount) * count,
                            description: encodePaymentDescription(cleanReason, {
                                dueDate: getDefaultDueDateStr(7),
                                feeCoverage,
                                payoutAccountLabel: selectedAccountLabel || formattedPrimaryAccountLabel,
                                requirement: "required",
                                batchId: `yc_${m.id}`,
                            }),
                            status: "Unpaid",
                        });
                    }
                });

                rcMap.forEach((count, pid) => {
                    const cleanReason = `${redRule.emoji} ${redRule.title} (${matchLabel})`;
                    const key = `${pid}::${cleanReason.toLowerCase()}`;
                    if (!existingKeys.has(key)) {
                        existingKeys.add(key);
                        newPayloads.push({
                            club_id: clubId,
                            player_id: pid,
                            amount: Number(redRule.amount) * count,
                            description: encodePaymentDescription(cleanReason, {
                                dueDate: getDefaultDueDateStr(7),
                                feeCoverage,
                                payoutAccountLabel: selectedAccountLabel || formattedPrimaryAccountLabel,
                                requirement: "required",
                                batchId: `rc_${m.id}`,
                            }),
                            status: "Unpaid",
                        });
                    }
                });
            }

            if (newPayloads.length === 0) {
                showFeedback("All matchday Yellow & Red cards are already synced!");
                return;
            }

            const { data, error } = await supabase
                .from("player_payment_requests")
                .insert(newPayloads)
                .select();
            if (error) throw error;
            if (data) {
                setPayments(prev => [...(data as PaymentRequest[]), ...prev]);
            }
            setIsPresetsModalOpen(false);
            showFeedback(`Created ${newPayloads.length} matchday card fine(s)!`);
        } catch (err: any) {
            showFeedback(`Error syncing cards: ${err.message}`);
        } finally {
            setSyncingCardFines(false);
        }
    };

    const getOrigin = () =>
        typeof window !== "undefined" ? window.location.origin : "https://www.clubflow.org.uk";

    const getPaymentLink = (paymentId: string) => `${getOrigin()}/pay/${paymentId}`;

    const getClubPlayerPortalLink = (playerId?: string) =>
        playerId ? `${getOrigin()}/pay/club/${clubId}?player=${playerId}` : `${getOrigin()}/pay/club/${clubId}`;

    const generatedCustomPayLink = useMemo(() => {
        const base = `${getOrigin()}/pay/club/${clubId}`;
        if (linkMode === "open") {
            return `${base}?tab=quickpay`;
        }
        const params = new URLSearchParams();
        params.set("tab", "quickpay");
        if (linkAmount && Number(linkAmount) > 0) {
            params.set("amount", String(Number(linkAmount)));
        }
        if (linkReason.trim()) {
            params.set("for", linkReason.trim());
        }
        params.set("locked", "1");
        return `${base}?${params.toString()}`;
    }, [clubId, linkMode, linkAmount, linkReason]);

    const handleCopyLink = (paymentId: string) => {
        navigator.clipboard.writeText(getPaymentLink(paymentId));
        setCopiedId(paymentId);
        setTimeout(() => setCopiedId(null), 2000);
    };

    const handleCopyPlayerPortalLink = (playerId: string) => {
        navigator.clipboard.writeText(getClubPlayerPortalLink(playerId));
        setCopiedPlayerLinkId(playerId);
        setTimeout(() => setCopiedPlayerLinkId(null), 2000);
    };

    const handleSendWhatsApp = (payment: PaymentRequest) => {
        const player = players.find(p => p.id === payment.player_id);
        const playerName = player ? player.first_name : "there";
        const url = getPaymentLink(payment.id);
        const meta = parsePaymentDescription(payment.description);
        const breakdown = calculateClubFlowFee(Number(payment.amount), meta.feeCoverage);
        const dueStr = meta.dueDate
            ? `\n📅 *Due:* ${new Date(meta.dueDate + "T12:00:00Z").toLocaleDateString("en-GB")}`
            : "";

        const text = `⚽ *${settings.name || "Club"} — Payment Request*\n\nHi ${playerName}, here is your link for *${meta.cleanDescription}* (£${breakdown.basePrice.toFixed(2)})${dueStr}\n\nPay in 1 tap (Apple Pay, Google Pay, or Card):\n🔗 ${url}`;
        window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank");
    };

    const paymentGroups = useMemo(() => {
        const map = new Map<
            string,
            {
                groupKey: string;
                title: string;
                unitPrice: number;
                dueDate?: string;
                accountLabel: string;
                requirement: "required" | "optional";
                feeCoverage: "player" | "club";
                createdAt: string;
                lastReminderAt?: string;
                items: PaymentRequest[];
            }
        >();

        for (const pay of payments) {
            const meta = parsePaymentDescription(pay.description);
            if (pay.status === "Void" && !meta.declined) continue;

            const createdDay = (pay.created_at || "").split("T")[0];
            const groupKey =
                meta.batchId ||
                `legacy_${meta.cleanDescription.toLowerCase()}_${Number(pay.amount).toFixed(2)}_${
                    meta.dueDate || createdDay
                }`;

            const existing = map.get(groupKey);
            if (!existing) {
                map.set(groupKey, {
                    groupKey,
                    title: meta.cleanDescription,
                    unitPrice: Number(pay.amount || 0),
                    dueDate: meta.dueDate,
                    accountLabel: meta.payoutAccountLabel || formattedPrimaryAccountLabel,
                    requirement: meta.requirement,
                    feeCoverage: meta.feeCoverage,
                    createdAt: pay.created_at,
                    lastReminderAt: meta.lastReminderAt,
                    items: [pay],
                });
            } else {
                existing.items.push(pay);
                if (
                    meta.lastReminderAt &&
                    (!existing.lastReminderAt || meta.lastReminderAt > existing.lastReminderAt)
                ) {
                    existing.lastReminderAt = meta.lastReminderAt;
                }
            }
        }

        const todayStr = new Date().toISOString().split("T")[0];

        return Array.from(map.values())
            .map(group => {
                const paidItems = group.items.filter(i => i.status === "Paid");
                const unansweredItems = group.items.filter(i => i.status === "Unpaid");
                const declinedItems = group.items.filter(
                    i => i.status === "Void" && parsePaymentDescription(i.description).declined
                );

                const collectedAmount = paidItems.reduce((s, p) => {
                    const m = parsePaymentDescription(p.description);
                    return s + calculateClubFlowFee(Number(p.amount || 0), m.feeCoverage).clubNetReceived;
                }, 0);

                const expectedAmount = [...paidItems, ...unansweredItems].reduce((s, p) => {
                    const m = parsePaymentDescription(p.description);
                    return s + calculateClubFlowFee(Number(p.amount || 0), m.feeCoverage).clubNetReceived;
                }, 0);

                const activeTargetCount = paidItems.length + unansweredItems.length;
                const progressPct =
                    activeTargetCount > 0 ? Math.round((paidItems.length / activeTargetCount) * 100) : 100;
                const isOverdue = Boolean(
                    group.dueDate && group.dueDate < todayStr && unansweredItems.length > 0
                );

                return {
                    ...group,
                    paidItems,
                    unansweredItems,
                    declinedItems,
                    collectedAmount,
                    expectedAmount,
                    progressPct,
                    isOverdue,
                };
            })
            .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    }, [payments, formattedPrimaryAccountLabel]);

    const filteredPaymentGroups = useMemo(() => {
        return paymentGroups.filter(g => {
            if (groupStatusFilter === "OPEN" && g.unansweredItems.length === 0) return false;
            if (groupStatusFilter === "SETTLED" && g.unansweredItems.length > 0) return false;

            if (ledgerSearch.trim()) {
                const q = ledgerSearch.toLowerCase();
                if (g.title.toLowerCase().includes(q)) return true;
                return g.items.some(item => {
                    const pl = players.find(x => x.id === item.player_id);
                    const name = pl ? `${pl.first_name} ${pl.last_name}`.toLowerCase() : "";
                    return name.includes(q);
                });
            }
            return true;
        });
    }, [paymentGroups, groupStatusFilter, ledgerSearch, players]);

    const handleCopyGroupWhatsApp = (group: (typeof paymentGroups)[number]) => {
        const portalUrl = getClubPlayerPortalLink();
        const unansweredNames = group.unansweredItems.map((item, idx) => {
            const pl = players.find(x => x.id === item.player_id);
            const name = pl ? `${pl.first_name} ${pl.last_name}` : "Player";
            return `${idx + 1}. ${name}`;
        });
        const dueText = group.dueDate
            ? ` • Due ${new Date(group.dueDate + "T12:00:00Z").toLocaleDateString("en-GB", {
                  weekday: "short",
                  day: "numeric",
                  month: "short",
              })}`
            : "";

        const msg =
            unansweredNames.length > 0
                ? `⚽ *${settings.name || "Club"} — ${group.title} (£${group.unitPrice.toFixed(2)})*${dueText}\n\n⏳ *Unpaid (${unansweredNames.length}):*\n${unansweredNames.join(
                      "\n"
                  )}\n\n👇 *Pay in 1 tap (Apple Pay, Google Pay, or Card):*\n🔗 ${portalUrl}`
                : `⚽ *${settings.name || "Club"} — ${group.title}*\nAll ${group.paidItems.length} players paid! ✅`;

        navigator.clipboard.writeText(msg);
        setCopiedGroupKey(group.groupKey);
        setTimeout(() => setCopiedGroupKey(null), 2500);
    };

    const kpis = useMemo(() => {
        const unpaidList = payments.filter(p => p.status === "Unpaid");
        const paidList = payments.filter(p => p.status === "Paid");
        const todayStr = new Date().toISOString().split("T")[0];

        const unpaidClubTotal = unpaidList.reduce((sum, p) => {
            const meta = parsePaymentDescription(p.description);
            return sum + calculateClubFlowFee(Number(p.amount || 0), meta.feeCoverage).clubNetReceived;
        }, 0);

        const paidClubTotal = paidList.reduce((sum, p) => {
            const meta = parsePaymentDescription(p.description);
            return sum + calculateClubFlowFee(Number(p.amount || 0), meta.feeCoverage).clubNetReceived;
        }, 0);

        const overdueCount = unpaidList.filter(p => {
            const meta = parsePaymentDescription(p.description);
            return meta.dueDate && meta.dueDate < todayStr;
        }).length;

        return {
            unpaidCount: unpaidList.length,
            paidCount: paidList.length,
            unpaidClubTotal,
            paidClubTotal,
            overdueCount,
        };
    }, [payments]);

    // Full Squad Player Balances & Account Roster
    const playerRosterRows = useMemo(() => {
        const byPlayer = new Map<
            string,
            {
                player: Player;
                unpaidCount: number;
                paidAmount: number;
                unpaidAmount: number;
                unpaidIds: string[];
                hasAccount: boolean;
            }
        >();

        for (const p of eligiblePlayers) {
            byPlayer.set(p.id, {
                player: p,
                unpaidCount: 0,
                paidAmount: 0,
                unpaidAmount: 0,
                unpaidIds: [],
                hasAccount: Boolean(p.user_id || p.status === "Registered"),
            });
        }

        for (const pay of payments) {
            if (pay.status === "Void") continue;
            const entry = byPlayer.get(pay.player_id);
            if (!entry) continue;
            const amt = Number(pay.amount || 0);
            if (pay.status === "Paid") {
                entry.paidAmount += amt;
            } else if (pay.status === "Unpaid") {
                entry.unpaidCount += 1;
                entry.unpaidAmount += amt;
                entry.unpaidIds.push(pay.id);
            }
        }

        const q = ledgerSearch.trim().toLowerCase();
        return Array.from(byPlayer.values())
            .filter(row => {
                if (playerFilter === "OWING" && row.unpaidCount === 0) return false;
                if (playerFilter === "REGISTERED" && !row.hasAccount) return false;
                if (q) {
                    const full = `${row.player.first_name} ${row.player.last_name}`.toLowerCase();
                    return full.includes(q) || (row.player.email || "").toLowerCase().includes(q);
                }
                return true;
            })
            .sort((a, b) => {
                if (b.unpaidAmount !== a.unpaidAmount) return b.unpaidAmount - a.unpaidAmount;
                return `${a.player.first_name} ${a.player.last_name}`.localeCompare(
                    `${b.player.first_name} ${b.player.last_name}`
                );
            });
    }, [eligiblePlayers, payments, playerFilter, ledgerSearch]);

    const owingPlayerCount = useMemo(() => {
        const owingIds = new Set(payments.filter(p => p.status === "Unpaid").map(p => p.player_id));
        return eligiblePlayers.filter(p => owingIds.has(p.id)).length;
    }, [eligiblePlayers, payments]);

    const handleOpenNewRule = () => {
        setEditingRule(null);
        setRuleForm({ title: "", category: "Subs & Fees", amount: "5", emoji: "⚽" });
        setIsAddRuleOpen(true);
    };

    const handleOpenEditRule = (rule: StandardFineRule) => {
        setEditingRule(rule);
        setRuleForm({
            title: rule.title,
            category: rule.category,
            amount: String(rule.amount),
            emoji: rule.emoji || "⚽",
        });
        setIsAddRuleOpen(true);
    };

    const handleSaveRule = () => {
        if (!ruleForm.title.trim() || !ruleForm.amount || Number(ruleForm.amount) <= 0) return;
        if (editingRule) {
            saveFineRules(
                fineRules.map(r =>
                    r.id === editingRule.id
                        ? {
                              ...r,
                              title: ruleForm.title.trim(),
                              category: ruleForm.category,
                              amount: parseFloat(ruleForm.amount),
                              emoji: ruleForm.emoji || "⚽",
                          }
                        : r
                )
            );
        } else {
            saveFineRules([
                ...fineRules,
                {
                    id: `preset-${Date.now()}`,
                    title: ruleForm.title.trim(),
                    category: ruleForm.category,
                    amount: parseFloat(ruleForm.amount),
                    emoji: ruleForm.emoji || "⚽",
                },
            ]);
        }
        setIsAddRuleOpen(false);
    };

    const handleAddNamedAccount = () => {
        const trimmed = newExtraAccountName.trim();
        if (!trimmed) return;
        const nextAccounts = [
            ...(payoutAccount.namedAccounts || []),
            { id: `acct_${Date.now()}`, label: trimmed },
        ];
        setPayoutAccount({ ...payoutAccount, namedAccounts: nextAccounts });
        setNewExtraAccountName("");
    };

    const handleRemoveNamedAccount = (id: string) => {
        setPayoutAccount({
            ...payoutAccount,
            namedAccounts: (payoutAccount.namedAccounts || []).filter(a => a.id !== id),
        });
    };

    const currentPreviewBreakdown = calculateClubFlowFee(Number(basePrice || 0), feeCoverage);

    if (authLoading) {
        return <div className="p-8 text-center text-muted-foreground">Loading Subs &amp; Payments...</div>;
    }

    if (!hasPrivatePaymentsAccess || previewComingSoonView) {
        return (
            <div className="max-w-3xl mx-auto py-8 sm:py-12 px-2 sm:px-4 space-y-6">
                {hasPrivatePaymentsAccess && previewComingSoonView && (
                    <div className="rounded-xl bg-amber-500/10 border border-amber-500/35 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-2 text-xs font-semibold text-amber-800 dark:text-amber-300">
                            <Eye className="h-4 w-4 shrink-0" />
                            <span>Previewing what other users currently see for Subs &amp; Payments.</span>
                        </div>
                        <Button
                            size="sm"
                            onClick={() => setPreviewComingSoonView(false)}
                            className="h-8 text-xs font-bold bg-brand text-brand-foreground hover:bg-brand/90"
                        >
                            Return to Subs &amp; Payments
                        </Button>
                    </div>
                )}

                <Card className="bg-surface-1 border-border shadow-sm overflow-hidden">
                    <div className="h-1.5 bg-gradient-to-r from-brand via-amber-500 to-emerald-500" />
                    <CardContent className="p-6 sm:p-10 text-center space-y-6">
                        <div className="mx-auto h-14 w-14 rounded-2xl bg-brand/10 border border-brand/25 flex items-center justify-center text-brand">
                            <CreditCard className="h-7 w-7" />
                        </div>

                        <div className="space-y-2 max-w-lg mx-auto">
                            <Badge
                                variant="outline"
                                className="bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/30 text-[11px] font-extrabold uppercase tracking-wider px-3 py-0.5"
                            >
                                Coming Soon
                            </Badge>
                            <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-foreground">
                                Subs &amp; Payments
                            </h1>
                            <p className="text-sm text-muted-foreground leading-relaxed">
                                Collect match subs, monthly fees, and club fines effortlessly via 1-tap payment links or player accounts.
                            </p>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-left pt-2">
                            <div className="rounded-xl bg-surface-2/80 border border-border p-4 space-y-1.5">
                                <div className="h-8 w-8 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                                    <Smartphone className="h-4 w-4" />
                                </div>
                                <h3 className="text-xs font-extrabold text-foreground">1-Tap Payment Links</h3>
                                <p className="text-[11px] text-muted-foreground leading-relaxed">
                                    Share a payment link for any amount on WhatsApp — Apple Pay, Google Pay, and Card.
                                </p>
                            </div>
                            <div className="rounded-xl bg-surface-2/80 border border-border p-4 space-y-1.5">
                                <div className="h-8 w-8 rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center">
                                    <Receipt className="h-4 w-4" />
                                </div>
                                <h3 className="text-xs font-extrabold text-foreground">Player Accounts</h3>
                                <p className="text-[11px] text-muted-foreground leading-relaxed">
                                    Players sign in to view &amp; settle their own subs and fines in one place.
                                </p>
                            </div>
                            <div className="rounded-xl bg-surface-2/80 border border-border p-4 space-y-1.5">
                                <div className="h-8 w-8 rounded-lg bg-sky-500/10 text-sky-600 dark:text-sky-400 flex items-center justify-center">
                                    <Landmark className="h-4 w-4" />
                                </div>
                                <h3 className="text-xs font-extrabold text-foreground">Direct Stripe Payouts</h3>
                                <p className="text-[11px] text-muted-foreground leading-relaxed">
                                    Automatic paid tracking with payouts straight into your club bank account.
                                </p>
                            </div>
                        </div>

                        <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
                            <Button asChild variant="outline" className="gap-1.5 font-bold text-xs">
                                <Link href="/dashboard">
                                    <ArrowLeft className="h-3.5 w-3.5" />
                                    Back to Dashboard
                                </Link>
                            </Button>
                        </div>
                    </CardContent>
                </Card>
            </div>
        );
    }

    if (loading) {
        return <div className="p-8 text-center text-muted-foreground">Loading Subs &amp; Payments...</div>;
    }

    return (
        <div className="space-y-4 max-w-5xl mx-auto pb-16">
            {/* Stripe Connect Return Banner */}
            {connectBanner === "success" && (
                <div className="rounded-xl bg-emerald-500/15 border border-emerald-500/40 px-4 py-3 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                        <CheckCircle2 className="h-4 w-4 shrink-0" />
                        <span>Stripe connected — players can now pay via Apple Pay, Google Pay, and Card.</span>
                    </div>
                    <button
                        type="button"
                        onClick={() => setConnectBanner(null)}
                        className="text-xs text-muted-foreground hover:text-foreground"
                    >
                        ✕
                    </button>
                </div>
            )}

            {/* Action Feedback Banner */}
            {feedbackBanner && (
                <div className="rounded-xl bg-emerald-500/15 border border-emerald-500/40 px-4 py-3 text-xs font-semibold text-emerald-700 dark:text-emerald-300 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                        <CheckCircle2 className="h-4 w-4 shrink-0" />
                        <span>{feedbackBanner}</span>
                    </div>
                    <button
                        type="button"
                        onClick={() => setFeedbackBanner(null)}
                        className="text-muted-foreground hover:text-foreground"
                    >
                        ✕
                    </button>
                </div>
            )}

            {/* Clean 1-Row Header + 1-Line Summary (matches Squad & Recruitment) */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                    <div className="flex items-center gap-2.5">
                        <h1 className="text-2xl font-black tracking-tight text-foreground">
                            Subs &amp; Payments
                        </h1>
                        {SUBS_PAYMENTS_COMING_SOON && hasPrivatePaymentsAccess && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/10 border border-amber-500/30 text-[10px] font-bold text-amber-700 dark:text-amber-300">
                                <Lock className="h-2.5 w-2.5" /> Private
                            </span>
                        )}
                    </div>

                    {/* 1-Line Clickable Status Summary */}
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-semibold text-muted-foreground">
                        <span className="text-emerald-600 dark:text-emerald-400 font-bold">
                            £{kpis.paidClubTotal.toFixed(2)} collected
                        </span>
                        <span>•</span>
                        <button
                            type="button"
                            onClick={() => {
                                setActiveView("requests");
                                setGroupStatusFilter(prev => (prev === "OPEN" ? "ALL" : "OPEN"));
                            }}
                            className={`hover:underline cursor-pointer ${
                                kpis.unpaidCount > 0
                                    ? "text-amber-600 dark:text-amber-400 font-bold"
                                    : "text-muted-foreground"
                            }`}
                        >
                            £{kpis.unpaidClubTotal.toFixed(2)} unpaid ({kpis.unpaidCount})
                        </button>
                        <span>•</span>
                        <button
                            type="button"
                            onClick={() => setIsInvitePlayersModalOpen(true)}
                            className="hover:text-foreground hover:underline cursor-pointer"
                        >
                            {registeredAccountCount}/{eligiblePlayers.length} player accounts
                        </button>
                    </div>
                </div>

                {/* Primary Actions: Payment Link + Request Payment + Overflow ⋯ */}
                <div className="flex items-center gap-2">
                    <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setIsShareLinkModalOpen(true)}
                        className="h-9 px-3 text-xs font-bold gap-1.5"
                    >
                        <Link2 className="h-3.5 w-3.5 text-brand" />
                        Payment Link
                    </Button>

                    <Button
                        type="button"
                        size="sm"
                        onClick={() => setIsRequestModalOpen(true)}
                        className="h-9 px-3.5 bg-brand hover:bg-brand/90 text-white text-xs font-bold gap-1.5 shadow-xs"
                    >
                        <Plus className="h-4 w-4" />
                        Request Payment
                    </Button>

                    <div ref={moreMenuRef} className="relative">
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => setMoreMenuOpen(o => !o)}
                            className="h-9 w-9 p-0"
                            aria-label="More payment options"
                        >
                            <MoreHorizontal className="h-4 w-4" />
                        </Button>

                        {moreMenuOpen && (
                            <div className="absolute right-0 mt-1.5 w-60 rounded-xl border border-border bg-popover shadow-xl z-40 py-1.5 text-xs">
                                <button
                                    type="button"
                                    onClick={() => {
                                        setMoreMenuOpen(false);
                                        setIsInvitePlayersModalOpen(true);
                                    }}
                                    className="w-full px-3.5 py-2 text-left font-semibold text-foreground hover:bg-surface-2 flex items-center gap-2.5"
                                >
                                    <UserPlus className="h-3.5 w-3.5 text-brand" />
                                    Invite Players to ClubFlow
                                </button>
                                <button
                                    type="button"
                                    onClick={() => {
                                        setMoreMenuOpen(false);
                                        setIsEditingAccountModal(true);
                                    }}
                                    className="w-full px-3.5 py-2 text-left font-semibold text-foreground hover:bg-surface-2 flex items-center justify-between gap-2"
                                >
                                    <span className="flex items-center gap-2.5">
                                        <Landmark className="h-3.5 w-3.5 text-muted-foreground" />
                                        Stripe &amp; Bank Setup
                                    </span>
                                    {onboardingComplete && (
                                        <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                                            ✓ Live
                                        </span>
                                    )}
                                </button>
                                <button
                                    type="button"
                                    onClick={() => {
                                        setMoreMenuOpen(false);
                                        setIsPresetsModalOpen(true);
                                    }}
                                    className="w-full px-3.5 py-2 text-left font-semibold text-foreground hover:bg-surface-2 flex items-center gap-2.5"
                                >
                                    <Receipt className="h-3.5 w-3.5 text-muted-foreground" />
                                    Presets &amp; Card Fines
                                </button>
                                <button
                                    type="button"
                                    onClick={() => {
                                        setMoreMenuOpen(false);
                                        handleSyncWithStripe();
                                    }}
                                    className="w-full px-3.5 py-2 text-left font-semibold text-foreground hover:bg-surface-2 flex items-center gap-2.5"
                                >
                                    <RefreshCw className={`h-3.5 w-3.5 text-muted-foreground ${syncingStripe ? "animate-spin" : ""}`} />
                                    Sync Stripe Status
                                </button>

                                <div className="my-1 border-t border-border" />

                                <button
                                    type="button"
                                    onClick={() => {
                                        setActiveSquadOnly(prev => !prev);
                                        setMoreMenuOpen(false);
                                    }}
                                    className="w-full px-3.5 py-2 text-left font-medium text-muted-foreground hover:text-foreground hover:bg-surface-2 flex items-center justify-between"
                                >
                                    <span>Active Squad Only</span>
                                    <span>{activeSquadOnly ? "✓" : ""}</span>
                                </button>

                                {SUBS_PAYMENTS_COMING_SOON && hasPrivatePaymentsAccess && (
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setMoreMenuOpen(false);
                                            setPreviewComingSoonView(true);
                                        }}
                                        className="w-full px-3.5 py-2 text-left font-medium text-muted-foreground hover:text-foreground hover:bg-surface-2 flex items-center gap-2.5"
                                    >
                                        <Eye className="h-3.5 w-3.5" />
                                        Preview &ldquo;Coming Soon&rdquo;
                                    </button>
                                )}
                            </div>
                        )}
                    </div>
                </div>
            </div>

            {/* Slim 1-Line Stripe Setup Bar (only when Stripe is not yet connected) */}
            {!onboardingComplete && !payoutAccount.paymentsSkippedInOnboarding && isManager && (
                <div className="rounded-xl border border-border bg-surface-1 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 text-xs">
                        <Landmark className="h-4 w-4 text-brand shrink-0" />
                        <span className="text-muted-foreground">
                            <strong className="text-foreground">Stripe payouts not connected yet</strong> — connect your club bank account when ready so players can pay by Apple Pay, Google Pay, or Card.
                        </span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                        <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setIsEditingAccountModal(true)}
                            className="h-7 px-2.5 text-xs font-bold"
                        >
                            Connect Stripe
                        </Button>
                    </div>
                </div>
            )}

            {/* Clean 1-Row Toolbar */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-1">
                <div className="flex flex-wrap items-center gap-2">
                    {/* Segmented View Toggle: Requests vs Players */}
                    <div className="inline-flex items-center p-1 rounded-xl bg-surface-1 border border-border">
                        <button
                            type="button"
                            onClick={() => setActiveView("requests")}
                            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                                activeView === "requests"
                                    ? "bg-brand text-white shadow-2xs"
                                    : "text-muted-foreground hover:text-foreground"
                            }`}
                        >
                            Requests ({paymentGroups.length})
                        </button>
                        <button
                            type="button"
                            onClick={() => setActiveView("players")}
                            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                                activeView === "players"
                                    ? "bg-brand text-white shadow-2xs"
                                    : "text-muted-foreground hover:text-foreground"
                            }`}
                        >
                            Players ({owingPlayerCount > 0 ? `${owingPlayerCount} owing` : eligiblePlayers.length})
                        </button>
                    </div>

                    {/* Contextual Filter Pills */}
                    {activeView === "requests" ? (
                        <div className="inline-flex items-center gap-1">
                            {(
                                [
                                    { key: "ALL", label: "All" },
                                    { key: "OPEN", label: "Unpaid" },
                                    { key: "SETTLED", label: "Paid" },
                                ] as const
                            ).map(f => (
                                <button
                                    key={f.key}
                                    type="button"
                                    onClick={() => setGroupStatusFilter(f.key)}
                                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors ${
                                        groupStatusFilter === f.key
                                            ? "bg-foreground text-background"
                                            : "text-muted-foreground hover:text-foreground hover:bg-surface-1"
                                    }`}
                                >
                                    {f.label}
                                </button>
                            ))}
                        </div>
                    ) : (
                        <div className="inline-flex items-center gap-1">
                            {(
                                [
                                    { key: "ALL", label: "All" },
                                    { key: "OWING", label: "Owing" },
                                    { key: "REGISTERED", label: "Has Account" },
                                ] as const
                            ).map(f => (
                                <button
                                    key={f.key}
                                    type="button"
                                    onClick={() => setPlayerFilter(f.key)}
                                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors ${
                                        playerFilter === f.key
                                            ? "bg-foreground text-background"
                                            : "text-muted-foreground hover:text-foreground hover:bg-surface-1"
                                    }`}
                                >
                                    {f.label}
                                </button>
                            ))}
                        </div>
                    )}
                </div>

                <div className="relative sm:w-56">
                    <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-2.5 top-2.5" />
                    <Input
                        type="text"
                        placeholder={activeView === "requests" ? "Search requests..." : "Search players..."}
                        value={ledgerSearch}
                        onChange={e => setLedgerSearch(e.target.value)}
                        className="h-8 pl-8 text-xs bg-surface-1"
                    />
                </div>
            </div>

            {/* ===================================================================== */}
            {/* VIEW 1: CLEAN SPOND-STYLE PAYMENT REQUEST CARDS                       */}
            {/* ===================================================================== */}
            {activeView === "requests" && (
                <div className="space-y-3">
                    {filteredPaymentGroups.length === 0 ? (
                        <Card className="border-border bg-surface-1">
                            <CardContent className="py-12 px-4 text-center space-y-3">
                                <div className="mx-auto h-11 w-11 rounded-2xl bg-brand/10 text-brand flex items-center justify-center">
                                    <CreditCard className="h-5 w-5" />
                                </div>
                                <div className="space-y-1 max-w-md mx-auto">
                                    <p className="text-sm font-bold text-foreground">
                                        {paymentGroups.length === 0
                                            ? "Collect subs and fines in seconds"
                                            : "No matching payment requests"}
                                    </p>
                                    <p className="text-xs text-muted-foreground">
                                        Send a tracked request to selected players (just like Spond), or share a 1-tap payment link for any custom amount on WhatsApp.
                                    </p>
                                </div>
                                {paymentGroups.length === 0 && (
                                    <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                                        <Button
                                            size="sm"
                                            onClick={() => setIsRequestModalOpen(true)}
                                            className="bg-brand hover:bg-brand/90 text-white text-xs font-bold gap-1.5"
                                        >
                                            <Plus className="h-3.5 w-3.5" />
                                            Request Payment
                                        </Button>
                                        <Button
                                            size="sm"
                                            variant="outline"
                                            onClick={() => setIsShareLinkModalOpen(true)}
                                            className="text-xs font-bold gap-1.5"
                                        >
                                            <Link2 className="h-3.5 w-3.5 text-brand" />
                                            Share Payment Link
                                        </Button>
                                    </div>
                                )}
                            </CardContent>
                        </Card>
                    ) : (
                        filteredPaymentGroups.map(group => {
                            const isExpanded = Boolean(expandedGroupKeys[group.groupKey]);
                            const subFilter = groupMemberFilter[group.groupKey] || "ALL";
                            const visibleMembers = group.items.filter(item => {
                                const m = parsePaymentDescription(item.description);
                                if (subFilter === "Unanswered") return item.status === "Unpaid";
                                if (subFilter === "Paid") return item.status === "Paid";
                                if (subFilter === "Declined") return item.status === "Void" && m.declined;
                                return true;
                            });

                            return (
                                <Card
                                    key={group.groupKey}
                                    className="border-border bg-surface-1 overflow-hidden shadow-2xs"
                                >
                                    <div className="p-4 space-y-3">
                                        <div className="flex items-start justify-between gap-3">
                                            <div className="space-y-1 min-w-0">
                                                <div className="flex items-center gap-2 flex-wrap">
                                                    <h3 className="font-extrabold text-sm sm:text-base text-foreground">
                                                        {group.title}
                                                    </h3>
                                                    {group.requirement === "optional" && (
                                                        <Badge
                                                            variant="outline"
                                                            className="bg-sky-500/10 text-sky-700 dark:text-sky-300 border-sky-500/30 text-[10px] font-bold"
                                                        >
                                                            Optional
                                                        </Badge>
                                                    )}
                                                    {group.unansweredItems.length === 0 ? (
                                                        <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30 text-[10px] font-bold">
                                                            ✓ All Paid
                                                        </Badge>
                                                    ) : group.isOverdue ? (
                                                        <Badge className="bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30 text-[10px] font-bold">
                                                            Overdue
                                                        </Badge>
                                                    ) : null}
                                                </div>

                                                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-muted-foreground">
                                                    <span className="font-bold text-foreground">
                                                        £{group.unitPrice.toFixed(2)} each
                                                    </span>
                                                    {group.dueDate && (
                                                        <>
                                                            <span>•</span>
                                                            <span
                                                                className={
                                                                    group.isOverdue
                                                                        ? "text-rose-500 font-semibold"
                                                                        : ""
                                                                }
                                                            >
                                                                Due{" "}
                                                                {new Date(
                                                                    group.dueDate + "T12:00:00Z"
                                                                ).toLocaleDateString("en-GB", {
                                                                    day: "numeric",
                                                                    month: "short",
                                                                })}
                                                            </span>
                                                        </>
                                                    )}
                                                </div>
                                            </div>

                                            <div className="text-right shrink-0">
                                                <span className="text-sm sm:text-base font-black text-foreground block">
                                                    £{group.collectedAmount.toFixed(2)}{" "}
                                                    <span className="text-xs font-semibold text-muted-foreground">
                                                        / £{group.expectedAmount.toFixed(2)}
                                                    </span>
                                                </span>
                                                <span className="text-[11px] text-muted-foreground">
                                                    {group.paidItems.length} of{" "}
                                                    {group.paidItems.length + group.unansweredItems.length} paid
                                                </span>
                                            </div>
                                        </div>

                                        {/* Clean Slim Progress Bar */}
                                        <div className="h-1.5 w-full rounded-full bg-surface-2 overflow-hidden">
                                            <div
                                                className="h-full bg-emerald-500 transition-all duration-300"
                                                style={{ width: `${group.progressPct}%` }}
                                            />
                                        </div>

                                        {/* Compact Action Row */}
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                            <div className="flex flex-wrap items-center gap-1.5">
                                                <Button
                                                    size="sm"
                                                    variant="outline"
                                                    onClick={() => handleCopyGroupWhatsApp(group)}
                                                    className="h-7 px-2.5 text-xs font-semibold gap-1.5"
                                                >
                                                    <Share2 className="h-3 w-3" />
                                                    {copiedGroupKey === group.groupKey
                                                        ? "✓ Copied for WhatsApp"
                                                        : group.unansweredItems.length > 0
                                                          ? `WhatsApp Unpaid (${group.unansweredItems.length})`
                                                          : "Copy Summary"}
                                                </Button>

                                                {group.unansweredItems.length > 0 && (
                                                    <Button
                                                        size="sm"
                                                        variant="outline"
                                                        disabled={remindingGroupKey === group.groupKey}
                                                        onClick={() =>
                                                            handleRemindPayments(
                                                                group.unansweredItems.map(i => i.id),
                                                                group.groupKey
                                                            )
                                                        }
                                                        className="h-7 px-2.5 text-xs font-semibold gap-1.5"
                                                    >
                                                        <Bell className="h-3 w-3" />
                                                        {remindingGroupKey === group.groupKey
                                                            ? "Sending..."
                                                            : "Email Remind"}
                                                    </Button>
                                                )}
                                            </div>

                                            <div className="flex items-center gap-1">
                                                <Button
                                                    size="sm"
                                                    variant="ghost"
                                                    onClick={() =>
                                                        setExpandedGroupKeys(prev => ({
                                                            ...prev,
                                                            [group.groupKey]: !prev[group.groupKey],
                                                        }))
                                                    }
                                                    className="h-7 px-2 text-xs font-bold gap-1"
                                                >
                                                    {isExpanded ? (
                                                        <>
                                                            Hide <ChevronUp className="h-3.5 w-3.5" />
                                                        </>
                                                    ) : (
                                                        <>
                                                            Players ({group.items.length}){" "}
                                                            <ChevronDown className="h-3.5 w-3.5" />
                                                        </>
                                                    )}
                                                </Button>
                                                <Button
                                                    size="sm"
                                                    variant="ghost"
                                                    onClick={() =>
                                                        handleDeleteEntireGroup(
                                                            group.items.map(i => i.id),
                                                            group.title
                                                        )
                                                    }
                                                    className="h-7 w-7 p-0 text-muted-foreground hover:text-rose-500"
                                                    title="Delete payment request"
                                                >
                                                    <Trash2 className="h-3.5 w-3.5" />
                                                </Button>
                                            </div>
                                        </div>
                                    </div>

                                    {isExpanded && (
                                        <div className="border-t border-border bg-surface-2/40 p-3 space-y-2">
                                            <div className="flex flex-wrap items-center gap-1">
                                                {(
                                                    [
                                                        { key: "ALL", label: `All (${group.items.length})` },
                                                        {
                                                            key: "Unanswered",
                                                            label: `Unpaid (${group.unansweredItems.length})`,
                                                        },
                                                        { key: "Paid", label: `Paid (${group.paidItems.length})` },
                                                        ...(group.declinedItems.length > 0
                                                            ? [
                                                                  {
                                                                      key: "Declined" as const,
                                                                      label: `Declined (${group.declinedItems.length})`,
                                                                  },
                                                              ]
                                                            : []),
                                                    ] as const
                                                ).map(tab => (
                                                    <button
                                                        key={tab.key}
                                                        type="button"
                                                        onClick={() =>
                                                            setGroupMemberFilter(prev => ({
                                                                ...prev,
                                                                [group.groupKey]: tab.key,
                                                            }))
                                                        }
                                                        className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors ${
                                                            subFilter === tab.key
                                                                ? "bg-foreground text-background"
                                                                : "bg-background text-muted-foreground hover:text-foreground border border-border"
                                                        }`}
                                                    >
                                                        {tab.label}
                                                    </button>
                                                ))}
                                            </div>

                                            <div className="divide-y divide-border rounded-xl border border-border bg-background overflow-hidden">
                                                {visibleMembers.map(pay => {
                                                    const pl = players.find(x => x.id === pay.player_id);
                                                    const fullName = pl
                                                        ? `${pl.first_name} ${pl.last_name}`
                                                        : "Squad Player";
                                                    const m = parsePaymentDescription(pay.description);
                                                    const isDeclined = pay.status === "Void" && m.declined;

                                                    return (
                                                        <div
                                                            key={pay.id}
                                                            className="px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
                                                        >
                                                            <div className="flex items-center gap-2 min-w-0">
                                                                <span className="font-bold text-foreground truncate">
                                                                    {fullName}
                                                                </span>
                                                                {pay.status === "Paid" ? (
                                                                    <span className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                                                                        ✓ Paid
                                                                    </span>
                                                                ) : isDeclined ? (
                                                                    <span className="text-[11px] text-muted-foreground">
                                                                        Declined
                                                                    </span>
                                                                ) : (
                                                                    <span className="text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                                                                        Unpaid
                                                                    </span>
                                                                )}
                                                            </div>

                                                            <div className="flex items-center gap-1">
                                                                {pay.status === "Unpaid" && (
                                                                    <>
                                                                        <Button
                                                                            size="sm"
                                                                            variant="outline"
                                                                            onClick={() => handleMarkAsPaidManual(pay)}
                                                                            className="h-7 px-2 text-[11px] font-bold text-emerald-600 dark:text-emerald-400 border-emerald-500/30 hover:bg-emerald-500/10"
                                                                        >
                                                                            Mark Paid
                                                                        </Button>
                                                                        <Button
                                                                            size="sm"
                                                                            variant="outline"
                                                                            onClick={() => handleSendWhatsApp(pay)}
                                                                            className="h-7 px-2 text-[11px] font-semibold"
                                                                            title="Send payment link on WhatsApp"
                                                                        >
                                                                            WhatsApp
                                                                        </Button>
                                                                        <Button
                                                                            size="sm"
                                                                            variant="ghost"
                                                                            onClick={() => handleCopyLink(pay.id)}
                                                                            className="h-7 px-2 text-[11px]"
                                                                            title="Copy direct payment link"
                                                                        >
                                                                            {copiedId === pay.id ? (
                                                                                <Check className="h-3 w-3 text-emerald-500" />
                                                                            ) : (
                                                                                <Copy className="h-3 w-3" />
                                                                            )}
                                                                        </Button>
                                                                    </>
                                                                )}
                                                                <Button
                                                                    size="sm"
                                                                    variant="ghost"
                                                                    onClick={() => handleDeletePayment(pay.id)}
                                                                    className="h-7 w-7 p-0 text-muted-foreground hover:text-rose-500"
                                                                    title="Remove player"
                                                                >
                                                                    <Trash2 className="h-3 w-3" />
                                                                </Button>
                                                            </div>
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        </div>
                                    )}
                                </Card>
                            );
                        })
                    )}
                </div>
            )}

            {/* ===================================================================== */}
            {/* VIEW 2: PLAYERS (BALANCES + PLAYER ACCOUNTS + PERSONAL PAY LINKS)     */}
            {/* ===================================================================== */}
            {activeView === "players" && (
                <Card className="border-border bg-surface-1 overflow-hidden">
                    <div className="px-4 py-3 border-b border-border flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-bold text-muted-foreground">
                            {playerRosterRows.length} player{playerRosterRows.length === 1 ? "" : "s"} •{" "}
                            {registeredAccountCount} signed up to ClubFlow
                        </span>
                        <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setIsInvitePlayersModalOpen(true)}
                            className="h-7 px-2.5 text-xs font-bold gap-1.5"
                        >
                            <UserPlus className="h-3 w-3 text-brand" />
                            Invite Squad to Sign Up
                        </Button>
                    </div>

                    <div className="divide-y divide-border">
                        {playerRosterRows.length === 0 ? (
                            <div className="p-10 text-center text-xs text-muted-foreground">
                                No matching players.
                            </div>
                        ) : (
                            playerRosterRows.map(row => (
                                <div
                                    key={row.player.id}
                                    className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 hover:bg-surface-2/40 transition-colors"
                                >
                                    <div className="min-w-0 space-y-0.5">
                                        <div className="flex items-center gap-2 flex-wrap">
                                            <span className="text-sm font-bold text-foreground">
                                                {row.player.first_name} {row.player.last_name}
                                            </span>
                                            {row.hasAccount ? (
                                                <span className="px-2 py-0.5 rounded-full bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
                                                    ✓ ClubFlow Account
                                                </span>
                                            ) : (
                                                <button
                                                    type="button"
                                                    disabled={invitingPlayerId === row.player.id}
                                                    onClick={() => handleCopyPersonalInvite(row.player, false)}
                                                    className="px-2 py-0.5 rounded-full bg-surface-2 hover:bg-accent border border-border text-[10px] font-semibold text-muted-foreground hover:text-foreground cursor-pointer"
                                                >
                                                    {copiedInvitePlayerId === row.player.id
                                                        ? "✓ Signup Link Copied"
                                                        : invitingPlayerId === row.player.id
                                                          ? "Creating..."
                                                          : "+ Copy Signup Link"}
                                                </button>
                                            )}
                                        </div>
                                        <div className="text-xs text-muted-foreground flex items-center gap-2">
                                            {row.unpaidCount > 0 ? (
                                                <span className="font-bold text-amber-600 dark:text-amber-400">
                                                    £{row.unpaidAmount.toFixed(2)} unpaid ({row.unpaidCount})
                                                </span>
                                            ) : (
                                                <span>Up to date ✓</span>
                                            )}
                                            {row.paidAmount > 0 && (
                                                <>
                                                    <span>•</span>
                                                    <span>£{row.paidAmount.toFixed(2)} paid</span>
                                                </>
                                            )}
                                        </div>
                                    </div>

                                    <div className="flex items-center gap-1.5">
                                        <Button
                                            size="sm"
                                            variant="outline"
                                            onClick={() => handleCopyPlayerPortalLink(row.player.id)}
                                            className="h-7 px-2.5 text-xs font-semibold gap-1"
                                        >
                                            {copiedPlayerLinkId === row.player.id ? (
                                                <Check className="h-3 w-3 text-emerald-500" />
                                            ) : (
                                                <Copy className="h-3 w-3" />
                                            )}
                                            {copiedPlayerLinkId === row.player.id ? "Copied" : "Pay Link"}
                                        </Button>
                                        {!row.hasAccount && (
                                            <Button
                                                size="sm"
                                                variant="ghost"
                                                disabled={invitingPlayerId === row.player.id}
                                                onClick={() => handleCopyPersonalInvite(row.player, true)}
                                                className="h-7 px-2 text-xs font-semibold text-muted-foreground hover:text-foreground"
                                                title="Send account invite on WhatsApp"
                                            >
                                                <MessageCircle className="h-3.5 w-3.5" />
                                            </Button>
                                        )}
                                    </div>
                                </div>
                            ))
                        )}
                    </div>
                </Card>
            )}

            {/* ===================================================================== */}
            {/* MODAL 1: SHARE CUSTOM-AMOUNT PAYMENT LINK                             */}
            {/* ===================================================================== */}
            <Dialog open={isShareLinkModalOpen} onOpenChange={setIsShareLinkModalOpen}>
                <DialogContent className="sm:max-w-[460px]">
                    <DialogHeader>
                        <DialogTitle className="flex items-center gap-2">
                            <Link2 className="h-5 w-5 text-brand" /> Share Payment Link
                        </DialogTitle>
                        <DialogDescription className="text-xs">
                            Give players a 1-tap link for an exact amount of your choosing (or let them enter an amount). No login required.
                        </DialogDescription>
                    </DialogHeader>

                    <div className="space-y-4 py-1">
                        <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-surface-2 border border-border">
                            <button
                                type="button"
                                onClick={() => setLinkMode("fixed")}
                                className={`py-2 px-3 rounded-lg text-xs font-bold transition-all ${
                                    linkMode === "fixed"
                                        ? "bg-brand text-white shadow-2xs"
                                        : "text-muted-foreground hover:text-foreground"
                                }`}
                            >
                                Set Exact Amount
                            </button>
                            <button
                                type="button"
                                onClick={() => setLinkMode("open")}
                                className={`py-2 px-3 rounded-lg text-xs font-bold transition-all ${
                                    linkMode === "open"
                                        ? "bg-brand text-white shadow-2xs"
                                        : "text-muted-foreground hover:text-foreground"
                                }`}
                            >
                                Player Chooses Amount
                            </button>
                        </div>

                        {linkMode === "fixed" && (
                            <div className="space-y-3">
                                <div className="flex flex-wrap gap-1.5">
                                    {fineRules.slice(0, 5).map(r => (
                                        <button
                                            key={r.id}
                                            type="button"
                                            onClick={() => {
                                                setLinkReason(r.title);
                                                setLinkAmount(String(r.amount));
                                            }}
                                            className="px-2.5 py-1 rounded-full border border-border bg-surface-1 hover:border-brand/50 text-[11px] font-semibold text-foreground cursor-pointer"
                                        >
                                            {r.emoji} {r.title} (£{r.amount})
                                        </button>
                                    ))}
                                </div>

                                <div className="grid grid-cols-3 gap-3">
                                    <div className="col-span-1 space-y-1.5">
                                        <Label className="text-xs font-semibold">Amount (£)</Label>
                                        <Input
                                            type="number"
                                            step="0.50"
                                            min="0.50"
                                            value={linkAmount}
                                            onChange={e => setLinkAmount(e.target.value)}
                                            className="h-10 text-sm font-black"
                                        />
                                    </div>
                                    <div className="col-span-2 space-y-1.5">
                                        <Label className="text-xs font-semibold">What is it for?</Label>
                                        <Input
                                            type="text"
                                            value={linkReason}
                                            onChange={e => setLinkReason(e.target.value)}
                                            placeholder="e.g. Saturday Match Sub"
                                            className="h-10 text-xs font-medium"
                                        />
                                    </div>
                                </div>
                            </div>
                        )}

                        <div className="rounded-xl bg-surface-2/70 border border-border p-3 space-y-2">
                            <div className="text-[11px] font-semibold text-muted-foreground break-all">
                                {generatedCustomPayLink}
                            </div>
                            <div className="grid grid-cols-2 gap-2">
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={() => {
                                        navigator.clipboard.writeText(generatedCustomPayLink);
                                        setCopiedCustomLink(true);
                                        setTimeout(() => setCopiedCustomLink(false), 2200);
                                    }}
                                    className="h-9 text-xs font-bold gap-1.5"
                                >
                                    {copiedCustomLink ? (
                                        <>
                                            <Check className="h-3.5 w-3.5 text-emerald-500" />
                                            Copied!
                                        </>
                                    ) : (
                                        <>
                                            <Copy className="h-3.5 w-3.5" />
                                            Copy Link
                                        </>
                                    )}
                                </Button>
                                <Button
                                    type="button"
                                    size="sm"
                                    onClick={() => {
                                        const header =
                                            linkMode === "fixed" && linkReason.trim()
                                                ? `⚽ *${settings.name || "Club"} — ${linkReason.trim()} (£${Number(linkAmount || 0).toFixed(2)})*`
                                                : `⚽ *${settings.name || "Club"} — Pay Subs & Fines*`;
                                        const msg = `${header}\n\nTap below, choose your name, and pay in 1 tap (Apple Pay, Google Pay, or Card):\n🔗 ${generatedCustomPayLink}`;
                                        window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, "_blank");
                                    }}
                                    className="h-9 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold gap-1.5"
                                >
                                    <Share2 className="h-3.5 w-3.5" />
                                    Send to WhatsApp
                                </Button>
                            </div>
                        </div>
                    </div>
                </DialogContent>
            </Dialog>

            {/* ===================================================================== */}
            {/* MODAL 2: CLEAN SPOND-STYLE REQUEST PAYMENT                            */}
            {/* ===================================================================== */}
            <Dialog open={isRequestModalOpen} onOpenChange={setIsRequestModalOpen}>
                <DialogContent className="sm:max-w-[500px] max-h-[90vh] overflow-y-auto">
                    <DialogHeader>
                        <DialogTitle className="flex items-center gap-2">
                            <Plus className="h-5 w-5 text-brand" /> Request Payment
                        </DialogTitle>
                        <DialogDescription className="text-xs">
                            Choose what it&apos;s for, set the amount, and select who owes it.
                        </DialogDescription>
                    </DialogHeader>

                    <form onSubmit={handleCreatePaymentRequests} className="space-y-4 py-1">
                        {/* Quick Presets */}
                        <div className="flex flex-wrap gap-1.5">
                            {fineRules.slice(0, 6).map(r => (
                                <button
                                    key={r.id}
                                    type="button"
                                    onClick={() => {
                                        setDescription(`${r.emoji} ${r.title}`);
                                        setBasePrice(String(r.amount));
                                    }}
                                    className="px-2.5 py-1 rounded-full border border-border bg-surface-1 hover:border-brand/50 text-[11px] font-semibold text-foreground cursor-pointer"
                                >
                                    {r.emoji} {r.title} (£{r.amount})
                                </button>
                            ))}
                        </div>

                        {/* Reason + Amount */}
                        <div className="grid grid-cols-3 gap-3">
                            <div className="col-span-2 space-y-1.5">
                                <Label className="text-xs font-semibold">What is it for?</Label>
                                <Input
                                    type="text"
                                    value={description}
                                    onChange={e => setDescription(e.target.value)}
                                    placeholder="e.g. Saturday Match Sub"
                                    className="h-10 text-xs font-medium"
                                    required
                                />
                            </div>
                            <div className="col-span-1 space-y-1.5">
                                <Label className="text-xs font-semibold">Amount (£)</Label>
                                <Input
                                    type="number"
                                    step="0.50"
                                    min="0.50"
                                    value={basePrice}
                                    onChange={e => setBasePrice(e.target.value)}
                                    className="h-10 text-sm font-black"
                                    required
                                />
                            </div>
                        </div>

                        {/* Player Selection (Whole Squad, From Match/Training Event, or Individual) */}
                        <div className="space-y-2">
                            <div className="flex items-center justify-between gap-2">
                                <Label className="text-xs font-semibold">
                                    Who pays? ({selectedPlayerIds.length} selected)
                                </Label>
                                <div className="flex items-center gap-2">
                                    <button
                                        type="button"
                                        onClick={handleSelectAllFilteredPlayers}
                                        className="text-xs font-bold text-brand hover:underline"
                                    >
                                        {filteredPickerPlayers.length > 0 &&
                                        filteredPickerPlayers.every(p => selectedPlayerIds.includes(p.id))
                                            ? "Unselect All"
                                            : `Whole Squad (${filteredPickerPlayers.length})`}
                                    </button>
                                    {selectedPlayerIds.length > 0 && (
                                        <button
                                            type="button"
                                            onClick={() => setSelectedPlayerIds([])}
                                            className="text-xs text-muted-foreground hover:text-foreground underline"
                                        >
                                            Clear
                                        </button>
                                    )}
                                </div>
                            </div>

                            {eventOptions.length > 0 && (
                                <select
                                    defaultValue=""
                                    onChange={e => {
                                        handleSelectFromEvent(e.target.value);
                                        e.target.value = "";
                                    }}
                                    className="flex h-8 w-full rounded-lg border border-border bg-surface-1 px-2.5 text-xs font-medium text-muted-foreground hover:text-foreground"
                                >
                                    <option value="">⚡ Pick players from a recent Match or Training...</option>
                                    {eventOptions.map(ev => (
                                        <option key={ev.id} value={ev.id}>
                                            {ev.label}
                                        </option>
                                    ))}
                                </select>
                            )}

                            <div className="relative">
                                <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-2.5 top-2.5" />
                                <Input
                                    type="text"
                                    placeholder="Search squad..."
                                    value={playerPickerSearch}
                                    onChange={e => setPlayerPickerSearch(e.target.value)}
                                    className="h-8 pl-8 text-xs"
                                />
                            </div>

                            <div className="divide-y divide-border max-h-48 overflow-y-auto rounded-xl border border-border bg-surface-1/40">
                                {filteredPickerPlayers.length === 0 ? (
                                    <p className="p-4 text-center text-xs text-muted-foreground">No players found.</p>
                                ) : (
                                    filteredPickerPlayers.map(p => {
                                        const u18Info = parsePlayerU18Safeguarding(p, settings.clubMode);
                                        const blockedForFine = isFineRequest && u18Info.isUnder18;
                                        const checked = !blockedForFine && selectedPlayerIds.includes(p.id);
                                        return (
                                            <button
                                                key={p.id}
                                                type="button"
                                                disabled={blockedForFine}
                                                onClick={() => togglePlayerSelection(p.id)}
                                                className={`w-full px-3 py-2 text-xs text-left transition-colors flex items-center justify-between gap-2 ${
                                                    blockedForFine
                                                        ? "opacity-50 cursor-not-allowed bg-surface-1/30 text-muted-foreground"
                                                        : checked
                                                          ? "bg-brand/10 text-foreground font-bold cursor-pointer"
                                                          : "hover:bg-surface-1 text-foreground cursor-pointer"
                                                }`}
                                            >
                                                <div className="flex items-center gap-2 min-w-0">
                                                    <div
                                                        className={`h-4 w-4 rounded flex items-center justify-center border shrink-0 ${
                                                            checked
                                                                ? "bg-brand border-brand text-white"
                                                                : "border-muted-foreground/40 bg-background"
                                                        }`}
                                                    >
                                                        {checked && <Check className="h-3 w-3" />}
                                                    </div>
                                                    <span className="truncate">
                                                        {p.first_name} {p.last_name}
                                                    </span>
                                                    {p.position && (
                                                        <span className="text-[10px] text-muted-foreground font-normal">
                                                            {p.position}
                                                        </span>
                                                    )}
                                                    {u18Info.isUnder18 && (
                                                        <span className="px-1.5 py-0.2 rounded bg-sky-500/12 border border-sky-500/30 text-sky-600 dark:text-sky-400 text-[9px] font-extrabold">
                                                            {blockedForFine
                                                                ? "U18 • No fines"
                                                                : u18Info.guardianName
                                                                  ? `U18 • Guardian: ${u18Info.guardianName}`
                                                                  : "U18"}
                                                        </span>
                                                    )}
                                                </div>
                                                {(p.user_id || p.email || u18Info.guardianEmail) && (
                                                    <Mail className="h-3 w-3 text-emerald-500 shrink-0" />
                                                )}
                                            </button>
                                        );
                                    })
                                )}
                            </div>
                        </div>

                        {/* Progressive Disclosure for Due Date, Optional vs Mandatory, Fee Split */}
                        <div className="space-y-2.5">
                            <button
                                type="button"
                                onClick={() => setShowMoreRequestOptions(v => !v)}
                                className="text-xs font-bold text-muted-foreground hover:text-foreground flex items-center gap-1"
                            >
                                {showMoreRequestOptions ? (
                                    <>
                                        Hide extra options <ChevronUp className="h-3.5 w-3.5" />
                                    </>
                                ) : (
                                    <>
                                        Due date, optional/mandatory &amp; fee settings{" "}
                                        <ChevronDown className="h-3.5 w-3.5" />
                                    </>
                                )}
                            </button>

                            {showMoreRequestOptions && (
                                <div className="rounded-xl border border-border bg-surface-1 p-3 space-y-3 text-xs">
                                    <div className="grid grid-cols-2 gap-3">
                                        <div className="space-y-1">
                                            <Label className="text-[11px] font-semibold">Due Date</Label>
                                            <Input
                                                type="date"
                                                value={dueDate}
                                                onChange={e => setDueDate(e.target.value)}
                                                className="h-9 text-xs"
                                            />
                                        </div>
                                        <div className="space-y-1">
                                            <Label className="text-[11px] font-semibold">Requirement</Label>
                                            <select
                                                value={requirement}
                                                onChange={e =>
                                                    setRequirement(e.target.value as "required" | "optional")
                                                }
                                                className="flex h-9 w-full rounded-md border border-border bg-background px-2.5 text-xs font-semibold"
                                            >
                                                <option value="required">Mandatory</option>
                                                <option value="optional">Optional (can decline)</option>
                                            </select>
                                        </div>
                                    </div>

                                    {availableAccounts.length > 1 && (
                                        <div className="space-y-1">
                                            <Label className="text-[11px] font-semibold">Receiving Pot</Label>
                                            <select
                                                value={selectedAccountLabel}
                                                onChange={e => setSelectedAccountLabel(e.target.value)}
                                                className="flex h-9 w-full rounded-md border border-border bg-background px-2.5 text-xs"
                                            >
                                                {availableAccounts.map(acct => (
                                                    <option key={acct} value={acct}>
                                                        {acct}
                                                    </option>
                                                ))}
                                            </select>
                                        </div>
                                    )}

                                    <div className="flex items-center justify-between pt-1 border-t border-border text-[11px] text-muted-foreground">
                                        <span>
                                            Club receives{" "}
                                            <strong className="text-emerald-600 dark:text-emerald-400">
                                                £{currentPreviewBreakdown.clubNetReceived.toFixed(2)}
                                            </strong>{" "}
                                            • Player pays{" "}
                                            <strong className="text-foreground">
                                                £{currentPreviewBreakdown.playerTotalPayable.toFixed(2)}
                                            </strong>
                                        </span>
                                        <button
                                            type="button"
                                            onClick={() =>
                                                setFeeCoverage(prev => (prev === "player" ? "club" : "player"))
                                            }
                                            className="text-brand font-bold hover:underline"
                                        >
                                            {feeCoverage === "player" ? "Player pays fee" : "Club absorbs fee"}
                                        </button>
                                    </div>
                                </div>
                            )}
                        </div>

                        <Button
                            type="submit"
                            disabled={creating || selectedPlayerIds.length === 0}
                            className="w-full h-10 bg-brand hover:bg-brand/90 text-white font-bold text-xs"
                        >
                            {creating
                                ? "Creating..."
                                : selectedPlayerIds.length > 0
                                  ? `Send Request to ${selectedPlayerIds.length} Player${
                                        selectedPlayerIds.length === 1 ? "" : "s"
                                    } (£${Number(basePrice || 0).toFixed(2)})`
                                  : "Select Players Above"}
                        </Button>
                    </form>
                </DialogContent>
            </Dialog>

            {/* ===================================================================== */}
            {/* MODAL 3: INVITE PLAYERS TO SIGN UP TO CLUBFLOW (SPOND-STYLE)          */}
            {/* ===================================================================== */}
            <Dialog open={isInvitePlayersModalOpen} onOpenChange={setIsInvitePlayersModalOpen}>
                <DialogContent className="sm:max-w-[460px]">
                    <DialogHeader>
                        <DialogTitle className="flex items-center gap-2">
                            <UserPlus className="h-5 w-5 text-brand" /> Invite Players to ClubFlow
                        </DialogTitle>
                        <DialogDescription className="text-xs">
                            Share one group link in your squad WhatsApp chat — players pick their name, create their login, and can pay subs/fines and RSVP from their own account.
                        </DialogDescription>
                    </DialogHeader>

                    <div className="space-y-4 py-1">
                        <div className="rounded-xl bg-surface-2/70 border border-border p-3.5 space-y-2.5">
                            <div className="text-xs font-bold text-foreground">
                                Squad Group Signup Link ({registeredAccountCount}/{eligiblePlayers.length} signed up)
                            </div>
                            <div className="text-[11px] text-muted-foreground break-all">
                                {loadingSignupUrl
                                    ? "Generating secure squad link..."
                                    : clubSignupUrl || "Tap Copy Link below to generate"}
                            </div>
                            <div className="grid grid-cols-2 gap-2">
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={async () => {
                                        const url = await ensureClubSignupLink();
                                        if (url) {
                                            navigator.clipboard.writeText(url);
                                            setCopiedSignupUrl(true);
                                            setTimeout(() => setCopiedSignupUrl(false), 2200);
                                        }
                                    }}
                                    className="h-9 text-xs font-bold gap-1.5"
                                >
                                    {copiedSignupUrl ? (
                                        <>
                                            <Check className="h-3.5 w-3.5 text-emerald-500" />
                                            Copied!
                                        </>
                                    ) : (
                                        <>
                                            <Copy className="h-3.5 w-3.5" />
                                            Copy Group Link
                                        </>
                                    )}
                                </Button>
                                <Button
                                    type="button"
                                    size="sm"
                                    onClick={async () => {
                                        const url = await ensureClubSignupLink();
                                        if (!url) return;
                                        const msg = `⚽ *${settings.name || "Club"} — Join Our ClubFlow Squad*\n\nTap below, select your name, and set up your player account for match/training availability and subs & fines:\n🔗 ${url}`;
                                        window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, "_blank");
                                    }}
                                    className="h-9 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold gap-1.5"
                                >
                                    <Share2 className="h-3.5 w-3.5" />
                                    Share to WhatsApp
                                </Button>
                            </div>
                        </div>

                        <div className="flex items-center justify-between rounded-xl border border-border bg-surface-1 p-3 text-xs">
                            <div className="pr-2">
                                <div className="font-bold text-foreground">Email pending players</div>
                                <div className="text-[11px] text-muted-foreground">
                                    Sends personal invites to squad players who already have an email saved.
                                </div>
                            </div>
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={sendingBulkInvites}
                                onClick={handleSendAllEmailInvites}
                                className="h-8 text-xs font-bold shrink-0"
                            >
                                {sendingBulkInvites ? "Sending..." : "Email All"}
                            </Button>
                        </div>
                    </div>
                </DialogContent>
            </Dialog>

            {/* ===================================================================== */}
            {/* MODAL 4: SAVED PRESETS & MATCHDAY CARD FINES                          */}
            {/* ===================================================================== */}
            <Dialog open={isPresetsModalOpen} onOpenChange={setIsPresetsModalOpen}>
                <DialogContent className="sm:max-w-[520px] max-h-[88vh] overflow-y-auto">
                    <DialogHeader>
                        <DialogTitle>Presets &amp; Matchday Card Fines</DialogTitle>
                        <DialogDescription className="text-xs">
                            Edit reusable sub/fine amounts or auto-generate Yellow &amp; Red card fines from match results.
                        </DialogDescription>
                    </DialogHeader>

                    <div className="space-y-3 py-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <Button
                                variant="outline"
                                size="sm"
                                onClick={handleSyncMatchdayCardFines}
                                disabled={syncingCardFines}
                                className="h-8 text-xs font-bold gap-1.5"
                            >
                                <Sparkles className={`h-3.5 w-3.5 ${syncingCardFines ? "animate-spin" : ""}`} />
                                {syncingCardFines ? "Scanning..." : "Auto-Create Card Fines from Matches"}
                            </Button>
                            <Button
                                size="sm"
                                onClick={handleOpenNewRule}
                                className="h-8 bg-brand hover:bg-brand/90 text-white text-xs font-bold gap-1"
                            >
                                <Plus className="h-3.5 w-3.5" /> Add Preset
                            </Button>
                        </div>

                        <div className="divide-y divide-border rounded-xl border border-border bg-surface-1 overflow-hidden">
                            {fineRules.map(rule => (
                                <div
                                    key={rule.id}
                                    className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs"
                                >
                                    <div className="flex items-center gap-2 min-w-0">
                                        <span className="text-base">{rule.emoji}</span>
                                        <span className="font-bold text-foreground truncate">{rule.title}</span>
                                        <span className="text-emerald-600 dark:text-emerald-400 font-black shrink-0">
                                            £{rule.amount.toFixed(2)}
                                        </span>
                                    </div>
                                    <div className="flex items-center gap-1 shrink-0">
                                        <Button
                                            size="sm"
                                            variant="ghost"
                                            className="h-7 px-2 text-xs font-semibold"
                                            onClick={() => {
                                                setDescription(`${rule.emoji} ${rule.title}`);
                                                setBasePrice(String(rule.amount));
                                                setIsPresetsModalOpen(false);
                                                setIsRequestModalOpen(true);
                                            }}
                                        >
                                            Use
                                        </Button>
                                        <Button
                                            size="sm"
                                            variant="ghost"
                                            className="h-7 w-7 p-0 text-muted-foreground hover:text-foreground"
                                            onClick={() => handleOpenEditRule(rule)}
                                        >
                                            <Pencil className="h-3.5 w-3.5" />
                                        </Button>
                                        <Button
                                            size="sm"
                                            variant="ghost"
                                            className="h-7 w-7 p-0 text-muted-foreground hover:text-rose-500"
                                            onClick={() => saveFineRules(fineRules.filter(r => r.id !== rule.id))}
                                        >
                                            <Trash2 className="h-3.5 w-3.5" />
                                        </Button>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                </DialogContent>
            </Dialog>

            {/* ===================================================================== */}
            {/* MODAL 5: STRIPE EXPRESS & CLUB BANK SETUP                             */}
            {/* ===================================================================== */}
            <Dialog open={isEditingAccountModal} onOpenChange={setIsEditingAccountModal}>
                <DialogContent className="sm:max-w-[520px] max-h-[90vh] overflow-y-auto">
                    <DialogHeader>
                        <DialogTitle className="flex items-center gap-2">
                            <Building2 className="h-5 w-5 text-brand" /> Stripe &amp; Club Bank Setup
                        </DialogTitle>
                        <DialogDescription className="text-xs">
                            Connect Stripe so player Apple Pay, Google Pay, and Card payments pay directly into your club bank account.
                        </DialogDescription>
                    </DialogHeader>

                    <div className="space-y-4 py-2">
                        <div className="p-3.5 rounded-xl bg-surface-1 border border-border space-y-2.5">
                            <div className="flex items-center justify-between">
                                <span className="text-xs font-bold text-foreground">
                                    Direct Bank Payouts via Stripe
                                </span>
                                {onboardingComplete ? (
                                    <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30 text-[10px]">
                                        ✓ Connected
                                    </Badge>
                                ) : (
                                    <Badge className="bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-500/30 text-[10px]">
                                        ~2 Min Setup
                                    </Badge>
                                )}
                            </div>

                            <div className="grid grid-cols-3 gap-2">
                                {(["individual", "non_profit", "company"] as const).map(type => (
                                    <button
                                        key={type}
                                        type="button"
                                        onClick={() =>
                                            setPayoutAccount({ ...payoutAccount, accountHolderType: type })
                                        }
                                        className={`p-2 rounded-lg border text-left text-xs cursor-pointer ${
                                            payoutAccount.accountHolderType === type
                                                ? "bg-brand/15 border-brand text-foreground font-bold"
                                                : "bg-background border-border text-muted-foreground"
                                        }`}
                                    >
                                        {type === "individual"
                                            ? "Grassroots / Treasurer"
                                            : type === "non_profit"
                                              ? "Non-Profit / CASC"
                                              : "Registered Ltd"}
                                    </button>
                                ))}
                            </div>

                            <div className="flex flex-col sm:flex-row gap-2">
                                <Button
                                    type="button"
                                    size="sm"
                                    onClick={() =>
                                        handleConnectStripe({
                                            action: onboardingComplete ? "dashboard" : "onboarding",
                                        })
                                    }
                                    disabled={onboardingLoading}
                                    className="flex-1 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold"
                                >
                                    <CreditCard className="h-3.5 w-3.5 mr-1.5" />
                                    {onboardingLoading
                                        ? "Opening Stripe..."
                                        : onboardingComplete
                                          ? "Open Stripe Payouts Dashboard"
                                          : "Connect Bank Account in Stripe"}
                                </Button>
                                {connectAccount && !onboardingComplete && (
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        onClick={() =>
                                            handleConnectStripe({ resetAccount: true, action: "onboarding" })
                                        }
                                        disabled={onboardingLoading}
                                        className="text-xs font-semibold"
                                    >
                                        Reset Setup
                                    </Button>
                                )}
                            </div>
                        </div>

                        <div className="space-y-1.5">
                            <Label className="text-xs font-semibold">Primary Account Label</Label>
                            <Input
                                placeholder="e.g. Camden United Main Subs"
                                value={payoutAccount.accountName}
                                onChange={e =>
                                    setPayoutAccount({ ...payoutAccount, accountName: e.target.value })
                                }
                                className="h-9 text-xs"
                            />
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                            <div className="space-y-1.5">
                                <Label className="text-xs font-semibold">Sort Code (Optional)</Label>
                                <Input
                                    placeholder="60-83-71"
                                    maxLength={8}
                                    value={payoutAccount.sortCode}
                                    onChange={e =>
                                        setPayoutAccount({ ...payoutAccount, sortCode: e.target.value })
                                    }
                                    className="h-9 text-xs font-mono"
                                />
                            </div>
                            <div className="space-y-1.5">
                                <Label className="text-xs font-semibold">Account Number (Optional)</Label>
                                <Input
                                    placeholder="12345678"
                                    maxLength={12}
                                    value={payoutAccount.accountNumber}
                                    onChange={e =>
                                        setPayoutAccount({
                                            ...payoutAccount,
                                            accountNumber: e.target.value.replace(/\D/g, ""),
                                        })
                                    }
                                    className="h-9 text-xs font-mono"
                                />
                            </div>
                        </div>

                        {(payoutAccount.sortCode || payoutAccount.accountNumber) && (
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => {
                                    navigator.clipboard.writeText(
                                        `Sort Code: ${payoutAccount.sortCode} | Account Number: ${payoutAccount.accountNumber}`
                                    );
                                    setCopiedBankDetails(true);
                                    setTimeout(() => setCopiedBankDetails(false), 2000);
                                }}
                                className="w-full h-8 text-xs font-semibold"
                            >
                                {copiedBankDetails ? "✓ Copied Bank Details" : "Copy Sort Code & Account Number"}
                            </Button>
                        )}

                        {/* Separate Named Pots */}
                        <div className="space-y-2 p-3 rounded-xl bg-surface-1 border border-border">
                            <Label className="text-xs font-semibold">Optional Payment Pots (e.g. Subs vs Fines)</Label>
                            <div className="flex gap-2">
                                <Input
                                    placeholder="e.g. Social & Fines Pot"
                                    value={newExtraAccountName}
                                    onChange={e => setNewExtraAccountName(e.target.value)}
                                    className="h-8 text-xs"
                                />
                                <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    onClick={handleAddNamedAccount}
                                    className="h-8 text-xs font-bold shrink-0"
                                >
                                    + Add
                                </Button>
                            </div>
                            {(payoutAccount.namedAccounts || []).length > 0 && (
                                <div className="flex flex-wrap gap-1.5 pt-1">
                                    {(payoutAccount.namedAccounts || []).map(acct => (
                                        <span
                                            key={acct.id}
                                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-background border border-border text-xs font-medium"
                                        >
                                            {acct.label}
                                            <button
                                                type="button"
                                                onClick={() => handleRemoveNamedAccount(acct.id)}
                                                className="text-muted-foreground hover:text-rose-500"
                                            >
                                                ✕
                                            </button>
                                        </span>
                                    ))}
                                </div>
                            )}
                        </div>

                        {/* Invite Treasurer */}
                        <div className="p-3 rounded-xl bg-surface-1 border border-border space-y-2">
                            <span className="text-xs font-bold text-foreground flex items-center gap-1.5">
                                <UserPlus className="h-3.5 w-3.5 text-brand" />
                                Or invite your Club Treasurer to connect the bank account
                            </span>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                <Input
                                    placeholder="Treasurer Name"
                                    value={payoutAccount.treasurerFirstName}
                                    onChange={e =>
                                        setPayoutAccount({
                                            ...payoutAccount,
                                            treasurerFirstName: e.target.value,
                                        })
                                    }
                                    className="h-8 text-xs"
                                />
                                <Input
                                    type="email"
                                    placeholder="Treasurer Email"
                                    value={payoutAccount.treasurerEmail}
                                    onChange={e =>
                                        setPayoutAccount({
                                            ...payoutAccount,
                                            treasurerEmail: e.target.value,
                                        })
                                    }
                                    className="h-8 text-xs"
                                />
                            </div>
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={invitingTreasurer || !payoutAccount.treasurerEmail.trim()}
                                onClick={handleInviteTreasurer}
                                className="w-full h-8 text-xs font-semibold"
                            >
                                {invitingTreasurer ? "Sending..." : "Send Treasurer Invite"}
                            </Button>
                            {treasurerInviteLink && (
                                <div className="flex items-center justify-between gap-2 p-2 rounded-lg bg-emerald-500/10 border border-emerald-500/25">
                                    <span className="text-[11px] text-emerald-700 dark:text-emerald-300 truncate">
                                        {treasurerInviteLink}
                                    </span>
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        onClick={() => {
                                            navigator.clipboard.writeText(treasurerInviteLink);
                                            setCopiedTreasurerLink(true);
                                            setTimeout(() => setCopiedTreasurerLink(false), 2000);
                                        }}
                                        className="h-7 px-2 text-[11px] font-semibold shrink-0"
                                    >
                                        {copiedTreasurerLink ? "Copied" : "Copy"}
                                    </Button>
                                </div>
                            )}
                        </div>
                    </div>

                    <DialogFooter>
                        <Button variant="outline" size="sm" onClick={() => setIsEditingAccountModal(false)}>
                            Cancel
                        </Button>
                        <Button
                            size="sm"
                            onClick={() => savePayoutAccountConfig(payoutAccount)}
                            className="bg-brand hover:bg-brand/90 text-white font-semibold"
                        >
                            Save
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* Embedded Stripe Connect Onboarding Modal */}
            <Dialog open={isEmbeddedStripeOpen} onOpenChange={setIsEmbeddedStripeOpen}>
                <DialogContent className="sm:max-w-[640px] max-h-[92vh] overflow-y-auto">
                    <DialogHeader>
                        <DialogTitle className="flex items-center gap-2">
                            <CreditCard className="h-5 w-5 text-indigo-500" /> Connect Club Bank Account
                        </DialogTitle>
                        <DialogDescription className="text-xs">
                            Complete secure verification below so player payments go straight into your club bank account.
                        </DialogDescription>
                    </DialogHeader>
                    {embeddedStripeLoading && (
                        <div className="flex flex-col items-center justify-center py-12 gap-2 text-muted-foreground">
                            <Loader2 className="h-6 w-6 animate-spin text-indigo-500" />
                            <span className="text-xs font-medium">Loading Stripe Connect...</span>
                        </div>
                    )}
                    <div ref={embeddedContainerRef} className="min-h-[420px] w-full py-1" />
                </DialogContent>
            </Dialog>

            {/* Add / Edit Preset Modal */}
            <Dialog open={isAddRuleOpen} onOpenChange={setIsAddRuleOpen}>
                <DialogContent className="sm:max-w-[400px]">
                    <DialogHeader>
                        <DialogTitle>{editingRule ? "Edit Preset" : "Add Payment Preset"}</DialogTitle>
                        <DialogDescription className="text-xs">
                            Save a reusable sub or fine shortcut.
                        </DialogDescription>
                    </DialogHeader>
                    <div className="space-y-3 py-1">
                        <div className="grid grid-cols-4 gap-2.5">
                            <div className="col-span-1 space-y-1">
                                <Label className="text-xs font-semibold">Icon</Label>
                                <Input
                                    value={ruleForm.emoji}
                                    onChange={e => setRuleForm({ ...ruleForm, emoji: e.target.value })}
                                    className="h-9 text-center text-base"
                                    maxLength={4}
                                />
                            </div>
                            <div className="col-span-3 space-y-1">
                                <Label className="text-xs font-semibold">Title</Label>
                                <Input
                                    placeholder="e.g. Saturday Match Sub"
                                    value={ruleForm.title}
                                    onChange={e => setRuleForm({ ...ruleForm, title: e.target.value })}
                                    className="h-9 text-xs"
                                />
                            </div>
                        </div>
                        <div className="space-y-1">
                            <Label className="text-xs font-semibold">Amount (£)</Label>
                            <Input
                                type="number"
                                step="0.50"
                                min="0.50"
                                value={ruleForm.amount}
                                onChange={e => setRuleForm({ ...ruleForm, amount: e.target.value })}
                                className="h-9 text-xs font-bold"
                            />
                        </div>
                    </div>
                    <DialogFooter>
                        <Button variant="outline" size="sm" onClick={() => setIsAddRuleOpen(false)}>
                            Cancel
                        </Button>
                        <Button
                            size="sm"
                            onClick={handleSaveRule}
                            className="bg-brand hover:bg-brand/90 text-white font-semibold"
                        >
                            Save Preset
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    );
}
