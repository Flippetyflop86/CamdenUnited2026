"use client";

import { useState, useEffect } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { BarChart3, Plus, Minus, Search, Trash2, Filter, RefreshCw, Link as LinkIcon, Check } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useClub } from "@/context/club-context";
import { isFormerPlayer, parsePlayerDeparture } from "@/lib/utils";
import { syncMatchGoalsAndAssistsEverywhere, ensureStatsHydratedFromMatchText, extractLineupFromRawNotes, computeLineupParticipation, parseMatchScoreline } from "@/lib/match-stats-sync";

interface MatchPlayerStat {
    id: string;
    player_id: string;
    goals: number;
    assists: number;
    yellow_cards: number;
    red_cards: number;
    minutes_played: number;
    participation_type?: 'STARTER' | 'SUB' | 'UNUSED_SUB';
    sub_events?: { type: 'on' | 'off'; minute: number }[];
}

export function MatchStatsDialog({ matchId, matchDate, opponent, variant = 'icon' }: { matchId: string, matchDate: string, opponent: string, variant?: 'icon' | 'full' | 'inline' }) {
    const [isOpen, setIsOpen] = useState(false);
    const [players, setPlayers] = useState<any[]>([]);
    const [stats, setStats] = useState<MatchPlayerStat[]>([]);
    const [clubExpectedGoals, setClubExpectedGoals] = useState<number | null>(null);
    const [search, setSearch] = useState("");
    const [squadFilter, setSquadFilter] = useState("All");
    const [isLoading, setIsLoading] = useState(false);
    
    // Auto-Fetch State
    const [isSyncing, setIsSyncing] = useState(false);
    const [syncUrl, setSyncUrl] = useState("");
    const [showSyncInput, setShowSyncInput] = useState(false);

    // Paste Import State
    const [showPasteInput, setShowPasteInput] = useState(false);
    const [pasteText, setPasteText] = useState("");
    const [isParsing, setIsParsing] = useState(false);

    // Matchday XI lineup states
    const [lineupStarters, setLineupStarters] = useState<string[]>([]);
    const [lineupSubs, setLineupSubs] = useState<string[]>([]);
    const [rightPanelTab, setRightPanelTab] = useState<'lineup' | 'all'>('lineup');

    const { settings } = useClub();
    const currentSquads = settings.squads || ["First Team"];

    const handlePasteImport = async () => {
        if (!pasteText.trim()) return;
        setIsParsing(true);
        try {
            const lines = pasteText.split('\n');
            let matchedCount = 0;
            let goalsAdded = 0;
            
            for (const line of lines) {
                const cleanLine = line.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
                const isUnusedSubLine = /\bsub\s+n\b/i.test(line) || /\bunused\b/i.test(line);
                const isUsedSubLine = !isUnusedSubLine && (/\bsub\s+y\b/i.test(line) || /\bsub\b/i.test(line));
                const inferredType: 'STARTER' | 'SUB' | 'UNUSED_SUB' = isUnusedSubLine
                    ? 'UNUSED_SUB'
                    : isUsedSubLine
                    ? 'SUB'
                    : 'STARTER';
                const inferredMins = inferredType === 'UNUSED_SUB' ? 0 : inferredType === 'SUB' ? 30 : 90;

                const findMatchingPlayer = (rowText: string) => {
                    const padded = ` ${rowText} `;
                    // 1. Full name or FirstInitial + LastName or LastName + FirstInitial
                    for (const p of players) {
                        const first = (p.first_name || '').toLowerCase().trim();
                        const last = (p.last_name || '').toLowerCase().trim();
                        if (!first || !last) continue;
                        const fInit = first[0];
                        const lastTokens = last.split(/\s+/);
                        const baseSurname = lastTokens[lastTokens.length - 1];

                        const patterns = [
                            ` ${first} ${last} `,
                            ` ${fInit} ${last} `,
                            ` ${last} ${fInit} `,
                            ` ${fInit} ${baseSurname} `,
                            ` ${baseSurname} ${fInit} `,
                        ];
                        if (patterns.some(pat => padded.includes(pat))) {
                            return p;
                        }
                    }
                    // 2. Unique surname fallback (only when only 1 player has that surname)
                    for (const p of players) {
                        const last = (p.last_name || '').toLowerCase().trim();
                        if (!last) continue;
                        const baseSurname = last.split(/\s+/).pop()!;
                        if (padded.includes(` ${last} `) || padded.includes(` ${baseSurname} `)) {
                            const sameSurnameCount = players.filter(other => {
                                const oLast = (other.last_name || '').toLowerCase().trim();
                                return oLast === last || oLast.split(/\s+/).pop() === baseSurname;
                            }).length;
                            if (sameSurnameCount === 1) {
                                return p;
                            }
                        }
                    }
                    return null;
                };

                const matchedPlayer = findMatchingPlayer(cleanLine);
                if (matchedPlayer) {
                    const p = matchedPlayer;
                    let stat = stats.find(s => s.player_id === p.id);
                    if (!stat) {
                        const newStat = {
                            match_id: matchId,
                            player_id: p.id,
                            goals: 0,
                            assists: 0,
                            yellow_cards: 0,
                            red_cards: 0,
                            minutes_played: inferredMins,
                            participation_type: inferredType,
                            sub_events: [],
                        };
                        const { data } = await supabase.from('match_player_stats').insert([newStat]).select().single();
                        if (data) {
                            stats.push(data);
                            setStats([...stats]);
                            stat = data;
                        }
                    }
                    
                    if (stat) {
                        const goalEmojis = (line.match(/⚽/g) || []).length;
                        let additionalGoals = goalEmojis;

                        const lineLower = line.toLowerCase();
                        if (lineLower.includes('goal')) {
                            const countMatch = line.match(/\((\d+)\)/) || line.match(/goals?\s*(\d+)/i) || line.match(/(\d+)\s*goals?/i);
                            if (countMatch) {
                                additionalGoals = parseInt(countMatch[1]);
                            } else if (additionalGoals === 0) {
                                additionalGoals = 1;
                            }
                        }

                        if (additionalGoals > 0) {
                            await supabase.from('match_player_stats').update({ goals: additionalGoals }).eq('id', stat.id);
                            goalsAdded += additionalGoals;
                        }
                    }
                    
                    matchedCount++;
                }
            }
            alert(`Successfully imported statistics!\n\nAdded/matched ${matchedCount} players.\nGoals logged: ${goalsAdded}.`);
            setPasteText("");
            setShowPasteInput(false);
            await syncMatchesTable(matchId);
            fetchData();
        } catch (e: any) {
            alert("Parsing failed: " + e.message);
        } finally {
            setIsParsing(false);
        }
    };

    useEffect(() => {
        if (isOpen || variant === 'inline') {
            fetchData();
        }
    }, [isOpen, matchId, variant]);

    const fetchData = async () => {
        setIsLoading(true);
        // Fetch all players
        const { data: pData } = await supabase.from('players').select('id, first_name, last_name, position, squad, notes, nickname, use_nickname').order('last_name');
        if (pData) setPlayers(pData);

        // Fetch raw notes & existing text scorers of the match
        const { data: matchData } = await supabase.from('matches').select('notes, goalscorers, assists, scoreline, is_home').eq('id', matchId).single();
        const parsedScore = matchData?.scoreline
            ? parseMatchScoreline(matchData.scoreline, Boolean(matchData.is_home))
            : null;
        setClubExpectedGoals(parsedScore ? parsedScore.clubGoals : null);
        if (matchData && (matchData.goalscorers || matchData.assists) && pData) {
            await ensureStatsHydratedFromMatchText(matchId, matchData.goalscorers, matchData.assists, pData);
        }

        // Fetch existing stats for this match
        let currentStats: MatchPlayerStat[] = [];
        const { data: sData } = await supabase.from('match_player_stats').select('*').eq('match_id', matchId);
        if (sData) currentStats = sData;

        if (matchData?.notes) {
            const rawNotes = matchData.notes;
            if (rawNotes.includes("[Lineup: ")) {
                const { parsedLineup: parsed } = extractLineupFromRawNotes(rawNotes);
                if (parsed) {
                    const startersList: string[] = [];
                    if (parsed.starters) {
                        Object.values(parsed.starters).forEach((id: any) => {
                            if (id) startersList.push(id);
                        });
                    }
                    setLineupStarters(startersList);

                    const subsList: string[] = [];
                    if (parsed.substitutes && Array.isArray(parsed.substitutes)) {
                        parsed.substitutes.forEach((id: any) => {
                            if (id) subsList.push(id);
                        });
                    }
                    setLineupSubs(subsList);

                    const participationMap = computeLineupParticipation(parsed);
                    const missingStats: any[] = [];
                    let updatedExisting = false;

                    for (const [pId, pPart] of participationMap.entries()) {
                        const existing = currentStats.find(s => s.player_id === pId);
                        if (!existing) {
                            missingStats.push({
                                match_id: matchId,
                                player_id: pId,
                                goals: pPart.goals || 0,
                                assists: pPart.assists || 0,
                                yellow_cards: pPart.yellowCards || 0,
                                red_cards: pPart.redCards || 0,
                                minutes_played: pPart.minutesPlayed,
                                participation_type: pPart.participationType,
                                sub_events: pPart.subEvents,
                            });
                        } else if (
                            pPart.participationType !== 'UNUSED_SUB' &&
                            (!existing.participation_type || existing.participation_type === 'UNUSED_SUB')
                        ) {
                            const nextMins = existing.minutes_played && existing.minutes_played > 0 ? existing.minutes_played : pPart.minutesPlayed;
                            await supabase
                                .from('match_player_stats')
                                .update({
                                    participation_type: pPart.participationType,
                                    minutes_played: nextMins,
                                    sub_events: pPart.subEvents,
                                })
                                .eq('id', existing.id);
                            existing.participation_type = pPart.participationType;
                            existing.minutes_played = nextMins;
                            existing.sub_events = pPart.subEvents;
                            updatedExisting = true;
                        }
                    }

                    if (missingStats.length > 0) {
                        const { data: insertedStats } = await supabase.from('match_player_stats').insert(missingStats).select();
                        if (insertedStats) {
                            currentStats = [...currentStats, ...insertedStats];
                            await syncMatchesTable(matchId);
                        }
                    } else if (updatedExisting) {
                        await syncMatchesTable(matchId);
                    }

                    setRightPanelTab('lineup');
                }
            } else {
                setRightPanelTab('all');
            }
        } else {
            setRightPanelTab('all');
        }
        setStats(currentStats);
        setIsLoading(false);
    };

    const addAllStarters = async () => {
        setIsLoading(true);
        const newStats = [];
        for (const sId of lineupStarters) {
            if (!stats.find(s => s.player_id === sId)) {
                newStats.push({ match_id: matchId, player_id: sId, goals: 0, assists: 0, yellow_cards: 0, red_cards: 0, minutes_played: 90, participation_type: 'STARTER' as const });
            }
        }
        if (newStats.length > 0) {
            const { data, error } = await supabase.from('match_player_stats').insert(newStats).select();
            if (error) {
                alert("Error adding starters: " + error.message);
            } else if (data) {
                setStats(prev => [...prev, ...data]);
                await syncMatchesTable(matchId);
            }
        }
        setIsLoading(false);
    };

    const syncMatchesTable = async (mId: string) => {
        await syncMatchGoalsAndAssistsEverywhere(mId);
    };

    const addPlayerToMatch = async (playerId: string) => {
        if (stats.find(s => s.player_id === playerId)) return;
        
        // Optimistic insert
        const newStat = { match_id: matchId, player_id: playerId, goals: 0, assists: 0, yellow_cards: 0, red_cards: 0, minutes_played: 90, participation_type: 'STARTER', sub_events: [] };
        const { data, error } = await supabase.from('match_player_stats').insert([newStat]).select().single();
        
        if (error) {
            alert("Error adding player: " + error.message);
        } else if (data) {
            setStats(prev => [...prev, data]);
            await syncMatchesTable(matchId);
        }
    };

    const updateParticipation = async (statId: string, participation_type: 'STARTER' | 'SUB' | 'UNUSED_SUB') => {
        const stat = stats.find(s => s.id === statId);
        if (!stat) return;
        
        let newMinutes = 0;
        if (participation_type === 'STARTER') newMinutes = 90;
        if (participation_type === 'UNUSED_SUB') newMinutes = 0;
        
        setStats(prev => prev.map(s => s.id === statId ? { ...s, participation_type, sub_events: [], minutes_played: newMinutes } : s));
        
        const { error } = await supabase.from('match_player_stats')
            .update({ participation_type, sub_events: [], minutes_played: newMinutes })
            .eq('id', statId);
            
        if (error) { alert(error.message); fetchData(); }
    };
    
    const updateSubEvent = async (statId: string, type: 'on'|'off', val: string) => {
        const stat = stats.find(s => s.id === statId);
        if (!stat) return;
        
        const minute = val === '' ? null : parseInt(val);
        if (val !== '' && (isNaN(minute!) || minute! < 0 || minute! > 120)) return; 
        
        let events = [...(stat.sub_events || [])];
        const existingIdx = events.findIndex(e => e.type === type);
        
        if (minute === null) {
            if (existingIdx >= 0) events.splice(existingIdx, 1);
        } else {
            if (existingIdx >= 0) events[existingIdx].minute = minute;
            else events.push({ type, minute });
        }
        
        let calculatedMinutes = 0;
        const onEvent = events.find(e => e.type === 'on')?.minute;
        const offEvent = events.find(e => e.type === 'off')?.minute;
        
        if (stat.participation_type === 'STARTER') {
            calculatedMinutes = offEvent !== undefined ? offEvent : 90;
        } else if (stat.participation_type === 'SUB') {
            if (onEvent !== undefined) {
                calculatedMinutes = offEvent !== undefined ? offEvent - onEvent : 90 - onEvent;
            } else {
                calculatedMinutes = 0; 
            }
        }
        
        calculatedMinutes = Math.max(0, calculatedMinutes);
        
        setStats(prev => prev.map(s => s.id === statId ? { ...s, sub_events: events, minutes_played: calculatedMinutes } : s));
        
        const { error } = await supabase.from('match_player_stats')
            .update({ sub_events: events, minutes_played: calculatedMinutes })
            .eq('id', statId);
            
        if (error) { alert(error.message); fetchData(); }
    };

    const updateStat = async (statId: string, field: string, increment: number) => {
        const stat = stats.find(s => s.id === statId);
        if (!stat) return;
        if (field === 'goals' && increment > 0 && clubExpectedGoals !== null) {
            const totalGoals = stats.reduce((acc, s) => acc + (Number(s.goals) || 0), 0);
            if (totalGoals >= clubExpectedGoals) {
                alert(`All ${clubExpectedGoals} goals from your scoreline are already assigned. Remove a goal from another player or update the scoreline first.`);
                return;
            }
        }
        
        const newValue = Math.max(0, (stat as any)[field] + increment);
        
        // Optimistic UI
        setStats(prev => prev.map(s => s.id === statId ? { ...s, [field]: newValue } : s));

        const { error } = await supabase.from('match_player_stats').update({ [field]: newValue }).eq('id', statId);
        if (error) {
            alert("Error updating stat: " + error.message);
            fetchData(); // Revert
        } else {
            await syncMatchesTable(matchId);
        }
    };

    const removePlayerFromMatch = async (statId: string) => {
        if (!confirm("Remove this player from the match stats?")) return;
        
        setStats(prev => prev.filter(s => s.id !== statId));
        
        const { error } = await supabase.from('match_player_stats').delete().eq('id', statId);
        if (error) {
            alert("Error removing player: " + error.message);
            fetchData();
        } else {
            await syncMatchesTable(matchId);
        }
    };

    const handleAutoSync = async () => {
        if (!syncUrl.trim()) return;
        setIsSyncing(true);
        try {
            const res = await fetch('/api/sync-match-stats', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ url: syncUrl, matchId, clubName: "ClubFlow" })
            });
            const data = await res.json();
            
            if (!res.ok || !data.success) {
                alert(data.error || "Failed to auto-sync match stats.");
                setIsSyncing(false);
                return;
            }

            if (data.stats && data.stats.length > 0) {
                // Delete existing stats to prevent duplicates? Or just insert new ones?
                // For safety, let's insert and ignore duplicates if they exist, or just insert all
                const { error } = await supabase.from('match_player_stats').insert(data.stats);
                if (error) alert("Error saving synced stats: " + error.message);
                else {
                    alert(`Successfully synced ${data.stats.length} players from the link!`);
                    setShowSyncInput(false);
                    await syncMatchesTable(matchId);
                    fetchData();
                }
            } else {
                alert("No players matched from the page. Ensure the URL is a Match Details page with lineups/goalscorers.");
            }
        } catch (error: any) {
            alert("Sync error: " + error.message);
        } finally {
            setIsSyncing(false);
        }
    };

    const positionOrder: Record<string, number> = {
        'GK': 1, 'RB': 2, 'CB': 3, 'LB': 4, 'RWB': 5, 'LWB': 6, 'DEF': 7,
        'CDM': 8, 'CM': 9, 'CAM': 10, 'RM': 11, 'LM': 12, 'MID': 13,
        'RW': 14, 'LW': 15, 'CF': 16, 'ST': 17, 'FWD': 18
    };

    const SQUAD_LABELS: Record<string, string> = { firstTeam: "First Team", midweek: "Midweek", youth: "Youth" };

    const availablePlayers = players
        .filter(p => !stats.find(s => s.player_id === p.id))
        .filter(p => {
            if (!isFormerPlayer(p)) return true;
            if (search.trim().length > 0) return true;
            const dep = parsePlayerDeparture(p);
            if (matchDate && dep.departureDate && matchDate <= dep.departureDate) return true;
            return false;
        })
        .filter(p => search === "" || `${p.first_name} ${p.last_name}`.toLowerCase().includes(search.toLowerCase()))
        .filter(p => {
            const mappedSquad = SQUAD_LABELS[p.squad] || p.squad;
            return squadFilter === "All" || mappedSquad === squadFilter;
        })
        .sort((a, b) => {
            const orderA = positionOrder[a.position] || 99;
            const orderB = positionOrder[b.position] || 99;
            if (orderA !== orderB) return orderA - orderB;
            return a.last_name.localeCompare(b.last_name);
        });

    if (variant === 'inline') {
        return (
            <Card className="border-slate-200 shadow-sm overflow-hidden flex flex-col bg-slate-50">
                <CardHeader className="shrink-0 pb-4 border-b bg-white">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                        <div>
                            <CardTitle className="text-xl font-bold">Squad Player Stats</CardTitle>
                            <p className="text-sm text-slate-500">
                                {new Date(matchDate).toLocaleDateString()} vs {opponent}
                            </p>
                        </div>
                        <div className="flex flex-col items-end gap-2">
                            {showSyncInput ? (
                                <div className="flex items-center gap-2">
                                    <Input 
                                        placeholder="Paste Match URL..." 
                                        value={syncUrl}
                                        onChange={(e) => setSyncUrl(e.target.value)}
                                        className="h-8 text-xs w-64 bg-white"
                                    />
                                    <Button size="sm" onClick={handleAutoSync} disabled={isSyncing} className="h-8 bg-indigo-600 hover:bg-indigo-700">
                                        {isSyncing ? <RefreshCw className="h-3 w-3 animate-spin mr-1" /> : <RefreshCw className="h-3 w-3 mr-1" />}
                                        Fetch
                                    </Button>
                                    <Button size="sm" variant="ghost" onClick={() => setShowSyncInput(false)} className="h-8 px-2 text-slate-400">Cancel</Button>
                                </div>
                            ) : showPasteInput ? (
                                <div className="flex items-center gap-2">
                                    <Input 
                                        placeholder="Paste lineup/report text..." 
                                        value={pasteText}
                                        onChange={(e) => setPasteText(e.target.value)}
                                        className="h-8 text-xs w-64 bg-white"
                                    />
                                    <Button size="sm" onClick={handlePasteImport} disabled={isParsing} className="h-8 bg-emerald-600 hover:bg-emerald-700 text-white">
                                        {isParsing ? <RefreshCw className="h-3 w-3 animate-spin mr-1" /> : null}
                                        Import
                                    </Button>
                                    <Button size="sm" variant="ghost" onClick={() => setShowPasteInput(false)} className="h-8 px-2 text-slate-400">Cancel</Button>
                                </div>
                            ) : (
                                <div className="flex items-center gap-2">
                                    <Button size="sm" variant="outline" onClick={() => setShowSyncInput(true)} className="h-8 text-xs bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-100">
                                        <LinkIcon className="h-3 w-3 mr-1.5" /> Auto-Fetch from URL
                                    </Button>
                                    <Button size="sm" variant="outline" onClick={() => setShowPasteInput(true)} className="h-8 text-xs bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100">
                                        📋 Paste Text List
                                    </Button>
                                </div>
                            )}
                        </div>
                    </div>
                </CardHeader>
                
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 p-6 min-h-[450px]">
                    {/* Left: Players in Match */}
                    <div className="flex flex-col h-[400px] overflow-hidden bg-white border rounded-lg shadow-sm">
                        <div className="p-3 bg-slate-900 text-white font-bold text-sm sticky top-0 z-10 flex justify-between items-center">
                            <span>Players Logged ({stats.length})</span>
                            <span className="text-xs font-normal text-slate-400">All get +1 App</span>
                        </div>
                        <div className="flex-1 overflow-y-auto p-2 space-y-2">
                            {stats.length === 0 ? (
                                <div className="text-center p-6 text-slate-400 text-sm">
                                    No players logged yet.<br/>Select from the right panel.
                                </div>
                            ) : (
                                stats.map(stat => {
                                    const p = players.find(x => x.id === stat.player_id);
                                    if (!p) return null;
                                    return (
                                        <div key={stat.id} className="bg-slate-50 border rounded-lg p-3 text-sm flex flex-col gap-3">
                                            <div className="flex justify-between items-center border-b pb-2 border-slate-200">
                                                <div className="flex items-center gap-2">
                                                    <span className="font-bold text-slate-800">{p.first_name} {p.last_name}</span>
                                                    {stat.participation_type === 'STARTER' && <span className="bg-emerald-100 text-emerald-700 text-[10px] px-1.5 py-0.5 rounded font-bold">STARTER</span>}
                                                    {stat.participation_type === 'SUB' && <span className="bg-blue-100 text-blue-700 text-[10px] px-1.5 py-0.5 rounded font-bold">SUB</span>}
                                                    {stat.participation_type === 'UNUSED_SUB' && <span className="bg-slate-200 text-slate-700 text-[10px] px-1.5 py-0.5 rounded font-bold">UNUSED SUB</span>}
                                                </div>
                                                <button onClick={() => removePlayerFromMatch(stat.id)} className="text-slate-400 hover:text-red-500 transition-colors">
                                                    <Trash2 className="h-4 w-4" />
                                                </button>
                                            </div>
                                            
                                            {/* Sprint 13: Sub controls */}
                                            <div className="flex items-center gap-2 bg-white border border-slate-200 rounded p-1.5 min-h-[40px]">
                                                {stat.participation_type === 'STARTER' && (
                                                    <div className="flex items-center gap-2 text-xs w-full">
                                                        <span className="text-slate-500 font-medium w-8">Off:</span>
                                                        <Input 
                                                            className="w-12 h-6 text-xs px-1 text-center font-bold" 
                                                            placeholder="-" 
                                                            value={stat.sub_events?.find(e => e.type === 'off')?.minute || ''}
                                                            onChange={(e) => updateSubEvent(stat.id, 'off', e.target.value)}
                                                        />
                                                        <span className="font-bold text-slate-800 ml-auto">{stat.minutes_played} mins</span>
                                                    </div>
                                                )}
                                                
                                                {stat.participation_type === 'SUB' && (
                                                    <div className="flex items-center gap-2 text-xs w-full">
                                                        <span className="text-slate-500 font-medium">On:</span>
                                                        <Input 
                                                            className="w-12 h-6 text-xs px-1 text-center font-bold" 
                                                            placeholder="-" 
                                                            value={stat.sub_events?.find(e => e.type === 'on')?.minute || ''}
                                                            onChange={(e) => updateSubEvent(stat.id, 'on', e.target.value)}
                                                        />
                                                        <span className="text-slate-500 font-medium ml-1">Off:</span>
                                                        <Input 
                                                            className="w-12 h-6 text-xs px-1 text-center font-bold" 
                                                            placeholder="-" 
                                                            value={stat.sub_events?.find(e => e.type === 'off')?.minute || ''}
                                                            onChange={(e) => updateSubEvent(stat.id, 'off', e.target.value)}
                                                        />
                                                        <span className="font-bold text-slate-800 ml-auto">{stat.minutes_played} mins</span>
                                                    </div>
                                                )}
                                                
                                                {(!stat.participation_type || stat.participation_type === 'UNUSED_SUB') && (
                                                    <div className="flex items-center justify-between w-full">
                                                        <span className="text-xs font-bold text-slate-400">0 mins</span>
                                                        <Button size="sm" variant="outline" className="h-6 text-[10px] bg-slate-50 hover:bg-slate-100" onClick={() => updateParticipation(stat.id, 'SUB')}>
                                                            Bring On
                                                        </Button>
                                                    </div>
                                                )}
                                                
                                                {(stat.participation_type === 'STARTER' || stat.participation_type === 'SUB') && (
                                                    <Button size="sm" variant="ghost" className="h-6 text-[10px] text-slate-400 hover:text-red-500 px-2 ml-1" onClick={() => updateParticipation(stat.id, 'UNUSED_SUB')}>
                                                        Undo
                                                    </Button>
                                                )}
                                            </div>

                                            <div className="flex justify-between items-center mt-1">
                                                <div className="flex items-center gap-2">
                                                    <span className="w-12 text-xs text-slate-500 font-medium">Goals</span>
                                                    <div className="flex items-center bg-white border rounded-full overflow-hidden">
                                                        <button onClick={() => updateStat(stat.id, 'goals', -1)} className="px-2 py-1 hover:bg-slate-100"><Minus className="h-3 w-3" /></button>
                                                        <span className="w-6 text-center font-bold text-emerald-600">{stat.goals}</span>
                                                        <button onClick={() => updateStat(stat.id, 'goals', 1)} className="px-2 py-1 hover:bg-slate-100"><Plus className="h-3 w-3" /></button>
                                                    </div>
                                                </div>
                                                <div className="flex items-center gap-2">
                                                    <span className="w-12 text-xs text-slate-500 font-medium">Assists</span>
                                                    <div className="flex items-center bg-white border rounded-full overflow-hidden">
                                                        <button onClick={() => updateStat(stat.id, 'assists', -1)} className="px-2 py-1 hover:bg-slate-100"><Minus className="h-3 w-3" /></button>
                                                        <span className="w-6 text-center font-bold text-blue-600">{stat.assists}</span>
                                                        <button onClick={() => updateStat(stat.id, 'assists', 1)} className="px-2 py-1 hover:bg-slate-100"><Plus className="h-3 w-3" /></button>
                                                    </div>
                                                </div>
                                            </div>
                                        </div>
                                    );
                                })
                            )}
                        </div>
                    </div>

                    {/* Right: Available Players */}
                    <div className="flex flex-col h-[400px] overflow-hidden bg-white border rounded-lg shadow-sm">
                        <div className="p-3 bg-slate-100 border-b sticky top-0 z-10 space-y-2">
                            <div className="flex items-center justify-between">
                                <div className="flex bg-slate-200 p-0.5 rounded-lg border border-slate-300">
                                    {(lineupStarters.length > 0 || lineupSubs.length > 0) && (
                                        <button
                                            onClick={() => setRightPanelTab('lineup')}
                                            className={`px-2 py-0.5 text-[10px] font-bold rounded ${rightPanelTab === 'lineup' ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500 hover:text-slate-800'}`}
                                        >
                                            Lineup
                                        </button>
                                    )}
                                    <button
                                        onClick={() => setRightPanelTab('all')}
                                        className={`px-2 py-0.5 text-[10px] font-bold rounded ${rightPanelTab === 'all' ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500 hover:text-slate-800'}`}
                                    >
                                        Squad
                                    </button>
                                </div>
                                {rightPanelTab === 'all' && (
                                    <select 
                                        className="text-[10px] bg-white border border-slate-200 rounded px-1 py-0.5 outline-none font-bold"
                                        value={squadFilter}
                                        onChange={(e) => setSquadFilter(e.target.value)}
                                    >
                                        <option value="All">All Squads</option>
                                        {currentSquads.map((s: string) => (
                                            <option key={s} value={s}>{s}</option>
                                        ))}
                                    </select>
                                )}
                            </div>
                            <div className="relative">
                                <Search className="absolute left-2 top-2 h-4 w-4 text-slate-400" />
                                <Input 
                                    placeholder="Search player..." 
                                    className="pl-8 h-8 text-sm"
                                    value={search}
                                    onChange={e => setSearch(e.target.value)}
                                />
                            </div>
                        </div>
                        <div className="flex-1 overflow-y-auto p-2 space-y-3">
                            {rightPanelTab === 'lineup' ? (
                                <div className="space-y-4 text-left">
                                    {/* Starters Section */}
                                    {lineupStarters.length > 0 && (
                                        <div className="space-y-1.5">
                                            <div className="flex justify-between items-center px-1">
                                                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Starters ({lineupStarters.length})</span>
                                                {lineupStarters.some(sId => !stats.find(s => s.player_id === sId)) && (
                                                    <Button 
                                                        size="sm" 
                                                        variant="ghost" 
                                                        onClick={addAllStarters}
                                                        className="h-6 text-[10px] font-bold text-indigo-600 hover:text-indigo-700 bg-indigo-50 hover:bg-indigo-100 px-2 rounded"
                                                    >
                                                        Add All Starters
                                                    </Button>
                                                )}
                                            </div>
                                            <div className="space-y-1">
                                                {lineupStarters.map(sId => {
                                                    const p = players.find(x => x.id === sId);
                                                    if (!p) return null;
                                                    const isAdded = stats.find(s => s.player_id === sId);
                                                    return (
                                                        <div key={sId} className="flex justify-between items-center p-1.5 bg-slate-50 border border-slate-100 rounded-lg text-xs">
                                                            <div>
                                                                <span className="font-semibold">{p.first_name} {p.last_name}</span>
                                                                <span className="ml-1.5 text-[10px] text-slate-400">{p.position}</span>
                                                            </div>
                                                            {isAdded ? (
                                                                <span className="text-[10px] text-emerald-600 font-semibold flex items-center gap-1 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-100"><Check className="h-3 w-3" /> Starter</span>
                                                            ) : (
                                                                <Button size="sm" variant="outline" className="h-6 text-[10px] bg-white text-emerald-600 border-emerald-200 hover:bg-emerald-50" onClick={() => addPlayerToMatch(sId)}>
                                                                    <Plus className="h-3 w-3 mr-1" /> Add
                                                                </Button>
                                                            )}
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        </div>
                                    )}

                                    {/* Substitutes Section */}
                                    {lineupSubs.length > 0 && (
                                        <div className="space-y-1.5 border-t pt-3">
                                            <div className="px-1">
                                                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Substitutes Bench ({lineupSubs.length})</span>
                                            </div>
                                            <div className="space-y-1">
                                                {lineupSubs.map(sId => {
                                                    const p = players.find(x => x.id === sId);
                                                    if (!p) return null;
                                                    const isAdded = stats.find(s => s.player_id === sId);
                                                    return (
                                                        <div key={sId} className="flex justify-between items-center p-1.5 bg-slate-50 border border-slate-100 rounded-lg text-xs">
                                                            <div>
                                                                <span className="font-semibold">{p.first_name} {p.last_name}</span>
                                                                <span className="ml-1.5 text-[10px] text-slate-400">{p.position}</span>
                                                            </div>
                                                            {isAdded ? (
                                                                <span className="text-[10px] text-indigo-650 font-semibold flex items-center gap-1 bg-indigo-50 px-1.5 py-0.5 rounded border border-indigo-100"><Check className="h-3 w-3" /> Played (Sub)</span>
                                                            ) : (
                                                                <Button size="sm" variant="outline" className="h-6 text-[10px] bg-white text-indigo-600 border-indigo-200 hover:bg-indigo-50" onClick={() => addPlayerToMatch(sId)}>
                                                                    <Plus className="h-3 w-3 mr-1" /> Played Sub
                                                                </Button>
                                                            )}
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        </div>
                                    )}
                                </div>
                            ) : (
                                availablePlayers.map(p => (
                                    <div key={p.id} className="flex justify-between items-center p-2 hover:bg-slate-50 rounded-lg group transition-colors border border-transparent hover:border-slate-100 text-left">
                                        <div>
                                            <span className="font-semibold text-sm">{p.first_name} {p.last_name}</span>
                                            <span className="ml-2 text-xs text-slate-400">{p.position}</span>
                                        </div>
                                        <Button size="sm" variant="outline" className="h-7 bg-white text-emerald-600 border-emerald-200 hover:bg-emerald-50 hover:border-emerald-300 opacity-0 group-hover:opacity-100 transition-opacity" onClick={() => addPlayerToMatch(p.id)}>
                                            <Plus className="h-3 w-3 mr-1" /> Add
                                        </Button>
                                    </div>
                                ))
                            )}
                        </div>
                    </div>
                </div>
            </Card>
        );
    }

    return (
        <Dialog open={isOpen} onOpenChange={setIsOpen}>
            <DialogTrigger asChild>
                {variant === 'icon' ? (
                    <Button variant="ghost" size="icon" className="h-8 w-8 text-slate-400 hover:text-emerald-600">
                        <BarChart3 className="h-4 w-4" />
                    </Button>
                ) : (
                    <Button className={`w-full font-bold transition-colors shadow-sm ${stats.length > 0 ? "bg-emerald-600 hover:bg-emerald-700 text-white" : "bg-brand text-brand-foreground hover:bg-brand/90"}`}>
                        <BarChart3 className="h-4 w-4 mr-2" /> 
                        {stats.length > 0 ? `View Match Stats (${stats.length} players)` : "Log Match Stats"}
                    </Button>
                )}
            </DialogTrigger>
            <DialogContent className="sm:max-w-[700px] bg-slate-50 max-h-[90vh] overflow-hidden flex flex-col">
                <DialogHeader className="shrink-0 pb-4 border-b">
                    <div className="flex items-start justify-between pr-8">
                        <div>
                            <DialogTitle className="text-2xl font-bold">Match Stats</DialogTitle>
                            <p className="text-sm text-slate-500">
                                {new Date(matchDate).toLocaleDateString()} vs {opponent}
                            </p>
                        </div>
                        <div className="flex flex-col items-end gap-2">
                            {showSyncInput ? (
                                <div className="flex items-center gap-2">
                                    <Input 
                                        placeholder="Paste Match URL..." 
                                        value={syncUrl}
                                        onChange={(e) => setSyncUrl(e.target.value)}
                                        className="h-8 text-xs w-64 bg-white"
                                    />
                                    <Button size="sm" onClick={handleAutoSync} disabled={isSyncing} className="h-8 bg-indigo-600 hover:bg-indigo-700">
                                        {isSyncing ? <RefreshCw className="h-3 w-3 animate-spin mr-1" /> : <RefreshCw className="h-3 w-3 mr-1" />}
                                        Fetch
                                    </Button>
                                    <Button size="sm" variant="ghost" onClick={() => setShowSyncInput(false)} className="h-8 px-2 text-slate-400">Cancel</Button>
                                </div>
                            ) : showPasteInput ? (
                                <div className="flex items-center gap-2">
                                    <Input 
                                        placeholder="Paste lineup/report text..." 
                                        value={pasteText}
                                        onChange={(e) => setPasteText(e.target.value)}
                                        className="h-8 text-xs w-64 bg-white"
                                    />
                                    <Button size="sm" onClick={handlePasteImport} disabled={isParsing} className="h-8 bg-emerald-600 hover:bg-emerald-700 text-white">
                                        {isParsing ? <RefreshCw className="h-3 w-3 animate-spin mr-1" /> : null}
                                        Import
                                    </Button>
                                    <Button size="sm" variant="ghost" onClick={() => setShowPasteInput(false)} className="h-8 px-2 text-slate-400">Cancel</Button>
                                </div>
                            ) : (
                                <div className="flex items-center gap-2">
                                    <Button size="sm" variant="outline" onClick={() => setShowSyncInput(true)} className="h-8 text-xs bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-100">
                                        <LinkIcon className="h-3 w-3 mr-1.5" /> Auto-Fetch from URL
                                    </Button>
                                    <Button size="sm" variant="outline" onClick={() => setShowPasteInput(true)} className="h-8 text-xs bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100">
                                        📋 Paste Text List
                                    </Button>
                                </div>
                            )}
                        </div>
                    </div>
                </DialogHeader>
                
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 flex-1 min-h-0 overflow-hidden">
                    {/* Left: Players in Match */}
                    <div className="flex flex-col h-full overflow-hidden bg-white border rounded-lg shadow-sm">
                        <div className="p-3 bg-slate-900 text-white font-bold text-sm sticky top-0 z-10 flex justify-between items-center">
                            <span>Players Logged ({stats.length})</span>
                            <span className="text-xs font-normal text-slate-400">All get +1 App</span>
                        </div>
                        <div className="flex-1 overflow-y-auto p-2 space-y-2">
                            {stats.length === 0 ? (
                                <div className="text-center p-6 text-slate-400 text-sm">
                                    No players logged yet.<br/>Select from the right panel.
                                </div>
                            ) : (
                                stats.map(stat => {
                                    const p = players.find(x => x.id === stat.player_id);
                                    if (!p) return null;
                                    return (
                                        <div key={stat.id} className="bg-slate-50 border rounded-lg p-3 text-sm flex flex-col gap-3">
                                            <div className="flex justify-between items-center border-b pb-2 border-slate-200">
                                                <div className="flex items-center gap-2">
                                                    <span className="font-bold text-slate-800">{p.first_name} {p.last_name}</span>
                                                    {stat.participation_type === 'STARTER' && <span className="bg-emerald-100 text-emerald-700 text-[10px] px-1.5 py-0.5 rounded font-bold">STARTER</span>}
                                                    {stat.participation_type === 'SUB' && <span className="bg-blue-100 text-blue-700 text-[10px] px-1.5 py-0.5 rounded font-bold">SUB</span>}
                                                    {stat.participation_type === 'UNUSED_SUB' && <span className="bg-slate-200 text-slate-700 text-[10px] px-1.5 py-0.5 rounded font-bold">UNUSED SUB</span>}
                                                </div>
                                                <button onClick={() => removePlayerFromMatch(stat.id)} className="text-slate-400 hover:text-red-500 transition-colors">
                                                    <Trash2 className="h-4 w-4" />
                                                </button>
                                            </div>
                                            
                                            {/* Sprint 13: Sub controls */}
                                            <div className="flex items-center gap-2 bg-white border border-slate-200 rounded p-1.5 min-h-[40px]">
                                                {stat.participation_type === 'STARTER' && (
                                                    <div className="flex items-center gap-2 text-xs w-full">
                                                        <span className="text-slate-500 font-medium w-8">Off:</span>
                                                        <Input 
                                                            className="w-12 h-6 text-xs px-1 text-center font-bold" 
                                                            placeholder="-" 
                                                            value={stat.sub_events?.find(e => e.type === 'off')?.minute || ''}
                                                            onChange={(e) => updateSubEvent(stat.id, 'off', e.target.value)}
                                                        />
                                                        <span className="font-bold text-slate-800 ml-auto">{stat.minutes_played} mins</span>
                                                    </div>
                                                )}
                                                
                                                {stat.participation_type === 'SUB' && (
                                                    <div className="flex items-center gap-2 text-xs w-full">
                                                        <span className="text-slate-500 font-medium">On:</span>
                                                        <Input 
                                                            className="w-12 h-6 text-xs px-1 text-center font-bold" 
                                                            placeholder="-" 
                                                            value={stat.sub_events?.find(e => e.type === 'on')?.minute || ''}
                                                            onChange={(e) => updateSubEvent(stat.id, 'on', e.target.value)}
                                                        />
                                                        <span className="text-slate-500 font-medium ml-1">Off:</span>
                                                        <Input 
                                                            className="w-12 h-6 text-xs px-1 text-center font-bold" 
                                                            placeholder="-" 
                                                            value={stat.sub_events?.find(e => e.type === 'off')?.minute || ''}
                                                            onChange={(e) => updateSubEvent(stat.id, 'off', e.target.value)}
                                                        />
                                                        <span className="font-bold text-slate-800 ml-auto">{stat.minutes_played} mins</span>
                                                    </div>
                                                )}
                                                
                                                {(!stat.participation_type || stat.participation_type === 'UNUSED_SUB') && (
                                                    <div className="flex items-center justify-between w-full">
                                                        <span className="text-xs font-bold text-slate-400">0 mins</span>
                                                        <Button size="sm" variant="outline" className="h-6 text-[10px] bg-slate-50 hover:bg-slate-100" onClick={() => updateParticipation(stat.id, 'SUB')}>
                                                            Bring On
                                                        </Button>
                                                    </div>
                                                )}
                                                
                                                {(stat.participation_type === 'STARTER' || stat.participation_type === 'SUB') && (
                                                    <Button size="sm" variant="ghost" className="h-6 text-[10px] text-slate-400 hover:text-red-500 px-2 ml-1" onClick={() => updateParticipation(stat.id, 'UNUSED_SUB')}>
                                                        Undo
                                                    </Button>
                                                )}
                                            </div>

                                            <div className="flex justify-between items-center mt-1">
                                                <div className="flex items-center gap-2">
                                                    <span className="w-12 text-xs text-slate-500 font-medium">Goals</span>
                                                    <div className="flex items-center bg-white border rounded-full overflow-hidden">
                                                        <button onClick={() => updateStat(stat.id, 'goals', -1)} className="px-2 py-1 hover:bg-slate-100"><Minus className="h-3 w-3" /></button>
                                                        <span className="w-6 text-center font-bold text-emerald-600">{stat.goals}</span>
                                                        <button onClick={() => updateStat(stat.id, 'goals', 1)} className="px-2 py-1 hover:bg-slate-100"><Plus className="h-3 w-3" /></button>
                                                    </div>
                                                </div>
                                                <div className="flex items-center gap-2">
                                                    <span className="w-12 text-xs text-slate-500 font-medium">Assists</span>
                                                    <div className="flex items-center bg-white border rounded-full overflow-hidden">
                                                        <button onClick={() => updateStat(stat.id, 'assists', -1)} className="px-2 py-1 hover:bg-slate-100"><Minus className="h-3 w-3" /></button>
                                                        <span className="w-6 text-center font-bold text-blue-600">{stat.assists}</span>
                                                        <button onClick={() => updateStat(stat.id, 'assists', 1)} className="px-2 py-1 hover:bg-slate-100"><Plus className="h-3 w-3" /></button>
                                                    </div>
                                                </div>
                                            </div>
                                        </div>
                                    );
                                })
                            )}
                        </div>
                    </div>

                    {/* Right: Available Players */}
                    <div className="flex flex-col h-full overflow-hidden bg-white border rounded-lg shadow-sm">
                        <div className="p-3 bg-slate-100 border-b sticky top-0 z-10 space-y-2">
                            <div className="flex items-center justify-between">
                                <div className="flex bg-slate-200 p-0.5 rounded-lg border border-slate-300">
                                    {(lineupStarters.length > 0 || lineupSubs.length > 0) && (
                                        <button
                                            onClick={() => setRightPanelTab('lineup')}
                                            className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-all ${rightPanelTab === 'lineup' ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500 hover:text-slate-800'}`}
                                        >
                                            Lineup
                                        </button>
                                    )}
                                    <button
                                        onClick={() => setRightPanelTab('all')}
                                        className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-all ${rightPanelTab === 'all' ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500 hover:text-slate-800'}`}
                                    >
                                        Squad
                                    </button>
                                </div>
                                {rightPanelTab === 'all' && (
                                    <select 
                                        className="text-xs bg-white border border-slate-200 rounded px-2 py-1 outline-none font-bold"
                                        value={squadFilter}
                                        onChange={(e) => setSquadFilter(e.target.value)}
                                    >
                                        <option value="All">All Squads</option>
                                        {currentSquads.map((s: string) => (
                                            <option key={s} value={s}>{s}</option>
                                        ))}
                                    </select>
                                )}
                            </div>
                            <div className="relative">
                                <Search className="absolute left-2 top-2 h-4 w-4 text-slate-400" />
                                <Input 
                                    placeholder="Search player..." 
                                    className="pl-8 h-8 text-sm"
                                    value={search}
                                    onChange={e => setSearch(e.target.value)}
                                />
                            </div>
                        </div>
                        <div className="flex-1 overflow-y-auto p-2 space-y-3">
                            {rightPanelTab === 'lineup' ? (
                                <div className="space-y-4 text-left">
                                    {/* Starters Section */}
                                    {lineupStarters.length > 0 && (
                                        <div className="space-y-1.5">
                                            <div className="flex justify-between items-center px-1">
                                                <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">Starters ({lineupStarters.length})</span>
                                                {lineupStarters.some(sId => !stats.find(s => s.player_id === sId)) && (
                                                    <Button 
                                                        size="sm" 
                                                        variant="ghost" 
                                                        onClick={addAllStarters}
                                                        className="h-6 text-[10px] font-bold text-indigo-600 hover:text-indigo-700 bg-indigo-50 hover:bg-indigo-100 px-2 rounded"
                                                    >
                                                        Add All Starters
                                                    </Button>
                                                )}
                                            </div>
                                            <div className="space-y-1">
                                                {lineupStarters.map(sId => {
                                                    const p = players.find(x => x.id === sId);
                                                    if (!p) return null;
                                                    const isAdded = stats.find(s => s.player_id === sId);
                                                    return (
                                                        <div key={sId} className="flex justify-between items-center p-2 bg-slate-50 border border-slate-100 rounded-lg text-sm">
                                                            <div>
                                                                <span className="font-semibold">{p.first_name} {p.last_name}</span>
                                                                <span className="ml-2 text-xs text-slate-400">{p.position}</span>
                                                            </div>
                                                            {isAdded ? (
                                                                <span className="text-xs text-emerald-600 font-semibold flex items-center gap-1 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-100"><Check className="h-3 w-3" /> Starter</span>
                                                            ) : (
                                                                <Button size="sm" variant="outline" className="h-7 bg-white text-emerald-600 border-emerald-200 hover:bg-emerald-50" onClick={() => addPlayerToMatch(sId)}>
                                                                    <Plus className="h-3 w-3 mr-1" /> Add
                                                                </Button>
                                                            )}
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        </div>
                                    )}

                                    {/* Substitutes Section */}
                                    {lineupSubs.length > 0 && (
                                        <div className="space-y-1.5 border-t pt-3">
                                            <div className="px-1">
                                                <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">Substitutes Bench ({lineupSubs.length})</span>
                                            </div>
                                            <div className="space-y-1">
                                                {lineupSubs.map(sId => {
                                                    const p = players.find(x => x.id === sId);
                                                    if (!p) return null;
                                                    const isAdded = stats.find(s => s.player_id === sId);
                                                    return (
                                                        <div key={sId} className="flex justify-between items-center p-2 bg-slate-50 border border-slate-100 rounded-lg text-sm">
                                                            <div>
                                                                <span className="font-semibold">{p.first_name} {p.last_name}</span>
                                                                <span className="ml-2 text-xs text-slate-400">{p.position}</span>
                                                            </div>
                                                            {isAdded ? (
                                                                <span className="text-xs text-indigo-650 font-semibold flex items-center gap-1 bg-indigo-50 px-2 py-0.5 rounded border border-indigo-100"><Check className="h-3 w-3" /> Played (Sub)</span>
                                                            ) : (
                                                                <Button size="sm" variant="outline" className="h-7 bg-white text-indigo-600 border-indigo-200 hover:bg-indigo-50" onClick={() => addPlayerToMatch(sId)}>
                                                                    <Plus className="h-3 w-3 mr-1" /> Played Sub
                                                                </Button>
                                                            )}
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        </div>
                                    )}
                                </div>
                            ) : (
                                availablePlayers.map(p => (
                                    <div key={p.id} className="flex justify-between items-center p-2 hover:bg-slate-50 rounded-lg group transition-colors border border-transparent hover:border-slate-100 text-left">
                                        <div>
                                            <span className="font-semibold text-sm">{p.first_name} {p.last_name}</span>
                                            <span className="ml-2 text-xs text-slate-400">{p.position}</span>
                                        </div>
                                        <Button size="sm" variant="outline" className="h-7 bg-white text-emerald-600 border-emerald-200 hover:bg-emerald-50 hover:border-emerald-300 opacity-0 group-hover:opacity-100 transition-opacity" onClick={() => addPlayerToMatch(p.id)}>
                                            <Plus className="h-3 w-3 mr-1" /> Add
                                        </Button>
                                    </div>
                                ))
                            )}
                        </div>
                    </div>
                </div>
                <DialogFooter className="mt-4 border-t pt-4 flex justify-between items-center bg-white p-3 shrink-0 rounded-b-lg">
                    <span className="text-xs text-slate-500 font-medium">All changes are saved automatically.</span>
                    <Button onClick={() => setIsOpen(false)} className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold">
                        Save & Close
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
