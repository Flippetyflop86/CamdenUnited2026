"use client";

import { useState, useEffect, useMemo } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Search, Plus, Minus, Trophy, CheckCircle2, AlertTriangle, RefreshCw, Users } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { Match } from "@/types";
import {
    SimplePlayerRef,
    parseStatTextString,
    syncMatchGoalsAndAssistsEverywhere,
    ensureStatsHydratedFromMatchText,
    extractLineupFromRawNotes,
    parseMatchScoreline,
    buildMatchScoreline,
    computeMatchOutcome,
    isCupCompetition
} from "@/lib/match-stats-sync";
import Link from "next/link";

interface QuickResultScorersModalProps {
    match: Match | null;
    clubName: string;
    isOpen: boolean;
    onClose: () => void;
    onSaved: () => void;
}

export function QuickResultScorersModal({
    match,
    clubName,
    isOpen,
    onClose,
    onSaved
}: QuickResultScorersModalProps) {
    const [homeGoals, setHomeGoals] = useState<string>("");
    const [awayGoals, setAwayGoals] = useState<string>("");
    const [homePens, setHomePens] = useState<string>("");
    const [awayPens, setAwayPens] = useState<string>("");
    const [showPenalties, setShowPenalties] = useState<boolean>(false);
    const [players, setPlayers] = useState<SimplePlayerRef[]>([]);
    const [playerGoals, setPlayerGoals] = useState<Record<string, number>>({});
    const [playerAssists, setPlayerAssists] = useState<Record<string, number>>({});
    const [ownGoals, setOwnGoals] = useState<number>(0);
    const [extraManualGoals, setExtraManualGoals] = useState<{ rawName: string; count: number }[]>([]);
    const [extraManualAssists, setExtraManualAssists] = useState<{ rawName: string; count: number }[]>([]);
    const [lineupIds, setLineupIds] = useState<{ starters: Set<string>; subs: Set<string>; starterOrder: string[] }>({
        starters: new Set(),
        subs: new Set(),
        starterOrder: []
    });
    const [usedSubs, setUsedSubs] = useState<Set<string>>(new Set());
    const [search, setSearch] = useState("");
    const [filterTab, setFilterTab] = useState<"active" | "all">("active");
    const [isLoading, setIsLoading] = useState(false);
    const [isSaving, setIsSaving] = useState(false);

    useEffect(() => {
        if (!isOpen || !match) return;
        loadMatchAndStats(match);
    }, [isOpen, match?.id]);

    const loadMatchAndStats = async (m: Match) => {
        setIsLoading(true);
        setSearch("");

        // Fetch fresh match row from DB so we always have raw `notes`, `scoreline`, `goalscorers`, `assists`
        const { data: freshMatch } = await supabase
            .from("matches")
            .select("notes, scoreline, result, goalscorers, assists, club_id")
            .eq("id", m.id)
            .single();

        // Parse existing scoreline (including optional cup penalty shootout scores)
        const rawScore = freshMatch?.scoreline || m.scoreline || (m.result && m.result.includes("-") ? m.result : "");
        const mIsHome = m.isHome !== undefined ? Boolean(m.isHome) : Boolean((m as any).is_home ?? true);
        const parsedScore = parseMatchScoreline(rawScore, mIsHome);
        if (parsedScore) {
            setHomeGoals(String(parsedScore.homeGoals));
            setAwayGoals(String(parsedScore.awayGoals));
            if (parsedScore.homePens !== undefined && parsedScore.awayPens !== undefined) {
                setHomePens(String(parsedScore.homePens));
                setAwayPens(String(parsedScore.awayPens));
                setShowPenalties(true);
            } else {
                setHomePens("");
                setAwayPens("");
                setShowPenalties(isCupCompetition(m.competition));
            }
        } else if (rawScore && rawScore.includes("-")) {
            const parts = rawScore.split("-").map((s: string) => s.trim());
            setHomeGoals(parts[0] ?? "");
            setAwayGoals(parts[1] ?? "");
            setHomePens("");
            setAwayPens("");
            setShowPenalties(isCupCompetition(m.competition));
        } else {
            setHomeGoals("");
            setAwayGoals("");
            setHomePens("");
            setAwayPens("");
            setShowPenalties(isCupCompetition(m.competition));
        }

        // Extract lineup starters & subs from freshMatch.notes or m.rawNotes or m.lineup
        const starterSet = new Set<string>();
        const subSet = new Set<string>();
        const initialUsedSubs = new Set<string>();
        const starterOrder: string[] = [];

        const rawNotesStr = freshMatch?.notes || (m as any).rawNotes || m.notes || "";
        const extracted = extractLineupFromRawNotes(rawNotesStr);
        if (extracted.wasRepaired && extracted.normalizedRawNotes) {
            await supabase.from("matches").update({ notes: extracted.normalizedRawNotes }).eq("id", m.id);
        }

        const parsedLineup = extracted.parsedLineup || m.lineup;
        const staleBenchIds = new Set<string>();
        if (parsedLineup) {
            Object.keys(parsedLineup.starters || {})
                .sort((a, b) => Number(a) - Number(b))
                .forEach((slotKey) => {
                    const id = parsedLineup.starters?.[slotKey];
                    if (id && typeof id === "string" && !id.startsWith("trialist-")) {
                        starterSet.add(id);
                        starterOrder.push(id);
                    }
                });
            const hasSubstitutesArray = Array.isArray(parsedLineup.substitutes);
            (parsedLineup.substitutes || []).forEach((id: any) => {
                if (id && typeof id === "string" && !id.startsWith("trialist-") && !starterSet.has(id)) {
                    subSet.add(id);
                }
            });
            (parsedLineup.usedSubstitutes || []).forEach((id: any) => {
                if (id && typeof id === "string" && !id.startsWith("trialist-") && !starterSet.has(id)) {
                    if (!hasSubstitutesArray || subSet.has(id)) {
                        subSet.add(id);
                        initialUsedSubs.add(id);
                    } else {
                        staleBenchIds.add(id);
                    }
                }
            });
            (parsedLineup.substitutions || []).forEach((sub: any) => {
                if (sub?.subId && typeof sub.subId === "string" && !sub.subId.startsWith("trialist-") && !starterSet.has(sub.subId)) {
                    if (!hasSubstitutesArray || subSet.has(sub.subId)) {
                        subSet.add(sub.subId);
                        initialUsedSubs.add(sub.subId);
                    } else {
                        staleBenchIds.add(sub.subId);
                    }
                }
            });

            if (staleBenchIds.size > 0 && extracted.parsedLineup) {
                const cleanedLineup = {
                    ...extracted.parsedLineup,
                    usedSubstitutes: (extracted.parsedLineup.usedSubstitutes || []).filter((id: any) => id && subSet.has(id)),
                    substitutions: (extracted.parsedLineup.substitutions || []).filter((s: any) => s?.subId && subSet.has(s.subId))
                };
                const repairedNotes = extracted.cleanNotes
                    ? `[Lineup: ${JSON.stringify(cleanedLineup)}]\n${extracted.cleanNotes}`
                    : `[Lineup: ${JSON.stringify(cleanedLineup)}]`;
                await supabase.from("matches").update({ notes: repairedNotes }).eq("id", m.id);
            }
        }
        setLineupIds({ starters: starterSet, subs: subSet, starterOrder });

        // Load players (filtered by club_id if present)
        let pQuery = supabase
            .from("players")
            .select("id, first_name, last_name, position, squad, nickname, use_nickname")
            .order("last_name");
        const clubIdToUse = freshMatch?.club_id || (m as any).club_id;
        if (clubIdToUse) {
            pQuery = pQuery.eq("club_id", clubIdToUse);
        }
        const { data: pData } = await pQuery;
        const pList: SimplePlayerRef[] = pData || [];
        setPlayers(pList);

        const goalscorersText = freshMatch?.goalscorers ?? m.goalscorers;
        const assistsText = freshMatch?.assists ?? m.assists;

        // Ensure any text-logged goals/assists from earlier in the season are hydrated into match_player_stats
        await ensureStatsHydratedFromMatchText(m.id, goalscorersText, assistsText, pList);

        // Fetch match_player_stats
        const { data: sData } = await supabase
            .from("match_player_stats")
            .select("*")
            .eq("match_id", m.id);

        const gMap: Record<string, number> = {};
        const aMap: Record<string, number> = {};
        const staleStatRowIds: string[] = [];
        (sData || []).forEach((row: any) => {
            const rowGoals = Number(row.goals) || 0;
            const rowAssists = Number(row.assists) || 0;
            const rowCards = (Number(row.yellow_cards) || 0) + (Number(row.red_cards) || 0);
            if (
                row.id &&
                row.player_id &&
                staleBenchIds.has(row.player_id) &&
                !starterSet.has(row.player_id) &&
                !subSet.has(row.player_id) &&
                rowGoals === 0 &&
                rowAssists === 0 &&
                rowCards === 0
            ) {
                staleStatRowIds.push(row.id);
                return;
            }
            if (row.player_id && rowGoals > 0) {
                gMap[row.player_id] = rowGoals;
            }
            if (row.player_id && rowAssists > 0) {
                aMap[row.player_id] = rowAssists;
            }
            if (row.player_id && subSet.has(row.player_id)) {
                const pt = String(row.participation_type || "").toUpperCase();
                if (pt === "SUB" || rowGoals > 0 || rowAssists > 0) {
                    initialUsedSubs.add(row.player_id);
                }
            }
        });
        if (staleStatRowIds.length > 0) {
            await supabase.from("match_player_stats").delete().in("id", staleStatRowIds);
        }
        setUsedSubs(initialUsedSubs);

        // Check for manual/unmatched tokens (e.g. "Own Goal")
        const parsedGoalTokens = parseStatTextString(goalscorersText, pList);
        const parsedAssistTokens = parseStatTextString(assistsText, pList);

        let ogCount = 0;
        const otherManualGoals: { rawName: string; count: number }[] = [];
        parsedGoalTokens.filter(t => !t.playerId).forEach(t => {
            if (/^(og|own goal)$/i.test(t.rawName.trim())) {
                ogCount += t.count;
            } else {
                otherManualGoals.push({ rawName: t.rawName, count: t.count });
            }
        });

        setOwnGoals(ogCount);
        setExtraManualGoals(otherManualGoals);
        setExtraManualAssists(parsedAssistTokens.filter(t => !t.playerId).map(t => ({ rawName: t.rawName, count: t.count })));
        setPlayerGoals(gMap);
        setPlayerAssists(aMap);
        // Always open on Matchday XI & Subs tab first
        setFilterTab("active");
        setIsLoading(false);
    };

    const isHome = match ? (match.isHome !== undefined ? match.isHome : (match as any).is_home) : true;
    const homeTeamName = isHome ? clubName : (match?.opponent || "Opponent");
    const awayTeamName = !isHome ? clubName : (match?.opponent || "Opponent");

    const clubExpectedGoals = useMemo(() => {
        const h = parseInt(homeGoals, 10);
        const a = parseInt(awayGoals, 10);
        if (isNaN(h) || isNaN(a)) return null;
        return isHome ? h : a;
    }, [homeGoals, awayGoals, isHome]);

    const isTiedRegulation = useMemo(() => {
        const h = parseInt(homeGoals, 10);
        const a = parseInt(awayGoals, 10);
        return !isNaN(h) && !isNaN(a) && h === a;
    }, [homeGoals, awayGoals]);

    const livePenaltyOutcome = useMemo(() => {
        if (!isTiedRegulation || !showPenalties) return null;
        const hp = parseInt(homePens, 10);
        const ap = parseInt(awayPens, 10);
        if (isNaN(hp) || isNaN(ap)) return null;
        const previewScore = buildMatchScoreline(homeGoals, awayGoals, hp, ap);
        return computeMatchOutcome(previewScore, Boolean(isHome));
    }, [isTiedRegulation, showPenalties, homeGoals, awayGoals, homePens, awayPens, isHome]);

    const totalAssignedGoals = useMemo(() => {
        const fromPlayers = Object.values(playerGoals).reduce((acc, v) => acc + (v || 0), 0);
        const fromManual = extraManualGoals.reduce((acc, m) => acc + (m.count || 0), 0);
        return fromPlayers + ownGoals + fromManual;
    }, [playerGoals, ownGoals, extraManualGoals]);

    const isGoalCapReached = clubExpectedGoals !== null && totalAssignedGoals >= clubExpectedGoals;
    const isOverGoalCap = clubExpectedGoals !== null && totalAssignedGoals > clubExpectedGoals;

    const totalAssignedAssists = useMemo(() => {
        const fromPlayers = Object.values(playerAssists).reduce((acc, v) => acc + (v || 0), 0);
        const fromManual = extraManualAssists.reduce((acc, m) => acc + (m.count || 0), 0);
        return fromPlayers + fromManual;
    }, [playerAssists, extraManualAssists]);

    const adjustManualGoal = (rawName: string, delta: number) => {
        if (delta > 0 && isGoalCapReached) return;
        setExtraManualGoals(prev =>
            prev
                .map(item =>
                    item.rawName === rawName
                        ? { ...item, count: Math.max(0, (item.count || 0) + delta) }
                        : item
                )
                .filter(item => item.count > 0)
        );
    };

    const adjustPlayerStat = (playerId: string, type: "goals" | "assists", delta: number) => {
        if (type === "goals" && delta > 0 && isGoalCapReached) {
            return;
        }
        if (delta > 0 && lineupIds.subs.has(playerId) && !lineupIds.starters.has(playerId)) {
            setUsedSubs(prev => {
                const next = new Set(prev);
                next.add(playerId);
                return next;
            });
        }
        if (type === "goals") {
            setPlayerGoals(prev => {
                const nextVal = Math.max(0, (prev[playerId] || 0) + delta);
                const copy = { ...prev };
                if (nextVal === 0) delete copy[playerId];
                else copy[playerId] = nextVal;
                return copy;
            });
        } else {
            setPlayerAssists(prev => {
                const nextVal = Math.max(0, (prev[playerId] || 0) + delta);
                const copy = { ...prev };
                if (nextVal === 0) delete copy[playerId];
                else copy[playerId] = nextVal;
                return copy;
            });
        }
    };

    const toggleSubUsed = (playerId: string) => {
        setUsedSubs(prev => {
            const next = new Set(prev);
            if (next.has(playerId)) next.delete(playerId);
            else next.add(playerId);
            return next;
        });
    };

    const matchdaySquadCount = useMemo(() => {
        const ids = new Set<string>([...lineupIds.starters, ...lineupIds.subs, ...Object.keys(playerGoals), ...Object.keys(playerAssists)]);
        return ids.size;
    }, [lineupIds, playerGoals, playerAssists]);

    const sortedFilteredPlayers = useMemo(() => {
        return players
            .filter(p => {
                const fullName = `${p.first_name || ""} ${p.last_name || ""} ${p.nickname || ""}`.toLowerCase();
                if (search.trim()) {
                    return fullName.includes(search.trim().toLowerCase());
                }
                if (filterTab === "active") {
                    const hasStat = (playerGoals[p.id] || 0) > 0 || (playerAssists[p.id] || 0) > 0;
                    const inLineup = lineupIds.starters.has(p.id) || lineupIds.subs.has(p.id);
                    return hasStat || inLineup;
                }
                return true;
            })
            .sort((a, b) => {
                // Sort Starters first (in formation slot order), then Subs, then others
                const aIsStarter = lineupIds.starters.has(a.id);
                const bIsStarter = lineupIds.starters.has(b.id);
                if (aIsStarter && !bIsStarter) return -1;
                if (!aIsStarter && bIsStarter) return 1;
                if (aIsStarter && bIsStarter) {
                    return lineupIds.starterOrder.indexOf(a.id) - lineupIds.starterOrder.indexOf(b.id);
                }
                const aIsSub = lineupIds.subs.has(a.id);
                const bIsSub = lineupIds.subs.has(b.id);
                if (aIsSub && !bIsSub) return -1;
                if (!aIsSub && bIsSub) return 1;
                return (a.last_name || "").localeCompare(b.last_name || "");
            });
    }, [players, search, filterTab, playerGoals, playerAssists, lineupIds]);

    const handleSaveAll = async () => {
        if (!match) return;
        if (clubExpectedGoals !== null && totalAssignedGoals > clubExpectedGoals) {
            alert(
                `You have ${totalAssignedGoals} goals assigned, which is more than ${clubName}'s ${clubExpectedGoals} goals in the scoreline. Remove ${totalAssignedGoals - clubExpectedGoals} assigned goal(s) or update the scoreline first.`
            );
            return;
        }
        setIsSaving(true);
        try {
            const hTrim = homeGoals.trim();
            const aTrim = awayGoals.trim();
            const newScoreline = (hTrim !== "" && aTrim !== "")
                ? buildMatchScoreline(
                      hTrim,
                      aTrim,
                      showPenalties ? homePens.trim() : "",
                      showPenalties ? awayPens.trim() : ""
                  )
                : "";

            // Update usedSubstitutes inside [Lineup: {...}] if a lineup exists in matches.notes
            const { data: freshMatchRow } = await supabase
                .from("matches")
                .select("notes")
                .eq("id", match.id)
                .single();

            if (freshMatchRow?.notes) {
                const extracted = extractLineupFromRawNotes(freshMatchRow.notes);
                if (extracted.parsedLineup) {
                    const updatedUsedSubs = new Set<string>(
                        Array.from(usedSubs).filter(pid => lineupIds.subs.has(pid) && !lineupIds.starters.has(pid))
                    );
                    lineupIds.subs.forEach(pid => {
                        if (!lineupIds.starters.has(pid) && ((playerGoals[pid] || 0) > 0 || (playerAssists[pid] || 0) > 0)) {
                            updatedUsedSubs.add(pid);
                        }
                    });
                    const cleanedSubstitutions = Array.isArray(extracted.parsedLineup.substitutions)
                        ? extracted.parsedLineup.substitutions.filter(
                              (s: any) => Boolean(s?.subId) && lineupIds.subs.has(s.subId) && !lineupIds.starters.has(s.subId)
                          )
                        : [];
                    const updatedLineup = {
                        ...extracted.parsedLineup,
                        usedSubstitutes: Array.from(updatedUsedSubs),
                        substitutions: cleanedSubstitutions
                    };
                    const newNotes = extracted.cleanNotes
                        ? `[Lineup: ${JSON.stringify(updatedLineup)}]\n${extracted.cleanNotes}`
                        : `[Lineup: ${JSON.stringify(updatedLineup)}]`;
                    await supabase.from("matches").update({ notes: newNotes }).eq("id", match.id);
                }
            }

            // Fetch existing match_player_stats for this match
            const { data: existingRows } = await supabase
                .from("match_player_stats")
                .select("*")
                .eq("match_id", match.id);

            const rows = existingRows || [];
            const hasSavedLineup = lineupIds.starters.size > 0 || lineupIds.subs.size > 0;
            const allPlayerIdsToTouch = new Set<string>([
                ...rows.map((r: any) => r.player_id),
                ...Object.keys(playerGoals),
                ...Object.keys(playerAssists),
                ...Array.from(lineupIds.subs)
            ]);

            for (const pid of allPlayerIdsToTouch) {
                if (!pid) continue;
                const g = playerGoals[pid] || 0;
                const a = playerAssists[pid] || 0;
                const existing = rows.find((r: any) => r.player_id === pid);
                const isStarter = lineupIds.starters.has(pid);
                const isSub = lineupIds.subs.has(pid) && !isStarter;
                const isSubUsed = isSub && (usedSubs.has(pid) || g > 0 || a > 0);

                if (existing) {
                    const hasCards = (Number(existing.yellow_cards) || 0) > 0 || (Number(existing.red_cards) || 0) > 0;
                    if (hasSavedLineup && !isStarter && !isSub && g === 0 && a === 0 && !hasCards) {
                        await supabase
                            .from("match_player_stats")
                            .delete()
                            .eq("id", existing.id);
                        continue;
                    }
                    const updatePayload: Record<string, any> = { goals: g, assists: a };
                    if (isSub) {
                        updatePayload.participation_type = isSubUsed ? "SUB" : "UNUSED_SUB";
                        updatePayload.minutes_played = isSubUsed ? (Number(existing.minutes_played) > 0 ? Number(existing.minutes_played) : 30) : 0;
                    }
                    await supabase
                        .from("match_player_stats")
                        .update(updatePayload)
                        .eq("id", existing.id);
                } else if (g > 0 || a > 0 || isSubUsed) {
                    await supabase
                        .from("match_player_stats")
                        .insert([{
                            match_id: match.id,
                            player_id: pid,
                            goals: g,
                            assists: a,
                            yellow_cards: 0,
                            red_cards: 0,
                            minutes_played: isSub ? 30 : 90,
                            participation_type: isSub ? "SUB" : "STARTER"
                        }]);
                }
            }

            const manualGoalsToSave = [...extraManualGoals];
            if (ownGoals > 0) {
                manualGoalsToSave.push({ rawName: "Own Goal", count: ownGoals });
            }

            await syncMatchGoalsAndAssistsEverywhere(match.id, {
                overrideScoreline: newScoreline,
                manualGoalTokens: manualGoalsToSave,
                manualAssistTokens: extraManualAssists
            });

            onSaved();
            onClose();
        } catch (err: any) {
            alert("Failed to save result and scorers: " + err.message);
        } finally {
            setIsSaving(false);
        }
    };

    if (!match) return null;

    return (
        <Dialog open={isOpen} onOpenChange={(open) => { if (!open) onClose(); }}>
            <DialogContent className="sm:max-w-[600px] bg-surface-1 border-border text-foreground max-h-[90dvh] z-[60] flex flex-col p-0 overflow-hidden">
                <DialogHeader className="p-4 sm:p-5 pb-3 border-b border-border bg-surface-2/50 shrink-0">
                    <div className="flex flex-wrap items-center justify-between gap-2 pr-6">
                        <DialogTitle className="text-base sm:text-lg font-bold flex items-center gap-2">
                            <Trophy className="h-4 w-4 sm:h-5 sm:w-5 text-emerald-500 shrink-0" />
                            <span>Log Result, Goals & Assists</span>
                        </DialogTitle>
                        <Button asChild variant="outline" size="sm" className="h-7 text-[11px] sm:text-xs bg-surface-1 border-border px-2.5">
                            <Link href={`/matchday-xi?match=${match.id}`}>
                                <Users className="h-3.5 w-3.5 mr-1 text-brand" /> Matchday Planner
                            </Link>
                        </Button>
                    </div>
                    <DialogDescription className="text-[11px] sm:text-xs text-muted-foreground">
                        Changes here automatically sync with <strong>Matchday Planner</strong> and <strong>Squad Player Stats</strong>.
                    </DialogDescription>
                </DialogHeader>

                <div className="flex-1 overflow-y-auto p-3.5 sm:p-5 space-y-4 sm:space-y-5">
                    {/* 1. Scoreline Section */}
                    <div className="bg-surface-2 border border-border rounded-xl p-3 sm:p-4 space-y-2.5 sm:space-y-3">
                        <div className="flex items-center justify-between">
                            <span className="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Final Scoreline</span>
                            {(homeGoals !== "" || awayGoals !== "") && (
                                <button
                                    type="button"
                                    onClick={() => { setHomeGoals(""); setAwayGoals(""); setHomePens(""); setAwayPens(""); }}
                                    className="text-[10px] sm:text-[11px] text-amber-700 dark:text-amber-400 hover:underline font-semibold"
                                >
                                    Clear Score (Mark as Upcoming)
                                </button>
                            )}
                        </div>

                        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 sm:gap-3">
                            <div className="text-right min-w-0">
                                <div className={`text-xs sm:text-sm font-bold truncate ${isHome ? "text-emerald-700 dark:text-emerald-400" : "text-foreground"}`}>
                                    {homeTeamName}
                                </div>
                                <div className="text-[10px] text-muted-foreground uppercase">Home</div>
                            </div>

                            <div className="flex items-center gap-1.5 sm:gap-2">
                                <Input
                                    type="number"
                                    min={0}
                                    max={30}
                                    placeholder="-"
                                    value={homeGoals}
                                    onChange={(e) => setHomeGoals(e.target.value)}
                                    className="w-12 sm:w-14 h-10 sm:h-11 text-center text-base sm:text-lg font-black bg-surface-1 border-border px-1"
                                />
                                <span className="text-muted-foreground font-bold text-base sm:text-lg">:</span>
                                <Input
                                    type="number"
                                    min={0}
                                    max={30}
                                    placeholder="-"
                                    value={awayGoals}
                                    onChange={(e) => setAwayGoals(e.target.value)}
                                    className="w-12 sm:w-14 h-10 sm:h-11 text-center text-base sm:text-lg font-black bg-surface-1 border-border px-1"
                                />
                            </div>

                            <div className="text-left min-w-0">
                                <div className={`text-xs sm:text-sm font-bold truncate ${!isHome ? "text-emerald-700 dark:text-emerald-400" : "text-foreground"}`}>
                                    {awayTeamName}
                                </div>
                                <div className="text-[10px] text-muted-foreground uppercase">Away</div>
                            </div>
                        </div>

                        {/* Cup / Tied Match Penalty Shootout Section */}
                        {isTiedRegulation && (
                            showPenalties ? (
                                <div className="pt-2.5 border-t border-border/70 space-y-2">
                                    <div className="flex items-center justify-between gap-2">
                                        <span className="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400">
                                            Penalty Shootout
                                        </span>
                                        <div className="flex items-center gap-2">
                                            {livePenaltyOutcome === "Win" && (
                                                <span className="text-[10px] sm:text-[11px] font-extrabold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30">
                                                    Win on Penalties
                                                </span>
                                            )}
                                            {livePenaltyOutcome === "Loss" && (
                                                <span className="text-[10px] sm:text-[11px] font-extrabold px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-700 dark:text-rose-400 border border-rose-500/30">
                                                    Loss on Penalties
                                                </span>
                                            )}
                                            {livePenaltyOutcome === "Draw" && (
                                                <span className="text-[10px] sm:text-[11px] font-bold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-400 border border-amber-500/30">
                                                    Tied — enter winning pen score
                                                </span>
                                            )}
                                            {(homePens !== "" || awayPens !== "") ? (
                                                <button
                                                    type="button"
                                                    onClick={() => { setHomePens(""); setAwayPens(""); }}
                                                    className="text-[10px] text-muted-foreground hover:text-foreground underline font-semibold"
                                                >
                                                    Clear Pens
                                                </button>
                                            ) : !isCupCompetition(match?.competition) ? (
                                                <button
                                                    type="button"
                                                    onClick={() => setShowPenalties(false)}
                                                    className="text-[10px] text-muted-foreground hover:text-foreground underline font-semibold"
                                                >
                                                    Hide
                                                </button>
                                            ) : null}
                                        </div>
                                    </div>
                                    <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 sm:gap-3">
                                        <div className="text-right text-[11px] font-semibold text-muted-foreground truncate">
                                            {homeTeamName} Pens
                                        </div>
                                        <div className="flex items-center gap-1.5 sm:gap-2">
                                            <Input
                                                type="number"
                                                min={0}
                                                max={30}
                                                placeholder="P"
                                                value={homePens}
                                                onChange={(e) => setHomePens(e.target.value)}
                                                className="w-12 sm:w-14 h-9 text-center text-sm sm:text-base font-black bg-surface-1 border-amber-500/40 px-1"
                                            />
                                            <span className="text-muted-foreground font-bold text-sm">:</span>
                                            <Input
                                                type="number"
                                                min={0}
                                                max={30}
                                                placeholder="P"
                                                value={awayPens}
                                                onChange={(e) => setAwayPens(e.target.value)}
                                                className="w-12 sm:w-14 h-9 text-center text-sm sm:text-base font-black bg-surface-1 border-amber-500/40 px-1"
                                            />
                                        </div>
                                        <div className="text-left text-[11px] font-semibold text-muted-foreground truncate">
                                            {awayTeamName} Pens
                                        </div>
                                    </div>
                                </div>
                            ) : (
                                <div className="pt-1 text-center">
                                    <button
                                        type="button"
                                        onClick={() => setShowPenalties(true)}
                                        className="text-[11px] font-bold text-amber-700 dark:text-amber-400 hover:underline"
                                    >
                                        + Decided on Penalties? Log penalty shootout score
                                    </button>
                                </div>
                            )
                        )}

                        {/* Scoreline vs Logged Goals Validation (#20) */}
                        {clubExpectedGoals !== null && (
                            <div className={`flex flex-wrap items-center justify-between gap-1 px-2.5 sm:px-3 py-1.5 rounded-lg text-[11px] sm:text-xs font-semibold border ${
                                isOverGoalCap
                                    ? "bg-rose-100 dark:bg-rose-500/15 border-rose-400 dark:border-rose-500/35 text-rose-900 dark:text-rose-300"
                                    : totalAssignedGoals === clubExpectedGoals
                                      ? "bg-emerald-100/90 dark:bg-emerald-500/15 border-emerald-400/70 dark:border-emerald-500/30 text-emerald-900 dark:text-emerald-300"
                                      : "bg-amber-100 dark:bg-amber-500/15 border-amber-400 dark:border-amber-500/30 text-amber-900 dark:text-amber-300"
                            }`}>
                                <span className="flex items-center gap-1.5">
                                    {totalAssignedGoals === clubExpectedGoals ? (
                                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                                    ) : (
                                        <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                                    )}
                                    <span>
                                        Goals Assigned: <strong>{totalAssignedGoals} / {clubExpectedGoals}</strong>
                                        {isOverGoalCap && (
                                            <span className="ml-1.5 font-bold">
                                                — remove {totalAssignedGoals - clubExpectedGoals} excess goal{totalAssignedGoals - clubExpectedGoals === 1 ? "" : "s"} to save
                                            </span>
                                        )}
                                    </span>
                                </span>
                                <span className="text-[10px] sm:text-[11px] opacity-85">
                                    Assists: <strong>{totalAssignedAssists}</strong>
                                </span>
                            </div>
                        )}
                    </div>

                    {/* 2. Scorers & Assists Picker */}
                    <div className="space-y-3">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <div className="grid grid-cols-2 sm:flex items-center gap-1 bg-surface-2 p-1 rounded-lg border border-border">
                                <button
                                    type="button"
                                    onClick={() => setFilterTab("active")}
                                    className={`px-2 py-1 rounded text-[11px] sm:text-xs font-semibold transition-colors ${
                                        filterTab === "active"
                                            ? "bg-brand text-brand-foreground shadow-sm"
                                            : "text-muted-foreground hover:text-foreground"
                                    }`}
                                >
                                    Matchday Planner ({matchdaySquadCount})
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setFilterTab("all")}
                                    className={`px-2 py-1 rounded text-[11px] sm:text-xs font-semibold transition-colors ${
                                        filterTab === "all"
                                            ? "bg-brand text-brand-foreground shadow-sm"
                                            : "text-muted-foreground hover:text-foreground"
                                    }`}
                                >
                                    Full Squad ({players.length})
                                </button>
                            </div>

                            <div className="relative flex-1 sm:max-w-[210px]">
                                <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-muted-foreground" />
                                <Input
                                    placeholder="Search player..."
                                    value={search}
                                    onChange={(e) => setSearch(e.target.value)}
                                    className="pl-8 h-8 text-xs bg-surface-2 border-border"
                                />
                            </div>
                        </div>

                        {isLoading ? (
                            <div className="py-10 text-center text-xs text-muted-foreground">Loading Matchday Planner &amp; match stats...</div>
                        ) : (
                            <div className="border border-border rounded-xl divide-y divide-border max-h-[290px] overflow-y-auto bg-surface-2/30">
                                {sortedFilteredPlayers.length === 0 && filterTab === "active" && !search.trim() ? (
                                    <div className="p-6 text-center space-y-2.5">
                                        <p className="text-xs font-medium text-muted-foreground">
                                            No Matchday Planner has been saved for this match yet.
                                        </p>
                                        <div className="flex flex-wrap items-center justify-center gap-2">
                                            <Button asChild size="sm" variant="outline" className="h-7 text-xs">
                                                <Link href={`/matchday-xi?match=${match.id}`}>
                                                    <Users className="h-3.5 w-3.5 mr-1.5 text-brand" />
                                                    Set Matchday Planner First
                                                </Link>
                                            </Button>
                                            <Button
                                                type="button"
                                                size="sm"
                                                variant="secondary"
                                                className="h-7 text-xs"
                                                onClick={() => setFilterTab("all")}
                                            >
                                                Or Pick From Full Squad
                                            </Button>
                                        </div>
                                    </div>
                                ) : null}
                                {sortedFilteredPlayers.map((p) => {
                                    const g = playerGoals[p.id] || 0;
                                    const a = playerAssists[p.id] || 0;
                                    const isStarter = lineupIds.starters.has(p.id);
                                    const isSub = lineupIds.subs.has(p.id);
                                    const isSubUsed = isSub && !isStarter && (usedSubs.has(p.id) || g > 0 || a > 0);

                                    return (
                                        <div
                                            key={p.id}
                                            className={`flex items-center justify-between px-2.5 sm:px-3.5 py-2.5 text-xs sm:text-sm transition-colors ${
                                                g > 0 || a > 0 ? "bg-emerald-500/5" : "hover:bg-surface-2/60"
                                            }`}
                                        >
                                            <div className="flex items-center gap-1.5 min-w-0 pr-1.5">
                                                <span className="font-semibold text-foreground truncate">
                                                    {p.first_name} {p.last_name}
                                                </span>
                                                <span className="text-[9px] sm:text-[10px] text-muted-foreground uppercase font-bold shrink-0">{p.position}</span>
                                                {isStarter && (
                                                    <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-emerald-100/90 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border border-emerald-400/70 dark:border-emerald-500/30 shrink-0">
                                                        XI
                                                    </span>
                                                )}
                                                {!isStarter && isSub && (
                                                    <button
                                                        type="button"
                                                        onClick={() => toggleSubUsed(p.id)}
                                                        title="Click to toggle whether this substitute came onto the pitch"
                                                        className={`text-[9px] font-bold px-1.5 py-0.5 rounded border transition-colors shrink-0 ${
                                                            isSubUsed
                                                                ? "bg-sky-500 text-white border-sky-600 shadow-xs"
                                                                : "bg-surface-1 text-muted-foreground border-border hover:border-sky-400/60 hover:text-sky-600 dark:hover:text-sky-400"
                                                        }`}
                                                    >
                                                        {isSubUsed ? "SUB: USED ✓" : "SUB: UNUSED"}
                                                    </button>
                                                )}
                                            </div>

                                            <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
                                                {/* Goals Stepper */}
                                                <div className="flex items-center gap-0.5 sm:gap-1">
                                                    <span className="text-[10px] sm:text-[11px] text-muted-foreground">⚽</span>
                                                    <div className="flex items-center bg-surface-1 border border-border rounded-full overflow-hidden">
                                                        <button
                                                            type="button"
                                                            onClick={() => adjustPlayerStat(p.id, "goals", -1)}
                                                            className="px-1.5 sm:px-2 py-1 hover:bg-surface-2 text-muted-foreground hover:text-foreground"
                                                        >
                                                            <Minus className="h-3 w-3" />
                                                        </button>
                                                        <span className={`w-5 sm:w-6 text-center text-xs font-bold tabular-nums ${g > 0 ? "text-emerald-700 dark:text-emerald-400" : "text-muted-foreground"}`}>
                                                            {g}
                                                        </span>
                                                        <button
                                                            type="button"
                                                            disabled={isGoalCapReached}
                                                            title={isGoalCapReached ? `All ${clubExpectedGoals} goals from the scoreline are already assigned` : "Add goal"}
                                                            onClick={() => adjustPlayerStat(p.id, "goals", 1)}
                                                            className="px-1.5 sm:px-2 py-1 hover:bg-surface-2 text-muted-foreground hover:text-foreground disabled:opacity-30 disabled:pointer-events-none"
                                                        >
                                                            <Plus className="h-3 w-3" />
                                                        </button>
                                                    </div>
                                                </div>

                                                {/* Assists Stepper */}
                                                <div className="flex items-center gap-0.5 sm:gap-1">
                                                    <span className="text-[10px] sm:text-[11px] text-muted-foreground">👟</span>
                                                    <div className="flex items-center bg-surface-1 border border-border rounded-full overflow-hidden">
                                                        <button
                                                            type="button"
                                                            onClick={() => adjustPlayerStat(p.id, "assists", -1)}
                                                            className="px-1.5 sm:px-2 py-1 hover:bg-surface-2 text-muted-foreground hover:text-foreground"
                                                        >
                                                            <Minus className="h-3 w-3" />
                                                        </button>
                                                        <span className={`w-5 sm:w-6 text-center text-xs font-bold tabular-nums ${a > 0 ? "text-sky-700 dark:text-sky-400" : "text-muted-foreground"}`}>
                                                            {a}
                                                        </span>
                                                        <button
                                                            type="button"
                                                            onClick={() => adjustPlayerStat(p.id, "assists", 1)}
                                                            className="px-1.5 sm:px-2 py-1 hover:bg-surface-2 text-muted-foreground hover:text-foreground"
                                                        >
                                                            <Plus className="h-3 w-3" />
                                                        </button>
                                                    </div>
                                                </div>
                                            </div>
                                        </div>
                                    );
                                })}

                                {/* Any unmatched / trialist goal entries so they are never hidden */}
                                {extraManualGoals.map((mg) => (
                                    <div
                                        key={`manual-goal-${mg.rawName}`}
                                        className="flex items-center justify-between px-2.5 sm:px-3.5 py-2.5 text-xs sm:text-sm bg-amber-500/10"
                                    >
                                        <div className="flex items-center gap-2 min-w-0 pr-2">
                                            <span className="font-semibold text-foreground truncate">{mg.rawName}</span>
                                            <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-500/30 shrink-0">
                                                UNLINKED / TRIALIST
                                            </span>
                                        </div>
                                        <div className="flex items-center gap-1 shrink-0">
                                            <span className="text-[10px] sm:text-[11px] text-muted-foreground">⚽</span>
                                            <div className="flex items-center bg-surface-1 border border-border rounded-full overflow-hidden">
                                                <button
                                                    type="button"
                                                    onClick={() => adjustManualGoal(mg.rawName, -1)}
                                                    className="px-1.5 sm:px-2 py-1 hover:bg-surface-2 text-muted-foreground hover:text-foreground"
                                                >
                                                    <Minus className="h-3 w-3" />
                                                </button>
                                                <span className="w-5 sm:w-6 text-center text-xs font-bold tabular-nums text-amber-700 dark:text-amber-400">
                                                    {mg.count}
                                                </span>
                                                <button
                                                    type="button"
                                                    disabled={isGoalCapReached}
                                                    onClick={() => adjustManualGoal(mg.rawName, 1)}
                                                    className="px-1.5 sm:px-2 py-1 hover:bg-surface-2 text-muted-foreground hover:text-foreground disabled:opacity-30 disabled:pointer-events-none"
                                                >
                                                    <Plus className="h-3 w-3" />
                                                </button>
                                            </div>
                                        </div>
                                    </div>
                                ))}

                                {/* Own Goal row */}
                                <div className="flex items-center justify-between px-2.5 sm:px-3.5 py-2.5 text-xs sm:text-sm bg-surface-2/40">
                                    <div className="flex items-center gap-2">
                                        <span className="font-semibold text-muted-foreground">Opposition Own Goal (OG)</span>
                                    </div>
                                    <div className="flex items-center gap-1">
                                        <span className="text-[10px] sm:text-[11px] text-muted-foreground">⚽</span>
                                        <div className="flex items-center bg-surface-1 border border-border rounded-full overflow-hidden">
                                            <button
                                                type="button"
                                                onClick={() => setOwnGoals(v => Math.max(0, v - 1))}
                                                className="px-1.5 sm:px-2 py-1 hover:bg-surface-2 text-muted-foreground hover:text-foreground"
                                            >
                                                <Minus className="h-3 w-3" />
                                            </button>
                                            <span className={`w-5 sm:w-6 text-center text-xs font-bold tabular-nums ${ownGoals > 0 ? "text-amber-700 dark:text-amber-400" : "text-muted-foreground"}`}>
                                                {ownGoals}
                                            </span>
                                            <button
                                                type="button"
                                                disabled={isGoalCapReached}
                                                title={isGoalCapReached ? `All ${clubExpectedGoals} goals from the scoreline are already assigned` : "Add own goal"}
                                                onClick={() => { if (!isGoalCapReached) setOwnGoals(v => v + 1); }}
                                                className="px-1.5 sm:px-2 py-1 hover:bg-surface-2 text-muted-foreground hover:text-foreground disabled:opacity-30 disabled:pointer-events-none"
                                            >
                                                <Plus className="h-3 w-3" />
                                            </button>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        )}
                    </div>
                </div>

                <DialogFooter className="p-3.5 sm:p-4 border-t border-border bg-surface-2/60 flex items-center justify-end gap-2 shrink-0">
                    <Button variant="ghost" size="sm" onClick={onClose}>Cancel</Button>
                    <Button
                        size="sm"
                        onClick={handleSaveAll}
                        disabled={isSaving || isOverGoalCap}
                        className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold disabled:opacity-50"
                    >
                        {isSaving ? <RefreshCw className="h-3.5 w-3.5 animate-spin mr-1.5" /> : null}
                        Save Result & Sync Stats
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
