"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { PageGuard } from "@/components/layout/page-guard";
import { useAuth } from "@/context/auth-context";
import { useClub } from "@/context/club-context";
import { supabase } from "@/lib/supabase";
import { isFormerPlayer } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import {
    CheckCircle2,
    Download,
    MoreHorizontal,
    Pencil,
    Plus,
    Search,
    Trash2,
    Wallet,
    Banknote,
    Users,
} from "lucide-react";

type BudgetMode = "season" | "weekly";
type RateFrequency = "Per Match" | "Weekly" | "Monthly";
type PersonKind = "player" | "staff";

interface BudgetPersonEntry {
    id: string;
    kind: PersonKind;
    sourceId?: string;
    name: string;
    roleOrPosition: string;
    squad?: string;
    rateAmount: number;
    rateFrequency: RateFrequency;
    bonusNote?: string;
}

interface BudgetPayoutRecord {
    id: string;
    entryId: string;
    personName: string;
    kind: PersonKind;
    amount: number;
    date: string;
    note: string;
}

interface ClubPlayingBudgetState {
    budgetMode: BudgetMode;
    seasonBudget: number;
    weeklyBudget: number;
    roster: BudgetPersonEntry[];
    payouts: BudgetPayoutRecord[];
    updatedAt?: string;
}

interface SquadPlayerOption {
    id: string;
    name: string;
    position: string;
    squad: string;
    isContracted?: boolean;
    contractAmount?: number;
    contractFrequency?: string;
}

interface StaffOption {
    id: string;
    name: string;
    role: string;
    isContracted?: boolean;
    contractAmount?: number;
    contractFrequency?: string;
}

const DEFAULT_BUDGET_STATE: ClubPlayingBudgetState = {
    budgetMode: "season",
    seasonBudget: 0,
    weeklyBudget: 0,
    roster: [],
    payouts: [],
};

function normalizeFrequency(raw?: string | null): RateFrequency {
    const lower = String(raw || "").toLowerCase();
    if (lower.includes("month")) return "Monthly";
    if (lower.includes("match") || lower.includes("game") || lower.includes("app")) return "Per Match";
    return "Weekly";
}

function toWeeklyEquivalent(amount: number, freq: RateFrequency): number {
    if (!amount || amount <= 0) return 0;
    if (freq === "Monthly") return (amount * 12) / 52;
    // Per Match & Weekly both represent 1 matchweek run-rate in non-league/semi-pro football
    return amount;
}

function formatGBP(amount: number): string {
    const abs = Math.abs(amount || 0);
    const formatted = abs.toLocaleString("en-GB", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    });
    return amount < 0 ? `-£${formatted}` : `£${formatted}`;
}

function todayIso(): string {
    return new Date().toISOString().split("T")[0];
}

export default function BudgetsPage() {
    return (
        <PageGuard>
            <BudgetsContent />
        </PageGuard>
    );
}

