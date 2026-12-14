"use client";

import { useEffect, useState } from "react";
import { TrainingSession, Player, AttendanceRecord, Position } from "@/types";
import { useRouter, useParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { ArrowLeft, CalendarDays, MapPin, Clock, Download, Share2, Link2, MessageCircle, Bell, Pencil, Trash2, AlertTriangle, CheckCheck, RotateCcw, Check } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import { Input } from "@/components/ui/input";
import { isFormerPlayer, isPlayerInDeletedSquad, parsePlayerDeparture } from "@/lib/utils";
import { useClub } from "@/context/club-context";
import { useAuth } from "@/context/auth-context";
import { encodePaymentDescription } from "@/lib/clubflow-pay";

function formatSquad(squad: string) {
    if (squad === "firstTeam") return "First Team";
    if (squad === "midweek") return "Midweek";
    if (squad === "youth") return "Youth";
    return squad;
}

function formatFriendlyDate(dateStr: string) {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;

    const weekday = new Intl.DateTimeFormat("en-GB", { weekday: 'long' }).format(d);
    const day = d.getDate();
    const month = new Intl.DateTimeFormat("en-GB", { month: 'long' }).format(d);

    let suffix = "th";
    if (day === 1 || day === 21 || day === 31) suffix = "st";
    else if (day === 2 || day === 22) suffix = "nd";
    else if (day === 3 || day === 23) suffix = "rd";

    return `${weekday} ${day}${suffix} of ${month}`;
}

export default function TrainingSessionPage() {
    const router = useRouter();
    const routeParams = useParams();
    const { settings } = useClub();
    const { clubId } = useAuth();
    const [finedSessionPlayerIds, setFinedSessionPlayerIds] = useState<Record<string, boolean>>({});
    const currentSquads = settings.squads || ["First Team"];
    const [session, setSession] = useState<TrainingSession | null>(null);
    const [players, setPlayers] = useState<Player[]>([]);
    const [loading, setLoading] = useState(true);
    const [unsavedChanges, setUnsavedChanges] = useState(false);
    const [bulkUndoSnapshot, setBulkUndoSnapshot] = useState<{
        attendance: AttendanceRecord[];
        wasUnsaved: boolean;
        action: "mark" | "clear";
    } | null>(null);
    const [attendanceStats, setAttendanceStats] = useState<Record<string, { present: number; total: number }>>({});
    const [guestName, setGuestName] = useState("");
    const [copiedWaPoll, setCopiedWaPoll] = useState(false);
    const [isReminding, setIsReminding] = useState(false);
    const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
    const [deleteConfirmChecked, setDeleteConfirmChecked] = useState(false);
    const [isDeletingSession, setIsDeletingSession] = useState(false);

    const handleConfirmDeleteSession = async () => {
        if (!session || isDeletingSession) return;
        const todayStr = new Date().toISOString().split("T")[0];
        const isPast = session.date < todayStr;
        if (isPast && !deleteConfirmChecked) return;

        setIsDeletingSession(true);
        try {
            const { error } = await supabase
                .from("training_sessions")
                .delete()
                .eq("id", session.id);
            if (error) throw error;
            router.push("/training");
        } catch (err: any) {
            alert(err?.message || "Failed to delete session.");
            setIsDeletingSession(false);
        }
    };

    useEffect(() => {
        const fetchSessionData = async () => {
            const id = routeParams?.id;
            const sessionId = Array.isArray(id) ? id[0] : id;
            if (!sessionId) return;

            try {
                const [sessionRes, playersRes, recruitsRes, allSessionsRes] = await Promise.all([
                    supabase.from('training_sessions').select('*').eq('id', sessionId).single(),
                    supabase.from('players').select('*'),
                    supabase.from('recruits').select('*').eq('on_trial', true),
                    supabase.from('training_sessions').select('attendance')
                ]);

                if (playersRes.data) {
                    const mappedPlayers: Player[] = playersRes.data.map((p: any) => {
                        const parsedDep = parsePlayerDeparture(p);
                        const fullNameLower = `${p.first_name || ""} ${p.last_name || ""}`.trim().toLowerCase();
                        const isExplicitJahazi = fullNameLower === "mohammed jahazi";
                        return {
                            id: p.id,
                            firstName: p.first_name,
                            lastName: p.last_name,
                            position: p.position,
                            squadNumber: p.squad_number,
                            age: p.age,
                            nationality: p.nationality,
                            squad: p.squad,
                            medicalStatus: p.medical_status,
                            holidayStart: p.holiday_start,
                            holidayEnd: p.holiday_end,
                            availability: p.availability,
                            contractExpiry: p.contract_expiry,
                            imageUrl: p.image_url,
                            appearances: p.appearances,
                            goals: p.goals,
                            assists: p.assists,
                            dateOfBirth: p.date_of_birth,
                            notes: p.notes,
                            isInTrainingSquad: p.is_in_training_squad,
                            ...parsedDep,
                            ...(isExplicitJahazi && !parsedDep.isFormer
                                ? {
                                      isFormer: true,
                                      departureStatus: "Left club",
                                      departureReason: "Left club",
                                  }
                                : {}),
                        } as any;
                    });

                    const mappedTrialists: Player[] = (recruitsRes.data || []).map((r: any) => {
                        const nameParts = (r.name || "").trim().split(/\s+/);
                        const firstName = nameParts[0] || "Trialist";
                        const lastName = nameParts.slice(1).join(" ") || "";
                        return {
                            id: r.id,
                            firstName,
                            lastName,
                            position: (r.primary_position || "ST") as Position,
                            squadNumber: 0,
                            age: r.age || 0,
                            nationality: "British",
                            squad: "Trialist",
                            medicalStatus: "Available",
                            holidayStart: undefined,
                            holidayEnd: undefined,
                            availability: true,
                            contractExpiry: "2026-06-30",
                            imageUrl: undefined,
                            appearances: 0,
                            goals: 0,
                            assists: 0,
                            dateOfBirth: undefined,
                            notes: r.notes || "Active Trialist",
                            isInTrainingSquad: true
                        };
                    });

                    const allCombined = [...mappedPlayers, ...mappedTrialists];
                    setPlayers(allCombined);

                    if (sessionRes.data) {
                        const existingAttendance: any[] = sessionRes.data.attendance || [];

                        // Pre-populate ALL eligible players as Absent if no record exists
                        const isFirstTeamSession = sessionRes.data.squad === "All" || sessionRes.data.squad === "firstTeam" || sessionRes.data.squad === "First Team";
                        const checkSquadMatch = (playerSquadsStr: string | undefined | null, targetSquad: string) => {
                            if (!playerSquadsStr) return false;
                            const squads = playerSquadsStr.split(',').map(s => s.trim().toLowerCase());
                            const cleanTarget = targetSquad.toLowerCase();
                            if (cleanTarget === 'firstteam' || cleanTarget === 'first team') {
                                return squads.includes('first team') || squads.includes('firstteam');
                            }
                            if (cleanTarget === 'midweek') {
                                return squads.includes('midweek');
                            }
                            if (cleanTarget === 'youth') {
                                return squads.includes('youth');
                            }
                            return squads.includes(cleanTarget);
                        };
                        const isFirstTeam = (squad: string | undefined | null) => {
                            if (!squad) return false;
                            const squads = squad.split(',').map(s => s.trim().toLowerCase());
                            return squads.includes('first team') || squads.includes('firstteam');
                        };
                        
                        const eligible = allCombined.filter(p => {
                            if (isFormerPlayer(p) || isPlayerInDeletedSquad(p.squad, currentSquads)) return false;
                            if (isFirstTeamSession) {
                                return isFirstTeam(p.squad) || p.isInTrainingSquad;
                            } else {
                                return checkSquadMatch(p.squad, sessionRes.data.squad);
                            }
                        });
                        const prePopulated = eligible.map(p => {
                            const existing = existingAttendance.find(a => a.playerId === p.id);
                            return existing || { playerId: p.id, status: 'Absent', notes: '' };
                        });

                        // Preserve any existing attendance records for players not in the main eligible squad list (guests, trialists, former players on historical sessions)
                        const nonEligibleExisting = existingAttendance.filter(a => !eligible.some(p => p.id === a.playerId));
                        const finalAttendance = [...prePopulated, ...nonEligibleExisting];

                        setSession({ ...sessionRes.data, attendance: finalAttendance });
                    }

                    if (allSessionsRes.data) {
                        const stats: Record<string, { present: number; total: number }> = {};
                        allSessionsRes.data.forEach((s: any) => {
                            const attList = s.attendance || [];
                            attList.forEach((record: any) => {
                                if (!stats[record.playerId]) {
                                    stats[record.playerId] = { present: 0, total: 0 };
                                }
                                stats[record.playerId].total += 1;
                                if (record.status === 'Present' || record.status === 'Late') {
                                    stats[record.playerId].present += 1;
                                }
                            });
                        });
                        setAttendanceStats(stats);
                    }
                }
            } catch (error) {
                console.error("Error fetching data:", error);
            } finally {
                setLoading(false);
            }
        };

        fetchSessionData();
    }, [routeParams]);

    // Single tap: toggle Present ↔ Absent
    const handleTogglePresent = (playerId: string) => {
        if (!session) return;
        const idx = session.attendance.findIndex(a => a.playerId === playerId);
        let updated = [...session.attendance];

        if (idx >= 0) {
            const current = updated[idx].status;
            updated[idx] = { ...updated[idx], status: current === 'Present' ? 'Absent' : 'Present' };
        } else {
            updated.push({ playerId, status: 'Present', notes: '' });
        }

        setSession({ ...session, attendance: updated });
        setUnsavedChanges(true);
    };

    // #16 4-Second Pitchside Register: Mark all fit squad players Present in 1 tap (coach then taps only absentees)
    const handleMarkAllFitPresent = (targetIds: string[]) => {
        if (!session || targetIds.length === 0) return;
        setBulkUndoSnapshot({
            attendance: session.attendance.map((a) => ({ ...a })),
            wasUnsaved: unsavedChanges,
            action: "mark",
        });
        const playerLookup = new Map(players.map((p) => [p.id, p]));
        const updated = [...session.attendance];

        targetIds.forEach((pid) => {
            const pObj = playerLookup.get(pid);
            const isMedInjured =
                pObj?.medicalStatus === "Injured" || pObj?.medicalStatus === "Holiday";
            const idx = updated.findIndex((a) => a.playerId === pid);
            if (idx >= 0) {
                if (updated[idx].status === "Injured" || updated[idx].status === "Late") return;
                updated[idx] = {
                    ...updated[idx],
                    status: isMedInjured ? "Absent" : "Present",
                };
            } else if (!isMedInjured) {
                updated.push({ playerId: pid, status: "Present", notes: "" });
            }
        });

        setSession({ ...session, attendance: updated });
        setUnsavedChanges(true);
    };

    const handleUndoBulkAttendance = () => {
        if (!session || !bulkUndoSnapshot) return;
        setSession({
            ...session,
            attendance: bulkUndoSnapshot.attendance.map((a) => ({ ...a })),
        });
        setUnsavedChanges(bulkUndoSnapshot.wasUnsaved);
        setBulkUndoSnapshot(null);
    };

    const handleClearAllPresent = (targetIds: string[]) => {
        if (!session || targetIds.length === 0) return;
        setBulkUndoSnapshot({
            attendance: session.attendance.map((a) => ({ ...a })),
            wasUnsaved: unsavedChanges,
            action: "clear",
        });
        const targetSet = new Set(targetIds);
        const updated = session.attendance.map((a) =>
            targetSet.has(a.playerId) && (a.status === "Present" || a.status === "Late")
                ? { ...a, status: "Absent" as const }
                : a
        );
        setSession({ ...session, attendance: updated });
        setUnsavedChanges(true);
    };

    // Small 🚑 button: toggle Injured ↔ Absent
    const handleMarkInjured = (playerId: string, e: React.MouseEvent) => {
        e.stopPropagation();
        if (!session) return;
        const idx = session.attendance.findIndex(a => a.playerId === playerId);
        let updated = [...session.attendance];

        if (idx >= 0) {
            const current = updated[idx].status;
            updated[idx] = { ...updated[idx], status: current === 'Injured' ? 'Absent' : 'Injured' };
        } else {
            updated.push({ playerId, status: 'Injured', notes: '' });
        }

        setSession({ ...session, attendance: updated });
        setUnsavedChanges(true);
    };

    const handleMarkLate = (playerId: string, e: React.MouseEvent) => {
        e.stopPropagation();
        if (!session) return;
        const idx = session.attendance.findIndex(a => a.playerId === playerId);
        let updated = [...session.attendance];
        if (idx >= 0) {
            const current = updated[idx].status;
            updated[idx] = { ...updated[idx], status: current === 'Late' ? 'Present' : 'Late' };
        } else {
            updated.push({ playerId, status: 'Late', notes: '' });
        }
        setSession({ ...session, attendance: updated });
        setUnsavedChanges(true);
    };

    const handleIssueSessionFine = async (player: Player, reason: "late" | "noshow", e: React.MouseEvent) => {
        e.stopPropagation();
        const key = `${player.id}_${reason}`;
        if (finedSessionPlayerIds[key]) return;
        const amount = reason === "late" ? 5 : 15;
        const label = reason === "late" ? `🕒 Late to Training (${session?.date || ""})` : `👻 No Show at Training (${session?.date || ""})`;
        try {
            const desc = encodePaymentDescription(label, {
                feeCoverage: "player",
            });
            const { error } = await supabase.from("player_payment_requests").insert([
                {
                    ...(clubId ? { club_id: clubId } : {}),
                    player_id: player.id,
                    amount,
                    description: desc,
                    status: "Unpaid",
                },
            ]);
            if (error) throw error;
            setFinedSessionPlayerIds(prev => ({ ...prev, [key]: true }));
        } catch (err) {
            console.error("Failed to issue fine:", err);
        }
    };

    const handleAddGuest = () => {
        if (!guestName.trim() || !session) return;
        const guestId = `guest:${guestName.trim()}_${Date.now()}`;
        const newRecord: AttendanceRecord = { playerId: guestId, status: 'Present', notes: 'Guest Player' };
        
        setSession({
            ...session,
            attendance: [...session.attendance, newRecord]
        });
        setGuestName("");
        setUnsavedChanges(true);
    };

    const handleResetPlayerPin = async (playerId: string, e: React.MouseEvent) => {
        e.stopPropagation();
        
        const player = players.find(p => p.id === playerId);
        if (!player) return;

        if (window.confirm(`Are you sure you want to reset the Check-in PIN for ${player.firstName} ${player.lastName}? They will be prompted to set a new PIN next time they check in.`)) {
            try {
                const currentNotes = player.notes || "";
                
                // Helper to clean PIN from notes
                const cleanedNotes = currentNotes.replace(/\[PIN:\d{4}\]/, "").trim();

                const { error } = await supabase
                    .from("players")
                    .update({ notes: cleanedNotes })
                    .eq("id", playerId);

                if (error) throw error;

                // Update local state
                setPlayers(players.map(p => p.id === playerId ? { ...p, notes: cleanedNotes } : p));
                alert(`PIN for ${player.firstName} has been reset successfully!`);
            } catch (err: any) {
                alert("Failed to reset PIN: " + err.message);
            }
        }
    };

    const handleSave = async () => {
        if (!session) return;
        const { error } = await supabase
            .from('training_sessions')
            .update({ attendance: session.attendance, topic: session.topic })
            .eq('id', session.id);

        if (error) {
            alert("Error saving attendance: " + error.message);
        } else {
            setUnsavedChanges(false);
            setBulkUndoSnapshot(null);
        }
    };

    const handleCopySessionWhatsAppPoll = async () => {
        if (!session) return;
        const origin = typeof window !== "undefined" ? window.location.origin : "https://clubflow.org.uk";
        const token = (session as any).event_token || session.id;
        const text = [
            `⚽ *TRAINING AVAILABILITY — ${(settings.name || "CLUBFLOW").toUpperCase()}*`,
            ``,
            `📅 ${formatFriendlyDate(session.date)}`,
            `🕗 ${session.time || "TBC"}`,
            session.location ? `📍 ${session.location}` : "",
            session.topic ? `📋 Topic: ${session.topic}` : "",
            ``,
            `👇 *Tap to confirm attendance (no login):*`,
            `${origin}/respond/${token}`,
        ]
            .filter((line, idx, arr) => line !== "" || (idx > 0 && arr[idx - 1] !== ""))
            .join("\n");
        try {
            await navigator.clipboard.writeText(text);
            setCopiedWaPoll(true);
            setTimeout(() => setCopiedWaPoll(false), 2500);
        } catch {}
    };

    const downloadSessionCSV = () => {
        if (!session) return;
        
        const title = `Camden United Training Register - ${session.date}`;
        const squadName = formatSquad(session.squad as string);
        
        // Output formatted HTML Table that Excel automatically opens as a styled spreadsheet
        const html = `
          <html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
          <head>
            <!--[if gte mso 9]>
            <xml>
              <x:ExcelWorkbook>
                <x:ExcelWorksheets>
                  <x:ExcelWorksheet>
                    <x:Name>Training Session</x:Name>
                    <x:WorksheetOptions>
                      <x:DisplayGridlines/>
                    </x:WorksheetOptions>
                  </x:ExcelWorksheet>
                </x:ExcelWorksheets>
              </x:ExcelWorkbook>
            </xml>
            <![endif]-->
            <style>
              body { font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; }
              table { border-collapse: collapse; margin-top: 10px; }
              td, th { border: 1px solid #cbd5e1; padding: 10px 14px; font-size: 11pt; text-align: left; }
              th { background-color: #0f172a; color: #ffffff; font-weight: bold; font-size: 11pt; border-bottom: 2px solid #0f172a; }
              .header-row { font-size: 16pt; font-weight: bold; color: #0f172a; border: none; padding-bottom: 4px; }
              .subheader-row { font-size: 10pt; color: #64748b; border: none; padding-bottom: 15px; }
              .status-present { background-color: #d1fae5; color: #065f46; font-weight: bold; }
              .status-absent { background-color: #fee2e2; color: #991b1b; }
              .status-injured { background-color: #fef3c7; color: #92400e; }
              .bold { font-weight: bold; }
            </style>
          </head>
          <body>
            <table>
              <tr>
                <td colspan="4" class="header-row">${title}</td>
              </tr>
              <tr>
                <td colspan="4" class="subheader-row">Squad: ${squadName} &bull; Time: ${session.time} &bull; Location: ${session.location}</td>
              </tr>
              <tr><td colspan="4" style="border: none;"></td></tr>
              <thead>
                <tr>
                  <th>Player Name</th>
                  <th>Squad</th>
                  <th>Position</th>
                  <th>Attendance Status</th>
                </tr>
              </thead>
              <tbody>
                ${eligiblePlayers.map(p => {
                  const record = session.attendance.find(a => a.playerId === p.id);
                  const status = record?.status ?? 'Absent';
                  let statusClass = 'status-absent';
                  if (status === 'Present' || status === 'Late') statusClass = 'status-present';
                  else if (status === 'Injured') statusClass = 'status-injured';
                  
                  return `
                    <tr>
                      <td class="bold">${p.firstName} ${p.lastName}</td>
                      <td>${p.squad}</td>
                      <td>${p.position}</td>
                      <td class="${statusClass}">${status}</td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </body>
          </html>
        `;

        const blob = new Blob([html], { type: "application/vnd.ms-excel;charset=utf-8;" });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = `session_${session.date}_${session.squad}.xls`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    };

    const handleRemindOutstanding = async () => {
        if (!session) return;
        setIsReminding(true);
        try {
            // Find how many players haven't responded
            const respondedIds = (session.attendance || []).map((a: any) => a.playerId);
            const outstandingCount = eligiblePlayers.filter(p => !respondedIds.includes(p.id)).length;

            if (outstandingCount === 0) {
                alert("All eligible squad players have already RSVP'd to this session!");
                setIsReminding(false);
                return;
            }

            if (!confirm(`Send email RSVP reminders to all ${outstandingCount} outstanding players?`)) {
                setIsReminding(false);
                return;
            }

            const { data: { session: authSession } } = await supabase.auth.getSession();
            const res = await fetch("/api/communications/email", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    ...(authSession?.access_token ? { Authorization: `Bearer ${authSession.access_token}` } : {})
                },
                body: JSON.stringify({
                    clubId: (session as any).club_id,
                    recipientGroup: "Outstanding Players",
                    subject: "Outstanding RSVP Reminder: {{TrainingDate}}",
                    message: "Hi {{FirstName}},\n\nYou haven't updated your availability for our next session yet!\n\n📅 Date: {{TrainingDate}}\n📍 Location: {{Location}}\n\nClick the link below to confirm your slot:\n🔗 {{RsvpLink}}\n\nThank you,\nClub Management",
                    eventId: session.id,
                    eventType: "training"
                })
            });

            const data = await res.json();
            if (!res.ok || !data.success) {
                throw new Error(data.error || "Failed to trigger email reminders.");
            }

            alert("Reminders sent successfully!");
        } catch (err: any) {
            alert("Failed to send reminders: " + err.message);
        } finally {
            setIsReminding(false);
        }
    };

    if (loading) return <div className="p-8 text-center">Loading session details...</div>;
    if (!session) return <div className="p-8 text-center">Session not found.</div>;

    const positionOrder: Record<string, number> = {
        "GK": 1, "RB": 2, "LB": 2, "CB": 2, "RWB": 2, "LWB": 2, "DEF": 2,
        "CDM": 3, "CM": 3, "CAM": 3, "RM": 3, "LM": 3, "MID": 3,
        "RW": 4, "LW": 4, "CF": 4, "ST": 4, "FWD": 4
    };

    const isPlayerOnHolidayOnDate = (p: Player, dateStr: string) => {
        if (p.medicalStatus !== "Holiday") return false;
        if (!p.holidayStart || !p.holidayEnd) return true;
        return dateStr >= p.holidayStart && dateStr <= p.holidayEnd;
    };

    const isFirstTeamSession = session.squad === "All" || session.squad === "firstTeam" || session.squad === "First Team";
    const checkSquadMatch = (playerSquadsStr: string | undefined | null, targetSquad: string) => {
        if (!playerSquadsStr) return false;
        const squads = playerSquadsStr.split(',').map(s => s.trim().toLowerCase());
        const cleanTarget = targetSquad.toLowerCase();
        if (cleanTarget === 'firstteam' || cleanTarget === 'first team') {
            return squads.includes('first team') || squads.includes('firstteam');
        }
        if (cleanTarget === 'midweek') {
            return squads.includes('midweek');
        }
        if (cleanTarget === 'youth') {
            return squads.includes('youth');
        }
        return squads.includes(cleanTarget);
    };
    const isFirstTeam = (squad: string | undefined | null) => {
        if (!squad) return false;
        const squads = squad.split(',').map(s => s.trim().toLowerCase());
        return squads.includes('first team') || squads.includes('firstteam');
    };

    const eligiblePlayers = players
        .filter(p => {
            const isFormerOrDeleted = isFormerPlayer(p) || isPlayerInDeletedSquad(p.squad, currentSquads);
            if (isFormerOrDeleted) {
                // Only keep a departed player on a past session card if they actually attended or were marked injured
                return session.attendance.some(
                    a => a.playerId === p.id && (a.status === 'Present' || a.status === 'Late' || a.status === 'Injured')
                );
            }

            // Show active player if they have a recorded attendance status for this session
            const hasRecord = session.attendance.some(a => a.playerId === p.id);
            if (hasRecord) return true;

            const matchesSquad = isFirstTeamSession 
                ? (isFirstTeam(p.squad) || p.isInTrainingSquad)
                : checkSquadMatch(p.squad, session.squad);
            return matchesSquad && !isPlayerOnHolidayOnDate(p, session.date);
        })
        .sort((a, b) => (positionOrder[a.position] || 99) - (positionOrder[b.position] || 99));

    const presentCount = session.attendance.filter(a => a.status === 'Present').length;
    const absentCount = session.attendance.filter(a => a.status === 'Absent').length;
    const injuredCount = session.attendance.filter(a => a.status === 'Injured').length;

    const fitEligibleIds = eligiblePlayers
        .filter((p) => p.medicalStatus !== "Injured" && p.medicalStatus !== "Holiday")
        .map((p) => p.id);
    const areAllFitPresent =
        fitEligibleIds.length > 0 &&
        fitEligibleIds.every((pid) => {
            const rec = session.attendance.find((a) => a.playerId === pid);
            return rec?.status === "Present" || rec?.status === "Late" || rec?.status === "Injured";
        });

    return (
        <div className="space-y-6 pb-20 md:pb-0">
            {/* =====================================================================
                MOBILE SESSION REGISTER VIEW (< 768px)
               ===================================================================== */}
            <div className="md:hidden space-y-3.5">
                {/* Mobile Top Navigation & Action Bar */}
                <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                        <Button variant="outline" size="icon" asChild className="h-9 w-9 shrink-0 rounded-xl border-border bg-surface-1">
                            <Link href="/training"><ArrowLeft className="h-4 w-4" /></Link>
                        </Button>
                        <div className="min-w-0">
                            <h1 className="text-base font-extrabold text-foreground truncate leading-tight">Session Register</h1>
                            <p className="text-[11px] text-muted-foreground font-medium truncate">
                                {formatSquad(session.squad as string)} • {session.date}
                            </p>
                        </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                        <Button
                            type="button"
                            variant="outline"
                            size="icon"
                            onClick={() => {
                                setDeleteConfirmChecked(false);
                                setDeleteDialogOpen(true);
                            }}
                            title="Delete Session"
                            className="h-8 w-8 border-border bg-surface-1 text-muted-foreground hover:text-rose-600 hover:border-rose-500/40"
                        >
                            <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={handleCopySessionWhatsAppPoll}
                            className="h-8 px-2.5 text-xs border-border bg-surface-1"
                        >
                            {copiedWaPoll ? (
                                <>
                                    <Check className="h-3.5 w-3.5 mr-1 text-emerald-500" /> Copied
                                </>
                            ) : (
                                <>
                                    <MessageCircle className="h-3.5 w-3.5 mr-1 text-emerald-500" /> Poll
                                </>
                            )}
                        </Button>
                        <Button variant="outline" size="sm" onClick={downloadSessionCSV} className="h-8 px-2.5 text-xs border-border bg-surface-1">
                            <Download className="h-3.5 w-3.5 mr-1" /> Export
                        </Button>
                        <Button
                            size="sm"
                            onClick={handleSave}
                            disabled={!unsavedChanges}
                            className={`h-8 px-3 text-xs font-bold ${unsavedChanges ? "bg-brand hover:bg-brand/90 text-white shadow-sm" : ""}`}
                        >
                            {unsavedChanges ? "Save" : "Saved ✓"}
                        </Button>
                    </div>
                </div>

                {/* Mobile Session Summary & Counter Bento Card */}
                <div className="bg-surface-1 border border-border border-l-4 border-l-brand rounded-xl p-3.5 space-y-3 shadow-xs">
                    <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                            <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Coaching Objective</span>
                            {unsavedChanges && (
                                <span className="px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase bg-brand/15 text-brand border border-brand/30 animate-pulse">
                                    Unsaved Changes
                                </span>
                            )}
                        </div>
                        <div className="relative flex items-center">
                            <Input
                                value={session.topic || ""}
                                placeholder="General Session"
                                onChange={(e) => {
                                    setSession({ ...session, topic: e.target.value });
                                    setUnsavedChanges(true);
                                }}
                                className="h-9 text-sm font-bold pr-8 bg-background border-border text-foreground"
                            />
                            <Pencil className="h-3.5 w-3.5 text-muted-foreground absolute right-2.5 pointer-events-none" />
                        </div>
                    </div>

                    {/* Date / Time / Location Pills */}
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-muted-foreground pt-0.5">
                        <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                            <CalendarDays className="h-3.5 w-3.5 text-brand shrink-0" />
                            {session.date}
                        </span>
                        <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                            <Clock className="h-3.5 w-3.5 text-brand shrink-0" />
                            {session.time}
                        </span>
                        <span className="inline-flex items-center gap-1.5 font-medium text-foreground truncate max-w-full">
                            <MapPin className="h-3.5 w-3.5 text-brand shrink-0" />
                            <span className="truncate">{session.location}</span>
                        </span>
                    </div>

                    {/* 3-Column Bento Counters */}
                    <div className="grid grid-cols-3 gap-2 pt-1">
                        <div className="bg-emerald-500/10 border border-emerald-500/25 rounded-lg py-2 px-2 text-center">
                            <p className="text-lg font-extrabold text-emerald-600 dark:text-emerald-400 leading-none tabular-nums">{presentCount}</p>
                            <p className="text-[9px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300 mt-1">Present</p>
                        </div>
                        <div className="bg-background border border-border rounded-lg py-2 px-2 text-center">
                            <p className="text-lg font-extrabold text-foreground leading-none tabular-nums">{absentCount}</p>
                            <p className="text-[9px] font-bold uppercase tracking-wider text-muted-foreground mt-1">Absent</p>
                        </div>
                        <div className="bg-rose-500/10 border border-rose-500/25 rounded-lg py-2 px-2 text-center">
                            <p className="text-lg font-extrabold text-rose-600 dark:text-rose-400 leading-none tabular-nums">{injuredCount}</p>
                            <p className="text-[9px] font-bold uppercase tracking-wider text-rose-700 dark:text-rose-300 mt-1">Injured</p>
                        </div>
                    </div>
                </div>

                {/* Mobile Attendance Register Card */}
                <div className="bg-surface-1 border border-border rounded-xl p-3 space-y-3 shadow-xs">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div>
                            <h2 className="text-xs font-extrabold uppercase tracking-wider text-foreground">Tap Player to Mark Present</h2>
                            <p className="text-[10px] text-muted-foreground">Tap again for Absent • Tap 🚑 for Injured</p>
                        </div>
                        {eligiblePlayers.length > 0 && (
                            <div className="flex items-center gap-1.5">
                                {bulkUndoSnapshot && (
                                    <Button
                                        type="button"
                                        size="sm"
                                        variant="outline"
                                        onClick={handleUndoBulkAttendance}
                                        className="h-8 px-2.5 text-xs font-extrabold border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 hover:bg-amber-500/20"
                                    >
                                        <RotateCcw className="h-3.5 w-3.5 mr-1" />
                                        Undo
                                    </Button>
                                )}
                                {!areAllFitPresent ? (
                                    <Button
                                        type="button"
                                        size="sm"
                                        variant="outline"
                                        onClick={() => handleMarkAllFitPresent(eligiblePlayers.map((p) => p.id))}
                                        className="h-8 px-2.5 text-xs font-extrabold border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/20"
                                    >
                                        <CheckCheck className="h-3.5 w-3.5 mr-1" />
                                        All Fit Present
                                    </Button>
                                ) : !bulkUndoSnapshot ? (
                                    <Button
                                        type="button"
                                        size="sm"
                                        variant="outline"
                                        onClick={() => handleClearAllPresent(eligiblePlayers.map((p) => p.id))}
                                        className="h-8 px-2.5 text-xs font-extrabold border-border bg-surface-2 text-muted-foreground hover:text-foreground"
                                    >
                                        <RotateCcw className="h-3.5 w-3.5 mr-1" />
                                        Clear All
                                    </Button>
                                ) : null}
                            </div>
                        )}
                    </div>

                    {/* Add Guest Input Row */}
                    <div className="flex gap-2">
                        <Input
                            placeholder="Add guest / trialist name..."
                            value={guestName}
                            onChange={e => setGuestName(e.target.value)}
                            className="h-9 text-xs bg-background border-border flex-1"
                        />
                        <Button onClick={handleAddGuest} size="sm" variant="outline" className="h-9 px-3 text-xs font-bold border-border shrink-0">
                            + Guest
                        </Button>
                    </div>

                    {/* 2-Column Touch Grid */}
                    <div className="grid grid-cols-2 gap-2.5">
                        {eligiblePlayers.map((player) => {
                            const record = session.attendance.find(a => a.playerId === player.id);
                            const status = record?.status ?? 'Absent';
                            const isPresent = status === 'Present' || status === 'Late';
                            const isLate = status === 'Late';
                            const isInjured = status === 'Injured';
                            const isFormerOrDeleted = isFormerPlayer(player) || isPlayerInDeletedSquad(player.squad, currentSquads);

                            const statRecord = attendanceStats[player.id];
                            const attendancePercent = statRecord && statRecord.total > 0
                                ? Math.round((statRecord.present / statRecord.total) * 100)
                                : null;

                            return (
                                <div
                                    key={player.id}
                                    onClick={() => handleTogglePresent(player.id)}
                                    className={`
                                        relative flex flex-col items-center justify-center p-3 rounded-xl border-2 cursor-pointer
                                        transition-all duration-150 select-none text-center gap-0.5 min-h-[104px] active:scale-[0.98]
                                        ${isLate
                                            ? 'bg-amber-600 border-amber-400 shadow-sm text-white'
                                            : isPresent
                                                ? 'bg-emerald-600 border-emerald-400 shadow-sm text-white'
                                                : isInjured
                                                    ? 'bg-rose-500/10 border-rose-500/40 text-foreground'
                                                    : 'bg-background border-border text-foreground'
                                        }
                                    `}
                                >
                                    {/* Late toggle button */}
                                    <button
                                        type="button"
                                        onClick={(e) => handleMarkLate(player.id, e)}
                                        title="Toggle Late"
                                        className={`absolute top-1.5 left-1.5 rounded-full w-6 h-6 text-[11px] flex items-center justify-center transition-colors z-10 border
                                            ${isLate
                                                ? 'bg-amber-400 text-slate-950 border-amber-200 font-bold'
                                                : isPresent
                                                    ? 'bg-black/20 text-white border-white/20'
                                                    : 'bg-surface-1 text-muted-foreground border-border'
                                            }`}
                                    >
                                        🕒
                                    </button>

                                    {/* Injured toggle button — larger 28x28 touch target on mobile */}
                                    <button
                                        type="button"
                                        onClick={(e) => handleMarkInjured(player.id, e)}
                                        title="Toggle Injured"
                                        className={`absolute top-1.5 right-1.5 rounded-full w-6 h-6 text-[11px] flex items-center justify-center transition-colors z-10 border
                                            ${isInjured
                                                ? 'bg-rose-500 text-white border-rose-400'
                                                : isPresent
                                                    ? 'bg-black/20 text-white border-white/20'
                                                    : 'bg-surface-1 text-muted-foreground border-border'
                                            }`}
                                    >
                                        🚑
                                    </button>

                                    <div className="flex items-center gap-1">
                                        <span className={`text-[10px] font-extrabold uppercase tracking-wider ${isPresent ? 'text-emerald-100' : 'text-muted-foreground'}`}>
                                            {player.position}
                                        </span>
                                        {attendancePercent !== null && (
                                            <span className={`text-[9px] font-bold ${isPresent ? 'text-emerald-100' : 'text-muted-foreground'}`}>
                                                ({attendancePercent}%)
                                            </span>
                                        )}
                                    </div>
                                    <span className={`text-sm font-extrabold leading-tight truncate max-w-full px-1 ${isPresent ? 'text-white' : isInjured ? 'text-rose-600 dark:text-rose-400' : 'text-foreground'}`}>
                                        {player.firstName}
                                    </span>
                                    <span className={`text-[11px] font-medium leading-tight truncate max-w-full px-1 ${isPresent ? 'text-emerald-100' : 'text-muted-foreground'}`}>
                                        {player.lastName}
                                    </span>
                                    {isFormerOrDeleted && (
                                        <span className="mt-0.5 px-1.5 py-0.2 rounded text-[8px] font-bold uppercase bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-400/50">
                                            Left Club
                                        </span>
                                    )}
                                    <div className="mt-1.5 flex items-center gap-1 flex-wrap justify-center">
                                        <div className={`text-[9px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full
                                            ${isLate
                                                ? 'bg-black/25 text-white'
                                                : isPresent
                                                    ? 'bg-white/20 text-white'
                                                    : isInjured
                                                        ? 'bg-rose-500/20 text-rose-600 dark:text-rose-300'
                                                        : 'bg-surface-1 text-muted-foreground border border-border'
                                            }`}>
                                            {isLate ? '🕒 Late' : isPresent ? '✓ Present' : isInjured ? 'Injured' : 'Absent'}
                                        </div>
                                        {isLate && (
                                            <button
                                                type="button"
                                                onClick={(e) => handleIssueSessionFine(player, "late", e)}
                                                className="text-[9px] font-extrabold uppercase px-1.5 py-0.5 rounded-full bg-white text-amber-900 shadow-2xs"
                                            >
                                                {finedSessionPlayerIds[`${player.id}_late`] ? "✓ Fined" : "+£5 Fine"}
                                            </button>
                                        )}
                                    </div>
                                </div>
                            );
                        })}

                        {/* Guest Players */}
                        {session.attendance.filter(a => a.playerId.startsWith('guest:')).map((record) => {
                            const guestNameClean = record.playerId.split(':')[1].split('_')[0];
                            const isPresent = record.status === 'Present';
                            return (
                                <div
                                    key={record.playerId}
                                    onClick={() => handleTogglePresent(record.playerId)}
                                    className={`
                                        relative flex flex-col items-center justify-center p-3 rounded-xl border-2 cursor-pointer
                                        transition-all duration-150 select-none text-center gap-0.5 min-h-[96px] active:scale-[0.98]
                                        ${isPresent
                                            ? 'bg-gradient-to-br from-amber-500 to-yellow-600 border-amber-400 text-white shadow-sm'
                                            : 'bg-amber-500/10 border-amber-500/30 text-foreground'
                                        }
                                    `}
                                >
                                    <button
                                        type="button"
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            if (confirm("Remove guest player?")) {
                                                const updated = session.attendance.filter(a => a.playerId !== record.playerId);
                                                setSession({ ...session, attendance: updated });
                                                setUnsavedChanges(true);
                                            }
                                        }}
                                        title="Remove Guest"
                                        className="absolute top-1.5 right-1.5 rounded-full w-6 h-6 bg-black/20 text-white text-[10px] flex items-center justify-center z-10"
                                    >
                                        ✕
                                    </button>
                                    <span className={`text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded border
                                        ${isPresent
                                            ? 'bg-amber-400/30 text-white border-amber-300/40'
                                            : 'bg-amber-500/20 text-amber-700 dark:text-amber-300 border-amber-500/30'
                                        }`}
                                    >
                                        Trialist
                                    </span>
                                    <span className={`text-sm font-extrabold leading-tight mt-1 truncate max-w-full px-1 ${isPresent ? 'text-white' : 'text-foreground'}`}>
                                        {guestNameClean}
                                    </span>
                                    <div className={`mt-1.5 text-[9px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full
                                        ${isPresent ? 'bg-white/20 text-white' : 'bg-surface-1 text-muted-foreground'}`}>
                                        {isPresent ? '✓ Present' : 'Absent'}
                                    </div>
                                </div>
                            );
                        })}
                    </div>

                    {eligiblePlayers.length === 0 && (
                        <div className="text-center py-8 text-xs text-muted-foreground">No players found for this squad.</div>
                    )}
                </div>

                {/* Sticky Mobile Floating Save Bar when unsavedChanges is true */}
                {unsavedChanges && (
                    <div className="fixed bottom-20 left-4 right-4 z-40 bg-surface-1/95 backdrop-blur-md border border-brand/40 rounded-xl p-2.5 shadow-xl flex items-center justify-between gap-3">
                        <div className="min-w-0 pl-1">
                            <p className="text-xs font-extrabold text-foreground">Unsaved Register Changes</p>
                            <p className="text-[10px] text-muted-foreground truncate">
                                {presentCount} Present • {absentCount} Absent • {injuredCount} Injured
                            </p>
                        </div>
                        <Button
                            size="sm"
                            onClick={handleSave}
                            className="bg-brand hover:bg-brand/90 text-white font-bold h-9 px-4 shrink-0 shadow-sm"
                        >
                            Save Register
                        </Button>
                    </div>
                )}
            </div>

            {/* =====================================================================
                DESKTOP SESSION REGISTER VIEW (>= 768px) — UNTOUCHED
               ===================================================================== */}
            <div className="hidden md:block space-y-6">
            {/* Header */}
            <div className="flex items-center gap-4">
                <Button variant="ghost" size="icon" asChild>
                    <Link href="/training"><ArrowLeft className="h-4 w-4" /></Link>
                </Button>
                <div className="flex-1">
                    <h1 className="text-2xl font-bold text-foreground">Manage Session</h1>
                </div>
                {unsavedChanges && (
                    <Badge variant="destructive" className="animate-pulse">Unsaved Changes</Badge>
                )}
                <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                        setDeleteConfirmChecked(false);
                        setDeleteDialogOpen(true);
                    }}
                    className="border-slate-200 text-slate-600 hover:text-rose-600 hover:border-rose-300 hover:bg-rose-50 gap-1.5"
                >
                    <Trash2 className="h-4 w-4" />
                    Delete Session
                </Button>
            </div>

            {/* Session Details */}
            <Card className="w-full border-l-4 border-l-red-600 shadow-sm">
                <CardHeader className="pb-2">
                    <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
                        <div>
                            <Badge className="w-fit mb-2" variant="outline">
                                {formatSquad(session.squad as string)} Squad
                            </Badge>
                            <div className="flex items-center gap-2 mb-1 group">
                                <Input 
                                    value={session.topic || ""} 
                                    placeholder="General Session"
                                    onChange={(e) => {
                                        setSession({ ...session, topic: e.target.value });
                                        setUnsavedChanges(true);
                                    }}
                                    className="text-xl font-semibold leading-none tracking-tight h-auto py-1 px-2 border-slate-300 bg-white/5 hover:border-slate-400 focus-visible:ring-2 focus-visible:ring-brand shadow-sm transition-all w-full min-w-[200px] sm:max-w-[300px]"
                                />
                                <Pencil className="h-4 w-4 text-slate-400 group-hover:text-slate-600 transition-colors" />
                            </div>
                            <CardDescription className="mt-1">Session Details</CardDescription>
                        </div>
                        <div className="flex gap-3">
                            <div className="text-center px-4 py-2 bg-green-50 rounded-lg border border-green-100 min-w-[80px]">
                                <p className="text-2xl font-bold text-green-700 leading-none">{presentCount}</p>
                                <p className="text-xs text-green-600 font-bold uppercase tracking-wider mt-1">Present</p>
                            </div>
                            <div className="text-center px-4 py-2 bg-slate-100 rounded-lg border border-slate-200 min-w-[80px]">
                                <p className="text-2xl font-bold text-slate-600 leading-none">{absentCount}</p>
                                <p className="text-xs text-slate-500 font-bold uppercase tracking-wider mt-1">Absent</p>
                            </div>
                            {injuredCount > 0 && (
                                <div className="text-center px-4 py-2 bg-red-50 rounded-lg border border-red-100 min-w-[80px]">
                                    <p className="text-2xl font-bold text-red-700 leading-none">{injuredCount}</p>
                                    <p className="text-xs text-red-600 font-bold uppercase tracking-wider mt-1">Injured</p>
                                </div>
                            )}
                        </div>
                    </div>
                </CardHeader>
                <CardContent>
                    <div className="flex flex-wrap gap-x-8 gap-y-2 mt-2">
                        <div className="flex items-center gap-3 text-slate-700">
                            <CalendarDays className="h-5 w-5 text-red-600" />
                            <span className="font-medium">{session.date}</span>
                        </div>
                        <div className="flex items-center gap-3 text-slate-700">
                            <Clock className="h-5 w-5 text-red-600" />
                            <span className="font-medium">{session.time}</span>
                        </div>
                        <div className="flex items-center gap-3 text-slate-700">
                            <MapPin className="h-5 w-5 text-red-600" />
                            <span className="font-medium">{session.location}</span>
                        </div>
                    </div>
                </CardContent>
            </Card>

            {/* Attendance Register */}
            <Card className="shadow-sm">
                <CardHeader className="flex flex-row items-center justify-between border-b bg-slate-50/50 flex-wrap gap-3">
                    <div>
                        <CardTitle>Attendance Register</CardTitle>
                        <CardDescription>
                            Tap a player to mark <strong>Present</strong> (green). Tap again to mark Absent. Use 🚑 for injuries.
                        </CardDescription>
                    </div>
                    <div className="flex flex-wrap gap-2">
                        {eligiblePlayers.length > 0 && (
                            <>
                                {bulkUndoSnapshot && (
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        onClick={handleUndoBulkAttendance}
                                        className="border-amber-500/40 bg-amber-500/10 text-amber-700 hover:bg-amber-500/20 font-bold"
                                    >
                                        <RotateCcw className="h-4 w-4 mr-1.5" />
                                        {bulkUndoSnapshot.action === "clear" ? "Undo Clear All" : "Undo Mark All"}
                                    </Button>
                                )}
                                {!areAllFitPresent ? (
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        onClick={() => handleMarkAllFitPresent(eligiblePlayers.map((p) => p.id))}
                                        className="border-emerald-500/40 bg-emerald-500/10 text-emerald-700 hover:bg-emerald-500/20 font-bold"
                                    >
                                        <CheckCheck className="h-4 w-4 mr-1.5" />
                                        Mark All Fit Present
                                    </Button>
                                ) : !bulkUndoSnapshot ? (
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        onClick={() => handleClearAllPresent(eligiblePlayers.map((p) => p.id))}
                                        className="border-slate-300 bg-white text-slate-700 hover:bg-slate-100 font-bold"
                                    >
                                        <RotateCcw className="h-4 w-4 mr-1.5" />
                                        Clear All Present
                                    </Button>
                                ) : null}
                            </>
                        )}
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={handleCopySessionWhatsAppPoll}
                            className="border-emerald-500/40 text-emerald-700 hover:bg-emerald-500/10 font-semibold"
                        >
                            {copiedWaPoll ? (
                                <>
                                    <Check className="h-4 w-4 mr-1.5 text-emerald-600" /> Copied Poll!
                                </>
                            ) : (
                                <>
                                    <MessageCircle className="h-4 w-4 mr-1.5 text-emerald-600" /> Copy WhatsApp Poll
                                </>
                            )}
                        </Button>
                        <Button variant="outline" size="sm" onClick={downloadSessionCSV}>
                            <Download className="h-4 w-4 mr-2" /> Export
                        </Button>
                        <Button
                            onClick={handleSave}
                            disabled={!unsavedChanges}
                            className={unsavedChanges ? "bg-red-600 hover:bg-red-700" : ""}
                        >
                            {unsavedChanges ? "Save Changes" : "Saved ✓"}
                        </Button>
                    </div>
                </CardHeader>
                <CardContent className="p-4">
                    <div className="flex gap-2 mb-4 max-w-sm">
                        <Input 
                            placeholder="Guest Name (e.g. Liam Smith)" 
                            value={guestName} 
                            onChange={e => setGuestName(e.target.value)}
                            className="h-9 text-xs"
                        />
                        <Button onClick={handleAddGuest} size="sm" variant="outline" className="h-9 font-bold">
                            + Add Guest
                        </Button>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3">
                        {eligiblePlayers.map((player) => {
                            const record = session.attendance.find(a => a.playerId === player.id);
                            const status = record?.status ?? 'Absent';
                            const isPresent = status === 'Present' || status === 'Late';
                            const isLate = status === 'Late';
                            const isInjured = status === 'Injured';
                            const isFormerOrDeleted = isFormerPlayer(player) || isPlayerInDeletedSquad(player.squad, currentSquads);

                            // Compute percentage
                            const statRecord = attendanceStats[player.id];
                            const attendancePercent = statRecord && statRecord.total > 0 
                                ? Math.round((statRecord.present / statRecord.total) * 100)
                                : null;

                            return (
                                <div
                                    key={player.id}
                                    onClick={() => handleTogglePresent(player.id)}
                                    className={`
                                        relative flex flex-col items-center justify-center p-3 rounded-xl border-2 cursor-pointer
                                        transition-all duration-150 select-none text-center gap-1 min-h-[108px]
                                        ${isLate
                                            ? 'bg-amber-500 border-amber-400 shadow-md scale-[1.02] text-white'
                                            : isPresent
                                                ? 'bg-green-500 border-green-400 shadow-md scale-[1.02]'
                                                : isInjured
                                                    ? 'bg-red-50 border-red-300'
                                                    : 'bg-white border-slate-200 hover:border-slate-400 hover:bg-slate-50'
                                        }
                                    `}
                                >
                                    {/* Late toggle */}
                                    <button
                                        type="button"
                                        onClick={(e) => handleMarkLate(player.id, e)}
                                        title="Toggle Late"
                                        className={`absolute top-1.5 left-1.5 rounded-full w-5 h-5 text-[10px] flex items-center justify-center transition-colors z-10
                                            ${isLate ? 'bg-amber-300 text-slate-950 font-bold' : 'bg-slate-100 hover:bg-amber-100'}`}
                                    >
                                        🕒
                                    </button>

                                    {/* Injured toggle */}
                                    <button
                                        type="button"
                                        onClick={(e) => handleMarkInjured(player.id, e)}
                                        title="Toggle Injured"
                                        className={`absolute top-1.5 right-1.5 rounded-full w-5 h-5 text-[10px] flex items-center justify-center transition-colors z-10
                                            ${isInjured ? 'bg-red-500' : 'bg-slate-100 hover:bg-red-100'}`}
                                    >
                                        🚑
                                    </button>

                                    <div className="flex items-center gap-1">
                                        <span className={`text-[10px] font-bold uppercase tracking-wider ${isPresent ? 'text-green-100' : 'text-slate-400'}`}>
                                            {player.position}
                                        </span>
                                        {attendancePercent !== null && (
                                            <span className={`text-[9px] font-semibold ${isPresent ? 'text-green-200' : 'text-indigo-650'}`}>
                                                ({attendancePercent}%)
                                            </span>
                                        )}
                                    </div>
                                    <span className={`text-sm font-bold leading-tight ${isPresent ? 'text-white' : isInjured ? 'text-red-700' : 'text-slate-800'}`}>
                                        {player.firstName}
                                    </span>
                                    <span className={`text-[11px] leading-tight ${isPresent ? 'text-green-100' : 'text-slate-500'}`}>
                                        {player.lastName}
                                    </span>
                                    {isFormerOrDeleted && (
                                        <span className="mt-0.5 px-1.5 py-0.2 rounded text-[9px] font-bold uppercase bg-amber-500/20 text-amber-800 border border-amber-400/50">
                                            Left Club
                                        </span>
                                    )}
                                    <div className="mt-1.5 flex items-center gap-1 flex-wrap justify-center">
                                        <div className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full
                                            ${isLate ? 'bg-black/25 text-white' : isPresent ? 'bg-green-400 text-white' : isInjured ? 'bg-red-100 text-red-600' : 'bg-slate-100 text-slate-400'}`}>
                                            {isLate ? '🕒 Late' : isPresent ? '✓ Here' : isInjured ? 'Injured' : 'Absent'}
                                        </div>
                                        {isLate && (
                                            <button
                                                type="button"
                                                onClick={(e) => handleIssueSessionFine(player, "late", e)}
                                                className="text-[9px] font-extrabold uppercase px-1.5 py-0.5 rounded-full bg-white text-amber-900 shadow-2xs"
                                            >
                                                {finedSessionPlayerIds[`${player.id}_late`] ? "✓ Fined" : "+£5 Fine"}
                                            </button>
                                        )}
                                    </div>
                                </div>
                            );
                        })}

                        {/* Guest Players */}
                        {session.attendance.filter(a => a.playerId.startsWith('guest:')).map((record) => {
                            const guestNameClean = record.playerId.split(':')[1].split('_')[0];
                            const isPresent = record.status === 'Present';
                            return (
                                <div
                                    key={record.playerId}
                                    onClick={() => handleTogglePresent(record.playerId)}
                                    className={`
                                        relative flex flex-col items-center justify-center p-3 rounded-xl border-2 cursor-pointer
                                        transition-all duration-150 select-none text-center gap-1 min-h-[100px]
                                        ${isPresent
                                            ? 'bg-gradient-to-br from-amber-500 to-yellow-600 border-amber-400 text-white shadow-md scale-[1.02]'
                                            : 'bg-amber-50/30 border-amber-200/50 hover:bg-amber-50/60 hover:border-amber-300 text-slate-800'
                                        }
                                    `}
                                >
                                    <button
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            if (confirm("Remove guest player?")) {
                                                const updated = session.attendance.filter(a => a.playerId !== record.playerId);
                                                setSession({ ...session, attendance: updated });
                                                setUnsavedChanges(true);
                                            }
                                        }}
                                        title="Remove Guest"
                                        className="absolute top-1.5 right-1.5 rounded-full w-5 h-5 bg-slate-100 hover:bg-red-100 text-[10px] flex items-center justify-center transition-colors z-10 text-slate-500 hover:text-red-650"
                                    >
                                        ✕
                                    </button>
                                    <span className={`text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded border
                                        ${isPresent 
                                            ? 'bg-amber-400/30 text-white border-amber-300/40' 
                                            : 'bg-amber-100 text-amber-800 border-amber-200'
                                        }`}
                                    >
                                        Trialist
                                    </span>
                                    <span className={`text-sm font-bold leading-tight mt-1 ${isPresent ? 'text-white' : 'text-slate-800'}`}>
                                        {guestNameClean}
                                    </span>
                                    <div className={`mt-1.5 text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full
                                        ${isPresent ? 'bg-amber-400/40 text-white border border-amber-300/30' : 'bg-slate-100 text-slate-400'}`}>
                                        {isPresent ? '✓ Here' : 'Absent'}
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                    {eligiblePlayers.length === 0 && (
                        <div className="text-center py-10 text-slate-500">No players found for this squad.</div>
                    )}
                </CardContent>
            </Card>
            </div>

            <Dialog
                open={deleteDialogOpen}
                onOpenChange={(open) => {
                    if (!isDeletingSession) {
                        setDeleteDialogOpen(open);
                        if (!open) setDeleteConfirmChecked(false);
                    }
                }}
            >
                <DialogContent className="sm:max-w-[440px] bg-background border-border text-foreground">
                    {(() => {
                        const todayStr = new Date().toISOString().split("T")[0];
                        const isPast = session.date < todayStr;
                        return (
                            <>
                                <DialogHeader>
                                    <DialogTitle className="text-lg font-bold flex items-center gap-2 text-rose-600 dark:text-rose-400">
                                        <AlertTriangle className="h-5 w-5 shrink-0" />
                                        {isPast ? "Delete Past Training Session?" : "Delete Training Session?"}
                                    </DialogTitle>
                                    <DialogDescription className="text-xs text-muted-foreground">
                                        {isPast
                                            ? "This will permanently remove this past session and its recorded attendance from your club's training history."
                                            : "This scheduled session will be permanently deleted."}
                                    </DialogDescription>
                                </DialogHeader>

                                <div className="space-y-3 py-1">
                                    <div className="rounded-xl border border-border bg-surface-1 px-3 py-2.5 text-xs space-y-0.5">
                                        <p className="font-bold text-foreground">{session.topic || "General Preparation"}</p>
                                        <p className="text-muted-foreground">
                                            {formatFriendlyDate(session.date)} • {formatSquad(session.squad as string)} • {presentCount} Present
                                        </p>
                                    </div>

                                    {isPast && (
                                        <label className="flex items-start gap-2.5 rounded-xl border border-rose-500/35 bg-rose-500/10 p-3 cursor-pointer select-none">
                                            <input
                                                type="checkbox"
                                                checked={deleteConfirmChecked}
                                                onChange={(e) => setDeleteConfirmChecked(e.target.checked)}
                                                className="mt-0.5 h-4 w-4 accent-rose-600 cursor-pointer shrink-0"
                                            />
                                            <span className="text-xs font-semibold text-foreground leading-snug">
                                                I understand this will permanently delete this past session and erase its attendance history.
                                            </span>
                                        </label>
                                    )}
                                </div>

                                <DialogFooter className="gap-2 sm:gap-0 border-t border-border pt-4">
                                    <Button
                                        type="button"
                                        variant="outline"
                                        disabled={isDeletingSession}
                                        onClick={() => {
                                            setDeleteDialogOpen(false);
                                            setDeleteConfirmChecked(false);
                                        }}
                                        className="border-border text-foreground"
                                    >
                                        Cancel
                                    </Button>
                                    <Button
                                        type="button"
                                        variant="destructive"
                                        disabled={isDeletingSession || (isPast && !deleteConfirmChecked)}
                                        onClick={handleConfirmDeleteSession}
                                        className="font-bold gap-1.5"
                                    >
                                        <Trash2 className="h-4 w-4" />
                                        {isDeletingSession ? "Deleting..." : "Delete Permanently"}
                                    </Button>
                                </DialogFooter>
                            </>
                        );
                    })()}
                </DialogContent>
            </Dialog>
        </div>
    );
}
