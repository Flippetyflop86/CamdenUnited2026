"use client";

import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { useClub } from "@/context/club-context";
import { useAuth } from "@/context/auth-context";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Upload, Save, Shield, Plus, Trash2, Copy, Check, UserCheck, Users2, KeyRound, Link2, Sparkles } from "lucide-react";
import { ALL_PAGE_PERMISSIONS, PERMISSION_GROUPS, DEFAULT_GRANTED_PERMISSIONS } from "@/lib/permissions";
import { DataExport } from "@/components/admin/data-export";
import { ClaimablePreviewGenerator } from "@/components/admin/claimable-preview-generator";
import { WaitlistAdminPanel } from "@/components/admin/waitlist-admin-panel";
import { isPlatformFounder } from "@/lib/feature-flags";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Switch } from "@/components/ui/switch";
import { supabase } from "@/lib/supabase";
import { Textarea } from "@/components/ui/textarea";
import { logActivity } from "@/lib/activity";

export default function AdminPage() {
    const { settings, updateSettings } = useClub();
    const hasInitialized = useRef(false);
    
    const getCached = (key: string) => {
        if (typeof window !== 'undefined') {
            return sessionStorage.getItem(`clubflow_admin_${key}`);
        }
        return null;
    };

    // Identity
    const [name, setName] = useState(() => getCached("name") ?? settings.name);
    const [logo, setLogo] = useState<string | null>(() => settings.logo);
    const [squads, setSquads] = useState<string[]>(() => {
        const cached = getCached("squads");
        if (cached) return JSON.parse(cached);
        return settings.squads || [];
    });
    const [homeGround, setHomeGround] = useState(() => getCached("homeGround") ?? settings.homeGround ?? "");
    const [foundingYear, setFoundingYear] = useState(() => getCached("foundingYear") ?? settings.foundingYear?.toString() ?? "");
    const [twitterUrl, setTwitterUrl] = useState(() => getCached("twitterUrl") ?? settings.twitterUrl ?? "");
    const [instagramUrl, setInstagramUrl] = useState(() => getCached("instagramUrl") ?? settings.instagramUrl ?? "");

    // Colors & Kits
    const [primaryColor, setPrimaryColor] = useState(() => getCached("primaryColor") ?? settings.primaryColor);
    const [homeKitShirt, setHomeKitShirt] = useState(() => getCached("homeKitShirt") ?? settings.homeKitShirt);
    const [homeKitShorts, setHomeKitShorts] = useState(() => getCached("homeKitShorts") ?? settings.homeKitShorts);
    const [homeKitSocks, setHomeKitSocks] = useState(() => getCached("homeKitSocks") ?? settings.homeKitSocks);
    const [awayKitShirt, setAwayKitShirt] = useState(() => getCached("awayKitShirt") ?? settings.awayKitShirt);
    const [awayKitShorts, setAwayKitShorts] = useState(() => getCached("awayKitShorts") ?? settings.awayKitShorts);
    const [awayKitSocks, setAwayKitSocks] = useState(() => getCached("awayKitSocks") ?? settings.awayKitSocks);

    // League
    const [leagueUrl, setLeagueUrl] = useState(() => getCached("leagueUrl") ?? settings.leagueUrl ?? "");
    const [leaguePosition, setLeaguePosition] = useState(() => getCached("leaguePosition") ?? settings.leaguePosition?.toString() ?? "");

    // Finance & Sponsors
    const [monthlySubs, setMonthlySubs] = useState(() => getCached("monthlySubs") ?? settings.monthlySubs?.toString() ?? "0");
    const [subsEnabled, setSubsEnabled] = useState(() => {
        const cached = getCached("subsEnabled");
        if (cached !== null) return cached === "true";
        return settings.subsEnabled !== undefined ? settings.subsEnabled : true;
    });
    const [contractsEnabled, setContractsEnabled] = useState(() => {
        const cached = getCached("contractsEnabled");
        if (cached !== null) return cached === "true";
        return settings.contractsEnabled !== undefined ? settings.contractsEnabled : false;
    });
    const [finesEnabled, setFinesEnabled] = useState(() => {
        const cached = getCached("finesEnabled");
        if (cached !== null) return cached === "true";
        return settings.finesEnabled;
    });
    const [fineCategories, setFineCategories] = useState<{name: string, amount: number}[]>(() => {
        const cached = getCached("fineCategories");
        if (cached) return JSON.parse(cached);
        return settings.fineCategories || [];
    });
    const [sponsorLogo, setSponsorLogo] = useState<string | null>(settings.sponsorLogo);

    // Notifications
    const [notificationsEnabled, setNotificationsEnabled] = useState(() => {
        const cached = getCached("notificationsEnabled");
        if (cached !== null) return cached === "true";
        return settings.notificationsEnabled || false;
    });
    const [notificationEmail, setNotificationEmail] = useState(() => getCached("notificationEmail") ?? settings.notificationEmail ?? "");
    const [measurementUnit, setMeasurementUnit] = useState<"metric" | "imperial">(() => (getCached("measurementUnit") ?? settings.measurementUnit ?? "metric") as "metric" | "imperial");
    const [useMatchdayNumbering, setUseMatchdayNumbering] = useState(() => {
        const cached = getCached("useMatchdayNumbering");
        if (cached !== null) return cached === "true";
        return settings.useMatchdayNumbering || false;
    });
    const [enabledMatchFormats, setEnabledMatchFormats] = useState<("5v5" | "7v7" | "9v9" | "11v11")[]>(() => {
        const cached = getCached("enabledMatchFormats");
        if (cached) {
            try { return JSON.parse(cached); } catch {}
        }
        return settings.enabledMatchFormats?.length ? settings.enabledMatchFormats : ["11v11"];
    });
    const [equalPlayTimeEnabled, setEqualPlayTimeEnabled] = useState<boolean>(() => {
        const cached = getCached("equalPlayTimeEnabled");
        if (cached !== null) return cached === "true";
        return settings.equalPlayTimeEnabled || false;
    });
    const [defaultMatchDuration, setDefaultMatchDuration] = useState<string>(() => {
        const cached = getCached("defaultMatchDuration");
        if (cached) return cached;
        return String(settings.defaultMatchDuration || 90);
    });
    const [defaultHomeKickOff, setDefaultHomeKickOff] = useState<string>(() => {
        const cached = getCached("defaultHomeKickOff");
        if (cached) return cached;
        return settings.defaultHomeKickOff || "15:00";
    });

    const [isMigrating, setIsMigrating] = useState(false);
    const [isSaving, setIsSaving] = useState(false);

    // Poll Generator States
    const [upcomingSessions, setUpcomingSessions] = useState<any[]>([]);
    const [upcomingMatches, setUpcomingMatches] = useState<any[]>([]);
    const [pollType, setPollType] = useState<"training" | "match">("training");
    const [selectedEventId, setSelectedEventId] = useState<string>("");
    const [trainingDeadline, setTrainingDeadline] = useState("thursday evening");
    const [meetupOffset, setMeetupOffset] = useState("90");
    const [copiedPoll, setCopiedPoll] = useState(false);
    const [pollMessage, setPollMessage] = useState("");
    const [lastGeneratedMessage, setLastGeneratedMessage] = useState("");
    const [isPollMessageEdited, setIsPollMessageEdited] = useState(false);

    const DEFAULT_TRAINING_TEMPLATE = `⚽ Training Availability Poll\n📅 Date: {date}\n⏰ Time: {time}\n📍 Venue: {location}\n\nAvailable (Ready to train)\nNot Available\n50/50 (will let you know by {deadline})`;
    const DEFAULT_MATCH_TEMPLATE = `⚽ Matchday Squad Availability Poll 🏟️\n🆚 Opponent: {opponent} ({home_away})\n📅 Date: {date}\n⏰ Kick-Off: {time} (Meet at {meet_time})\n🏆 Competition: {competition}\n\nAvailable (Selected & ready to play)\nNot Available\nInjured / Doubtful (Will update manager)`;

    const [trainingTemplate, setTrainingTemplate] = useState(() => {
        const cached = getCached("trainingTemplate");
        if (cached) return cached;
        if (settings.whatsappPollMessage) {
            try {
                const parsed = JSON.parse(settings.whatsappPollMessage);
                return parsed.training || DEFAULT_TRAINING_TEMPLATE;
            } catch (e) {
                if (settings.whatsappPollMessage.includes("Training")) {
                    return settings.whatsappPollMessage;
                }
            }
        }
        return DEFAULT_TRAINING_TEMPLATE;
    });

    const [matchTemplate, setMatchTemplate] = useState(() => {
        const cached = getCached("matchTemplate");
        if (cached) return cached;
        if (settings.whatsappPollMessage) {
            try {
                const parsed = JSON.parse(settings.whatsappPollMessage);
                return parsed.match || DEFAULT_MATCH_TEMPLATE;
            } catch (e) {
                if (settings.whatsappPollMessage.includes("Matchday")) {
                    return settings.whatsappPollMessage;
                }
            }
        }
        return DEFAULT_MATCH_TEMPLATE;
    });

    const { user, role: userRole, isManager, pagePermissions, refreshPermissions, clubId } = useAuth();
    const isFounder = isManager && isPlatformFounder(user?.email);
    const [managerName, setManagerName] = useState(() => getCached("managerName") ?? "");
    const [teamMembers, setTeamMembers] = useState<any[]>([]);
    const [invitations, setInvitations] = useState<any[]>([]);
    // Invite form state
    const [inviteEmail, setInviteEmail] = useState("");
    const [inviteDisplayName, setInviteDisplayName] = useState("");
    const [inviteRole, setInviteRole] = useState("staff");
    const [invitePermissions, setInvitePermissions] = useState<string[]>(DEFAULT_GRANTED_PERMISSIONS);
    const [isInviting, setIsInviting] = useState(false);
    const [generatedLink, setGeneratedLink] = useState("");
    const [copiedLink, setCopiedLink] = useState(false);
    // Member permissions editing
    const [editingMemberId, setEditingMemberId] = useState<string | null>(null);
    const [editingPermissions, setEditingPermissions] = useState<string[]>([]);
    const [isSavingPerms, setIsSavingPerms] = useState(false);
    const [activities, setActivities] = useState<any[]>([]);
    const [isLoadingActivities, setIsLoadingActivities] = useState(false);

    const fetchEvents = async () => {
        try {
            const today = new Date().toISOString().split('T')[0];
            const { data: sessions } = await supabase
                .from('training_sessions')
                .select('*')
                .gte('date', today)
                .order('date', { ascending: true })
                .limit(10);
            if (sessions) setUpcomingSessions(sessions);

            const { data: matchesData } = await supabase
                .from('matches')
                .select('*')
                .gte('date', today)
                .order('date', { ascending: true })
                .limit(10);
            if (matchesData) setUpcomingMatches(matchesData);
        } catch (err) {
            console.error("Error fetching upcoming events for poll generator:", err);
        }
    };

    useEffect(() => {
        if (pollType === "training" && upcomingSessions.length > 0) {
            setSelectedEventId(upcomingSessions[0].id);
        } else if (pollType === "match" && upcomingMatches.length > 0) {
            setSelectedEventId(upcomingMatches[0].id);
        }
    }, [pollType, upcomingSessions, upcomingMatches]);

    useEffect(() => {
        const cachedManager = sessionStorage.getItem("clubflow_admin_managerName");
        if (cachedManager) {
            setManagerName(cachedManager);
        } else if (user?.user_metadata?.full_name) {
            setManagerName(user.user_metadata.full_name);
        }
    }, [user]);

    useEffect(() => {
        if (settings.isOnboarded) {
            fetchTeamAccess();
            fetchEvents();
            fetchActivities();
        }
    }, [settings]);

    useEffect(() => {
        if (settings && !hasInitialized.current) {
            const getCached = (key: string) => sessionStorage.getItem(`clubflow_admin_${key}`);

            setName(getCached("name") ?? settings.name);
            setLogo(settings.logo);
            
            const cachedSquads = getCached("squads");
            setSquads(cachedSquads ? JSON.parse(cachedSquads) : (settings.squads || []));
            
            setHomeGround(getCached("homeGround") ?? settings.homeGround ?? "");
            setFoundingYear(getCached("foundingYear") ?? settings.foundingYear?.toString() ?? "");
            setTwitterUrl(getCached("twitterUrl") ?? settings.twitterUrl ?? "");
            setInstagramUrl(getCached("instagramUrl") ?? settings.instagramUrl ?? "");
            setPrimaryColor(getCached("primaryColor") ?? settings.primaryColor);
            setHomeKitShirt(getCached("homeKitShirt") ?? settings.homeKitShirt);
            setHomeKitShorts(getCached("homeKitShorts") ?? settings.homeKitShorts);
            setHomeKitSocks(getCached("homeKitSocks") ?? settings.homeKitSocks);
            setAwayKitShirt(getCached("awayKitShirt") ?? settings.awayKitShirt);
            setAwayKitShorts(getCached("awayKitShorts") ?? settings.awayKitShorts);
            setAwayKitSocks(getCached("awayKitSocks") ?? settings.awayKitSocks);
            setLeagueUrl(getCached("leagueUrl") ?? settings.leagueUrl ?? "");
            setLeaguePosition(getCached("leaguePosition") ?? settings.leaguePosition?.toString() ?? "");
            setMonthlySubs(getCached("monthlySubs") ?? settings.monthlySubs?.toString() ?? "0");
            
            const cachedSubsEnabled = getCached("subsEnabled");
            setSubsEnabled(cachedSubsEnabled !== null ? cachedSubsEnabled === "true" : (settings.subsEnabled !== undefined ? settings.subsEnabled : true));
            
            const cachedContracts = getCached("contractsEnabled");
            setContractsEnabled(cachedContracts !== null ? cachedContracts === "true" : (settings.contractsEnabled !== undefined ? settings.contractsEnabled : false));
            
            const cachedFines = getCached("finesEnabled");
            setFinesEnabled(cachedFines !== null ? cachedFines === "true" : settings.finesEnabled);
            
            const cachedFineCategories = getCached("fineCategories");
            setFineCategories(cachedFineCategories ? JSON.parse(cachedFineCategories) : (settings.fineCategories || []));
            
            setSponsorLogo(settings.sponsorLogo);
            
            const cachedNotifications = getCached("notificationsEnabled");
            setNotificationsEnabled(cachedNotifications !== null ? cachedNotifications === "true" : (settings.notificationsEnabled || false));
            
            setNotificationEmail(getCached("notificationEmail") ?? settings.notificationEmail ?? "");
            const cachedUnit = getCached("measurementUnit");
            setMeasurementUnit((cachedUnit ?? settings.measurementUnit ?? "metric") as "metric" | "imperial");

            const cachedUseMatchdayNumbering = getCached("useMatchdayNumbering");
            setUseMatchdayNumbering(cachedUseMatchdayNumbering !== null ? cachedUseMatchdayNumbering === "true" : (settings.useMatchdayNumbering || false));

            const cachedEnabledFormats = getCached("enabledMatchFormats");
            if (cachedEnabledFormats) {
                try { setEnabledMatchFormats(JSON.parse(cachedEnabledFormats)); } catch {}
            } else if (settings.enabledMatchFormats?.length) {
                setEnabledMatchFormats(settings.enabledMatchFormats);
            }

            const cachedEqualTime = getCached("equalPlayTimeEnabled");
            setEqualPlayTimeEnabled(cachedEqualTime !== null ? cachedEqualTime === "true" : (settings.equalPlayTimeEnabled || false));

            const cachedMatchDuration = getCached("defaultMatchDuration");
            setDefaultMatchDuration(cachedMatchDuration ?? String(settings.defaultMatchDuration || 90));

            const cachedDefaultKo = getCached("defaultHomeKickOff");
            setDefaultHomeKickOff(cachedDefaultKo ?? (settings.defaultHomeKickOff || "15:00"));

            const cachedTraining = getCached("trainingTemplate");
            const cachedMatch = getCached("matchTemplate");
            
            let parsedTraining = DEFAULT_TRAINING_TEMPLATE;
            let parsedMatch = DEFAULT_MATCH_TEMPLATE;
            if (settings.whatsappPollMessage) {
                try {
                    const parsed = JSON.parse(settings.whatsappPollMessage);
                    if (parsed.training) parsedTraining = parsed.training;
                    if (parsed.match) parsedMatch = parsed.match;
                } catch (e) {
                    if (settings.whatsappPollMessage.includes("Training")) {
                        parsedTraining = settings.whatsappPollMessage;
                    } else if (settings.whatsappPollMessage.includes("Matchday")) {
                        parsedMatch = settings.whatsappPollMessage;
                    }
                }
            }
            setTrainingTemplate(cachedTraining ?? parsedTraining);
            setMatchTemplate(cachedMatch ?? parsedMatch);
            
            hasInitialized.current = true;
        }
    }, [settings]);

    // Save admin settings fields to sessionStorage whenever they change
    useEffect(() => {
        if (!hasInitialized.current) return;

        const cache = {
            name,
            squads: JSON.stringify(squads),
            homeGround,
            foundingYear,
            twitterUrl,
            instagramUrl,
            primaryColor,
            homeKitShirt,
            homeKitShorts,
            homeKitSocks,
            awayKitShirt,
            awayKitShorts,
            awayKitSocks,
            leagueUrl,
            leaguePosition,
            monthlySubs,
            subsEnabled: String(subsEnabled),
            contractsEnabled: String(contractsEnabled),
            finesEnabled: String(finesEnabled),
            fineCategories: JSON.stringify(fineCategories),
            notificationsEnabled: String(notificationsEnabled),
            notificationEmail,
            managerName,
            trainingTemplate,
            matchTemplate,
            measurementUnit,
            useMatchdayNumbering: String(useMatchdayNumbering),
            enabledMatchFormats: JSON.stringify(enabledMatchFormats),
            equalPlayTimeEnabled: String(equalPlayTimeEnabled),
            defaultMatchDuration
        };

        Object.entries(cache).forEach(([key, val]) => {
            sessionStorage.setItem(`clubflow_admin_${key}`, String(val));
        });
    }, [
        name, squads, homeGround, foundingYear, twitterUrl, instagramUrl, primaryColor,
        homeKitShirt, homeKitShorts, homeKitSocks, awayKitShirt, awayKitShorts, awayKitSocks,
        leagueUrl, leaguePosition, monthlySubs, subsEnabled, contractsEnabled, finesEnabled,
        fineCategories, notificationsEnabled, notificationEmail, managerName, trainingTemplate, matchTemplate, measurementUnit, useMatchdayNumbering,
        enabledMatchFormats, equalPlayTimeEnabled, defaultMatchDuration
    ]);

    const fetchTeamAccess = async () => {
        try {
            const { data: members } = await supabase.from('club_members').select('*');
            if (members) setTeamMembers(members);
            const { data: invites } = await supabase.from('club_invitations').select('*').is('accepted_at', null);
            if (invites) setInvitations(invites);
        } catch (err) {
            console.error("Error fetching team access:", err);
        }
    };

    const fetchActivities = async () => {
        setIsLoadingActivities(true);
        try {
            const { data, error } = await supabase
                .from('activity_logs')
                .select('*')
                .order('created_at', { ascending: false })
                .limit(100);
            if (error) throw error;
            if (data) setActivities(data);
        } catch (err) {
            console.error("Error fetching activities:", err);
        } finally {
            setIsLoadingActivities(false);
        }
    };

    const toggleInvitePermission = (key: string) => {
        setInvitePermissions(prev =>
            prev.includes(key) ? prev.filter(k => k !== key) : [...prev, key]
        );
    };

    const handleSendInvite = async () => {
        if (!inviteEmail.trim()) return;
        setIsInviting(true);
        setGeneratedLink("");
        try {
            const { data: currentMember } = await supabase
                .from('club_members').select('club_id').eq('user_id', user?.id).single();
            if (!currentMember) { alert("Could not find your club."); setIsInviting(false); return; }

            // Generate a unique token
            const token = crypto.randomUUID();

            const { error } = await supabase.from('club_invitations').insert([{
                club_id: currentMember.club_id,
                email: inviteEmail.trim().toLowerCase(),
                display_name: inviteDisplayName.trim() || null,
                role: inviteRole,
                page_permissions: inviteRole === 'manager' ? [] : invitePermissions,
                token,
            }]);
            if (error) throw error;

            // Build the invite link
            const link = `${window.location.origin}/join?token=${token}`;
            supabase.auth.getSession().then(({ data: { session } }) => {
                if (!session?.access_token) return;
                fetch("/api/staff/invite", {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                        Authorization: `Bearer ${session.access_token}`,
                    },
                    body: JSON.stringify({
                        clubId: currentMember.club_id,
                        email: inviteEmail.trim().toLowerCase(),
                        displayName: inviteDisplayName.trim() || undefined,
                        role: inviteRole,
                        inviteUrl: link,
                    }),
                }).catch(() => {});
            });
            setGeneratedLink(link);
            setInviteEmail("");
            setInviteDisplayName("");
            setInvitePermissions(DEFAULT_GRANTED_PERMISSIONS);
            await fetchTeamAccess();
        } catch (err: any) {
            alert("Failed to create invite: " + (err.message || JSON.stringify(err)));
        } finally {
            setIsInviting(false);
        }
    };

    const handleCopyLink = async () => {
        if (!generatedLink) return;
        await navigator.clipboard.writeText(generatedLink);
        setCopiedLink(true);
        setTimeout(() => setCopiedLink(false), 2000);
    };

    const handleDeleteInvite = async (id: string) => {
        if (!confirm("Cancel this invitation?")) return;
        try {
            const { error } = await supabase.from('club_invitations').delete().eq('id', id);
            if (error) throw error;
            await fetchTeamAccess();
        } catch (err: any) {
            alert("Failed to delete invitation: " + err.message);
        }
    };

    const startEditingMember = (member: any) => {
        setEditingMemberId(member.user_id);
        setEditingPermissions(member.page_permissions || []);
    };

    const toggleEditPermission = (key: string) => {
        setEditingPermissions(prev =>
            prev.includes(key) ? prev.filter(k => k !== key) : [...prev, key]
        );
    };

    const handleSavePermissions = async (userId: string) => {
        setIsSavingPerms(true);
        try {
            const { error } = await supabase
                .from('club_members')
                .update({ page_permissions: editingPermissions })
                .eq('user_id', userId);
            if (error) throw error;
            await fetchTeamAccess();
            // If we just edited our own perms, refresh context
            if (userId === user?.id) await refreshPermissions();
            setEditingMemberId(null);
        } catch (err: any) {
            alert("Failed to save: " + err.message);
        } finally {
            setIsSavingPerms(false);
        }
    };
    
    const handleDeleteMember = async (memberUserId: string, memberName: string) => {
        if (!confirm(`Are you sure you want to remove ${memberName || "this member"} from the club? This will revoke all their access.`)) return;
        try {
            const { error } = await supabase
                .from('club_members')
                .delete()
                .eq('user_id', memberUserId);
            if (error) throw error;
            await fetchTeamAccess();
        } catch (err: any) {
            alert("Failed to delete member: " + err.message);
        }
    };
    const calculateMeetTime = (kickoffTime: string, offsetMin: number = 90) => {
        if (!kickoffTime) return "TBC";
        try {
            const timeClean = kickoffTime.trim().toLowerCase();
            let hours = 0;
            let minutes = 0;
            
            const match24 = timeClean.match(/^(\d{1,2})[.:](\d{2})$/);
            const match12 = timeClean.match(/^(\d{1,2})[.:](\d{2})\s*(am|pm)$/);
            
            if (match12) {
                hours = parseInt(match12[1], 10);
                minutes = parseInt(match12[2], 10);
                const ampm = match12[3];
                if (ampm === 'pm' && hours < 12) hours += 12;
                if (ampm === 'am' && hours === 12) hours = 0;
            } else if (match24) {
                hours = parseInt(match24[1], 10);
                minutes = parseInt(match24[2], 10);
            } else {
                const matchSingle = timeClean.match(/^(\d{1,2})$/);
                if (matchSingle) {
                    hours = parseInt(matchSingle[1], 10);
                } else {
                    return `TBC (Meet ${offsetMin}m before)`;
                }
            }
            
            let meetMinutes = hours * 60 + minutes - offsetMin;
            if (meetMinutes < 0) meetMinutes += 24 * 60;
            
            const meetHours = Math.floor(meetMinutes / 60);
            const meetMins = meetMinutes % 60;
            
            const pad = (n: number) => String(n).padStart(2, '0');
            return `${pad(meetHours)}:${pad(meetMins)}`;
        } catch (e) {
            return `TBC (Meet ${offsetMin}m before)`;
        }
    };

    const generatePollMessage = () => {
        if (pollType === "training") {
            const session = upcomingSessions.find(s => s.id === selectedEventId);
            if (!session) return "No upcoming training sessions scheduled. Go to Training tab to create one.";
            
            const formatDate = (dateStr: string) => {
                const options: Intl.DateTimeFormatOptions = { weekday: 'long', month: 'short', day: 'numeric' };
                return new Date(dateStr).toLocaleDateString('en-US', options);
            };
            
            const template = trainingTemplate || DEFAULT_TRAINING_TEMPLATE;
            return template
                .replace(/{club_name}/g, name || settings.name || "Club")
                .replace(/{date}/g, formatDate(session.date))
                .replace(/{time}/g, session.time || "")
                .replace(/{location}/g, session.location || "")
                .replace(/{deadline}/g, trainingDeadline || "");
        } else {
            const match = upcomingMatches.find(m => m.id === selectedEventId);
            if (!match) return "No upcoming matches scheduled. Go to Matches tab to create one.";
            
            const formatDate = (dateStr: string) => {
                const options: Intl.DateTimeFormatOptions = { weekday: 'long', month: 'short', day: 'numeric' };
                return new Date(dateStr).toLocaleDateString('en-US', options);
            };
            
            const offsetNum = parseInt(meetupOffset, 10) || 90;
            const meetTime = calculateMeetTime(match.time || "", offsetNum);
            
            const template = matchTemplate || DEFAULT_MATCH_TEMPLATE;
            return template
                .replace(/{club_name}/g, name || settings.name || "Club")
                .replace(/{opponent}/g, match.opponent || "")
                .replace(/{home_away}/g, match.is_home ? 'Home' : 'Away')
                .replace(/{date}/g, formatDate(match.date))
                .replace(/{time}/g, match.time || 'TBC')
                .replace(/{meet_time}/g, meetTime || 'TBC')
                .replace(/{competition}/g, match.competition || "");
        }
    };

    useEffect(() => {
        const newGen = generatePollMessage();
        if (!isPollMessageEdited || newGen !== lastGeneratedMessage) {
            setPollMessage(newGen);
            setLastGeneratedMessage(newGen);
            setIsPollMessageEdited(false);
        }
    }, [pollType, selectedEventId, trainingDeadline, meetupOffset, upcomingSessions, upcomingMatches, settings, name, trainingTemplate, matchTemplate]);

    const handleCopyPoll = async () => {
        const text = pollMessage;
        if (!text || text.startsWith("No upcoming") || text.startsWith("Select")) return;
        await navigator.clipboard.writeText(text);
        setCopiedPoll(true);
        setTimeout(() => setCopiedPoll(false), 2000);
    };

    const handleResetPoll = () => {
        if (pollType === "training") {
            setTrainingTemplate(DEFAULT_TRAINING_TEMPLATE);
        } else {
            setMatchTemplate(DEFAULT_MATCH_TEMPLATE);
        }
        setIsPollMessageEdited(false);
    };

    const insertEmoji = (emoji: string) => {
        const textarea = document.getElementById("templateInput") as HTMLTextAreaElement;
        if (!textarea) return;

        const start = textarea.selectionStart;
        const end = textarea.selectionEnd;
        const text = textarea.value;
        const before = text.substring(0, start);
        const after = text.substring(end, text.length);
        const newText = before + emoji + after;

        if (pollType === "training") {
            setTrainingTemplate(newText);
        } else {
            setMatchTemplate(newText);
        }

        // Refocus textarea and restore selection
        setTimeout(() => {
            textarea.focus();
            textarea.setSelectionRange(start + emoji.length, start + emoji.length);
        }, 0);
    };

    const [logoFile, setLogoFile] = useState<File | null>(null);
    const [sponsorFile, setSponsorFile] = useState<File | null>(null);
    const [csvFile, setCsvFile] = useState<File | null>(null);
    const [isImporting, setIsImporting] = useState(false);
    const [isArchiving, setIsArchiving] = useState(false);

    const SAFE_IMAGE_MIME_TO_EXT: Record<string, string> = {
        "image/jpeg": "jpg",
        "image/png": "png",
        "image/webp": "webp",
        "image/gif": "gif",
    };

    const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>, setPreview: (v: string) => void, setFile: (f: File) => void) => {
        const file = e.target.files?.[0];
        if (file) {
            if (file.size > 2 * 1024 * 1024) {
                alert("File is too large. Maximum size allowed is 2MB.");
                e.target.value = "";
                return;
            }
            if (!SAFE_IMAGE_MIME_TO_EXT[file.type]) {
                alert("Invalid file type. For security, only PNG, JPG, WEBP, and GIF images are allowed (SVG is blocked).");
                e.target.value = "";
                return;
            }
            setFile(file);
            const reader = new FileReader();
            reader.onloadend = () => {
                setPreview(reader.result as string);
            };
            reader.readAsDataURL(file);
        }
    };

    const uploadFileIfAny = async (file: File | null, existingUrl: string | null, bucket: string) => {
        if (!file) return existingUrl;
        const safeExt = SAFE_IMAGE_MIME_TO_EXT[file.type];
        if (!safeExt) return existingUrl;

        try {
            const randId =
                typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
                    ? crypto.randomUUID()
                    : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
            const fileName = `${randId}.${safeExt}`;
            const filePath = clubId ? `${clubId}/${fileName}` : fileName;

            const { error: uploadError } = await supabase.storage
                .from(bucket)
                .upload(filePath, file, { upsert: true, contentType: file.type });

            if (uploadError) throw uploadError;

            const { data: { publicUrl } } = supabase.storage
                .from(bucket)
                .getPublicUrl(filePath);
                
            return publicUrl;
        } catch (error) {
            console.error(`Error uploading to ${bucket}:`, error);
            return existingUrl;
        }
    };

    const handleSave = async () => {
        setIsSaving(true);
        try {
            const finalLogo = await uploadFileIfAny(logoFile, logo, 'club_logos');
            const finalSponsor = await uploadFileIfAny(sponsorFile, sponsorLogo, 'club_logos');

            if (managerName.trim()) {
                const { error: userUpdateErr } = await supabase.auth.updateUser({
                    data: { full_name: managerName }
                });
                if (userUpdateErr) console.warn("Failed to update manager name:", userUpdateErr);
            }

            await updateSettings({ 
                name, 
                logo: finalLogo,
                primaryColor,
                squads,
                homeGround,
                foundingYear: foundingYear ? parseInt(foundingYear) : null,
                twitterUrl,
                instagramUrl,
                homeKitShirt,
                homeKitShorts,
                homeKitSocks,
                awayKitShirt,
                awayKitShorts,
                awayKitSocks,
                leagueUrl,
                leaguePosition: leaguePosition ? parseInt(leaguePosition) : null,
                monthlySubs: parseFloat(monthlySubs) || 0,
                subsEnabled,
                contractsEnabled,
                finesEnabled,
                fineCategories,
                notificationsEnabled,
                notificationEmail,
                sponsorLogo: finalSponsor,
                measurementUnit,
                useMatchdayNumbering,
                enabledMatchFormats: enabledMatchFormats.length > 0 ? enabledMatchFormats : ["11v11"],
                equalPlayTimeEnabled,
                defaultMatchDuration: Math.max(10, Math.min(120, parseInt(defaultMatchDuration, 10) || 90)),
                defaultHomeKickOff: /^\d{2}:\d{2}$/.test(defaultHomeKickOff.trim())
                    ? defaultHomeKickOff.trim()
                    : "15:00",
                whatsappPollMessage: JSON.stringify({
                    training: trainingTemplate,
                    match: matchTemplate
                })
            });
            logActivity("Updated Club Settings", `Saved changes to club details, primary color, or squads.`);
            alert("Settings saved successfully!");

            // Clear admin settings cache keys from sessionStorage
            const ADMIN_CACHE_KEYS = [
                "name", "squads", "homeGround", "foundingYear", "twitterUrl", "instagramUrl", "primaryColor",
                "homeKitShirt", "homeKitShorts", "homeKitSocks", "awayKitShirt", "awayKitShorts", "awayKitSocks",
                "leagueUrl", "leaguePosition", "monthlySubs", "subsEnabled", "contractsEnabled", "finesEnabled",
                "fineCategories", "notificationsEnabled", "notificationEmail", "managerName", "trainingTemplate", "matchTemplate", "measurementUnit", "useMatchdayNumbering",
                "enabledMatchFormats", "equalPlayTimeEnabled", "defaultMatchDuration", "defaultHomeKickOff"
            ];
            ADMIN_CACHE_KEYS.forEach(key => sessionStorage.removeItem(`clubflow_admin_${key}`));
        } catch (error) {
            console.error(error);
            alert("Failed to save settings.");
        } finally {
            setIsSaving(false);
        }
    };

    const handleMigrate = async () => {
        if (!confirm("This will overwrite Supabase data with your Seed Data. Continue?")) return;

        setIsMigrating(true);
        try {
            const { data: { session } } = await supabase.auth.getSession();
            const token = session?.access_token || "";

            const res = await fetch("/api/seed", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "Authorization": `Bearer ${token}`
                }
            });
            const data = await res.json();
            if (res.ok) {
                alert(`Migration Success!\nPlayers: ${data.results.players}\nMatches: ${data.results.matches}`);
            } else {
                alert(`Migration Failed: ${data.error}`);
            }
        } catch (err: any) {
            alert("Error migrating: " + err.message);
        } finally {
            setIsMigrating(false);
        }
    };

    const handleImportCsv = async () => {
        if (!csvFile) return alert("Please select a CSV file first.");
        setIsImporting(true);
        try {
            const Papa = (await import('papaparse')).default;
            Papa.parse(csvFile, {
                header: true,
                skipEmptyLines: true,
                complete: async (results) => {
                    if (results.errors.length > 0) {
                        alert("Error parsing CSV: " + results.errors[0].message);
                        setIsImporting(false);
                        return;
                    }
                    
                    const players = results.data.map((row: any) => ({
                        first_name: row.first_name || row.firstName || row.Name?.split(' ')[0] || 'Unknown',
                        last_name: row.last_name || row.lastName || row.Name?.split(' ').slice(1).join(' ') || 'Player',
                        position: row.position || row.Position || 'GK',
                        squad: row.squad || row.Squad || (squads.length > 0 ? squads[0] : 'First Team'),
                        age: parseInt(row.age || row.Age) || null
                    }));

                    const { error } = await supabase.from('players').insert(players);
                    if (error) throw error;
                    
                    alert(`Successfully imported ${players.length} players!`);
                    setCsvFile(null);
                }
            });
        } catch (err: any) {
            alert("Error importing: " + err.message);
        } finally {
            setIsImporting(false);
        }
    };

    const handleArchiveSeason = async () => {
        if (!confirm(
            "Archive Season & Start Fresh?\n\n" +
            "✅ KEPT: All players, their profiles and match history\n" +
            "🔄 RESET: Contract statuses and training squad assignments\n\n" +
            "Your full squad remains intact — you can re-contract returning players for the new season. Proceed?"
        )) return;
        setIsArchiving(true);
        try {
            if (!clubId) throw new Error("Missing active club.");
            // Reset contract/training status only — players themselves are NOT deleted
            const { error } = await supabase.from('players').update({
                is_contracted: false,
                is_in_training_squad: false,
                contract_amount: null
            }).eq('club_id', clubId);
            
            if (error) throw error;
            alert("✅ Season archived!\n\nAll players have been kept. Contract statuses and training squads have been cleared so you can set up the new season. Re-contract returning players from the Squad page.");
        } catch (err: any) {
            alert("Error archiving: " + err.message);
        } finally {
            setIsArchiving(false);
        }
    };

    return (
        <div className="space-y-6">
            <div className="flex flex-wrap justify-between items-end gap-3">
                <div>
                    <h2 className="text-3xl font-bold tracking-tight text-slate-900">Admin Settings</h2>
                    <p className="text-slate-500">Manage club details, kits, and financial configurations.</p>
                </div>
                <div className="flex items-center gap-2">
                    <Link href="/onboarding?rerun=1">
                        <Button type="button" variant="outline" className="h-10 px-4 border-slate-300 text-slate-700 hover:bg-slate-100">
                            <Sparkles className="mr-2 h-4 w-4 text-emerald-600" />
                            Launch Setup Wizard
                        </Button>
                    </Link>
                    <Button onClick={handleSave} disabled={isSaving} className="bg-slate-900 hover:bg-slate-800 h-10 px-6">
                        <Save className="mr-2 h-4 w-4" />
                        {isSaving ? "Saving..." : "Save Changes"}
                    </Button>
                </div>
            </div>

            <Tabs
                key={isManager ? "manager" : "admin"}
                defaultValue={
                    typeof window !== "undefined" &&
                    new URLSearchParams(window.location.search).get("tab") === "previews" &&
                    isFounder
                        ? "previews"
                        : typeof window !== "undefined" &&
                            new URLSearchParams(window.location.search).get("tab") === "waitlist" &&
                            isFounder
                          ? "waitlist"
                          : isManager
                            ? "identity"
                            : "access"
                }
                className="w-full"
            >
                <TabsList className="flex w-full max-w-6xl overflow-x-auto whitespace-nowrap gap-1 bg-slate-100 p-1 rounded-lg scrollbar-none">
                    {isManager && (
                        <>
                            <TabsTrigger value="identity" className="flex-shrink-0 px-4 py-2">Identity</TabsTrigger>
                            <TabsTrigger value="squads" className="flex-shrink-0 px-4 py-2">Squads</TabsTrigger>
                            <TabsTrigger value="kits" className="flex-shrink-0 px-4 py-2">Kits</TabsTrigger>
                            <TabsTrigger value="polls" className="flex-shrink-0 px-4 py-2">Poll Generator</TabsTrigger>
                            <TabsTrigger value="finance" className="flex-shrink-0 px-4 py-2">Finance</TabsTrigger>
                            <TabsTrigger value="staff" className="flex-shrink-0 px-4 py-2">Staff</TabsTrigger>
                        </>
                    )}
                    <TabsTrigger value="access" className="flex-shrink-0 px-4 py-2">Access</TabsTrigger>
                    {isManager && (
                        <>
                            <TabsTrigger value="advanced" className="flex-shrink-0 px-4 py-2">Advanced</TabsTrigger>
                            <TabsTrigger value="activity" className="flex-shrink-0 px-4 py-2">Activity Log</TabsTrigger>
                            {isFounder && (
                                <>
                                    <TabsTrigger value="previews" className="flex-shrink-0 px-4 py-2 font-semibold text-emerald-700">⚡ Club Previews</TabsTrigger>
                                    <TabsTrigger value="waitlist" className="flex-shrink-0 px-4 py-2 font-semibold text-red-700">🚀 Waitlist</TabsTrigger>
                                </>
                            )}
                        </>
                    )}
                </TabsList>

                {/* IDENTITY TAB */}
                {isManager && (
                    <>
                        <TabsContent value="identity" className="space-y-6 mt-6">
                    <Card className="max-w-2xl">
                        <CardHeader>
                            <CardTitle>Club Identity</CardTitle>
                            <CardDescription>
                                Customize how your club appears across the platform.
                            </CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-6">
                            <div className="space-y-2">
                                <Label htmlFor="clubName">Club Name</Label>
                                <Input
                                    id="clubName"
                                    value={name}
                                    onChange={(e) => setName(e.target.value)}
                                    placeholder="e.g. ClubFlow United FC"
                                />
                            </div>

                            <div className="space-y-2">
                                <Label htmlFor="managerName">Manager Name</Label>
                                <Input
                                    id="managerName"
                                    value={managerName}
                                    onChange={(e) => setManagerName(e.target.value)}
                                    placeholder="e.g. Ted Lasso"
                                />
                            </div>

                            <div className="space-y-2">
                                <Label htmlFor="measurementUnit">Preferred Units (Height & Weight)</Label>
                                <select
                                    id="measurementUnit"
                                    value={measurementUnit}
                                    onChange={(e) => setMeasurementUnit(e.target.value as "metric" | "imperial")}
                                    className="w-full h-10 border rounded-md px-3 text-sm bg-white focus:ring-2 focus:ring-slate-400 focus:outline-none border-slate-205"
                                >
                                    <option value="metric">Metric (kg / cm)</option>
                                    <option value="imperial">Imperial (lbs / ft & in)</option>
                                </select>
                            </div>

                            <div className="flex items-center justify-between border rounded-md p-4 bg-slate-50 border-slate-200">
                                <div className="space-y-0.5">
                                    <Label className="text-base font-semibold">Use Matchday Numbering</Label>
                                    <p className="text-sm text-slate-500">
                                        Calculate the days relative to matchday (e.g. MD-2, MD-1, Matchday, Recovery) across the platform.
                                    </p>
                                </div>
                                <Switch
                                    checked={useMatchdayNumbering}
                                    onCheckedChange={setUseMatchdayNumbering}
                                />
                            </div>

                            <div className="flex items-center justify-between border rounded-md p-4 bg-slate-50 border-slate-200 gap-4">
                                <div className="space-y-0.5">
                                    <Label className="text-base font-semibold">Pay Players &amp; Staff (Budget Tab)</Label>
                                    <p className="text-sm text-slate-500">
                                        Show the Budget tab in your sidebar to track how much each player or staff member is paid and how much budget is left.
                                    </p>
                                    {contractsEnabled && (
                                        <Link href="/budgets" className="inline-block pt-1 text-xs font-bold text-emerald-700 hover:underline">
                                            Open Budget Tab →
                                        </Link>
                                    )}
                                </div>
                                <Switch
                                    checked={contractsEnabled}
                                    onCheckedChange={setContractsEnabled}
                                />
                            </div>

                            <div className="border rounded-md p-4 bg-slate-50 border-slate-200 space-y-4">
                                <div className="flex flex-wrap items-center justify-between gap-3">
                                    <div className="space-y-0.5">
                                        <Label className="text-base font-semibold">Match Formats, Kick-Off &amp; Match Length</Label>
                                        <p className="text-sm text-slate-500">
                                            Set your typical league kick-off time, default match duration, and enabled match formats.
                                        </p>
                                    </div>
                                    <div className="flex flex-wrap items-center gap-3">
                                        <div className="flex items-center gap-2">
                                            <Label htmlFor="defaultHomeKickOffIdentity" className="text-xs font-semibold text-slate-600 whitespace-nowrap">
                                                Typical Kick-Off:
                                            </Label>
                                            <Input
                                                id="defaultHomeKickOffIdentity"
                                                type="time"
                                                value={defaultHomeKickOff}
                                                onChange={(e) => setDefaultHomeKickOff(e.target.value)}
                                                className="w-28 h-9 font-bold bg-white"
                                            />
                                        </div>
                                        <div className="flex items-center gap-2">
                                            <Label htmlFor="defaultMatchDurationIdentity" className="text-xs font-semibold text-slate-600 whitespace-nowrap">
                                                Match Length (mins):
                                            </Label>
                                            <Input
                                                id="defaultMatchDurationIdentity"
                                                type="number"
                                                min={10}
                                                max={120}
                                                value={defaultMatchDuration}
                                                onChange={(e) => setDefaultMatchDuration(e.target.value)}
                                                className="w-20 h-9 text-center font-bold bg-white"
                                            />
                                        </div>
                                    </div>
                                </div>

                                <div className="flex flex-wrap gap-2">
                                    {([
                                        { id: "11v11", label: "11v11 (Default)" },
                                        { id: "9v9", label: "9v9 (U11–U12)" },
                                        { id: "7v7", label: "7v7 (U9–U10)" },
                                        { id: "5v5", label: "5v5 (U7–U8)" },
                                    ] as const).map((fmt) => {
                                        const active = enabledMatchFormats.includes(fmt.id);
                                        return (
                                            <button
                                                key={fmt.id}
                                                type="button"
                                                onClick={() => {
                                                    if (fmt.id === "11v11") return;
                                                    setEnabledMatchFormats((prev) =>
                                                        prev.includes(fmt.id)
                                                            ? prev.filter((f) => f !== fmt.id)
                                                            : [...prev, fmt.id]
                                                    );
                                                }}
                                                className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-all ${
                                                    active
                                                        ? "bg-slate-900 text-white border-slate-900 shadow-sm"
                                                        : "bg-white text-slate-600 border-slate-300 hover:bg-slate-100"
                                                }`}
                                            >
                                                {active ? "✓ " : "+ "}
                                                {fmt.label}
                                            </button>
                                        );
                                    })}
                                </div>

                                {enabledMatchFormats.some((f) => f !== "11v11") && (
                                    <div className="flex items-center justify-between pt-3 border-t border-slate-200">
                                        <div className="space-y-0.5 pr-4">
                                            <Label className="text-sm font-semibold">Youth Equal Play-Time Target (5v5 / 7v7 / 9v9 Only)</Label>
                                            <p className="text-xs text-slate-500">
                                                Show equal play-time targets and rolling sub helper on small-sided youth formats. Never shown on 11v11.
                                            </p>
                                        </div>
                                        <Switch
                                            checked={equalPlayTimeEnabled}
                                            onCheckedChange={setEqualPlayTimeEnabled}
                                        />
                                    </div>
                                )}
                            </div>

                            <div className="space-y-2">
                                <Label>Club Logo</Label>
                                <div className="flex items-center gap-4">
                                    <div className="h-24 w-24 rounded border-2 border-dashed border-slate-300 flex items-center justify-center bg-slate-50 overflow-hidden relative">
                                        {logo ? (
                                            <img src={logo} alt="Preview" className="h-full w-full object-contain" />
                                        ) : (
                                            <span className="text-slate-400 text-xs text-center p-2">No Logo</span>
                                        )}
                                    </div>
                                    <div className="flex-1">
                                        <Label htmlFor="logo-upload" className="cursor-pointer">
                                            <div className="flex w-fit items-center gap-2 px-4 py-2 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors shadow-sm text-sm font-medium text-slate-700">
                                                <Upload className="h-4 w-4" />
                                                Upload Logo
                                            </div>
                                            <input
                                                id="logo-upload"
                                                type="file"
                                                accept="image/png,image/jpeg,image/webp,image/gif"
                                                className="hidden"
                                                onChange={(e) => handleFileUpload(e, setLogo, setLogoFile)}
                                            />
                                        </Label>
                                        <p className="text-xs text-slate-500 mt-2">Recommended format: PNG. Max 2MB.</p>
                                    </div>
                                </div>
                            </div>
                            
                            <div className="space-y-2 pt-4 border-t border-slate-100">
                                <Label>League Full-Time Link</Label>
                                <Input
                                    value={leagueUrl}
                                    onChange={(e) => setLeagueUrl(e.target.value)}
                                    placeholder="https://fulltime.thefa.com/..."
                                />
                                <p className="text-xs text-slate-500 mt-1">If available, paste the FA Full-Time link for live table syncing.</p>
                            </div>

                            <div className="space-y-4 pt-4 border-t border-slate-100">
                                <h4 className="font-semibold text-slate-700">Details & History</h4>
                                <div className="grid grid-cols-2 gap-4">
                                    <div className="space-y-2">
                                        <Label className="text-xs">Home Ground</Label>
                                        <Input value={homeGround} onChange={e => setHomeGround(e.target.value)} placeholder="e.g. Highbury" className="text-sm" />
                                    </div>
                                    <div className="space-y-2">
                                        <Label className="text-xs">Founding Year</Label>
                                        <Input type="number" value={foundingYear} onChange={e => setFoundingYear(e.target.value)} placeholder="e.g. 1886" className="text-sm" />
                                    </div>
                                    <div className="space-y-2">
                                        <Label className="text-xs">Twitter (X)</Label>
                                        <Input value={twitterUrl} onChange={e => setTwitterUrl(e.target.value)} placeholder="https://twitter.com/..." className="text-sm" />
                                    </div>
                                    <div className="space-y-2">
                                        <Label className="text-xs">Instagram</Label>
                                        <Input value={instagramUrl} onChange={e => setInstagramUrl(e.target.value)} placeholder="https://instagram.com/..." className="text-sm" />
                                    </div>
                                </div>
                            </div>
                        </CardContent>
                    </Card>
                </TabsContent>

                {/* SQUADS TAB */}
                <TabsContent value="squads" className="space-y-6 mt-6">
                    <Card className="max-w-2xl">
                        <CardHeader>
                            <CardTitle>Squads Setup</CardTitle>
                            <CardDescription>
                                Define the squads for your club. These will be available when assigning players.
                            </CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-4">
                            {squads.map((squad, index) => (
                                <div key={index} className="flex gap-2">
                                    <Input
                                        value={squad}
                                        onChange={(e) => {
                                            const newSquads = [...squads];
                                            newSquads[index] = e.target.value;
                                            setSquads(newSquads);
                                        }}
                                        placeholder="Squad Name"
                                    />
                                    <Button
                                        variant="outline"
                                        size="icon"
                                        onClick={() => {
                                            setSquads(squads.filter((_, i) => i !== index));
                                        }}
                                    >
                                        <Trash2 className="w-4 h-4 text-slate-500 hover:text-red-600" />
                                    </Button>
                                </div>
                            ))}
                            <Button
                                variant="outline"
                                className="w-full border-dashed"
                                onClick={() => setSquads([...squads, "New Squad"])}
                            >
                                <Plus className="w-4 h-4 mr-2" /> Add Squad
                            </Button>

                            <div className="pt-4 mt-4 border-t border-slate-200 space-y-4">
                                <div className="space-y-1">
                                    <h4 className="font-semibold text-slate-800 text-sm">Additional Match Formats &amp; Game-Time Options</h4>
                                    <p className="text-xs text-slate-500">
                                        11v11 is enabled by default. Choose any additional youth/academy match formats used across your squads.
                                    </p>
                                </div>
                                <div className="flex flex-wrap gap-2">
                                    {([
                                        { id: "11v11", label: "11v11 (Default)" },
                                        { id: "9v9", label: "9v9 (U11–U12)" },
                                        { id: "7v7", label: "7v7 (U9–U10)" },
                                        { id: "5v5", label: "5v5 (U7–U8)" },
                                    ] as const).map((fmt) => {
                                        const active = enabledMatchFormats.includes(fmt.id);
                                        return (
                                            <button
                                                key={fmt.id}
                                                type="button"
                                                onClick={() => {
                                                    if (fmt.id === "11v11") return;
                                                    setEnabledMatchFormats((prev) =>
                                                        prev.includes(fmt.id)
                                                            ? prev.filter((f) => f !== fmt.id)
                                                            : [...prev, fmt.id]
                                                    );
                                                }}
                                                className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-all ${
                                                    active
                                                        ? "bg-slate-900 text-white border-slate-900 shadow-sm"
                                                        : "bg-white text-slate-600 border-slate-300 hover:bg-slate-100"
                                                }`}
                                            >
                                                {active ? "✓ " : "+ "}
                                                {fmt.label}
                                            </button>
                                        );
                                    })}
                                </div>

                                <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                                    <div className="space-y-0.5">
                                        <Label className="text-xs font-semibold text-slate-700">Default Total Match Length (Minutes)</Label>
                                        <p className="text-[11px] text-slate-500">Used for your team&apos;s matches in the Matchday Planner.</p>
                                    </div>
                                    <div className="flex items-center gap-1.5">
                                        {[40, 50, 60, 70, 80, 90].map((m) => (
                                            <button
                                                key={m}
                                                type="button"
                                                onClick={() => setDefaultMatchDuration(String(m))}
                                                className={`px-2 py-1 rounded text-xs font-bold border ${
                                                    Number(defaultMatchDuration) === m
                                                        ? "bg-slate-900 text-white border-slate-900"
                                                        : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                                                }`}
                                            >
                                                {m}m
                                            </button>
                                        ))}
                                        <Input
                                            type="number"
                                            min={10}
                                            max={120}
                                            value={defaultMatchDuration}
                                            onChange={(e) => setDefaultMatchDuration(e.target.value)}
                                            className="w-16 h-8 text-xs font-bold text-center"
                                        />
                                    </div>
                                </div>

                                {enabledMatchFormats.some((f) => f !== "11v11") && (
                                    <div className="flex items-center justify-between p-3 rounded-lg bg-slate-50 border border-slate-200">
                                        <div className="space-y-0.5 pr-4">
                                            <Label className="text-xs font-semibold text-slate-800">Youth Equal Play-Time Target (5v5 / 7v7 / 9v9 Only)</Label>
                                            <p className="text-[11px] text-slate-500">
                                                Toggle equal play-time targets on or off for youth formats (never shown in 11v11).
                                            </p>
                                        </div>
                                        <Switch
                                            checked={equalPlayTimeEnabled}
                                            onCheckedChange={setEqualPlayTimeEnabled}
                                        />
                                    </div>
                                )}
                            </div>
                        </CardContent>
                    </Card>
                </TabsContent>

                {/* KITS TAB */}
                <TabsContent value="kits" className="space-y-6 mt-6">
                    <Card className="max-w-4xl">
                        <CardHeader>
                            <CardTitle>Kit Colors</CardTitle>
                            <CardDescription>
                                Set the exact colors for your home and away kits for line-up graphics.
                            </CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-8">
                            <div className="grid grid-cols-1 md:grid-cols-12 gap-8">
                                {/* Pickers Column */}
                                <div className="md:col-span-8 space-y-6">
                                    <div className="space-y-4">
                                        <h4 className="font-semibold text-slate-700 flex items-center gap-2">
                                            <Shield className="h-4 w-4 text-slate-400" />
                                            Home Kit
                                        </h4>
                                        <div className="grid grid-cols-3 gap-4">
                                            <div className="space-y-2">
                                                <Label className="text-xs">Shirt</Label>
                                                <div className="flex gap-2">
                                                    <input type="color" value={homeKitShirt} onChange={e => setHomeKitShirt(e.target.value)} className="h-10 w-10 cursor-pointer rounded border border-slate-200" />
                                                    <Input value={homeKitShirt} onChange={e => setHomeKitShirt(e.target.value)} className="font-mono text-xs" />
                                                </div>
                                            </div>
                                            <div className="space-y-2">
                                                <Label className="text-xs">Shorts</Label>
                                                <div className="flex gap-2">
                                                    <input type="color" value={homeKitShorts} onChange={e => setHomeKitShorts(e.target.value)} className="h-10 w-10 cursor-pointer rounded border border-slate-200" />
                                                    <Input value={homeKitShorts} onChange={e => setHomeKitShorts(e.target.value)} className="font-mono text-xs" />
                                                </div>
                                            </div>
                                            <div className="space-y-2">
                                                <Label className="text-xs">Socks</Label>
                                                <div className="flex gap-2">
                                                    <input type="color" value={homeKitSocks} onChange={e => setHomeKitSocks(e.target.value)} className="h-10 w-10 cursor-pointer rounded border border-slate-200" />
                                                    <Input value={homeKitSocks} onChange={e => setHomeKitSocks(e.target.value)} className="font-mono text-xs" />
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                    
                                    <div className="space-y-4 pt-4 border-t border-slate-100">
                                        <h4 className="font-semibold text-slate-700 flex items-center gap-2">
                                            <Shield className="h-4 w-4 text-slate-400" />
                                            Away Kit
                                        </h4>
                                        <div className="grid grid-cols-3 gap-4">
                                            <div className="space-y-2">
                                                <Label className="text-xs">Shirt</Label>
                                                <div className="flex gap-2">
                                                    <input type="color" value={awayKitShirt} onChange={e => setAwayKitShirt(e.target.value)} className="h-10 w-10 cursor-pointer rounded border border-slate-200" />
                                                    <Input value={awayKitShirt} onChange={e => setAwayKitShirt(e.target.value)} className="font-mono text-xs" />
                                                </div>
                                            </div>
                                            <div className="space-y-2">
                                                <Label className="text-xs">Shorts</Label>
                                                <div className="flex gap-2">
                                                    <input type="color" value={awayKitShorts} onChange={e => setAwayKitShorts(e.target.value)} className="h-10 w-10 cursor-pointer rounded border border-slate-200" />
                                                    <Input value={awayKitShorts} onChange={e => setAwayKitShorts(e.target.value)} className="font-mono text-xs" />
                                                </div>
                                            </div>
                                            <div className="space-y-2">
                                                <Label className="text-xs">Socks</Label>
                                                <div className="flex gap-2">
                                                    <input type="color" value={awayKitSocks} onChange={e => setAwayKitSocks(e.target.value)} className="h-10 w-10 cursor-pointer rounded border border-slate-200" />
                                                    <Input value={awayKitSocks} onChange={e => setAwayKitSocks(e.target.value)} className="font-mono text-xs" />
                                                </div>
                                            </div>
                                        </div>
                                    </div>

                                    <div className="space-y-4 pt-4 border-t border-slate-100">
                                        <h4 className="font-semibold text-slate-700">Club Color</h4>
                                        <div className="grid grid-cols-1 gap-4">
                                            <div className="space-y-2">
                                                <Label className="text-xs">Primary Club Colour</Label>
                                                <div className="flex gap-2">
                                                    <input type="color" value={primaryColor} onChange={e => setPrimaryColor(e.target.value)} className="h-10 w-10 cursor-pointer rounded border border-slate-200" />
                                                    <Input value={primaryColor} onChange={e => setPrimaryColor(e.target.value)} className="font-mono text-xs" />
                                                </div>
                                                <p className="text-xs text-slate-500">Automatically becomes the app accent color across ClubFlow. Secondary shades are generated internally.</p>
                                            </div>
                                        </div>
                                    </div>
                                </div>

                                {/* Preview Column */}
                                <div className="md:col-span-4 flex flex-col justify-center gap-4 bg-slate-50/50 p-4 rounded-2xl border border-slate-100 shrink-0">
                                    <h4 className="font-bold text-[10px] uppercase tracking-wider text-slate-500 text-center">Live Preview</h4>
                                    <div className="space-y-4">
                                        <KitPreview shirt={homeKitShirt} shorts={homeKitShorts} socks={homeKitSocks} label="Home Kit" />
                                        <KitPreview shirt={awayKitShirt} shorts={awayKitShorts} socks={awayKitSocks} label="Away Kit" />
                                    </div>
                                </div>
                            </div>
                        </CardContent>
                    </Card>
                </TabsContent>

                {/* POLL GENERATOR TAB */}
                {isManager && (
                    <TabsContent value="polls" className="space-y-6 mt-6">
                        <Card className="max-w-2xl">
                            <CardHeader>
                                <CardTitle className="flex items-center gap-2">
                                    <Link2 className="h-5 w-5 text-indigo-500" /> WhatsApp Poll Generator
                                </CardTitle>
                                <CardDescription>
                                    Generate copy-pasteable messages for training and matchday availability.
                                </CardDescription>
                            </CardHeader>
                            <CardContent className="space-y-6">
                                <div className="space-y-4">
                                    <div className="space-y-2">
                                        <Label className="text-sm font-semibold">Select Poll Type</Label>
                                        <div className="flex gap-2">
                                            <Button
                                                type="button"
                                                variant={pollType === "training" ? "default" : "outline"}
                                                onClick={() => setPollType("training")}
                                                className={`flex-1 ${pollType === "training" ? 'bg-indigo-600 hover:bg-indigo-700 text-white' : ''}`}
                                            >
                                                Training Poll
                                            </Button>
                                            <Button
                                                type="button"
                                                variant={pollType === "match" ? "default" : "outline"}
                                                onClick={() => setPollType("match")}
                                                className={`flex-1 ${pollType === "match" ? 'bg-indigo-600 hover:bg-indigo-700 text-white' : ''}`}
                                            >
                                                Matchday Poll
                                            </Button>
                                        </div>
                                    </div>

                                    {pollType === "training" ? (
                                        <>
                                            <div className="space-y-2">
                                                <Label htmlFor="sessionSelect">Select Scheduled Session</Label>
                                                <select
                                                    id="sessionSelect"
                                                    value={selectedEventId}
                                                    onChange={(e) => setSelectedEventId(e.target.value)}
                                                    className="w-full bg-white border border-slate-200 rounded-lg h-10 px-3 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                                                >
                                                    {upcomingSessions.length === 0 ? (
                                                        <option value="" disabled>No upcoming sessions found</option>
                                                    ) : (
                                                        upcomingSessions.map(s => (
                                                            <option key={s.id} value={s.id}>{s.date} - {s.time} ({s.location})</option>
                                                        ))
                                                    )}
                                                </select>
                                            </div>

                                            <div className="space-y-2">
                                                <Label htmlFor="deadlineInput">Availability Confirmation Deadline</Label>
                                                <Input
                                                    id="deadlineInput"
                                                    value={trainingDeadline}
                                                    onChange={(e) => setTrainingDeadline(e.target.value)}
                                                    placeholder="e.g. 10:00 PM the evening before training"
                                                    className="h-10 text-sm"
                                                />
                                                <p className="text-[11px] text-slate-500">This will be printed inside the generated 50/50 option.</p>
                                            </div>
                                        </>
                                    ) : (
                                        <>
                                            <div className="space-y-2">
                                                <Label htmlFor="matchSelect">Select Scheduled Match</Label>
                                                <select
                                                    id="matchSelect"
                                                    value={selectedEventId}
                                                    onChange={(e) => setSelectedEventId(e.target.value)}
                                                    className="w-full bg-white border border-slate-200 rounded-lg h-10 px-3 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                                                >
                                                    {upcomingMatches.length === 0 ? (
                                                        <option value="" disabled>No upcoming matches found</option>
                                                    ) : (
                                                        upcomingMatches.map(m => (
                                                            <option key={m.id} value={m.id}>{m.date} vs {m.opponent}</option>
                                                        ))
                                                    )}
                                                </select>
                                            </div>

                                            <div className="space-y-2">
                                                <Label htmlFor="meetupInput">Meetup Time Before Kick-Off</Label>
                                                <select
                                                    id="meetupInput"
                                                    value={meetupOffset}
                                                    onChange={(e) => setMeetupOffset(e.target.value)}
                                                    className="w-full bg-white border border-slate-200 rounded-lg h-10 px-3 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                                                >
                                                    <option value="30">30 minutes before</option>
                                                    <option value="60">1 hour before</option>
                                                    <option value="90">1 hour 30 minutes before (Preset)</option>
                                                    <option value="120">2 hours before</option>
                                                </select>
                                                {(() => {
                                                    const match = upcomingMatches.find(m => m.id === selectedEventId);
                                                    if (match && match.time) {
                                                        const calculated = calculateMeetTime(match.time, parseInt(meetupOffset, 10));
                                                        return (
                                                            <p className="text-xs font-semibold text-indigo-600 mt-1">
                                                                Calculated Meet Time: {calculated} (Kick-Off: {match.time})
                                                            </p>
                                                        );
                                                    }
                                                    return null;
                                                })()}
                                            </div>
                                        </>
                                    )}

                                    <div className="space-y-2 pt-4 border-t border-slate-100">
                                        <Label htmlFor="templateInput" className="text-sm font-semibold">
                                            {pollType === "training" ? "Training Poll Template" : "Matchday Poll Template"}
                                        </Label>
                                        <Textarea
                                            id="templateInput"
                                            value={pollType === "training" ? trainingTemplate : matchTemplate}
                                            onChange={(e) => {
                                                if (pollType === "training") {
                                                    setTrainingTemplate(e.target.value);
                                                } else {
                                                    setMatchTemplate(e.target.value);
                                                }
                                            }}
                                            className="h-36 font-sans text-xs bg-white text-slate-700 p-3 rounded-lg border border-slate-200 resize-none focus:ring-1 focus:ring-indigo-500 focus:border-indigo-500"
                                            placeholder="Enter template content..."
                                        />
                                        <div className="flex flex-wrap gap-1.5 p-2 bg-slate-50 border border-slate-100 rounded-lg">
                                            {["⚽", "🏟️", "🆚", "🏆", "📅", "⏰", "📍", "📋", "🔥", "🚨", "💪", "👊", "💯", "✅", "❌", "🤕", "🙋‍♂️", "⏳"].map(emoji => (
                                                <button
                                                    key={emoji}
                                                    type="button"
                                                    onClick={() => insertEmoji(emoji)}
                                                    className="w-7 h-7 flex items-center justify-center bg-white hover:bg-slate-100 active:bg-slate-200 border border-slate-200 rounded-md text-sm transition-colors cursor-pointer shadow-sm"
                                                    title={`Insert ${emoji}`}
                                                >
                                                    {emoji}
                                                </button>
                                            ))}
                                        </div>
                                        <p className="text-[10px] text-slate-500 leading-normal">
                                            Available Placeholders:<br />
                                            {pollType === "training" ? (
                                                <code className="text-indigo-600 font-semibold">{`{club_name}, {date}, {time}, {location}, {deadline}`}</code>
                                            ) : (
                                                <code className="text-indigo-600 font-semibold">{`{club_name}, {opponent}, {home_away}, {date}, {time}, {meet_time}, {competition}`}</code>
                                            )}
                                        </p>
                                    </div>

                                    <div className="space-y-2 pt-4 border-t border-slate-100">
                                        <Label className="text-sm font-semibold flex justify-between items-center">
                                            <span>Generated Message Preview (Ready to copy)</span>
                                            <div className="flex gap-2">
                                                <Button
                                                    type="button"
                                                    variant="outline"
                                                    size="sm"
                                                    onClick={handleResetPoll}
                                                    disabled={
                                                        (pollType === "training" && upcomingSessions.length === 0) ||
                                                        (pollType === "match" && upcomingMatches.length === 0)
                                                    }
                                                    className="h-8 font-semibold text-xs px-3 border-slate-200 hover:bg-slate-50"
                                                >
                                                    Reset Template
                                                </Button>
                                                <Button
                                                    type="button"
                                                    size="sm"
                                                    onClick={handleCopyPoll}
                                                    disabled={
                                                        (pollType === "training" && upcomingSessions.length === 0) ||
                                                        (pollType === "match" && upcomingMatches.length === 0)
                                                    }
                                                    className={`h-8 font-semibold text-xs px-3 gap-1.5 transition-all ${
                                                        copiedPoll 
                                                            ? 'bg-emerald-600 hover:bg-emerald-700 text-white' 
                                                            : 'bg-slate-900 hover:bg-slate-800 text-white'
                                                    }`}
                                                >
                                                    {copiedPoll ? (
                                                        <>
                                                            <Check className="h-3.5 w-3.5" /> Copied!
                                                        </>
                                                    ) : (
                                                        <>
                                                            <Copy className="h-3.5 w-3.5" /> Copy Poll
                                                        </>
                                                    )}
                                                </Button>
                                            </div>
                                        </Label>
                                        <Textarea
                                            value={pollMessage}
                                            readOnly
                                            className="h-44 font-sans text-xs bg-slate-50 text-slate-600 p-3 rounded-lg border border-slate-200 resize-none cursor-default focus-visible:ring-0"
                                        />
                                    </div>
                                </div>
                            </CardContent>
                        </Card>
                    </TabsContent>
                )}

                {/* FINANCE TAB */}
                <TabsContent value="finance" className="space-y-6 mt-6">
                    <Card className="max-w-2xl">
                        <CardHeader>
                            <CardTitle>Financial Settings</CardTitle>
                            <CardDescription>
                                Set baselines for player subscriptions and sponsorship integrations.
                            </CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-6">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                <div className="space-y-4">
                                    <div className="flex items-center justify-between p-3 border border-slate-100 rounded-xl bg-slate-50/50">
                                        <div className="space-y-0.5">
                                            <Label>Player Subscriptions</Label>
                                            <p className="text-xs text-slate-500">Do players pay monthly or session fees?</p>
                                        </div>
                                        <Switch
                                            checked={subsEnabled}
                                            onCheckedChange={setSubsEnabled}
                                        />
                                    </div>

                                    {subsEnabled && (
                                        <div className="space-y-2 p-3 border border-indigo-100/50 rounded-xl bg-indigo-50/10">
                                            <Label>Monthly Subs Baseline (£)</Label>
                                            <Input
                                                type="number"
                                                value={monthlySubs}
                                                onChange={(e) => setMonthlySubs(e.target.value)}
                                                placeholder="35"
                                            />
                                            <p className="text-xs text-slate-500">Default tracking amount.</p>
                                        </div>
                                    )}
                                </div>

                                <div className="space-y-4">
                                    <div className="flex items-center justify-between p-3 border border-slate-100 rounded-xl bg-slate-50/50 gap-3">
                                        <div className="space-y-0.5">
                                            <Label>Pay Players &amp; Staff (Budget Tab)</Label>
                                            <p className="text-xs text-slate-500">
                                                Enable the Budget tab to track player/staff pay and remaining budget.
                                            </p>
                                            {contractsEnabled && (
                                                <Link href="/budgets" className="inline-block pt-0.5 text-xs font-bold text-emerald-700 hover:underline">
                                                    Open Budget Tab →
                                                </Link>
                                            )}
                                        </div>
                                        <Switch
                                            checked={contractsEnabled}
                                            onCheckedChange={setContractsEnabled}
                                        />
                                    </div>

                                    <div className="flex items-center justify-between p-3 border border-slate-100 rounded-xl bg-slate-50/50">
                                        <div className="space-y-0.5">
                                            <Label>Fine System</Label>
                                            <p className="text-xs text-slate-500">Track and manage squad fines.</p>
                                        </div>
                                        <Switch
                                            checked={finesEnabled}
                                            onCheckedChange={setFinesEnabled}
                                        />
                                    </div>
                                </div>
                            </div>

                            {finesEnabled && (
                                <div className="space-y-4 pt-4 border-t border-slate-100">
                                    <h4 className="font-semibold text-slate-700 text-sm">Fine Categories</h4>
                                    <div className="space-y-2">
                                        {fineCategories.map((cat, idx) => (
                                            <div key={idx} className="flex gap-2">
                                                <Input value={cat.name} onChange={e => {
                                                    const newCats = [...fineCategories];
                                                    newCats[idx].name = e.target.value;
                                                    setFineCategories(newCats);
                                                }} placeholder="e.g. Yellow Card" className="text-sm flex-1" />
                                                <Input type="number" value={cat.amount} onChange={e => {
                                                    const newCats = [...fineCategories];
                                                    newCats[idx].amount = parseFloat(e.target.value);
                                                    setFineCategories(newCats);
                                                }} placeholder="£" className="text-sm w-24" />
                                                <Button variant="outline" size="icon" onClick={() => {
                                                    setFineCategories(fineCategories.filter((_, i) => i !== idx));
                                                }}>
                                                    <Trash2 className="w-4 h-4 text-slate-500 hover:text-red-600" />
                                                </Button>
                                            </div>
                                        ))}
                                        <Button variant="outline" className="w-full border-dashed text-xs" onClick={() => setFineCategories([...fineCategories, { name: "New Fine", amount: 0 }])}>
                                            <Plus className="w-4 h-4 mr-2" /> Add Category
                                        </Button>
                                    </div>
                                </div>
                            )}

                            <div className="space-y-4 pt-4 border-t border-slate-100">
                                <h4 className="font-semibold text-slate-700 text-sm">Automated Notifications</h4>
                                <div className="flex items-center justify-between p-3 bg-slate-50 rounded border">
                                    <div>
                                        <p className="text-sm font-medium">Enable Email Reminders</p>
                                        <p className="text-xs text-slate-500">Send notifications for matches, subs, and fines.</p>
                                    </div>
                                    <Switch checked={notificationsEnabled} onCheckedChange={setNotificationsEnabled} />
                                </div>
                                {notificationsEnabled && (
                                    <div className="space-y-2">
                                        <Label className="text-xs">Notification Email</Label>
                                        <Input value={notificationEmail} onChange={e => setNotificationEmail(e.target.value)} placeholder="hello@club.com" className="text-sm" />
                                    </div>
                                )}
                            </div>

                            <div className="space-y-2 pt-4 border-t border-slate-100">
                                <Label>Main Sponsor Logo</Label>
                                <div className="flex items-center gap-4">
                                    <div className="h-20 w-32 rounded border-2 border-dashed border-slate-300 flex items-center justify-center bg-slate-50 overflow-hidden relative">
                                        {sponsorLogo ? (
                                            <img src={sponsorLogo} alt="Sponsor Preview" className="h-full w-full object-contain p-2" />
                                        ) : (
                                            <span className="text-slate-400 text-xs text-center p-2">No Sponsor</span>
                                        )}
                                    </div>
                                    <div className="flex-1">
                                        <Label htmlFor="sponsor-upload" className="cursor-pointer">
                                            <div className="flex w-fit items-center gap-2 px-4 py-2 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors shadow-sm text-sm font-medium text-slate-700">
                                                <Upload className="h-4 w-4" />
                                                Upload Sponsor
                                            </div>
                                            <input
                                                id="sponsor-upload"
                                                type="file"
                                                accept="image/png,image/jpeg,image/webp,image/gif"
                                                className="hidden"
                                                onChange={(e) => handleFileUpload(e, setSponsorLogo, setSponsorFile)}
                                            />
                                        </Label>
                                        <p className="text-xs text-slate-500 mt-2">Appears on matchday graphics.</p>
                                    </div>
                                </div>
                            </div>
                        </CardContent>
                    </Card>
                </TabsContent>

                {/* STAFF TAB */}
                <TabsContent value="staff" className="space-y-6 mt-6">
                    <Card className="max-w-2xl">
                        <CardHeader>
                            <CardTitle>Staff & Committee Management</CardTitle>
                            <CardDescription>
                                Add or remove coaching staff and committee members.
                            </CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-4">
                            <p className="text-sm text-slate-500 mb-4">
                                Head over to the dedicated Staff page to view and edit your committee members, coaches, and physios.
                            </p>
                            <Button variant="outline" onClick={() => window.location.href = '/staff'}>
                                Go to Staff Page
                            </Button>
                        </CardContent>
                    </Card>
                </TabsContent>
                    </>
                )}

                {/* ACCESS TAB */}
                <TabsContent value="access" className="space-y-6 mt-6">

                    {/* --- INFO BANNER --- */}
                    <div className="max-w-3xl rounded-xl bg-slate-800 border border-slate-600 p-4 flex items-start gap-3">
                        <div className="h-8 w-8 rounded-lg bg-slate-700 flex items-center justify-center shrink-0 mt-0.5">
                            <KeyRound className="h-4 w-4 text-slate-300" />
                        </div>
                        <div>
                            <p className="text-sm font-semibold text-white mb-1">How access works</p>
                            <p className="text-xs text-slate-300 leading-relaxed">
                                Invite staff below and choose which pages they can see. <strong className="text-white">Sponsorships, Finance, and Player Budgets</strong> are ticked by default on new invites but can be removed. All other pages are off by default. Granting someone the <strong className="text-white">Manager</strong> role gives them full access and the ability to send invite links.
                            </p>
                        </div>
                    </div>

                    {/* --- INVITE NEW STAFF — managers only --- */}
                    {(isManager || pagePermissions.includes("admin")) && (
                    <Card className="max-w-3xl bg-slate-900 border-slate-800 text-white shadow-xl">
                        <CardHeader>
                            <div className="flex items-center gap-3">
                                <div className="h-9 w-9 rounded-lg bg-red-600/20 flex items-center justify-center">
                                    <UserCheck className="h-5 w-5 text-red-400" />
                                </div>
                                <div>
                                    <CardTitle className="text-white">Invite Staff Member</CardTitle>
                                    <CardDescription className="text-slate-400">Create an invite link and choose exactly what they can see.</CardDescription>
                                </div>
                            </div>
                        </CardHeader>
                        <CardContent className="space-y-5">
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                <div className="space-y-1.5">
                                    <Label htmlFor="inviteEmail" className="text-slate-300 text-sm">Email Address</Label>
                                    <Input id="inviteEmail" type="email" placeholder="coach@example.com" value={inviteEmail}
                                        onChange={(e) => setInviteEmail(e.target.value)}
                                        className="bg-slate-950 border-slate-700 text-white placeholder-slate-500 focus-visible:ring-red-500" />
                                </div>
                                <div className="space-y-1.5">
                                    <Label htmlFor="inviteDisplayName" className="text-slate-300 text-sm">Their Name</Label>
                                    <Input id="inviteDisplayName" placeholder="e.g. James Smith" value={inviteDisplayName}
                                        onChange={(e) => setInviteDisplayName(e.target.value)}
                                        className="bg-slate-950 border-slate-700 text-white placeholder-slate-500 focus-visible:ring-red-500" />
                                </div>
                                <div className="space-y-1.5 sm:col-span-2">
                                    <Label htmlFor="inviteRole" className="text-slate-300 text-sm">Role</Label>
                                    <select id="inviteRole" value={inviteRole} onChange={(e) => setInviteRole(e.target.value)}
                                        className="flex h-10 w-full sm:w-64 rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus-visible:ring-2 focus-visible:ring-red-500">
                                        <option value="staff">Staff (Custom permissions)</option>
                                        <option value="assistant coach">Assistant Coach</option>
                                        <option value="physio">Physio</option>
                                        <option value="coach">Coach</option>
                                        <option value="manager">Manager (Full Access)</option>
                                    </select>
                                </div>
                            </div>

                            {/* Page permissions grid — only shown for non-manager roles */}
                            {inviteRole !== 'manager' && (
                                <div className="pt-4 border-t border-slate-800">
                                    <p className="text-sm font-semibold text-slate-300 mb-3 flex items-center gap-2">
                                        <KeyRound className="h-4 w-4 text-slate-400" /> Page Access
                                    </p>
                                    <div className="space-y-4">
                                        {PERMISSION_GROUPS.map(group => (
                                            <div key={group}>
                                                <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">{group}</p>
                                                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                                                    {ALL_PAGE_PERMISSIONS.filter(p => p.group === group).map(perm => (
                                                        <div
                                                            key={perm.key}
                                                            role="checkbox"
                                                            aria-checked={invitePermissions.includes(perm.key)}
                                                            tabIndex={0}
                                                            onClick={(e) => { e.preventDefault(); e.stopPropagation(); toggleInvitePermission(perm.key); }}
                                                            onKeyDown={(e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); toggleInvitePermission(perm.key); } }}
                                                            className={`flex items-center gap-2 p-2 rounded-lg border cursor-pointer transition-all select-none ${
                                                                invitePermissions.includes(perm.key)
                                                                    ? 'border-red-500 bg-red-500/10 text-white'
                                                                    : 'border-slate-700 bg-slate-800/50 text-slate-400 hover:border-slate-600'
                                                            }`}>
                                                            <div className={`h-4 w-4 rounded border flex items-center justify-center shrink-0 transition-all ${
                                                                invitePermissions.includes(perm.key) ? 'bg-red-600 border-red-600' : 'border-slate-600'
                                                            }`}>
                                                                {invitePermissions.includes(perm.key) && <Check className="h-3 w-3 text-white" />}
                                                            </div>
                                                            <span className="text-xs font-medium">{perm.label}</span>
                                                        </div>
                                                    ))}
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                    <button type="button" onClick={() => setInvitePermissions(inviteRole === 'manager' ? [] : ALL_PAGE_PERMISSIONS.map(p => p.key))}
                                        className="mt-3 text-xs text-red-400 hover:text-red-300 underline">
                                        Select all pages
                                    </button>
                                    {invitePermissions.length > 0 && (
                                        <button type="button" onClick={() => setInvitePermissions([])}
                                            className="mt-3 ml-4 text-xs text-slate-500 hover:text-slate-400 underline">
                                            Clear all
                                        </button>
                                    )}
                                </div>
                            )}

                            <div className="pt-4 border-t border-slate-800 flex items-center justify-between">
                                <Button onClick={handleSendInvite} disabled={isInviting || !inviteEmail.trim()}
                                    className="bg-red-600 hover:bg-red-500 text-white h-10 px-6">
                                    <Link2 className="h-4 w-4 mr-2" />
                                    {isInviting ? "Generating..." : "Generate Invite Link"}
                                </Button>
                            </div>

                            {/* Generated link box */}
                            {generatedLink && (
                                <div className="rounded-lg bg-green-950/40 border border-green-700/50 p-4">
                                    <p className="text-xs font-semibold text-green-400 mb-2">✅ Invite link created! Share this with the staff member:</p>
                                    <div className="flex gap-2">
                                        <code className="flex-1 text-xs text-green-300 bg-slate-950 rounded px-3 py-2 break-all border border-slate-800">{generatedLink}</code>
                                        <Button size="sm" onClick={handleCopyLink}
                                            className="shrink-0 bg-green-700 hover:bg-green-600 text-white h-auto px-3">
                                            {copiedLink ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                                        </Button>
                                    </div>
                                    <p className="text-xs text-slate-500 mt-2">The link expires once used. They'll be asked to set a password when they sign up.</p>
                                </div>
                            )}
                        </CardContent>
                    </Card>
                    )}



                    {/* --- ACTIVE MEMBERS --- */}
                    <Card className="max-w-3xl bg-slate-900 border-slate-800 text-white shadow-xl">
                        <CardHeader>
                            <div className="flex items-center gap-3">
                                <div className="h-9 w-9 rounded-lg bg-slate-700/50 flex items-center justify-center">
                                    <Users2 className="h-5 w-5 text-slate-300" />
                                </div>
                                <div>
                                    <CardTitle className="text-white">Active Members</CardTitle>
                                    <CardDescription className="text-slate-400">Edit page permissions for each staff member.</CardDescription>
                                </div>
                            </div>
                        </CardHeader>
                        <CardContent className="space-y-4">
                            {teamMembers.length === 0 ? (
                                <p className="text-sm text-slate-500 text-center py-4">No members yet. Send an invite above.</p>
                            ) : teamMembers.map((member) => {
                                const isMe = member.user_id === user?.id;
                                const isManagerRole = member.role === 'manager';
                                const isEditing = editingMemberId === member.user_id;
                                return (
                                    <div key={member.user_id} className="rounded-lg border border-slate-800 bg-slate-950 overflow-hidden">
                                        {/* Member header */}
                                        <div className="flex items-center justify-between px-4 py-3 bg-slate-900">
                                            <div className="flex items-center gap-3">
                                                <div className="h-8 w-8 rounded-full bg-slate-700 flex items-center justify-center text-xs font-bold shrink-0">
                                                    {(member.display_name || member.email || member.role || "?").charAt(0).toUpperCase()}
                                                </div>
                                                <div className="min-w-0">
                                                    <p className="text-sm font-semibold text-white truncate flex items-center gap-2">
                                                        {member.display_name || member.email || (isMe ? "You" : `Member #${member.user_id.substring(0,6)}`)}
                                                        {isMe && <span className="text-xs text-red-400 font-normal shrink-0">(You)</span>}
                                                    </p>
                                                    {member.display_name && member.email && (
                                                        <p className="text-xs text-slate-400 truncate">{member.email}</p>
                                                    )}
                                                    <span className={`inline-block text-xs px-2 py-0.5 rounded-full font-medium capitalize mt-1 ${
                                                        isManagerRole ? 'bg-red-900/40 text-red-400 border border-red-500/20' : 'bg-slate-800 text-slate-300'
                                                    }`}>{member.role}</span>
                                                </div>
                                            </div>
                                            {!isManagerRole && (
                                                <div className="flex items-center gap-2">
                                                    <Button variant="ghost" size="sm" onClick={() => isEditing ? setEditingMemberId(null) : startEditingMember(member)}
                                                        className="text-slate-400 hover:text-white text-xs">
                                                        {isEditing ? "Cancel" : "Edit Access"}
                                                    </Button>
                                                    <Button variant="ghost" size="sm" onClick={() => handleDeleteMember(member.user_id, member.display_name || member.email)}
                                                        className="text-red-400 hover:text-red-300 hover:bg-red-950/30 text-xs flex items-center gap-1">
                                                        <Trash2 className="h-3.5 w-3.5" />
                                                        Remove
                                                    </Button>
                                                </div>
                                            )}
                                            {isManagerRole && (
                                                <span className="text-xs text-slate-500">Full access</span>
                                            )}
                                        </div>

                                        {/* Permission chips (view mode) */}
                                        {!isEditing && !isManagerRole && (
                                            <div className="px-4 py-3">
                                                {(member.page_permissions || []).length === 0 ? (
                                                    <p className="text-xs text-slate-600 italic">No pages assigned — click Edit Access</p>
                                                ) : (
                                                    <div className="flex flex-wrap gap-1.5">
                                                        {(member.page_permissions as string[]).map((key: string) => (
                                                            <span key={key} className="text-xs bg-slate-800 text-slate-300 px-2 py-0.5 rounded-full capitalize">
                                                                {key.replace(/-/g, ' ')}
                                                            </span>
                                                        ))}
                                                    </div>
                                                )}
                                            </div>
                                        )}

                                        {/* Permissions editor (edit mode) */}
                                        {isEditing && (
                                            <div className="px-4 py-4 border-t border-slate-800 space-y-4">
                                                {PERMISSION_GROUPS.map(group => (
                                                    <div key={group}>
                                                        <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">{group}</p>
                                                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                                                            {ALL_PAGE_PERMISSIONS.filter(p => p.group === group).map(perm => (
                                                                <div
                                                                    key={perm.key}
                                                                    role="checkbox"
                                                                    aria-checked={editingPermissions.includes(perm.key)}
                                                                    tabIndex={0}
                                                                    onClick={(e) => { e.preventDefault(); e.stopPropagation(); toggleEditPermission(perm.key); }}
                                                                    onKeyDown={(e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); toggleEditPermission(perm.key); } }}
                                                                    className={`flex items-center gap-2 p-2 rounded-lg border cursor-pointer transition-all select-none ${
                                                                        editingPermissions.includes(perm.key)
                                                                            ? 'border-red-500 bg-red-500/10 text-white'
                                                                            : 'border-slate-700 bg-slate-800/50 text-slate-400 hover:border-slate-600'
                                                                    }`}>
                                                                    <div className={`h-4 w-4 rounded border flex items-center justify-center shrink-0 transition-all ${
                                                                        editingPermissions.includes(perm.key) ? 'bg-red-600 border-red-600' : 'border-slate-600'
                                                                    }`}>
                                                                        {editingPermissions.includes(perm.key) && <Check className="h-3 w-3 text-white" />}
                                                                    </div>
                                                                    <span className="text-xs font-medium">{perm.label}</span>
                                                                </div>
                                                            ))}
                                                        </div>
                                                    </div>
                                                ))}
                                                <div className="flex gap-3 pt-2">
                                                    <Button size="sm" onClick={() => handleSavePermissions(member.user_id)} disabled={isSavingPerms}
                                                        className="bg-red-600 hover:bg-red-500 text-white">
                                                        {isSavingPerms ? "Saving..." : "Save Permissions"}
                                                    </Button>
                                                    <Button size="sm" variant="ghost" onClick={() => setEditingMemberId(null)}
                                                        className="text-slate-400">
                                                        Cancel
                                                    </Button>
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                );
                            })}
                        </CardContent>
                    </Card>

                    {/* --- PENDING INVITATIONS --- */}
                    {invitations.length > 0 && (
                        <Card className="max-w-3xl bg-slate-900 border-slate-800 text-white shadow-xl">
                            <CardHeader>
                                <CardTitle className="text-white">Pending Invitations</CardTitle>
                                <CardDescription className="text-slate-400">These links have been generated but not yet used.</CardDescription>
                            </CardHeader>
                            <CardContent>
                                <div className="divide-y divide-slate-800">
                                    {invitations.map((invite) => (
                                        <div key={invite.id} className="flex items-center justify-between py-3">
                                            <div>
                                                <p className="text-sm font-medium text-slate-200">{invite.email}</p>
                                                <div className="flex items-center gap-2 mt-1">
                                                    <span className="text-xs bg-slate-800 text-slate-400 px-2 py-0.5 rounded-full capitalize">{invite.role}</span>
                                                    {(invite.page_permissions || []).length > 0 && (
                                                        <span className="text-xs text-slate-500">{invite.page_permissions.length} pages</span>
                                                    )}
                                                </div>
                                            </div>
                                            <div className="flex items-center gap-2">
                                                {invite.token && (
                                                    <Button variant="ghost" size="sm" onClick={() => {
                                                        const link = `${window.location.origin}/join?token=${invite.token}`;
                                                        navigator.clipboard.writeText(link);
                                                        setCopiedLink(true);
                                                        setTimeout(() => setCopiedLink(false), 2000);
                                                    }} className="text-slate-400 hover:text-white h-8 w-8 p-0">
                                                        <Copy className="h-4 w-4" />
                                                    </Button>
                                                )}
                                                <Button variant="ghost" size="sm" onClick={() => handleDeleteInvite(invite.id)}
                                                    className="text-red-400 hover:text-red-300 hover:bg-red-950/20 h-8 w-8 p-0">
                                                    <Trash2 className="h-4 w-4" />
                                                </Button>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </CardContent>
                        </Card>
                    )}
                </TabsContent>

                {/* ADVANCED TAB */}
                {isManager && (
                    <TabsContent value="advanced" className="space-y-6 mt-6">
                    <Card className="max-w-2xl">
                        <CardHeader>
                            <CardTitle>Data Import & Archiving</CardTitle>
                            <CardDescription>
                                Bulk import players from a CSV file or archive the current season.
                            </CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-6">
                            <div className="space-y-2">
                                <Label>Import Players (CSV)</Label>
                                <div className="flex gap-2">
                                    <Input type="file" accept=".csv" onChange={(e) => setCsvFile(e.target.files?.[0] || null)} className="flex-1" />
                                    <Button onClick={handleImportCsv} disabled={isImporting || !csvFile}>
                                        {isImporting ? "Importing..." : "Import CSV"}
                                    </Button>
                                </div>
                                <p className="text-xs text-slate-500">CSV should have headers like: first_name, last_name, position, squad, age.</p>
                            </div>

                            <div className="pt-4 border-t border-slate-100">
                                <Label className="text-red-600 font-semibold mb-2 block">End of Season Archive</Label>
                                <div className="mb-4 rounded-lg bg-amber-50 border border-amber-200 p-3 space-y-1">
                                    <p className="text-xs font-semibold text-amber-800">What gets reset vs kept:</p>
                                    <div className="flex items-center gap-2 text-xs text-green-700">
                                        <span className="text-base">✅</span>
                                        <span><strong>Kept:</strong> All players and their profiles, full match history and stats</span>
                                    </div>
                                    <div className="flex items-center gap-2 text-xs text-amber-700">
                                        <span className="text-base">🔄</span>
                                        <span><strong>Reset:</strong> Contract statuses and training squad assignments only</span>
                                    </div>
                                </div>
                                <Button onClick={handleArchiveSeason} disabled={isArchiving} variant="destructive">
                                    {isArchiving ? "Archiving..." : "Archive Season & Start Fresh"}
                                </Button>
                            </div>
                        </CardContent>
                    </Card>

                    <Card className="max-w-2xl border-blue-200 bg-blue-50">
                        <CardHeader>
                            <CardTitle className="text-blue-900">Cloud Migration</CardTitle>
                            <CardDescription className="text-blue-700">
                                Push your seeded local data to Supabase to enable live sync for all users.
                            </CardDescription>
                        </CardHeader>
                        <CardContent>
                            <Button
                                onClick={handleMigrate}
                                disabled={isMigrating}
                                className="bg-blue-600 hover:bg-blue-700 text-white"
                            >
                                {isMigrating ? "Migrating..." : "Push Data to Cloud"}
                                <Upload className="ml-2 h-4 w-4" />
                            </Button>
                        </CardContent>
                    </Card>

                    <DataExport />
                </TabsContent>
                )}

                {isManager && (
                    <TabsContent value="activity" className="space-y-6 mt-6">
                        <Card className="max-w-4xl border border-slate-200 shadow-md">
                            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-4 border-b border-slate-100">
                                <div>
                                    <CardTitle className="text-xl font-bold text-slate-900">Audit Trail & Activity Log</CardTitle>
                                    <CardDescription className="text-slate-500">
                                        Monitor real-time updates and settings changes made by all managers and staff in your club.
                                    </CardDescription>
                                </div>
                                <Button
                                    onClick={fetchActivities}
                                    disabled={isLoadingActivities}
                                    variant="outline"
                                    size="sm"
                                    className="flex items-center gap-2"
                                >
                                    <svg
                                        className={`h-4 w-4 text-slate-600 ${isLoadingActivities ? 'animate-spin' : ''}`}
                                        xmlns="http://www.w3.org/2000/svg"
                                        fill="none"
                                        viewBox="0 0 24 24"
                                        stroke="currentColor"
                                        strokeWidth={2}
                                    >
                                        <path strokeLinecap="round" strokeLinejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 1121.21 7.89M21 3v5h-5" />
                                    </svg>
                                    Refresh
                                </Button>
                            </CardHeader>
                            <CardContent className="pt-6">
                                {isLoadingActivities ? (
                                    <div className="flex flex-col items-center justify-center py-12 space-y-3">
                                        <div className="h-8 w-8 animate-spin rounded-full border-4 border-slate-200 border-t-slate-800" />
                                        <p className="text-sm text-slate-500">Loading recent activities...</p>
                                    </div>
                                ) : activities.length === 0 ? (
                                    <div className="text-center py-12 border-2 border-dashed border-slate-200 rounded-xl bg-slate-50">
                                        <p className="text-slate-500 font-medium">No recent activities found.</p>
                                        <p className="text-xs text-slate-400 mt-1">Changes made to settings, squad members, or finances will appear here.</p>
                                    </div>
                                ) : (
                                    <div className="relative border-l-2 border-slate-200 ml-4 pl-6 space-y-8 py-2">
                                        {activities.map((act) => {
                                            const isDelete = act.action.toLowerCase().includes('delete') || act.action.toLowerCase().includes('remove');
                                            const isCreate = act.action.toLowerCase().includes('create') || act.action.toLowerCase().includes('add');
                                            
                                            let iconBg = 'bg-blue-100 text-blue-800 border-blue-200';
                                            if (isDelete) {
                                                iconBg = 'bg-rose-100 text-rose-800 border-rose-200';
                                            } else if (isCreate) {
                                                iconBg = 'bg-emerald-100 text-emerald-800 border-emerald-200';
                                            }

                                            return (
                                                <div key={act.id} className="relative group">
                                                    {/* Timeline Bullet */}
                                                    <span className={`absolute -left-[35px] top-1.5 flex h-6 w-6 items-center justify-center rounded-full border-2 bg-white text-xs font-semibold ${iconBg} shadow-sm transition-transform group-hover:scale-110`}>
                                                        {isDelete ? '❌' : isCreate ? '➕' : '📝'}
                                                    </span>

                                                    {/* Log Content Card */}
                                                    <div className="bg-slate-50/70 hover:bg-slate-50 border border-slate-100 hover:border-slate-200 p-4 rounded-xl transition-all shadow-sm">
                                                        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 mb-2">
                                                            <div className="flex items-center gap-2">
                                                                <span className="font-semibold text-slate-900 text-sm">{act.user_name}</span>
                                                                <span className="text-xs text-slate-400 bg-slate-200/60 px-2 py-0.5 rounded-full font-mono">
                                                                    {act.user_email}
                                                                </span>
                                                            </div>
                                                            <span className="text-xs text-slate-400" title={new Date(act.created_at).toLocaleString()}>
                                                                {new Date(act.created_at).toLocaleDateString()} {new Date(act.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                                            </span>
                                                        </div>

                                                        <h4 className="text-sm font-bold text-slate-800 mb-1">{act.action}</h4>
                                                        {act.details && (
                                                            <p className="text-xs text-slate-600 bg-white/80 border border-slate-100 p-2.5 rounded-lg font-mono whitespace-pre-wrap mt-2 shadow-inner">
                                                                {act.details}
                                                            </p>
                                                        )}
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                )}
                            </CardContent>
                        </Card>
                    </TabsContent>
                )}
                {isFounder && (
                    <TabsContent value="previews" className="space-y-6 mt-6">
                        <ClaimablePreviewGenerator />
                    </TabsContent>
                )}
                {isFounder && (
                    <TabsContent value="waitlist" className="space-y-6 mt-6">
                        <WaitlistAdminPanel />
                    </TabsContent>
                )}
            </Tabs>
        </div>
    );
}

function KitPreview({ shirt, shorts, socks, label }: { shirt: string; shorts: string; socks: string; label: string }) {
    return (
        <div className="flex flex-col items-center p-4 bg-slate-50 rounded-xl border border-slate-200 w-full relative">
            <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-3">{label}</span>
            <div className="flex items-end justify-center gap-3 h-24 w-full relative">
                {/* Shirt */}
                <svg className="w-14 h-14 drop-shadow-[0_4px_6px_rgba(0,0,0,0.15)]" viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <path d="M 30,20 L 70,20 L 85,35 L 75,45 L 68,38 L 68,85 L 32,85 L 32,38 L 25,45 L 15,35 Z" fill={shirt} stroke="#000" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
                    <path d="M 40,20 Q 50,28 60,20" stroke="#000" strokeWidth="2.5" fill="none" />
                </svg>
                {/* Shorts */}
                <svg className="w-11 h-11 drop-shadow-[0_4px_6px_rgba(0,0,0,0.15)]" viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <path d="M 20,10 L 80,10 L 85,75 L 53,75 L 50,45 L 47,75 L 15,75 Z" fill={shorts} stroke="#000" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                {/* Socks */}
                <svg className="w-6 h-12 drop-shadow-[0_4px_6px_rgba(0,0,0,0.15)]" viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <path d="M 20,10 L 40,10 L 40,75 C 40,82 55,82 55,95 L 15,95 C 15,82 20,82 20,75 Z" fill={socks} stroke="#000" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
                    <path d="M 60,10 L 80,10 L 80,75 C 80,82 95,82 95,95 L 55,95 C 55,82 60,82 60,75 Z" fill={socks} stroke="#000" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
            </div>
            <div className="flex gap-1.5 mt-3">
                <div className="w-3.5 h-3.5 rounded-full border border-slate-400 shadow-inner" style={{ backgroundColor: shirt }} title="Shirt" />
                <div className="w-3.5 h-3.5 rounded-full border border-slate-400 shadow-inner" style={{ backgroundColor: shorts }} title="Shorts" />
                <div className="w-3.5 h-3.5 rounded-full border border-slate-400 shadow-inner" style={{ backgroundColor: socks }} title="Socks" />
            </div>
        </div>
    );
}