function BudgetsContent() {
    const { clubId } = useAuth();
    const { settings, activeSquad, updateSettings } = useClub();

    const [loading, setLoading] = useState(true);
    const [budgetDocId, setBudgetDocId] = useState<string | null>(null);
    const [budgetState, setBudgetState] = useState<ClubPlayingBudgetState>(DEFAULT_BUDGET_STATE);
    const [squadPlayers, setSquadPlayers] = useState<SquadPlayerOption[]>([]);
    const [clubStaff, setClubStaff] = useState<StaffOption[]>([]);
    const [feedbackBanner, setFeedbackBanner] = useState<string | null>(null);

    // View & Filter State
    const [activeView, setActiveView] = useState<"roster" | "history">("roster");
    const [kindFilter, setKindFilter] = useState<"ALL" | "player" | "staff">("ALL");
    const [historyPersonFilter, setHistoryPersonFilter] = useState<string>("ALL");
    const [searchQuery, setSearchQuery] = useState("");
    const [moreMenuOpen, setMoreMenuOpen] = useState(false);
    const moreMenuRef = useRef<HTMLDivElement | null>(null);

    // Set Budget Modal
    const [isBudgetModalOpen, setIsBudgetModalOpen] = useState(false);
    const [draftMode, setDraftMode] = useState<BudgetMode>("season");
    const [draftSeasonBudget, setDraftSeasonBudget] = useState("");
    const [draftWeeklyBudget, setDraftWeeklyBudget] = useState("");

    // Add / Edit Person Pay Modal
    const [isPersonModalOpen, setIsPersonModalOpen] = useState(false);
    const [editingEntryId, setEditingEntryId] = useState<string | null>(null);
    const [personKind, setPersonKind] = useState<PersonKind>("player");
    const [selectedSourceId, setSelectedSourceId] = useState<string>("");
    const [customPersonName, setCustomPersonName] = useState("");
    const [customPersonRole, setCustomPersonRole] = useState("Coach");
    const [rateAmountInput, setRateAmountInput] = useState("");
    const [rateFrequencyInput, setRateFrequencyInput] = useState<RateFrequency>("Per Match");
    const [bonusNoteInput, setBonusNoteInput] = useState("");

    // Log Pay Modal (Single or Batch Matchweek)
    const [isPayModalOpen, setIsPayModalOpen] = useState(false);
    const [payTargetMode, setPayTargetMode] = useState<"single" | "batch">("single");
    const [payEntryId, setPayEntryId] = useState<string>("");
    const [payAmountInput, setPayAmountInput] = useState("");
    const [payDateInput, setPayDateInput] = useState(todayIso);
    const [payNoteInput, setPayNoteInput] = useState("");
    const [batchSelectedIds, setBatchSelectedIds] = useState<string[]>([]);

    useEffect(() => {
        const handleClickOutside = (e: MouseEvent) => {
            if (moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) {
                setMoreMenuOpen(false);
            }
        };
        document.addEventListener("mousedown", handleClickOutside);
        return () => document.removeEventListener("mousedown", handleClickOutside);
    }, []);

    useEffect(() => {
        if (!clubId) {
            setLoading(false);
            return;
        }
        loadClubBudgetData(clubId);
    }, [clubId]);

    async function loadClubBudgetData(activeClubId: string) {
        setLoading(true);
        let cachedState: ClubPlayingBudgetState | null = null;

        if (typeof window !== "undefined") {
            try {
                const raw = localStorage.getItem(`clubflow_playing_budget_${activeClubId}`);
                if (raw) {
                    cachedState = JSON.parse(raw);
                    if (cachedState) {
                        setBudgetState({ ...DEFAULT_BUDGET_STATE, ...cachedState });
                    }
                }
            } catch {}
        }

        try {
            const [playersRes, staffRes, clubRes, docRes] = await Promise.all([
                supabase
                    .from("players")
                    .select(
                        "id, first_name, last_name, position, squad, status, notes, is_contracted, contract_amount, contract_frequency"
                    )
                    .eq("club_id", activeClubId)
                    .order("first_name", { ascending: true }),
                supabase
                    .from("staff")
                    .select("id, name, role, is_contracted, contract_amount, contract_frequency")
                    .eq("club_id", activeClubId)
                    .order("name", { ascending: true }),
                supabase
                    .from("clubs")
                    .select("weekly_budget_allowance")
                    .eq("id", activeClubId)
                    .maybeSingle(),
                supabase
                    .from("documents")
                    .select("id, url, created_at")
                    .eq("club_id", activeClubId)
                    .eq("category", "CLUB_PLAYING_BUDGET")
                    .order("created_at", { ascending: false })
                    .limit(1),
            ]);

            const loadedPlayers: SquadPlayerOption[] = (playersRes.data || [])
                .filter((p: any) => !isFormerPlayer(p))
                .map((p: any) => ({
                    id: p.id,
                    name: `${p.first_name || ""} ${p.last_name || ""}`.trim() || "Player",
                    position: p.position || "Squad",
                    squad: p.squad || "First Team",
                    isContracted: Boolean(p.is_contracted),
                    contractAmount: Number(p.contract_amount) || 0,
                    contractFrequency: p.contract_frequency || "Weekly",
                }));
            setSquadPlayers(loadedPlayers);

            const loadedStaff: StaffOption[] = (staffRes.data || []).map((s: any) => ({
                id: s.id,
                name: s.name || "Staff Member",
                role: s.role || "Coach",
                isContracted: Boolean(s.is_contracted),
                contractAmount: Number(s.contract_amount) || 0,
                contractFrequency: s.contract_frequency || "Weekly",
            }));
            setClubStaff(loadedStaff);

            const dbWeeklyAllowance = Number(clubRes.data?.weekly_budget_allowance) || 0;
            const docRow = docRes.data && docRes.data.length > 0 ? docRes.data[0] : null;
            if (docRow?.id) {
                setBudgetDocId(docRow.id);
            }

            let resolvedState: ClubPlayingBudgetState = { ...DEFAULT_BUDGET_STATE };
            if (docRow?.url) {
                try {
                    const parsed = JSON.parse(docRow.url);
                    if (parsed && typeof parsed === "object") {
                        resolvedState = {
                            budgetMode: parsed.budgetMode === "weekly" ? "weekly" : "season",
                            seasonBudget: Number(parsed.seasonBudget) || 0,
                            weeklyBudget: Number(parsed.weeklyBudget) || dbWeeklyAllowance || 0,
                            roster: Array.isArray(parsed.roster) ? parsed.roster : [],
                            payouts: Array.isArray(parsed.payouts) ? parsed.payouts : [],
                            updatedAt: parsed.updatedAt,
                        };
                    }
                } catch {}
            } else if (cachedState) {
                resolvedState = {
                    ...DEFAULT_BUDGET_STATE,
                    ...cachedState,
                    weeklyBudget: cachedState.weeklyBudget || dbWeeklyAllowance || 0,
                };
            } else {
                // Seed from any existing legacy contracted players/staff on first visit
                const seededRoster: BudgetPersonEntry[] = [];
                loadedPlayers.forEach((p) => {
                    if (p.isContracted && (p.contractAmount || 0) > 0) {
                        seededRoster.push({
                            id: `player:${p.id}`,
                            kind: "player",
                            sourceId: p.id,
                            name: p.name,
                            roleOrPosition: p.position,
                            squad: p.squad,
                            rateAmount: p.contractAmount || 0,
                            rateFrequency: normalizeFrequency(p.contractFrequency),
                        });
                    }
                });
                loadedStaff.forEach((s) => {
                    if (s.isContracted && (s.contractAmount || 0) > 0) {
                        seededRoster.push({
                            id: `staff:${s.id}`,
                            kind: "staff",
                            sourceId: s.id,
                            name: s.name,
                            roleOrPosition: s.role,
                            rateAmount: s.contractAmount || 0,
                            rateFrequency: normalizeFrequency(s.contractFrequency),
                        });
                    }
                });
                resolvedState = {
                    budgetMode: dbWeeklyAllowance > 0 ? "weekly" : "season",
                    seasonBudget: 0,
                    weeklyBudget: dbWeeklyAllowance,
                    roster: seededRoster,
                    payouts: [],
                };
            }

            // Keep player/staff names in sync with current squad records
            const playerById = new Map(loadedPlayers.map((p) => [p.id, p]));
            const staffById = new Map(loadedStaff.map((s) => [s.id, s]));
            resolvedState.roster = resolvedState.roster.map((entry) => {
                if (entry.kind === "player" && entry.sourceId && playerById.has(entry.sourceId)) {
                    const p = playerById.get(entry.sourceId)!;
                    return {
                        ...entry,
                        name: p.name,
                        roleOrPosition: p.position || entry.roleOrPosition,
                        squad: p.squad || entry.squad,
                    };
                }
                if (entry.kind === "staff" && entry.sourceId && staffById.has(entry.sourceId)) {
                    const s = staffById.get(entry.sourceId)!;
                    return {
                        ...entry,
                        name: s.name,
                        roleOrPosition: s.role || entry.roleOrPosition,
                    };
                }
                return entry;
            });

            setBudgetState(resolvedState);
            if (typeof window !== "undefined") {
                try {
                    localStorage.setItem(
                        `clubflow_playing_budget_${activeClubId}`,
                        JSON.stringify(resolvedState)
                    );
                } catch {}
            }
        } catch (err) {
            console.error("Error loading playing budget:", err);
        } finally {
            setLoading(false);
        }
    }

    async function persistBudgetState(next: ClubPlayingBudgetState, bannerText?: string) {
        if (!clubId) return;
        const payload: ClubPlayingBudgetState = {
            ...next,
            updatedAt: new Date().toISOString(),
        };
        setBudgetState(payload);

        if (typeof window !== "undefined") {
            try {
                localStorage.setItem(`clubflow_playing_budget_${clubId}`, JSON.stringify(payload));
            } catch {}
        }

        if (bannerText) {
            setFeedbackBanner(bannerText);
        }

        try {
            const serialized = JSON.stringify(payload);
            if (budgetDocId) {
                const { error } = await supabase
                    .from("documents")
                    .update({ url: serialized })
                    .eq("id", budgetDocId)
                    .eq("club_id", clubId);
                if (error) throw error;
            } else {
                const { data: existing } = await supabase
                    .from("documents")
                    .select("id")
                    .eq("club_id", clubId)
                    .eq("category", "CLUB_PLAYING_BUDGET")
                    .limit(1);

                if (existing && existing.length > 0) {
                    const existingId = existing[0].id;
                    setBudgetDocId(existingId);
                    await supabase
                        .from("documents")
                        .update({ url: serialized })
                        .eq("id", existingId)
                        .eq("club_id", clubId);
                } else {
                    const { data: inserted } = await supabase
                        .from("documents")
                        .insert({
                            club_id: clubId,
                            name: "Club Playing Budget",
                            type: "JSON",
                            category: "CLUB_PLAYING_BUDGET",
                            url: serialized,
                        })
                        .select("id")
                        .maybeSingle();
                    if (inserted?.id) {
                        setBudgetDocId(inserted.id);
                    }
                }
            }

            // Mirror weekly allowance onto clubs table if column exists (non-blocking)
            if (typeof payload.weeklyBudget === "number") {
                await supabase
                    .from("clubs")
                    .update({ weekly_budget_allowance: payload.weeklyBudget })
                    .eq("id", clubId);
            }
        } catch (err) {
            console.warn("Saved budget locally; remote sync warning:", err);
        }
    }

    // Paid totals per entry + overall metrics
    const paidByEntryMap = useMemo(() => {
        const map = new Map<string, { total: number; count: number; lastDate: string | null }>();
        for (const p of budgetState.payouts) {
            const cur = map.get(p.entryId) || { total: 0, count: 0, lastDate: null };
            cur.total += Number(p.amount) || 0;
            cur.count += 1;
            if (!cur.lastDate || p.date > cur.lastDate) {
                cur.lastDate = p.date;
            }
            map.set(p.entryId, cur);
        }
        return map;
    }, [budgetState.payouts]);

    const metrics = useMemo(() => {
        const totalPaidToDate = budgetState.payouts.reduce(
            (sum, p) => sum + (Number(p.amount) || 0),
            0
        );
        const weeklyCommitted = budgetState.roster.reduce(
            (sum, r) => sum + toWeeklyEquivalent(r.rateAmount, r.rateFrequency),
            0
        );
        const playerCount = budgetState.roster.filter((r) => r.kind === "player").length;
        const staffCount = budgetState.roster.filter((r) => r.kind === "staff").length;

        const isSeasonMode = budgetState.budgetMode === "season";
        const activeCap = isSeasonMode ? budgetState.seasonBudget : budgetState.weeklyBudget;
        const activeUsed = isSeasonMode ? totalPaidToDate : weeklyCommitted;
        const activeRemaining = activeCap - activeUsed;
        const isOverBudget = activeCap > 0 && activeRemaining < 0;
        const usedPct = activeCap > 0 ? Math.min(100, Math.round((activeUsed / activeCap) * 100)) : 0;

        return {
            totalPaidToDate,
            weeklyCommitted,
            playerCount,
            staffCount,
            isSeasonMode,
            activeCap,
            activeUsed,
            activeRemaining,
            isOverBudget,
            usedPct,
        };
    }, [budgetState]);

    const filteredRoster = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        return budgetState.roster
            .filter((entry) => {
                if (kindFilter !== "ALL" && entry.kind !== kindFilter) return false;
                if (!q) return true;
                return (
                    entry.name.toLowerCase().includes(q) ||
                    entry.roleOrPosition.toLowerCase().includes(q) ||
                    (entry.bonusNote || "").toLowerCase().includes(q)
                );
            })
            .sort((a, b) => {
                if (a.kind !== b.kind) return a.kind === "player" ? -1 : 1;
                return b.rateAmount - a.rateAmount || a.name.localeCompare(b.name);
            });
    }, [budgetState.roster, kindFilter, searchQuery]);

    const filteredPayouts = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        return [...budgetState.payouts]
            .filter((p) => {
                if (historyPersonFilter !== "ALL" && p.entryId !== historyPersonFilter) return false;
                if (kindFilter !== "ALL" && p.kind !== kindFilter) return false;
                if (!q) return true;
                return (
                    p.personName.toLowerCase().includes(q) ||
                    (p.note || "").toLowerCase().includes(q) ||
                    p.date.includes(q)
                );
            })
            .sort((a, b) => b.date.localeCompare(a.date));
    }, [budgetState.payouts, historyPersonFilter, kindFilter, searchQuery]);

    const availableUnaddedPlayers = useMemo(() => {
        const existingSourceIds = new Set(
            budgetState.roster
                .filter((r) => r.kind === "player" && r.sourceId)
                .map((r) => r.sourceId!)
        );
        return squadPlayers.filter((p) => !existingSourceIds.has(p.id));
    }, [squadPlayers, budgetState.roster]);

    const availableUnaddedStaff = useMemo(() => {
        const existingSourceIds = new Set(
            budgetState.roster
                .filter((r) => r.kind === "staff" && r.sourceId)
                .map((r) => r.sourceId!)
        );
        return clubStaff.filter((s) => !existingSourceIds.has(s.id));
    }, [clubStaff, budgetState.roster]);

    // Handlers
    const openBudgetModal = () => {
        setDraftMode(budgetState.budgetMode);
        setDraftSeasonBudget(budgetState.seasonBudget > 0 ? String(budgetState.seasonBudget) : "");
        setDraftWeeklyBudget(budgetState.weeklyBudget > 0 ? String(budgetState.weeklyBudget) : "");
        setIsBudgetModalOpen(true);
    };

    const handleSaveBudgetCap = async () => {
        const nextSeason = Math.max(0, parseFloat(draftSeasonBudget) || 0);
        const nextWeekly = Math.max(0, parseFloat(draftWeeklyBudget) || 0);
        await persistBudgetState(
            {
                ...budgetState,
                budgetMode: draftMode,
                seasonBudget: nextSeason,
                weeklyBudget: nextWeekly,
            },
            "Budget updated."
        );
        setIsBudgetModalOpen(false);
    };

    const openAddPersonModal = (defaultKind: PersonKind = "player") => {
        setEditingEntryId(null);
        setPersonKind(defaultKind);
        setSelectedSourceId("");
        setCustomPersonName("");
        setCustomPersonRole(defaultKind === "staff" ? "Coach" : "Midfielder");
        setRateAmountInput("");
        setRateFrequencyInput("Per Match");
        setBonusNoteInput("");
        setIsPersonModalOpen(true);
    };

    const openEditPersonModal = (entry: BudgetPersonEntry) => {
        setEditingEntryId(entry.id);
        setPersonKind(entry.kind);
        setSelectedSourceId(entry.sourceId || "");
        setCustomPersonName(entry.name);
        setCustomPersonRole(entry.roleOrPosition);
        setRateAmountInput(String(entry.rateAmount || ""));
        setRateFrequencyInput(entry.rateFrequency);
        setBonusNoteInput(entry.bonusNote || "");
        setIsPersonModalOpen(true);
    };

    const handleSavePersonEntry = async () => {
        const amount = Math.max(0, parseFloat(rateAmountInput) || 0);

        if (editingEntryId) {
            const nextRoster = budgetState.roster.map((r) =>
                r.id === editingEntryId
                    ? {
                          ...r,
                          name: customPersonName.trim() || r.name,
                          roleOrPosition: customPersonRole.trim() || r.roleOrPosition,
                          rateAmount: amount,
                          rateFrequency: rateFrequencyInput,
                          bonusNote: bonusNoteInput.trim() || undefined,
                      }
                    : r
            );
            const updatedEntry = nextRoster.find((r) => r.id === editingEntryId);
            if (updatedEntry?.kind === "player" && updatedEntry.sourceId && clubId) {
                supabase
                    .from("players")
                    .update({
                        is_contracted: true,
                        contract_amount: amount,
                        contract_frequency:
                            rateFrequencyInput === "Monthly" ? "Monthly" : "Weekly",
                    })
                    .eq("id", updatedEntry.sourceId)
                    .eq("club_id", clubId)
                    .then(() => {});
            }
            await persistBudgetState(
                { ...budgetState, roster: nextRoster },
                `Updated ${updatedEntry?.name || "pay rate"}.`
            );
            setIsPersonModalOpen(false);
            return;
        }

        let newEntry: BudgetPersonEntry | null = null;
        if (personKind === "player") {
            if (selectedSourceId && selectedSourceId !== "__custom__") {
                const p = squadPlayers.find((sp) => sp.id === selectedSourceId);
                if (!p) return;
                newEntry = {
                    id: `player:${p.id}`,
                    kind: "player",
                    sourceId: p.id,
                    name: p.name,
                    roleOrPosition: p.position || "Player",
                    squad: p.squad || activeSquad || "First Team",
                    rateAmount: amount,
                    rateFrequency: rateFrequencyInput,
                    bonusNote: bonusNoteInput.trim() || undefined,
                };
                if (clubId) {
                    supabase
                        .from("players")
                        .update({
                            is_contracted: true,
                            contract_amount: amount,
                            contract_frequency:
                                rateFrequencyInput === "Monthly" ? "Monthly" : "Weekly",
                        })
                        .eq("id", p.id)
                        .eq("club_id", clubId)
                        .then(() => {});
                }
            } else {
                const cleanName = customPersonName.trim();
                if (!cleanName) return;
                newEntry = {
                    id: `player:custom-${Date.now()}`,
                    kind: "player",
                    name: cleanName,
                    roleOrPosition: customPersonRole.trim() || "Player",
                    squad: activeSquad || "First Team",
                    rateAmount: amount,
                    rateFrequency: rateFrequencyInput,
                    bonusNote: bonusNoteInput.trim() || undefined,
                };
            }
        } else {
            if (selectedSourceId && selectedSourceId !== "__custom__") {
                const s = clubStaff.find((st) => st.id === selectedSourceId);
                if (!s) return;
                newEntry = {
                    id: `staff:${s.id}`,
                    kind: "staff",
                    sourceId: s.id,
                    name: s.name,
                    roleOrPosition: s.role || "Staff",
                    rateAmount: amount,
                    rateFrequency: rateFrequencyInput,
                    bonusNote: bonusNoteInput.trim() || undefined,
                };
            } else {
                const cleanName = customPersonName.trim();
                if (!cleanName) return;
                newEntry = {
                    id: `staff:custom-${Date.now()}`,
                    kind: "staff",
                    name: cleanName,
                    roleOrPosition: customPersonRole.trim() || "Coach",
                    rateAmount: amount,
                    rateFrequency: rateFrequencyInput,
                    bonusNote: bonusNoteInput.trim() || undefined,
                };
            }
        }

        if (!newEntry) return;
        await persistBudgetState(
            {
                ...budgetState,
                roster: [...budgetState.roster, newEntry],
            },
            `Added ${newEntry.name} to budget.`
        );
        setIsPersonModalOpen(false);
    };

    const handleRemovePersonEntry = async (entry: BudgetPersonEntry) => {
        const paidInfo = paidByEntryMap.get(entry.id);
        const msg =
            paidInfo && paidInfo.total > 0
                ? `Remove ${entry.name} from active pay roster? (${formatGBP(paidInfo.total)} already logged in payment history will stay in your total spent unless deleted from Payments Log.)`
                : `Remove ${entry.name} from the budget list?`;
        if (!confirm(msg)) return;

        if (entry.kind === "player" && entry.sourceId && clubId) {
            supabase
                .from("players")
                .update({ is_contracted: false, contract_amount: null })
                .eq("id", entry.sourceId)
                .eq("club_id", clubId)
                .then(() => {});
        }

        await persistBudgetState(
            {
                ...budgetState,
                roster: budgetState.roster.filter((r) => r.id !== entry.id),
            },
            `Removed ${entry.name} from active roster.`
        );
    };

    const openQuickPayForEntry = (entry: BudgetPersonEntry) => {
        setPayTargetMode("single");
        setPayEntryId(entry.id);
        setPayAmountInput(entry.rateAmount > 0 ? String(entry.rateAmount) : "");
        setPayDateInput(todayIso());
        setPayNoteInput(
            entry.rateFrequency === "Per Match"
                ? "Match fee"
                : entry.rateFrequency === "Monthly"
                  ? "Monthly pay"
                  : "Weekly pay"
        );
        setIsPayModalOpen(true);
    };

    const openGeneralPayModal = (mode: "single" | "batch" = "single") => {
        const first = budgetState.roster[0];
        setPayTargetMode(mode);
        setPayEntryId(first?.id || "");
        setPayAmountInput(first && first.rateAmount > 0 ? String(first.rateAmount) : "");
        setPayDateInput(todayIso());
        setPayNoteInput(mode === "batch" ? "Matchweek pay" : "Match fee");
        setBatchSelectedIds(
            budgetState.roster.filter((r) => r.rateAmount > 0).map((r) => r.id)
        );
        setIsPayModalOpen(true);
    };

    const handleLogPayout = async () => {
        const cleanDate = payDateInput || todayIso();

        if (payTargetMode === "single") {
            const entry = budgetState.roster.find((r) => r.id === payEntryId);
            const amt = parseFloat(payAmountInput);
            if (!entry || isNaN(amt) || amt <= 0) return;

            const record: BudgetPayoutRecord = {
                id: `pay-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                entryId: entry.id,
                personName: entry.name,
                kind: entry.kind,
                amount: amt,
                date: cleanDate,
                note: payNoteInput.trim() || "Payment",
            };

            await persistBudgetState(
                {
                    ...budgetState,
                    payouts: [record, ...budgetState.payouts],
                },
                `Logged ${formatGBP(amt)} paid to ${entry.name}.`
            );
            setIsPayModalOpen(false);
            return;
        }

        // Batch matchweek payout
        const chosenEntries = budgetState.roster.filter(
            (r) => batchSelectedIds.includes(r.id) && r.rateAmount > 0
        );
        if (chosenEntries.length === 0) return;

        const newRecords: BudgetPayoutRecord[] = chosenEntries.map((entry, idx) => ({
            id: `pay-${Date.now()}-${idx}`,
            entryId: entry.id,
            personName: entry.name,
            kind: entry.kind,
            amount: entry.rateAmount,
            date: cleanDate,
            note: payNoteInput.trim() || "Matchweek pay",
        }));

        const batchTotal = newRecords.reduce((s, r) => s + r.amount, 0);
        await persistBudgetState(
            {
                ...budgetState,
                payouts: [...newRecords, ...budgetState.payouts],
            },
            `Logged ${formatGBP(batchTotal)} across ${newRecords.length} people.`
        );
        setIsPayModalOpen(false);
    };

    const handleDeletePayout = async (payout: BudgetPayoutRecord) => {
        if (!confirm(`Undo ${formatGBP(payout.amount)} payment to ${payout.personName}?`)) return;
        await persistBudgetState(
            {
                ...budgetState,
                payouts: budgetState.payouts.filter((p) => p.id !== payout.id),
            },
            `Removed ${formatGBP(payout.amount)} payment to ${payout.personName}.`
        );
    };

    const handleExportCsv = () => {
        const rows = [
            ["Name", "Type", "Role / Position", "Agreed Rate (£)", "Frequency", "Total Paid (£)", "Payments Count"],
            ...budgetState.roster.map((entry) => {
                const paid = paidByEntryMap.get(entry.id) || { total: 0, count: 0 };
                return [
                    entry.name,
                    entry.kind === "player" ? "Player" : "Staff",
                    entry.roleOrPosition,
                    entry.rateAmount.toFixed(2),
                    entry.rateFrequency,
                    paid.total.toFixed(2),
                    String(paid.count),
                ];
            }),
        ];
        const csv = rows
            .map((r) => r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(","))
            .join("\n");
        const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `${(settings.name || "club").toLowerCase().replace(/\s+/g, "-")}-budget.csv`;
        a.click();
        URL.revokeObjectURL(url);
        setMoreMenuOpen(false);
    };

    // Guard when budget tracking isn't enabled yet
    if (!loading && !settings.contractsEnabled) {
        return (
            <div className="max-w-lg mx-auto py-16 px-4 text-center space-y-4">
                <div className="h-12 w-12 rounded-2xl bg-surface-2 border border-border flex items-center justify-center mx-auto">
                    <Wallet className="h-6 w-6 text-brand" />
                </div>
                <div className="space-y-1.5">
                    <h1 className="text-xl font-black text-foreground">Playing &amp; Staff Budget</h1>
                    <p className="text-sm text-muted-foreground">
                        Enable the Budget tab to track player and coaching staff pay, log amounts paid to each person, and see how much is left in your budget.
                    </p>
                </div>
                <Button
                    type="button"
                    onClick={() => updateSettings({ contractsEnabled: true })}
                    className="bg-brand hover:bg-brand/90 text-white font-bold"
                >
                    Enable Budget Tab
                </Button>
            </div>
        );
    }

    if (loading) {
        return <div className="p-8 text-center text-muted-foreground">Loading Budget...</div>;
    }

    return (
        <div className="space-y-4 max-w-5xl mx-auto pb-16">
            {/* Feedback Banner */}
            {feedbackBanner && (
                <div className="rounded-xl bg-emerald-500/15 border border-emerald-500/40 px-4 py-3 text-xs font-semibold text-emerald-700 dark:text-emerald-300 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                        <CheckCircle2 className="h-4 w-4 shrink-0" />
                        <span>{feedbackBanner}</span>
                    </div>
                    <button
                        type="button"
                        onClick={() => setFeedbackBanner(null)}
                        className="text-muted-foreground hover:text-foreground cursor-pointer"
                    >
                        ✕
                    </button>
                </div>
            )}

            {/* Clean 1-Row Header + 1-Line Summary (matches Squad, Recruitment & Subs) */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                    <h1 className="text-2xl font-black tracking-tight text-foreground">Budget</h1>

                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-semibold text-muted-foreground">
                        {metrics.activeCap > 0 ? (
                            <>
                                <span>
                                    {formatGBP(metrics.activeCap)}
                                    {metrics.isSeasonMode ? " budget" : "/wk budget"}
                                </span>
                                <span>•</span>
                                <span>
                                    {metrics.isSeasonMode
                                        ? `${formatGBP(metrics.totalPaidToDate)} paid`
                                        : `${formatGBP(metrics.weeklyCommitted)}/wk agreed`}
                                </span>
                                <span>•</span>
                                <span
                                    className={
                                        metrics.isOverBudget
                                            ? "text-rose-600 dark:text-rose-400 font-bold"
                                            : "text-emerald-600 dark:text-emerald-400 font-bold"
                                    }
                                >
                                    {metrics.isOverBudget
                                        ? `${formatGBP(Math.abs(metrics.activeRemaining))}${metrics.isSeasonMode ? "" : "/wk"} over budget`
                                        : `${formatGBP(metrics.activeRemaining)}${metrics.isSeasonMode ? "" : "/wk"} left`}
                                </span>
                            </>
                        ) : (
                            <>
                                <button
                                    type="button"
                                    onClick={openBudgetModal}
                                    className="text-brand font-bold hover:underline cursor-pointer"
                                >
                                    Set club budget
                                </button>
                                <span>•</span>
                                <span>{formatGBP(metrics.totalPaidToDate)} paid to date</span>
                            </>
                        )}
                        <span>•</span>
                        <span>
                            {budgetState.roster.length}{" "}
                            {budgetState.roster.length === 1 ? "person" : "people"}
                        </span>
                    </div>
                </div>

                {/* Primary Actions */}
                <div className="flex items-center gap-2">
                    <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={openBudgetModal}
                        className="h-9 px-3 text-xs font-bold gap-1.5"
                    >
                        <Wallet className="h-3.5 w-3.5 text-brand" />
                        {metrics.activeCap > 0 ? "Edit Budget" : "Set Budget"}
                    </Button>

                    {budgetState.roster.length > 0 && (
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => openGeneralPayModal("single")}
                            className="h-9 px-3 text-xs font-bold gap-1.5"
                        >
                            <Banknote className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                            Log Pay
                        </Button>
                    )}

                    <Button
                        type="button"
                        size="sm"
                        onClick={() => openAddPersonModal("player")}
                        className="h-9 px-3.5 bg-brand hover:bg-brand/90 text-white text-xs font-bold gap-1.5 shadow-xs"
                    >
                        <Plus className="h-4 w-4" />
                        Add Pay
                    </Button>

                    <div ref={moreMenuRef} className="relative">
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => setMoreMenuOpen((o) => !o)}
                            className="h-9 w-9 p-0"
                            aria-label="More budget actions"
                        >
                            <MoreHorizontal className="h-4 w-4" />
                        </Button>

                        {moreMenuOpen && (
                            <div className="absolute right-0 mt-1.5 w-52 rounded-xl bg-surface-1 border border-border shadow-lg py-1.5 z-30 text-xs">
                                {budgetState.roster.length > 0 && (
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setMoreMenuOpen(false);
                                            openGeneralPayModal("batch");
                                        }}
                                        className="w-full px-3.5 py-2 text-left font-semibold text-foreground hover:bg-surface-2 flex items-center gap-2 cursor-pointer"
                                    >
                                        <Users className="h-3.5 w-3.5 text-brand" />
                                        Pay Matchweek Roster
                                    </button>
                                )}
                                <button
                                    type="button"
                                    onClick={() => {
                                        setMoreMenuOpen(false);
                                        openAddPersonModal("staff");
                                    }}
                                    className="w-full px-3.5 py-2 text-left font-semibold text-foreground hover:bg-surface-2 flex items-center gap-2 cursor-pointer"
                                >
                                    <Plus className="h-3.5 w-3.5 text-muted-foreground" />
                                    Add Staff Member Pay
                                </button>
                                <button
                                    type="button"
                                    onClick={handleExportCsv}
                                    className="w-full px-3.5 py-2 text-left font-semibold text-foreground hover:bg-surface-2 flex items-center gap-2 cursor-pointer"
                                >
                                    <Download className="h-3.5 w-3.5 text-muted-foreground" />
                                    Export Budget CSV
                                </button>
                            </div>
                        )}
                    </div>
                </div>
            </div>

            {/* Slim Remaining Budget Bar Card */}
            <div className="rounded-xl bg-surface-1 border border-border p-4 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <div className="space-y-0.5">
                        <div className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                            {metrics.isSeasonMode ? "Remaining Season Budget" : "Remaining Weekly Budget"}
                        </div>
                        {metrics.activeCap > 0 ? (
                            <div className="flex items-baseline gap-2 flex-wrap">
                                <span
                                    className={`text-2xl font-black tracking-tight ${
                                        metrics.isOverBudget
                                            ? "text-rose-600 dark:text-rose-400"
                                            : "text-emerald-600 dark:text-emerald-400"
                                    }`}
                                >
                                    {formatGBP(metrics.activeRemaining)}
                                    {!metrics.isSeasonMode ? "/wk" : ""}
                                </span>
                                <span className="text-xs font-semibold text-muted-foreground">
                                    {metrics.isOverBudget ? "over budget" : "left"} of{" "}
                                    {formatGBP(metrics.activeCap)}
                                    {!metrics.isSeasonMode ? "/wk" : ""}
                                </span>
                            </div>
                        ) : (
                            <div className="flex items-center gap-2">
                                <span className="text-sm font-semibold text-muted-foreground">
                                    No budget cap set yet —{" "}
                                    <button
                                        type="button"
                                        onClick={openBudgetModal}
                                        className="text-brand font-bold hover:underline cursor-pointer"
                                    >
                                        enter your total or weekly budget
                                    </button>
                                </span>
                            </div>
                        )}
                    </div>

                    <div className="flex flex-wrap items-center gap-3 text-xs">
                        <div className="px-3 py-1.5 rounded-lg bg-surface-2 border border-border">
                            <span className="text-muted-foreground font-medium">Total Paid: </span>
                            <span className="font-bold text-foreground">
                                {formatGBP(metrics.totalPaidToDate)}
                            </span>
                        </div>
                        <div className="px-3 py-1.5 rounded-lg bg-surface-2 border border-border">
                            <span className="text-muted-foreground font-medium">Run-Rate: </span>
                            <span className="font-bold text-foreground">
                                {formatGBP(metrics.weeklyCommitted)}/wk
                            </span>
                        </div>
                    </div>
                </div>

                {metrics.activeCap > 0 && (
                    <div className="space-y-1">
                        <div className="h-2 w-full rounded-full bg-surface-2 overflow-hidden">
                            <div
                                className={`h-full rounded-full transition-all ${
                                    metrics.isOverBudget
                                        ? "bg-rose-500"
                                        : metrics.usedPct >= 85
                                          ? "bg-amber-500"
                                          : "bg-emerald-500"
                                }`}
                                style={{ width: `${Math.min(100, Math.max(2, metrics.usedPct))}%` }}
                            />
                        </div>
                        <div className="flex items-center justify-between text-[11px] font-medium text-muted-foreground">
                            <span>
                                {metrics.isSeasonMode
                                    ? `${formatGBP(metrics.totalPaidToDate)} paid out (${metrics.usedPct}%)`
                                    : `${formatGBP(metrics.weeklyCommitted)}/wk committed (${metrics.usedPct}%)`}
                            </span>
                            <button
                                type="button"
                                onClick={openBudgetModal}
                                className="hover:text-foreground hover:underline cursor-pointer"
                            >
                                Switch {metrics.isSeasonMode ? "to weekly cap" : "to total season pot"}
                            </button>
                        </div>
                    </div>
                )}
            </div>

            {/* 1-Row View & Filter Toolbar */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-2">
                    <div className="inline-flex items-center rounded-full bg-surface-1 border border-border p-0.5">
                        <button
                            type="button"
                            onClick={() => {
                                setActiveView("roster");
                                setHistoryPersonFilter("ALL");
                            }}
                            className={`px-3 py-1 rounded-full text-xs font-bold transition-colors cursor-pointer ${
                                activeView === "roster"
                                    ? "bg-brand text-white"
                                    : "text-muted-foreground hover:text-foreground"
                            }`}
                        >
                            Players &amp; Staff ({budgetState.roster.length})
                        </button>
                        <button
                            type="button"
                            onClick={() => setActiveView("history")}
                            className={`px-3 py-1 rounded-full text-xs font-bold transition-colors cursor-pointer ${
                                activeView === "history"
                                    ? "bg-brand text-white"
                                    : "text-muted-foreground hover:text-foreground"
                            }`}
                        >
                            Payments Log ({budgetState.payouts.length})
                        </button>
                    </div>

                    <div className="inline-flex items-center gap-1">
                        {(
                            [
                                { id: "ALL", label: "All" },
                                { id: "player", label: `Players (${metrics.playerCount})` },
                                { id: "staff", label: `Staff (${metrics.staffCount})` },
                            ] as const
                        ).map((pill) => {
                            const active = kindFilter === pill.id;
                            return (
                                <button
                                    key={pill.id}
                                    type="button"
                                    onClick={() => setKindFilter(pill.id)}
                                    className={`px-2.5 py-1 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                                        active
                                            ? "bg-foreground text-background"
                                            : "text-muted-foreground hover:text-foreground hover:bg-surface-2"
                                    }`}
                                >
                                    {pill.label}
                                </button>
                            );
                        })}
                    </div>
                </div>

                <div className="relative w-full sm:w-60">
                    <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <Input
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder={
                            activeView === "roster" ? "Search players or staff..." : "Search payments..."
                        }
                        className="h-9 pl-8 text-xs bg-surface-1 border-border"
                    />
                </div>
            </div>

            {/* ROSTER VIEW */}
            {activeView === "roster" && (
                <div className="rounded-xl bg-surface-1 border border-border overflow-hidden">
                    {filteredRoster.length === 0 ? (
                        <div className="p-10 text-center space-y-3">
                            <p className="text-sm font-semibold text-foreground">
                                {budgetState.roster.length === 0
                                    ? "No players or staff added to your budget yet."
                                    : "No matches for that filter."}
                            </p>
                            {budgetState.roster.length === 0 && (
                                <div className="flex flex-wrap items-center justify-center gap-2">
                                    <Button
                                        type="button"
                                        size="sm"
                                        onClick={() => openAddPersonModal("player")}
                                        className="bg-brand hover:bg-brand/90 text-white text-xs font-bold"
                                    >
                                        <Plus className="h-3.5 w-3.5 mr-1" />
                                        Add Player Pay
                                    </Button>
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        onClick={() => openAddPersonModal("staff")}
                                        className="text-xs font-bold"
                                    >
                                        Add Staff Pay
                                    </Button>
                                </div>
                            )}
                        </div>
                    ) : (
                        <div className="divide-y divide-border">
                            {filteredRoster.map((entry) => {
                                const paidStats = paidByEntryMap.get(entry.id) || {
                                    total: 0,
                                    count: 0,
                                    lastDate: null,
                                };
                                return (
                                    <div
                                        key={entry.id}
                                        className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-surface-2/50 transition-colors"
                                    >
                                        <div className="min-w-0 space-y-0.5">
                                            <div className="flex items-center gap-2 flex-wrap">
                                                <span className="text-sm font-bold text-foreground truncate">
                                                    {entry.name}
                                                </span>
                                                <span
                                                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                                        entry.kind === "staff"
                                                            ? "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/25"
                                                            : "bg-surface-2 text-muted-foreground border-border"
                                                    }`}
                                                >
                                                    {entry.kind === "staff"
                                                        ? `Staff • ${entry.roleOrPosition}`
                                                        : entry.roleOrPosition}
                                                </span>
                                            </div>
                                            <div className="text-xs text-muted-foreground flex flex-wrap items-center gap-x-2">
                                                <span className="font-semibold text-foreground/80">
                                                    {formatGBP(entry.rateAmount)}{" "}
                                                    {entry.rateFrequency === "Per Match"
                                                        ? "/ match"
                                                        : entry.rateFrequency === "Monthly"
                                                          ? "/ month"
                                                          : "/ week"}
                                                </span>
                                                {entry.bonusNote && (
                                                    <>
                                                        <span>•</span>
                                                        <span>{entry.bonusNote}</span>
                                                    </>
                                                )}
                                            </div>
                                        </div>

                                        <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    if (paidStats.count > 0) {
                                                        setHistoryPersonFilter(entry.id);
                                                        setActiveView("history");
                                                    }
                                                }}
                                                className={`text-left sm:text-right ${
                                                    paidStats.count > 0 ? "cursor-pointer group" : "cursor-default"
                                                }`}
                                                title={
                                                    paidStats.count > 0
                                                        ? "View payments made to this person"
                                                        : undefined
                                                }
                                            >
                                                <div className="text-sm font-black text-foreground group-hover:text-brand transition-colors">
                                                    {formatGBP(paidStats.total)} paid
                                                </div>
                                                <div className="text-[11px] text-muted-foreground">
                                                    {paidStats.count === 0
                                                        ? "No payments logged"
                                                        : `${paidStats.count} ${
                                                              paidStats.count === 1 ? "payment" : "payments"
                                                          }`}
                                                </div>
                                            </button>

                                            <div className="flex items-center gap-1">
                                                <Button
                                                    type="button"
                                                    variant="outline"
                                                    size="sm"
                                                    onClick={() => openQuickPayForEntry(entry)}
                                                    className="h-8 px-2.5 text-xs font-bold gap-1"
                                                >
                                                    <Plus className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
                                                    Pay
                                                </Button>
                                                <Button
                                                    type="button"
                                                    variant="ghost"
                                                    size="icon"
                                                    onClick={() => openEditPersonModal(entry)}
                                                    className="h-8 w-8 text-muted-foreground hover:text-foreground"
                                                    aria-label={`Edit ${entry.name}`}
                                                >
                                                    <Pencil className="h-3.5 w-3.5" />
                                                </Button>
                                                <Button
                                                    type="button"
                                                    variant="ghost"
                                                    size="icon"
                                                    onClick={() => handleRemovePersonEntry(entry)}
                                                    className="h-8 w-8 text-muted-foreground hover:text-rose-600"
                                                    aria-label={`Remove ${entry.name}`}
                                                >
                                                    <Trash2 className="h-3.5 w-3.5" />
                                                </Button>
                                            </div>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>
            )}

            {/* PAYMENTS LOG VIEW */}
            {activeView === "history" && (
                <div className="space-y-2.5">
                    {historyPersonFilter !== "ALL" && (
                        <div className="flex items-center justify-between rounded-xl bg-surface-1 border border-border px-3.5 py-2 text-xs">
                            <span className="font-semibold text-foreground">
                                Showing payments for{" "}
                                <strong>
                                    {budgetState.roster.find((r) => r.id === historyPersonFilter)?.name ||
                                        "selected person"}
                                </strong>
                            </span>
                            <button
                                type="button"
                                onClick={() => setHistoryPersonFilter("ALL")}
                                className="text-brand font-bold hover:underline cursor-pointer"
                            >
                                Show all payments
                            </button>
                        </div>
                    )}

                    <div className="rounded-xl bg-surface-1 border border-border overflow-hidden">
                        {filteredPayouts.length === 0 ? (
                            <div className="p-10 text-center space-y-2">
                                <p className="text-sm font-semibold text-foreground">
                                    No payments logged yet.
                                </p>
                                <p className="text-xs text-muted-foreground">
                                    Tap &ldquo;+ Pay&rdquo; next to any player or staff member whenever you pay them to deduct from your remaining budget.
                                </p>
                            </div>
                        ) : (
                            <div className="divide-y divide-border">
                                {filteredPayouts.map((payout) => (
                                    <div
                                        key={payout.id}
                                        className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-surface-2/50 transition-colors"
                                    >
                                        <div className="min-w-0 space-y-0.5">
                                            <div className="flex items-center gap-2 flex-wrap">
                                                <span className="text-sm font-bold text-foreground">
                                                    {payout.personName}
                                                </span>
                                                <span className="text-[11px] text-muted-foreground">
                                                    {payout.date}
                                                </span>
                                            </div>
                                            {payout.note && (
                                                <p className="text-xs text-muted-foreground truncate">
                                                    {payout.note}
                                                </p>
                                            )}
                                        </div>

                                        <div className="flex items-center gap-2 shrink-0">
                                            <span className="text-sm font-black text-foreground">
                                                {formatGBP(payout.amount)}
                                            </span>
                                            <Button
                                                type="button"
                                                variant="ghost"
                                                size="icon"
                                                onClick={() => handleDeletePayout(payout)}
                                                className="h-8 w-8 text-muted-foreground hover:text-rose-600"
                                                aria-label="Delete logged payment"
                                            >
                                                <Trash2 className="h-3.5 w-3.5" />
                                            </Button>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                </div>
            )}

            {/* SET / EDIT BUDGET MODAL */}
            <Dialog open={isBudgetModalOpen} onOpenChange={setIsBudgetModalOpen}>
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>Club Playing &amp; Staff Budget</DialogTitle>
                        <DialogDescription>
                            Track against a total season pot or a weekly matchweek cap.
                        </DialogDescription>
                    </DialogHeader>

                    <div className="space-y-4 py-2">
                        <div className="grid grid-cols-2 gap-2">
                            <button
                                type="button"
                                onClick={() => setDraftMode("season")}
                                className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                                    draftMode === "season"
                                        ? "border-brand bg-brand/5 ring-1 ring-brand"
                                        : "border-border bg-surface-1 hover:bg-surface-2"
                                }`}
                            >
                                <div className="text-xs font-bold text-foreground">
                                    Total / Season Pot
                                </div>
                                <div className="text-[11px] text-muted-foreground mt-0.5">
                                    Deducts each payment from your pot
                                </div>
                            </button>

                            <button
                                type="button"
                                onClick={() => setDraftMode("weekly")}
                                className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                                    draftMode === "weekly"
                                        ? "border-brand bg-brand/5 ring-1 ring-brand"
                                        : "border-border bg-surface-1 hover:bg-surface-2"
                                }`}
                            >
                                <div className="text-xs font-bold text-foreground">
                                    Weekly Wage Cap
                                </div>
                                <div className="text-[11px] text-muted-foreground mt-0.5">
                                    Compares agreed weekly rates vs cap
                                </div>
                            </button>
                        </div>

                        {draftMode === "season" ? (
                            <div className="space-y-1.5">
                                <Label htmlFor="cf-season-budget">Total Playing &amp; Staff Budget (£)</Label>
                                <Input
                                    id="cf-season-budget"
                                    type="number"
                                    min={0}
                                    step="50"
                                    value={draftSeasonBudget}
                                    onChange={(e) => setDraftSeasonBudget(e.target.value)}
                                    placeholder="e.g. 15000"
                                />
                            </div>
                        ) : (
                            <div className="space-y-1.5">
                                <Label htmlFor="cf-weekly-budget">Weekly Playing &amp; Staff Cap (£ / week)</Label>
                                <Input
                                    id="cf-weekly-budget"
                                    type="number"
                                    min={0}
                                    step="25"
                                    value={draftWeeklyBudget}
                                    onChange={(e) => setDraftWeeklyBudget(e.target.value)}
                                    placeholder="e.g. 850"
                                />
                            </div>
                        )}
                    </div>

                    <DialogFooter>
                        <Button variant="outline" onClick={() => setIsBudgetModalOpen(false)}>
                            Cancel
                        </Button>
                        <Button
                            onClick={handleSaveBudgetCap}
                            className="bg-brand hover:bg-brand/90 text-white font-bold"
                        >
                            Save Budget
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* ADD / EDIT PLAYER OR STAFF PAY MODAL */}
            <Dialog open={isPersonModalOpen} onOpenChange={setIsPersonModalOpen}>
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>
                            {editingEntryId ? "Edit Pay Terms" : "Add Player or Staff Pay"}
                        </DialogTitle>
                        <DialogDescription>
                            Set their agreed match fee, weekly wage, or monthly rate.
                        </DialogDescription>
                    </DialogHeader>

                    <div className="space-y-4 py-2">
                        {!editingEntryId && (
                            <div className="grid grid-cols-2 gap-2">
                                <button
                                    type="button"
                                    onClick={() => {
                                        setPersonKind("player");
                                        setSelectedSourceId("");
                                        setCustomPersonRole("Midfielder");
                                    }}
                                    className={`py-2 px-3 rounded-xl border text-xs font-bold cursor-pointer transition-colors ${
                                        personKind === "player"
                                            ? "bg-foreground text-background border-foreground"
                                            : "bg-surface-1 text-muted-foreground border-border hover:text-foreground"
                                    }`}
                                >
                                    Squad Player
                                </button>
                                <button
                                    type="button"
                                    onClick={() => {
                                        setPersonKind("staff");
                                        setSelectedSourceId("");
                                        setCustomPersonRole("Coach");
                                    }}
                                    className={`py-2 px-3 rounded-xl border text-xs font-bold cursor-pointer transition-colors ${
                                        personKind === "staff"
                                            ? "bg-foreground text-background border-foreground"
                                            : "bg-surface-1 text-muted-foreground border-border hover:text-foreground"
                                    }`}
                                >
                                    Staff / Coach
                                </button>
                            </div>
                        )}

                        {!editingEntryId && personKind === "player" && (
                            <div className="space-y-1.5">
                                <Label>Select Player</Label>
                                <select
                                    value={selectedSourceId}
                                    onChange={(e) => setSelectedSourceId(e.target.value)}
                                    className="w-full h-10 px-3 rounded-md border border-border bg-surface-1 text-foreground text-sm"
                                >
                                    <option value="" disabled>
                                        Choose a squad player...
                                    </option>
                                    {availableUnaddedPlayers.map((p) => (
                                        <option key={p.id} value={p.id}>
                                            {p.name} ({p.position})
                                        </option>
                                    ))}
                                    <option value="__custom__">+ Enter name manually...</option>
                                </select>
                            </div>
                        )}

                        {!editingEntryId && personKind === "staff" && availableUnaddedStaff.length > 0 && (
                            <div className="space-y-1.5">
                                <Label>Select Staff Member</Label>
                                <select
                                    value={selectedSourceId}
                                    onChange={(e) => setSelectedSourceId(e.target.value)}
                                    className="w-full h-10 px-3 rounded-md border border-border bg-surface-1 text-foreground text-sm"
                                >
                                    <option value="" disabled>
                                        Choose staff or enter manually...
                                    </option>
                                    {availableUnaddedStaff.map((s) => (
                                        <option key={s.id} value={s.id}>
                                            {s.name} ({s.role})
                                        </option>
                                    ))}
                                    <option value="__custom__">+ Enter new staff member...</option>
                                </select>
                            </div>
                        )}

                        {(editingEntryId ||
                            selectedSourceId === "__custom__" ||
                            (personKind === "staff" && availableUnaddedStaff.length === 0)) && (
                            <div className="grid grid-cols-2 gap-3">
                                <div className="space-y-1.5">
                                    <Label>Name</Label>
                                    <Input
                                        value={customPersonName}
                                        onChange={(e) => setCustomPersonName(e.target.value)}
                                        placeholder="e.g. Jordan Smith"
                                    />
                                </div>
                                <div className="space-y-1.5">
                                    <Label>{personKind === "staff" ? "Role" : "Position"}</Label>
                                    <Input
                                        value={customPersonRole}
                                        onChange={(e) => setCustomPersonRole(e.target.value)}
                                        placeholder={personKind === "staff" ? "e.g. Physio" : "e.g. ST"}
                                    />
                                </div>
                            </div>
                        )}

                        <div className="grid grid-cols-2 gap-3">
                            <div className="space-y-1.5">
                                <Label>Agreed Amount (£)</Label>
                                <Input
                                    type="number"
                                    min={0}
                                    step="5"
                                    value={rateAmountInput}
                                    onChange={(e) => setRateAmountInput(e.target.value)}
                                    placeholder="e.g. 60"
                                />
                            </div>
                            <div className="space-y-1.5">
                                <Label>Paid</Label>
                                <select
                                    value={rateFrequencyInput}
                                    onChange={(e) => setRateFrequencyInput(e.target.value as RateFrequency)}
                                    className="w-full h-10 px-3 rounded-md border border-border bg-surface-1 text-foreground text-sm"
                                >
                                    <option value="Per Match">Per Match</option>
                                    <option value="Weekly">Weekly</option>
                                    <option value="Monthly">Monthly</option>
                                </select>
                            </div>
                        </div>

                        <div className="space-y-1.5">
                            <Label>Bonus / Notes (optional)</Label>
                            <Input
                                value={bonusNoteInput}
                                onChange={(e) => setBonusNoteInput(e.target.value)}
                                placeholder="e.g. £20 goal bonus / £15 win bonus"
                            />
                        </div>
                    </div>

                    <DialogFooter>
                        <Button variant="outline" onClick={() => setIsPersonModalOpen(false)}>
                            Cancel
                        </Button>
                        <Button
                            onClick={handleSavePersonEntry}
                            disabled={
                                !editingEntryId &&
                                !selectedSourceId &&
                                !(personKind === "staff" && availableUnaddedStaff.length === 0 && customPersonName.trim())
                            }
                            className="bg-brand hover:bg-brand/90 text-white font-bold"
                        >
                            Save
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* LOG PAYOUT MODAL (SINGLE OR BATCH MATCHWEEK) */}
            <Dialog open={isPayModalOpen} onOpenChange={setIsPayModalOpen}>
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>Log Payment</DialogTitle>
                        <DialogDescription>
                            Record money paid out so each person&apos;s total and your remaining budget stay accurate.
                        </DialogDescription>
                    </DialogHeader>

                    <div className="space-y-4 py-2">
                        {budgetState.roster.length > 1 && (
                            <div className="grid grid-cols-2 gap-2">
                                <button
                                    type="button"
                                    onClick={() => setPayTargetMode("single")}
                                    className={`py-2 px-3 rounded-xl border text-xs font-bold cursor-pointer ${
                                        payTargetMode === "single"
                                            ? "bg-foreground text-background border-foreground"
                                            : "bg-surface-1 text-muted-foreground border-border"
                                    }`}
                                >
                                    Single Person
                                </button>
                                <button
                                    type="button"
                                    onClick={() => {
                                        setPayTargetMode("batch");
                                        if (batchSelectedIds.length === 0) {
                                            setBatchSelectedIds(
                                                budgetState.roster
                                                    .filter((r) => r.rateAmount > 0)
                                                    .map((r) => r.id)
                                            );
                                        }
                                    }}
                                    className={`py-2 px-3 rounded-xl border text-xs font-bold cursor-pointer ${
                                        payTargetMode === "batch"
                                            ? "bg-foreground text-background border-foreground"
                                            : "bg-surface-1 text-muted-foreground border-border"
                                    }`}
                                >
                                    Batch Matchweek
                                </button>
                            </div>
                        )}

                        {payTargetMode === "single" ? (
                            <>
                                <div className="space-y-1.5">
                                    <Label>Player / Staff Member</Label>
                                    <select
                                        value={payEntryId}
                                        onChange={(e) => {
                                            const id = e.target.value;
                                            setPayEntryId(id);
                                            const found = budgetState.roster.find((r) => r.id === id);
                                            if (found && found.rateAmount > 0) {
                                                setPayAmountInput(String(found.rateAmount));
                                            }
                                        }}
                                        className="w-full h-10 px-3 rounded-md border border-border bg-surface-1 text-foreground text-sm"
                                    >
                                        {budgetState.roster.map((r) => (
                                            <option key={r.id} value={r.id}>
                                                {r.name} ({formatGBP(r.rateAmount)}{" "}
                                                {r.rateFrequency === "Per Match"
                                                    ? "/ match"
                                                    : r.rateFrequency === "Monthly"
                                                      ? "/ mo"
                                                      : "/ wk"}
                                                )
                                            </option>
                                        ))}
                                    </select>
                                </div>

                                <div className="grid grid-cols-2 gap-3">
                                    <div className="space-y-1.5">
                                        <Label>Amount Paid (£)</Label>
                                        <Input
                                            type="number"
                                            min={0}
                                            step="5"
                                            value={payAmountInput}
                                            onChange={(e) => setPayAmountInput(e.target.value)}
                                            placeholder="e.g. 60"
                                        />
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label>Date</Label>
                                        <Input
                                            type="date"
                                            value={payDateInput}
                                            onChange={(e) => setPayDateInput(e.target.value)}
                                        />
                                    </div>
                                </div>
                            </>
                        ) : (
                            <div className="space-y-2">
                                <div className="flex items-center justify-between text-xs">
                                    <span className="font-bold text-foreground">
                                        Select who got paid ({batchSelectedIds.length})
                                    </span>
                                    <span className="font-bold text-emerald-600 dark:text-emerald-400">
                                        Total:{" "}
                                        {formatGBP(
                                            budgetState.roster
                                                .filter((r) => batchSelectedIds.includes(r.id))
                                                .reduce((s, r) => s + (r.rateAmount || 0), 0)
                                        )}
                                    </span>
                                </div>
                                <div className="max-h-48 overflow-y-auto rounded-xl border border-border divide-y divide-border">
                                    {budgetState.roster
                                        .filter((r) => r.rateAmount > 0)
                                        .map((r) => {
                                            const checked = batchSelectedIds.includes(r.id);
                                            return (
                                                <label
                                                    key={r.id}
                                                    className="flex items-center justify-between px-3 py-2 text-xs cursor-pointer hover:bg-surface-2"
                                                >
                                                    <span className="flex items-center gap-2 font-semibold text-foreground">
                                                        <input
                                                            type="checkbox"
                                                            checked={checked}
                                                            onChange={() =>
                                                                setBatchSelectedIds((prev) =>
                                                                    checked
                                                                        ? prev.filter((id) => id !== r.id)
                                                                        : [...prev, r.id]
                                                                )
                                                            }
                                                        />
                                                        {r.name}
                                                    </span>
                                                    <span className="font-bold text-muted-foreground">
                                                        {formatGBP(r.rateAmount)}
                                                    </span>
                                                </label>
                                            );
                                        })}
                                </div>
                                <div className="space-y-1.5">
                                    <Label>Date</Label>
                                    <Input
                                        type="date"
                                        value={payDateInput}
                                        onChange={(e) => setPayDateInput(e.target.value)}
                                    />
                                </div>
                            </div>
                        )}

                        <div className="space-y-1.5">
                            <Label>Reference / Match Note</Label>
                            <Input
                                value={payNoteInput}
                                onChange={(e) => setPayNoteInput(e.target.value)}
                                placeholder="e.g. vs FH Whistlers (Appearance + Win Bonus)"
                            />
                        </div>
                    </div>

                    <DialogFooter>
                        <Button variant="outline" onClick={() => setIsPayModalOpen(false)}>
                            Cancel
                        </Button>
                        <Button
                            onClick={handleLogPayout}
                            disabled={
                                payTargetMode === "single"
                                    ? !payEntryId || !(parseFloat(payAmountInput) > 0)
                                    : batchSelectedIds.length === 0
                            }
                            className="bg-brand hover:bg-brand/90 text-white font-bold"
                        >
                            Record Payment
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    );
}
