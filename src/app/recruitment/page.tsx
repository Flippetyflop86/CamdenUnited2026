"use client";

import { useState, useEffect, useMemo, useRef } from "react";
import { Recruit, RecruitPipelineStage, CommutePracticality } from "@/types";
import { Card, CardContent, CardHeader, CardTitle, CardFooter } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
    Search,
    Plus,
    UserPlus,
    Trash2,
    Edit2,
    MapPin,
    Star,
    ChevronDown,
    ChevronRight,
    FileDown,
    FileSpreadsheet,
    Upload,
    ArrowUpRight,
    Phone,
    Mail,
    Instagram,
    MessageCircle,
    LayoutGrid,
    Table as TableIcon,
    GitCompare,
    Filter,
    X,
    Footprints,
    Award,
    Car,
    Check,
    Users,
    Download,
    ArrowUpDown,
    ArrowUp,
    ArrowDown,
    MoreHorizontal,
} from "lucide-react";
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogFooter,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { supabase } from "@/lib/supabase";
import { useClub } from "@/context/club-context";
import { useAuth } from "@/context/auth-context";
import Link from "next/link";
import {
    PIPELINE_STAGES,
    COMMUTE_OPTIONS,
    STEP_LEVEL_OPTIONS,
    RECRUIT_ROLES,
    ALL_RECRUIT_POSITIONS,
    parseRecruitFromDbRow,
    serializeRecruitForDb,
    formatWhatsAppUrl,
    exportRecruitsToCSV,
    exportRecruitsToExcelXLS,
    downloadBlankRecruitTemplateCSV,
    parseBulkRecruitImportText,
    getPositionUnitOrder,
    getTacticalPositionOrder,
} from "@/lib/recruitment-utils";

type RecruitSortField = "position" | "rating" | "name" | "age" | "stage" | "club" | "commute" | "recent";

interface SquadComparisonPlayer {
    id: string;
    name: string;
    primaryPosition: string;
    secondaryPosition: string;
    age: number;
    preferredFoot: string;
    appearances: number;
    goals: number;
    assists: number;
    notes: string;
}

export default function RecruitmentPage() {
    const { settings } = useClub();
    const { clubId } = useAuth();
    const [recruits, setRecruits] = useState<Recruit[]>([]);
    const [squadPlayers, setSquadPlayers] = useState<SquadComparisonPlayer[]>([]);
    const [recruitFeedback, setRecruitFeedback] = useState<{ type: "success" | "error"; message: string; showSquadLink?: boolean } | null>(null);

    const showRecruitFeedback = (message: string, type: "success" | "error" = "success", showSquadLink = false) => {
        setRecruitFeedback({ type, message, showSquadLink });
        setTimeout(() => setRecruitFeedback(null), 5000);
    };

    // View & UI State (#21) — Default to Spreadsheet ("table") on desktop
    const [viewMode, setViewMode] = useState<"cards" | "table">("table");
    const [expandedPositions, setExpandedPositions] = useState<string[]>(["GK", "DEF", "MID", "FWD"]);
    const [enlargedRecruit, setEnlargedRecruit] = useState<Recruit | null>(null);

    // Multi-Filter State (#23)
    const [searchTerm, setSearchTerm] = useState("");
    const [positionFilter, setPositionFilter] = useState<string>("ALL");
    const [stageFilter, setStageFilter] = useState<string>("ALL");
    const [statusFilter, setStatusFilter] = useState<string>("ALL");
    const [footFilter, setFootFilter] = useState<string>("ALL");
    const [minRatingFilter, setMinRatingFilter] = useState<number>(0);
    const [roleFilter, setRoleFilter] = useState<string>("ALL");
    const [commuteFilter, setCommuteFilter] = useState<string>("ALL");
    const [onlyTrialists, setOnlyTrialists] = useState<boolean>(false);
    const [sortBy, setSortBy] = useState<RecruitSortField>("position");
    const [sortDirection, setSortDirection] = useState<"asc" | "desc">("asc");

    const handleSortSelect = (field: RecruitSortField, explicitDir?: "asc" | "desc") => {
        if (explicitDir) {
            setSortBy(field);
            setSortDirection(explicitDir);
            return;
        }
        if (sortBy === field) {
            setSortDirection((prev) => (prev === "asc" ? "desc" : "asc"));
        } else {
            setSortBy(field);
            const defaultDir =
                field === "rating" || field === "recent" || field === "stage" ? "desc" : "asc";
            setSortDirection(defaultDir);
        }
    };

    // Add / Edit Modal State
    const [isDialogOpen, setIsDialogOpen] = useState(false);
    const [editingRecruit, setEditingRecruit] = useState<Recruit | null>(null);

    // Bulk Import Modal State (#2)
    const [isImportModalOpen, setIsImportModalOpen] = useState(false);
    const [importRawText, setImportRawText] = useState("");
    const [isImporting, setIsImporting] = useState(false);
    const fileInputRef = useRef<HTMLInputElement | null>(null);

    // Side-by-Side Comparison State (#24)
    const [isCompareMode, setIsCompareMode] = useState(false);
    const [compareIds, setCompareIds] = useState<string[]>([]);
    const [isCompareModalOpen, setIsCompareModalOpen] = useState(false);
    const [compareSlotA, setCompareSlotA] = useState<string>("");
    const [compareSlotB, setCompareSlotB] = useState<string>(""); // Can be recruit ID or "squad:<id>"

    // Menus, Popovers & Progressive Form Disclosure
    const [headerMenuOpen, setHeaderMenuOpen] = useState(false);
    const [filterPopoverOpen, setFilterPopoverOpen] = useState(false);
    const [showMoreFormDetails, setShowMoreFormDetails] = useState(false);
    const headerMenuRef = useRef<HTMLDivElement | null>(null);
    const mobileHeaderMenuRef = useRef<HTMLDivElement | null>(null);
    const filterPopoverRef = useRef<HTMLDivElement | null>(null);

    // Mobile-Specific States
    const [mobileViewMode, setMobileViewMode] = useState<"speed-dial" | "cards">("speed-dial");
    const [showMobileFilters, setShowMobileFilters] = useState(false);

    useEffect(() => {
        const handleOutsideClick = (e: MouseEvent) => {
            const target = e.target as Node;
            const inDesktopMenu = headerMenuRef.current?.contains(target);
            const inMobileMenu = mobileHeaderMenuRef.current?.contains(target);
            if (!inDesktopMenu && !inMobileMenu) {
                setHeaderMenuOpen(false);
            }
            if (filterPopoverRef.current && !filterPopoverRef.current.contains(target)) {
                setFilterPopoverOpen(false);
            }
        };
        if (headerMenuOpen || filterPopoverOpen) {
            document.addEventListener("mousedown", handleOutsideClick);
        }
        return () => document.removeEventListener("mousedown", handleOutsideClick);
    }, [headerMenuOpen, filterPopoverOpen]);

    const [formData, setFormData] = useState({
        name: "",
        primaryPosition: "MID",
        secondaryPosition: "",
        age: "",
        location: "",
        status: "Attached" as "Attached" | "Unattached",
        currentClub: "",
        onTrial: false,
        scoutedRole: "1st Team Player" as Recruit["scoutedRole"],
        notes: "",
        clubConnection: "",
        preferredFoot: "Right" as "Right" | "Left" | "Both",
        phone: "",
        email: "",
        instagram: "",
        highestLevel: "",
        previousClubs: "",
        starRating: 4,
        pipelineStage: "Scouted" as RecruitPipelineStage,
        commutePracticality: "Easy / Local" as CommutePracticality,
    });

    useEffect(() => {
        fetchRecruits();
        fetchSquadPlayersForComparison();
        const channel = supabase
            .channel("public:recruits")
            .on("postgres_changes", { event: "*", schema: "public", table: "recruits" }, fetchRecruits)
            .subscribe();
        return () => {
            supabase.removeChannel(channel);
        };
    }, [clubId]);

    const fetchRecruits = async () => {
        let query = supabase.from("recruits").select("*").order("updated_at", { ascending: false });
        if (clubId) query = query.eq("club_id", clubId);
        const { data } = await query;
        if (data) {
            setRecruits(data.map(parseRecruitFromDbRow));
        }
    };

    const fetchSquadPlayersForComparison = async () => {
        let query = supabase
            .from("players")
            .select("id, first_name, last_name, position, secondary_positions, age, preferred_foot, appearances, goals, assists, notes")
            .order("last_name");
        if (clubId) query = query.eq("club_id", clubId);
        const { data: pData } = await query;
        if (pData) {
            setSquadPlayers(
                pData.map((p: any) => ({
                    id: p.id,
                    name: `${p.first_name || ""} ${p.last_name || ""}`.trim(),
                    primaryPosition: p.position || "MID",
                    secondaryPosition: Array.isArray(p.secondary_positions) ? p.secondary_positions.join(", ") : "",
                    age: Number(p.age) || 0,
                    preferredFoot: p.preferred_foot || "Right",
                    appearances: Number(p.appearances) || 0,
                    goals: Number(p.goals) || 0,
                    assists: Number(p.assists) || 0,
                    notes: p.notes || "",
                }))
            );
        }
    };

    const getPositionBorder = (pos: string) => {
        const p = (pos || "").toUpperCase();
        if (p === "GK") return "border-amber-500/70";
        if (["DEF", "CB", "LCB", "RCB", "RB", "LB", "RWB", "LWB"].includes(p)) return "border-sky-500/70";
        if (["MID", "CM", "CDM", "CAM", "RM", "LM"].includes(p)) return "border-emerald-500/70";
        return "border-rose-500/70";
    };

    const getPipelineBadgeStyle = (stage?: RecruitPipelineStage) => {
        switch (stage) {
            case "Scouted":
                return "bg-slate-500/15 text-slate-700 dark:text-slate-300 border-slate-500/30";
            case "Contacted":
                return "bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/35";
            case "Invited to Training":
                return "bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-500/35";
            case "On Trial":
                return "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/35";
            case "Approach In (7-Day)":
                return "bg-purple-500/15 text-purple-700 dark:text-purple-300 border-purple-500/35";
            case "Keep Warm":
                return "bg-orange-500/15 text-orange-700 dark:text-orange-300 border-orange-500/35";
            case "Signed":
                return "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/35";
            default:
                return "bg-slate-500/15 text-slate-700 dark:text-slate-300 border-slate-500/30";
        }
    };

    const getCommuteBadgeStyle = (commute?: CommutePracticality) => {
        switch (commute) {
            case "Easy / Local":
                return "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/30";
            case "Moderate":
                return "bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/30";
            case "Long Commute":
                return "bg-rose-500/15 text-rose-700 dark:text-rose-400 border-rose-500/30";
            default:
                return "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/30";
        }
    };

    const handleAddOrEdit = async () => {
        if (!formData.name.trim()) return;

        const payload = serializeRecruitForDb(formData);

        if (editingRecruit) {
            const { error } = await supabase.from("recruits").update(payload).eq("id", editingRecruit.id);
            if (error) {
                showRecruitFeedback("Error updating recruit: " + error.message, "error");
                return;
            }
        } else {
            const { error } = await supabase.from("recruits").insert([{ ...payload, ...(clubId ? { club_id: clubId } : {}) }]);
            if (error) {
                showRecruitFeedback("Error inserting recruit: " + error.message, "error");
                return;
            }
        }

        await fetchRecruits();
        handleCloseDialog();
    };

    const handleQuickUpdateRecruit = async (
        recruit: Recruit,
        updates: Partial<Pick<Recruit, "pipelineStage" | "starRating" | "onTrial">>
    ) => {
        const nextStage = updates.pipelineStage ?? recruit.pipelineStage ?? "Scouted";
        const nextTrial =
            updates.onTrial !== undefined
                ? updates.onTrial
                : nextStage === "On Trial"
                ? true
                : recruit.onTrial && updates.pipelineStage && updates.pipelineStage !== "On Trial"
                ? false
                : recruit.onTrial;
        const nextRating = updates.starRating ?? recruit.starRating ?? 3;

        const merged: Recruit = {
            ...recruit,
            pipelineStage: nextStage,
            onTrial: nextTrial,
            starRating: nextRating,
        };

        setRecruits((prev) => prev.map((r) => (r.id === recruit.id ? merged : r)));
        if (enlargedRecruit?.id === recruit.id) {
            setEnlargedRecruit(merged);
        }

        const payload = serializeRecruitForDb(merged);
        await supabase.from("recruits").update(payload).eq("id", recruit.id);

        if (updates.pipelineStage === "Signed" && recruit.pipelineStage !== "Signed") {
            await handleSignPlayer(merged);
        }
    };

    const handleEdit = (recruit: Recruit) => {
        setEditingRecruit(recruit);
        setFormData({
            name: recruit.name,
            primaryPosition: recruit.primaryPosition,
            secondaryPosition: recruit.secondaryPosition || "",
            age: recruit.age ? recruit.age.toString() : "",
            location: recruit.location || "",
            status: recruit.status,
            currentClub: recruit.currentClub || "",
            onTrial: recruit.onTrial,
            scoutedRole: recruit.scoutedRole,
            notes: recruit.notes || "",
            clubConnection: recruit.clubConnection || "",
            preferredFoot: recruit.preferredFoot || "Right",
            phone: recruit.phone || "",
            email: recruit.email || "",
            instagram: recruit.instagram || "",
            highestLevel: recruit.highestLevel || "",
            previousClubs: recruit.previousClubs || "",
            starRating: recruit.starRating || 3,
            pipelineStage: recruit.pipelineStage || (recruit.onTrial ? "On Trial" : "Scouted"),
            commutePracticality: recruit.commutePracticality || "Easy / Local",
        });
        setShowMoreFormDetails(
            Boolean(
                recruit.secondaryPosition ||
                    recruit.age ||
                    recruit.location ||
                    recruit.clubConnection ||
                    recruit.email ||
                    recruit.instagram ||
                    recruit.highestLevel ||
                    recruit.previousClubs
            )
        );
        setIsDialogOpen(true);
    };

    const handleDelete = async (id: string) => {
        if (window.confirm("Are you sure you want to delete this player from your Recruitment Black Book?")) {
            const { error } = await supabase.from("recruits").delete().eq("id", id);
            if (error) {
                alert("Error deleting recruit: " + error.message);
                return;
            }
            setCompareIds((prev) => prev.filter((cid) => cid !== id));
            await fetchRecruits();
        }
    };

    const handleCloseDialog = () => {
        setIsDialogOpen(false);
        setEditingRecruit(null);
        setShowMoreFormDetails(false);
        setFormData({
            name: "",
            primaryPosition: "MID",
            secondaryPosition: "",
            age: "",
            location: "",
            status: "Attached",
            currentClub: "",
            onTrial: false,
            scoutedRole: "1st Team Player",
            notes: "",
            clubConnection: "",
            preferredFoot: "Right",
            phone: "",
            email: "",
            instagram: "",
            highestLevel: "",
            previousClubs: "",
            starRating: 4,
            pipelineStage: "Scouted",
            commutePracticality: "Easy / Local",
        });
    };

    const handleSignPlayer = async (recruit: Recruit) => {
        if (!window.confirm(`Promote ${recruit.name} to the Squad now? Their position, preferred foot, age, and scouting notes will be transferred automatically.`)) return;

        const nameParts = recruit.name.trim().split(/\s+/);
        const firstName = nameParts[0] || "Unknown";
        const lastName = nameParts.length > 1 ? nameParts.slice(1).join(" ") : "";
        const secondaryPosArr = recruit.secondaryPosition
            ? recruit.secondaryPosition.split(/[,/]/).map(s => s.trim()).filter(Boolean)
            : [];

        const { error: insertError } = await supabase.from("players").insert([
            {
                ...(clubId ? { club_id: clubId } : {}),
                first_name: firstName,
                last_name: lastName,
                position: recruit.primaryPosition,
                ...(secondaryPosArr.length > 0 ? { secondary_positions: secondaryPosArr } : {}),
                age: recruit.age || 21,
                preferred_foot: recruit.preferredFoot || "Right",
                squad: "firstTeam",
                medical_status: "Available",
                availability: true,
                notes: `Signed from Recruitment Black Book.${recruit.highestLevel ? ` Level: ${recruit.highestLevel}.` : ""}${recruit.previousClubs ? ` Former clubs: ${recruit.previousClubs}.` : ""}${recruit.phone ? ` Tel: ${recruit.phone}.` : ""} ${recruit.notes || ""}`.trim(),
            },
        ]);

        if (insertError) {
            showRecruitFeedback("Error promoting player to squad: " + insertError.message, "error");
            return;
        }

        await supabase.from("recruits").delete().eq("id", recruit.id);
        await fetchRecruits();
        await fetchSquadPlayersForComparison();
        if (enlargedRecruit?.id === recruit.id) {
            setEnlargedRecruit(null);
        }
        showRecruitFeedback(`${recruit.name} (${recruit.primaryPosition}) has been promoted to your Squad!`, "success", true);
    };

    // #2: Bulk CSV / Excel Import Handlers
    const previewImportedRecruits = useMemo(() => {
        return parseBulkRecruitImportText(importRawText);
    }, [importRawText]);

    const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (evt) => {
            const text = String(evt.target?.result || "");
            setImportRawText(text);
        };
        reader.readAsText(file);
    };

    const handleConfirmBulkImport = async () => {
        if (previewImportedRecruits.length === 0) return;
        setIsImporting(true);
        try {
            const payloads = previewImportedRecruits.map((r) => ({
                ...serializeRecruitForDb(r),
                ...(clubId ? { club_id: clubId } : {}),
            }));
            const { error } = await supabase.from("recruits").insert(payloads);
            if (error) {
                showRecruitFeedback("Bulk import failed: " + error.message, "error");
                return;
            }
            await fetchRecruits();
            showRecruitFeedback(`Imported ${payloads.length} scouting target(s) into your Black Book!`);
            setImportRawText("");
            setIsImportModalOpen(false);
        } finally {
            setIsImporting(false);
        }
    };

    // #24: Toggle compare selection
    const toggleCompareRecruit = (id: string) => {
        setCompareIds((prev) => {
            if (prev.includes(id)) {
                return prev.filter((x) => x !== id);
            }
            if (prev.length >= 2) {
                return [prev[1], id];
            }
            return [...prev, id];
        });
    };

    const openComparisonModal = (firstId?: string, secondId?: string) => {
        const a = firstId || compareIds[0] || recruits[0]?.id || "";
        const b =
            secondId ||
            compareIds[1] ||
            recruits.find((r) => r.id !== a)?.id ||
            (squadPlayers[0] ? `squad:${squadPlayers[0].id}` : "");
        setCompareSlotA(a);
        setCompareSlotB(b);
        setIsCompareModalOpen(true);
    };

    const sections = [
        { id: "GK", title: "Goalkeepers", positions: ["GK"] },
        { id: "DEF", title: "Defenders", positions: ["DEF", "CB", "LCB", "RCB", "RB", "LB", "RWB", "LWB"] },
        { id: "MID", title: "Midfielders", positions: ["MID", "CDM", "CM", "CAM", "RM", "LM"] },
        { id: "FWD", title: "Forwards", positions: ["FWD", "RW", "LW", "CF", "ST"] },
    ];

    // #23: Multi-Filter & Sort logic
    const filteredRecruits = useMemo(() => {
        return recruits
            .filter((r) => {
                if (searchTerm.trim()) {
                    const q = searchTerm.toLowerCase();
                    const hay = [
                        r.name,
                        r.primaryPosition,
                        r.secondaryPosition,
                        r.location,
                        r.currentClub,
                        r.highestLevel,
                        r.previousClubs,
                        r.clubConnection,
                        r.notes,
                        r.phone,
                        r.instagram,
                    ]
                        .filter(Boolean)
                        .join(" ")
                        .toLowerCase();
                    if (!hay.includes(q)) return false;
                }

                if (positionFilter !== "ALL") {
                    const sec = (r.secondaryPosition || "").toUpperCase();
                    const prim = (r.primaryPosition || "").toUpperCase();
                    const groupSection = sections.find((s) => s.id === positionFilter);
                    if (groupSection) {
                        const inGroup =
                            groupSection.positions.includes(prim) ||
                            groupSection.positions.some((gp) => sec.includes(gp));
                        if (!inGroup) return false;
                    } else if (prim !== positionFilter && !sec.includes(positionFilter)) {
                        return false;
                    }
                }

                if (stageFilter !== "ALL") {
                    const st = r.pipelineStage || (r.onTrial ? "On Trial" : "Scouted");
                    if (st !== stageFilter) return false;
                }

                if (statusFilter !== "ALL" && r.status !== statusFilter) {
                    return false;
                }

                if (footFilter !== "ALL" && (r.preferredFoot || "Right") !== footFilter) {
                    return false;
                }

                if (minRatingFilter > 0 && (r.starRating || 3) < minRatingFilter) {
                    return false;
                }

                if (roleFilter !== "ALL" && r.scoutedRole !== roleFilter) {
                    return false;
                }

                if (commuteFilter !== "ALL" && (r.commutePracticality || "Easy / Local") !== commuteFilter) {
                    return false;
                }

                if (onlyTrialists && !r.onTrial && r.pipelineStage !== "On Trial") {
                    return false;
                }

                return true;
            })
            .sort((a, b) => {
                const dir = sortDirection === "asc" ? 1 : -1;

                if (sortBy === "position") {
                    const unitDiff =
                        getPositionUnitOrder(a.primaryPosition) - getPositionUnitOrder(b.primaryPosition);
                    if (unitDiff !== 0) return unitDiff * dir;
                    const posDiff =
                        getTacticalPositionOrder(a.primaryPosition) - getTacticalPositionOrder(b.primaryPosition);
                    if (posDiff !== 0) return posDiff * dir;
                    const ratingDiff = (b.starRating || 3) - (a.starRating || 3);
                    if (ratingDiff !== 0) return ratingDiff;
                    return a.name.localeCompare(b.name);
                }
                if (sortBy === "rating") {
                    const diff = (a.starRating || 3) - (b.starRating || 3);
                    if (diff !== 0) return diff * dir;
                    return a.name.localeCompare(b.name);
                }
                if (sortBy === "name") {
                    return a.name.localeCompare(b.name) * dir;
                }
                if (sortBy === "age") {
                    const diff = (a.age || 99) - (b.age || 99);
                    if (diff !== 0) return diff * dir;
                    return a.name.localeCompare(b.name);
                }
                if (sortBy === "stage") {
                    const stageOrderA = PIPELINE_STAGES.indexOf(
                        a.pipelineStage || (a.onTrial ? "On Trial" : "Scouted")
                    );
                    const stageOrderB = PIPELINE_STAGES.indexOf(
                        b.pipelineStage || (b.onTrial ? "On Trial" : "Scouted")
                    );
                    const diff = stageOrderA - stageOrderB;
                    if (diff !== 0) return diff * dir;
                    return a.name.localeCompare(b.name);
                }
                if (sortBy === "club") {
                    const clubA = a.status === "Unattached" ? "Free Agent" : a.currentClub || "ZZZ";
                    const clubB = b.status === "Unattached" ? "Free Agent" : b.currentClub || "ZZZ";
                    const diff = clubA.localeCompare(clubB);
                    if (diff !== 0) return diff * dir;
                    return a.name.localeCompare(b.name);
                }
                if (sortBy === "commute") {
                    const commuteOrder: Record<string, number> = {
                        "Easy / Local": 1,
                        Moderate: 2,
                        "Long Commute": 3,
                    };
                    const cA = commuteOrder[a.commutePracticality || "Easy / Local"] || 1;
                    const cB = commuteOrder[b.commutePracticality || "Easy / Local"] || 1;
                    const diff = cA - cB;
                    if (diff !== 0) return diff * dir;
                    return a.name.localeCompare(b.name);
                }
                const timeDiff =
                    new Date(a.updatedAt || 0).getTime() - new Date(b.updatedAt || 0).getTime();
                return timeDiff * dir;
            });
    }, [
        recruits,
        searchTerm,
        positionFilter,
        stageFilter,
        statusFilter,
        footFilter,
        minRatingFilter,
        roleFilter,
        commuteFilter,
        onlyTrialists,
        sortBy,
        sortDirection,
    ]);

    const popoverFilterCount = useMemo(() => {
        let count = 0;
        if (!["ALL", "GK", "DEF", "MID", "FWD"].includes(positionFilter)) count++;
        if (stageFilter !== "ALL") count++;
        if (statusFilter !== "ALL") count++;
        if (footFilter !== "ALL") count++;
        if (minRatingFilter > 0) count++;
        if (roleFilter !== "ALL") count++;
        if (commuteFilter !== "ALL") count++;
        if (onlyTrialists) count++;
        return count;
    }, [
        positionFilter,
        stageFilter,
        statusFilter,
        footFilter,
        minRatingFilter,
        roleFilter,
        commuteFilter,
        onlyTrialists,
    ]);

    const resetAllFilters = () => {
        setSearchTerm("");
        setPositionFilter("ALL");
        setStageFilter("ALL");
        setStatusFilter("ALL");
        setFootFilter("ALL");
        setMinRatingFilter(0);
        setRoleFilter("ALL");
        setCommuteFilter("ALL");
        setOnlyTrialists(false);
    };

    const stageCounts = useMemo(() => {
        const counts: Record<string, number> = {};
        PIPELINE_STAGES.forEach((s) => (counts[s] = 0));
        recruits.forEach((r) => {
            const st = r.pipelineStage || (r.onTrial ? "On Trial" : "Scouted");
            counts[st] = (counts[st] || 0) + 1;
        });
        return counts;
    }, [recruits]);

    const visiblePipelineStages = useMemo(
        () => PIPELINE_STAGES.filter((st) => (stageCounts[st] || 0) > 0 || stageFilter === st),
        [stageCounts, stageFilter]
    );

    const positionCounts = useMemo(() => {
        const counts: Record<string, number> = {
            ALL: recruits.length,
            GK: 0,
            DEF: 0,
            MID: 0,
            FWD: 0,
        };
        ALL_RECRUIT_POSITIONS.forEach((p) => {
            if (counts[p] === undefined) counts[p] = 0;
        });
        recruits.forEach((r) => {
            const prim = (r.primaryPosition || "").toUpperCase().trim();
            const sec = (r.secondaryPosition || "").toUpperCase().trim();
            const unit = getPositionUnitOrder(prim);
            if (unit === 1) counts.GK = (counts.GK || 0) + 1;
            else if (unit === 2) counts.DEF = (counts.DEF || 0) + 1;
            else if (unit === 3) counts.MID = (counts.MID || 0) + 1;
            else counts.FWD = (counts.FWD || 0) + 1;

            if (prim && prim !== "GK" && prim !== "DEF" && prim !== "MID" && prim !== "FWD") {
                counts[prim] = (counts[prim] || 0) + 1;
            }
            if (sec && sec !== prim && sec !== "GK" && sec !== "DEF" && sec !== "MID" && sec !== "FWD") {
                counts[sec] = (counts[sec] || 0) + 1;
            }
        });
        return counts;
    }, [recruits]);

    const getRecruitsForSection = (posList: string[]) => {
        return filteredRecruits.filter((r) => posList.includes(r.primaryPosition.toUpperCase()));
    };

    const togglePosition = (pos: string) => {
        setExpandedPositions((prev) =>
            prev.includes(pos) ? prev.filter((p) => p !== pos) : [...prev, pos]
        );
    };

    const handleExportPDF = () => {
        const printWindow = window.open("", "_blank");
        if (!printWindow) return;

        const content = `
            <html>
            <head>
                <title>Recruitment Black Book - ${settings.name}</title>
                <style>
                    body { font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; padding: 32px; color: #1e293b; line-height: 1.45; }
                    .header { text-align: center; border-bottom: 3px solid #ef4444; padding-bottom: 16px; margin-bottom: 24px; }
                    .logo { font-size: 22px; font-weight: bold; color: #ef4444; text-transform: uppercase; letter-spacing: 2px; }
                    h1 { margin: 4px 0; font-size: 24px; }
                    .date { color: #64748b; font-size: 0.85em; }
                    .section { margin-bottom: 32px; page-break-inside: avoid; }
                    .section-title { font-size: 1.2em; font-weight: bold; background: #f1f5f9; padding: 8px 12px; border-left: 5px solid #ef4444; margin-bottom: 12px; color: #0f172a; }
                    table { width: 100%; border-collapse: collapse; margin-bottom: 10px; table-layout: fixed; }
                    th { text-align: left; padding: 8px; border-bottom: 2px solid #cbd5e1; font-size: 0.72em; color: #475569; text-transform: uppercase; }
                    td { padding: 8px; border-bottom: 1px solid #e2e8f0; font-size: 0.8em; vertical-align: top; word-wrap: break-word; }
                    .player-name { font-weight: bold; color: #0f172a; font-size: 0.95em; }
                    .pos-badge { font-weight: bold; color: #ef4444; }
                    .stars { color: #d97706; font-weight: bold; letter-spacing: 1px; }
                    .notes { color: #334155; font-size: 0.85em; margin-top: 4px; background: #f8fafc; padding: 5px; border-radius: 4px; border: 1px solid #e2e8f0; }
                </style>
            </head>
            <body>
                <div class="header">
                    <div class="logo">${settings.name} Recruitment Hub</div>
                    <h1>MANAGER'S BLACK BOOK & SCOUTING REPORT</h1>
                    <div class="date">Generated on ${new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })} • ${filteredRecruits.length} Targets</div>
                </div>
                ${sections
                    .map((section) => {
                        const sectionRecruits = getRecruitsForSection(section.positions);
                        if (sectionRecruits.length === 0) return "";
                        return `
                        <div class="section">
                            <div class="section-title">${section.title.toUpperCase()} (${sectionRecruits.length})</div>
                            <table>
                                <thead>
                                    <tr>
                                        <th style="width: 22%;">Player & Pos</th>
                                        <th style="width: 14%;">Rating & Role</th>
                                        <th style="width: 16%;">Stage & Club</th>
                                        <th style="width: 18%;">Pedigree & Contact</th>
                                        <th style="width: 30%;">Scouting Notes & Connection</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    ${sectionRecruits
                                        .map(
                                            (r) => `
                                        <tr>
                                            <td>
                                                <div class="player-name">${r.name} (${r.age || "?"} yo)</div>
                                                <div class="pos-badge">${r.primaryPosition}${r.secondaryPosition ? ` (${r.secondaryPosition})` : ""} • ${r.preferredFoot || "Right"} Foot</div>
                                                <div style="font-size:0.8em;color:#64748b;">📍 ${r.location || "Unknown"} (${r.commutePracticality || "Easy / Local"})</div>
                                            </td>
                                            <td>
                                                <div class="stars">${"★".repeat(r.starRating || 3)}${"☆".repeat(5 - (r.starRating || 3))}</div>
                                                <div><strong>${r.scoutedRole}</strong></div>
                                            </td>
                                            <td>
                                                <div><strong>${r.pipelineStage || "Scouted"}</strong></div>
                                                <div>${r.status === "Unattached" ? "Free Agent" : r.currentClub || "Attached"}</div>
                                            </td>
                                            <td>
                                                ${r.highestLevel ? `<div><strong>Level:</strong> ${r.highestLevel}</div>` : ""}
                                                ${r.previousClubs ? `<div style="font-size:0.8em;color:#475569;">Prev: ${r.previousClubs}</div>` : ""}
                                                ${r.phone ? `<div style="font-size:0.8em;">📞 ${r.phone}</div>` : ""}
                                                ${r.instagram ? `<div style="font-size:0.8em;">📸 ${r.instagram}</div>` : ""}
                                            </td>
                                            <td>
                                                ${r.clubConnection ? `<div style="color:#dc2626;font-style:italic;font-size:0.85em;">🔗 ${r.clubConnection}</div>` : ""}
                                                <div class="notes">${r.notes || "No specific notes recorded."}</div>
                                            </td>
                                        </tr>
                                    `
                                        )
                                        .join("")}
                                </tbody>
                            </table>
                        </div>
                    `;
                    })
                    .join("")}
            </body>
            </html>
        `;

        printWindow.document.write(content);
        printWindow.document.close();
        printWindow.focus();
        setTimeout(() => {
            printWindow.print();
            printWindow.close();
        }, 400);
    };

    const resolveComparisonEntity = (slotValue: string) => {
        if (!slotValue) return null;
        if (slotValue.startsWith("squad:")) {
            const pid = slotValue.replace("squad:", "");
            const sp = squadPlayers.find((p) => p.id === pid);
            if (!sp) return null;
            return {
                isSquadPlayer: true,
                name: sp.name,
                primaryPosition: sp.primaryPosition,
                secondaryPosition: sp.secondaryPosition || "—",
                age: sp.age || "—",
                preferredFoot: sp.preferredFoot || "Right",
                starRating: null as number | null,
                scoutedRole: "Current Squad Player",
                pipelineStage: "Signed / In Squad",
                clubOrStatus: `${settings.name} (${sp.appearances} Apps, ${sp.goals}G, ${sp.assists}A)`,
                highestLevel: "Current 1st Team",
                previousClubs: "—",
                location: "In Squad",
                commute: "Current Squad",
                connection: "Current Squad Member",
                contact: "—",
                notes: sp.notes || "Active member of the squad.",
            };
        }
        const rec = recruits.find((r) => r.id === slotValue);
        if (!rec) return null;
        return {
            isSquadPlayer: false,
            name: rec.name,
            primaryPosition: rec.primaryPosition,
            secondaryPosition: rec.secondaryPosition || "—",
            age: rec.age || "—",
            preferredFoot: rec.preferredFoot || "Right",
            starRating: rec.starRating || 3,
            scoutedRole: rec.scoutedRole,
            pipelineStage: rec.pipelineStage || (rec.onTrial ? "On Trial" : "Scouted"),
            clubOrStatus: rec.status === "Unattached" ? "Free Agent (Unattached)" : rec.currentClub || "Attached",
            highestLevel: rec.highestLevel || "—",
            previousClubs: rec.previousClubs || "—",
            location: rec.location || "—",
            commute: rec.commutePracticality || "Easy / Local",
            connection: rec.clubConnection || "—",
            contact: [rec.phone, rec.instagram, rec.email].filter(Boolean).join(" • ") || "—",
            notes: rec.notes || "No notes recorded.",
        };
    };

    const entityA = resolveComparisonEntity(compareSlotA);
    const entityB = resolveComparisonEntity(compareSlotB);

    return (
        <div className="space-y-5 pb-20 md:pb-6">
            {recruitFeedback && (
                <div
                    className={`rounded-xl border px-4 py-3 text-xs font-bold flex items-center justify-between gap-3 ${
                        recruitFeedback.type === "error"
                            ? "bg-rose-500/10 border-rose-500/30 text-rose-400"
                            : "bg-emerald-500/10 border-emerald-500/30 text-emerald-400"
                    }`}
                >
                    <div className="flex items-center gap-2 flex-wrap">
                        <Check className="h-4 w-4 shrink-0" />
                        <span>{recruitFeedback.message}</span>
                        {recruitFeedback.showSquadLink && (
                            <Link
                                href="/squad"
                                className="inline-flex items-center gap-1 underline font-extrabold text-emerald-300 hover:text-white ml-1"
                            >
                                View in Squad →
                            </Link>
                        )}
                    </div>
                    <button
                        type="button"
                        onClick={() => setRecruitFeedback(null)}
                        className="text-muted-foreground hover:text-foreground"
                    >
                        ✕
                    </button>
                </div>
            )}
            {/* ================================================================= */}
            {/* MOBILE RECRUITMENT (< 768px)                                      */}
            {/* ================================================================= */}
            <div className="md:hidden space-y-3">
                {/* 1. Slim Mobile Header: Title + 1-Line Pipeline Summary + Add & ⋯ Menu */}
                <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                        <h1 className="text-xl font-black tracking-tight text-foreground">Recruitment</h1>
                        <div className="flex items-center gap-1.5 flex-wrap text-xs text-muted-foreground mt-0.5">
                            <button
                                type="button"
                                onClick={() => setStageFilter("ALL")}
                                className={`font-semibold transition-colors ${
                                    stageFilter === "ALL" ? "text-foreground font-bold" : "hover:text-foreground"
                                }`}
                            >
                                {recruits.length} {recruits.length === 1 ? "target" : "targets"}
                            </button>
                            {visiblePipelineStages.map((st) => (
                                <span key={st} className="inline-flex items-center gap-1.5">
                                    <span>•</span>
                                    <button
                                        type="button"
                                        onClick={() => setStageFilter(stageFilter === st ? "ALL" : st)}
                                        className={`transition-colors ${
                                            stageFilter === st
                                                ? "text-brand font-extrabold underline underline-offset-2"
                                                : "hover:text-foreground font-medium"
                                        }`}
                                    >
                                        {stageCounts[st] || 0} {st.toLowerCase()}
                                    </button>
                                </span>
                            ))}
                        </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                        <Button
                            type="button"
                            size="sm"
                            onClick={() => setIsDialogOpen(true)}
                            className="h-8 px-3 text-xs font-extrabold bg-brand hover:bg-brand/90 text-white"
                        >
                            <Plus className="h-3.5 w-3.5 mr-1" />
                            Add
                        </Button>
                        <div className="relative" ref={mobileHeaderMenuRef}>
                            <Button
                                type="button"
                                variant="outline"
                                size="icon"
                                onClick={() => setHeaderMenuOpen((v) => !v)}
                                className="h-8 w-8 border-border bg-surface-1"
                                title="More recruitment options"
                            >
                                <MoreHorizontal className="h-4 w-4" />
                            </Button>
                            {headerMenuOpen && (
                                <div className="absolute right-0 mt-1.5 w-52 rounded-xl border border-border bg-surface-1 shadow-xl p-1.5 z-50 space-y-0.5">
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setHeaderMenuOpen(false);
                                            setIsCompareMode((prev) => {
                                                if (prev) setCompareIds([]);
                                                return !prev;
                                            });
                                        }}
                                        className="w-full flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-semibold text-foreground hover:bg-surface-2 text-left"
                                    >
                                        <GitCompare className="h-3.5 w-3.5 text-amber-500" />
                                        {isCompareMode ? "Exit Compare Mode" : "Compare targets"}
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setHeaderMenuOpen(false);
                                            setIsImportModalOpen(true);
                                        }}
                                        className="w-full flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-semibold text-foreground hover:bg-surface-2 text-left"
                                    >
                                        <Upload className="h-3.5 w-3.5 text-indigo-500" />
                                        Import Excel / CSV
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setHeaderMenuOpen(false);
                                            exportRecruitsToExcelXLS(filteredRecruits, settings.name);
                                        }}
                                        className="w-full flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-semibold text-foreground hover:bg-surface-2 text-left"
                                    >
                                        <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-500" />
                                        Export Excel (.xls)
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setHeaderMenuOpen(false);
                                            exportRecruitsToCSV(filteredRecruits, settings.name);
                                        }}
                                        className="w-full flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-semibold text-foreground hover:bg-surface-2 text-left"
                                    >
                                        <Download className="h-3.5 w-3.5 text-sky-500" />
                                        Export CSV
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setHeaderMenuOpen(false);
                                            handleExportPDF();
                                        }}
                                        className="w-full flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-semibold text-foreground hover:bg-surface-2 text-left"
                                    >
                                        <FileDown className="h-3.5 w-3.5 text-rose-500" />
                                        PDF Report
                                    </button>
                                </div>
                            )}
                        </div>
                    </div>
                </div>

                {isCompareMode && (
                    <div className="rounded-xl border border-brand/35 bg-brand/10 px-3 py-2 flex items-center justify-between gap-2 text-xs">
                        <span className="font-bold text-foreground">
                            Compare ({compareIds.length}/2 selected)
                        </span>
                        <div className="flex items-center gap-1.5">
                            <Button
                                type="button"
                                size="sm"
                                onClick={() => openComparisonModal()}
                                className="h-7 px-2.5 text-[11px] font-extrabold bg-brand hover:bg-brand/90 text-white"
                            >
                                Compare
                            </Button>
                            <button
                                type="button"
                                onClick={() => {
                                    setIsCompareMode(false);
                                    setCompareIds([]);
                                }}
                                className="px-2 py-1 text-[11px] font-bold text-muted-foreground hover:text-foreground"
                            >
                                Done
                            </button>
                        </div>
                    </div>
                )}

                {/* 2. Mobile 5-Segment Position Bar */}
                <div className="grid grid-cols-5 gap-1 p-1 rounded-xl bg-surface-1 border border-border">
                    {(
                        [
                            { id: "ALL", label: "All" },
                            { id: "GK", label: "GK" },
                            { id: "DEF", label: "DEF" },
                            { id: "MID", label: "MID" },
                            { id: "FWD", label: "FWD" },
                        ] as const
                    ).map((posTab) => (
                        <button
                            key={posTab.id}
                            type="button"
                            onClick={() => setPositionFilter(posTab.id)}
                            className={`py-1.5 rounded-lg text-xs font-extrabold transition-colors ${
                                positionFilter === posTab.id
                                    ? "bg-brand text-white shadow-xs"
                                    : "text-muted-foreground hover:text-foreground"
                            }`}
                        >
                            {posTab.label}
                        </button>
                    ))}
                </div>

                {/* 3. Mobile Single Search + Filter + View Row */}
                <div className="space-y-2">
                    <div className="flex items-center gap-1.5">
                        <div className="relative flex-1">
                            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                            <Input
                                placeholder="Search targets..."
                                value={searchTerm}
                                onChange={(e) => setSearchTerm(e.target.value)}
                                className="pl-8 h-9 text-xs bg-surface-1 border-border"
                            />
                        </div>
                        <button
                            type="button"
                            onClick={() => setShowMobileFilters((v) => !v)}
                            className={`h-9 px-2.5 rounded-xl border text-xs font-bold flex items-center gap-1 shrink-0 ${
                                showMobileFilters || popoverFilterCount > 0
                                    ? "bg-brand/15 text-brand border-brand/40"
                                    : "bg-surface-1 text-foreground border-border"
                            }`}
                        >
                            <Filter className="h-3.5 w-3.5" />
                            <span>Filter{popoverFilterCount > 0 ? ` (${popoverFilterCount})` : ""}</span>
                        </button>
                        <div className="inline-flex rounded-xl border border-border bg-surface-1 p-0.5 shrink-0">
                            <button
                                type="button"
                                onClick={() => setMobileViewMode("speed-dial")}
                                className={`px-2 py-1.5 rounded-lg text-[11px] font-bold ${
                                    mobileViewMode === "speed-dial"
                                        ? "bg-brand text-white"
                                        : "text-muted-foreground"
                                }`}
                            >
                                List
                            </button>
                            <button
                                type="button"
                                onClick={() => setMobileViewMode("cards")}
                                className={`px-2 py-1.5 rounded-lg text-[11px] font-bold ${
                                    mobileViewMode === "cards"
                                        ? "bg-brand text-white"
                                        : "text-muted-foreground"
                                }`}
                            >
                                Cards
                            </button>
                        </div>
                    </div>

                    {showMobileFilters && (
                        <div className="p-3 rounded-2xl bg-surface-1 border border-border grid grid-cols-2 gap-2">
                            <select
                                value={stageFilter}
                                onChange={(e) => setStageFilter(e.target.value)}
                                className="h-8 rounded-lg border border-border bg-surface-2 px-2 text-xs font-semibold"
                            >
                                <option value="ALL">All Stages</option>
                                {PIPELINE_STAGES.map((s) => (
                                    <option key={s} value={s}>
                                        {s} ({stageCounts[s] || 0})
                                    </option>
                                ))}
                            </select>
                            <select
                                value={positionFilter}
                                onChange={(e) => setPositionFilter(e.target.value)}
                                className="h-8 rounded-lg border border-border bg-surface-2 px-2 text-xs font-semibold"
                            >
                                <option value="ALL">All Positions</option>
                                <option value="GK">GK</option>
                                <option value="DEF">DEF</option>
                                <option value="MID">MID</option>
                                <option value="FWD">FWD</option>
                                {ALL_RECRUIT_POSITIONS.map((pos) => (
                                    <option key={pos} value={pos}>
                                        Exact: {pos}
                                    </option>
                                ))}
                            </select>
                            <select
                                value={statusFilter}
                                onChange={(e) => setStatusFilter(e.target.value)}
                                className="h-8 rounded-lg border border-border bg-surface-2 px-2 text-xs font-semibold"
                            >
                                <option value="ALL">Free Agent &amp; Attached</option>
                                <option value="Unattached">Free Agents Only</option>
                                <option value="Attached">Attached Only</option>
                            </select>
                            <select
                                value={footFilter}
                                onChange={(e) => setFootFilter(e.target.value)}
                                className="h-8 rounded-lg border border-border bg-surface-2 px-2 text-xs font-semibold"
                            >
                                <option value="ALL">Any Foot</option>
                                <option value="Left">Left Foot</option>
                                <option value="Right">Right Foot</option>
                                <option value="Both">Both Feet</option>
                            </select>
                            <select
                                value={minRatingFilter}
                                onChange={(e) => setMinRatingFilter(Number(e.target.value))}
                                className="h-8 rounded-lg border border-border bg-surface-2 px-2 text-xs font-semibold"
                            >
                                <option value={0}>Any ★ Rating</option>
                                <option value={5}>5★ Only</option>
                                <option value={4}>4★ &amp; Up</option>
                                <option value={3}>3★ &amp; Up</option>
                            </select>
                            <select
                                value={commuteFilter}
                                onChange={(e) => setCommuteFilter(e.target.value)}
                                className="h-8 rounded-lg border border-border bg-surface-2 px-2 text-xs font-semibold"
                            >
                                <option value="ALL">Any Commute</option>
                                {COMMUTE_OPTIONS.map((c) => (
                                    <option key={c} value={c}>
                                        {c}
                                    </option>
                                ))}
                            </select>
                            <select
                                value={sortBy}
                                onChange={(e) => handleSortSelect(e.target.value as RecruitSortField)}
                                className="h-8 rounded-lg border border-border bg-surface-2 px-2 text-xs font-semibold"
                            >
                                <option value="position">Sort: Position Order</option>
                                <option value="rating">Sort: Highest ★</option>
                                <option value="name">Sort: A–Z</option>
                                <option value="age">Sort: Age</option>
                                <option value="stage">Sort: Pipeline Stage</option>
                                <option value="club">Sort: Club / Status</option>
                                <option value="commute">Sort: Commute</option>
                                <option value="recent">Sort: Recent</option>
                            </select>
                            <div className="flex items-center gap-1.5">
                                <button
                                    type="button"
                                    onClick={() => setOnlyTrialists((v) => !v)}
                                    className={`flex-1 h-8 rounded-lg border text-xs font-bold ${
                                        onlyTrialists
                                            ? "bg-amber-500/20 text-amber-700 dark:text-amber-300 border-amber-500/40"
                                            : "bg-surface-2 text-muted-foreground border-border"
                                    }`}
                                >
                                    {onlyTrialists ? "✓ On Trial" : "Trialists"}
                                </button>
                                {popoverFilterCount > 0 && (
                                    <button
                                        type="button"
                                        onClick={resetAllFilters}
                                        className="h-8 px-2.5 rounded-lg border border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400 text-xs font-bold"
                                    >
                                        Reset
                                    </button>
                                )}
                            </div>
                        </div>
                    )}
                </div>

                {/* 4. Mobile Speed-Dial List View */}
                {mobileViewMode === "speed-dial" && (
                    <div className="space-y-2">
                        {filteredRecruits.length === 0 ? (
                            <div className="rounded-2xl bg-surface-1 border border-border p-8 text-center text-xs text-muted-foreground">
                                No recruitment targets match your filters.
                            </div>
                        ) : (
                            filteredRecruits.map((recruit) => {
                                const waUrl = formatWhatsAppUrl(
                                    recruit.phone || "",
                                    recruit.name,
                                    settings.name
                                );
                                const isCompared = compareIds.includes(recruit.id);

                                return (
                                    <div
                                        key={recruit.id}
                                        className="rounded-2xl bg-surface-1 border border-border p-3.5 space-y-2.5 shadow-xs"
                                    >
                                        {/* Top Row: Name, Pos, Foot, Rating, and Quick Stage Dropdown */}
                                        <div className="flex items-start justify-between gap-2">
                                            <div
                                                onClick={() => setEnlargedRecruit(recruit)}
                                                className="min-w-0 flex-1 cursor-pointer"
                                            >
                                                <div className="flex items-center gap-1.5 flex-wrap">
                                                    <span className="px-2 py-0.5 rounded-md bg-brand/15 text-brand border border-brand/30 text-[10px] font-black">
                                                        {recruit.primaryPosition}
                                                        {recruit.secondaryPosition
                                                            ? `/${recruit.secondaryPosition}`
                                                            : ""}
                                                    </span>
                                                    <span className="text-sm font-extrabold text-foreground truncate">
                                                        {recruit.name}
                                                    </span>
                                                    <span className="text-[10px] text-muted-foreground font-semibold">
                                                        {recruit.age ? `${recruit.age}yo` : ""} •{" "}
                                                        {recruit.preferredFoot || "R"} Foot
                                                    </span>
                                                </div>

                                                <div className="flex items-center gap-2 mt-1 flex-wrap text-[11px]">
                                                    <span className="text-amber-400 font-bold tracking-tight">
                                                        {"★".repeat(recruit.starRating || 3)}
                                                    </span>
                                                    <span className="text-muted-foreground font-semibold">
                                                        {recruit.status === "Unattached" ? (
                                                            <span className="text-emerald-400">Free Agent</span>
                                                        ) : (
                                                            recruit.currentClub || "Attached"
                                                        )}
                                                    </span>
                                                    {recruit.highestLevel && (
                                                        <span className="text-[10px] px-1.5 py-0.2 rounded bg-amber-500/15 text-amber-400 border border-amber-500/30 font-bold">
                                                            {recruit.highestLevel}
                                                        </span>
                                                    )}
                                                    <span
                                                        className={`text-[9px] font-bold px-1.5 py-0.2 rounded border ${getCommuteBadgeStyle(
                                                            recruit.commutePracticality
                                                        )}`}
                                                    >
                                                        {recruit.commutePracticality || "Easy / Local"}
                                                    </span>
                                                </div>
                                            </div>

                                            {/* Stage Selector Pill */}
                                            <select
                                                value={
                                                    recruit.pipelineStage ||
                                                    (recruit.onTrial ? "On Trial" : "Scouted")
                                                }
                                                onChange={(e) =>
                                                    handleQuickUpdateRecruit(recruit, {
                                                        pipelineStage: e.target.value as RecruitPipelineStage,
                                                    })
                                                }
                                                className={`rounded-lg px-2 py-1 text-[10px] font-extrabold border bg-surface-2 shrink-0 ${getPipelineBadgeStyle(
                                                    recruit.pipelineStage
                                                )}`}
                                            >
                                                {PIPELINE_STAGES.map((st) => (
                                                    <option key={st} value={st} className="bg-surface-1 text-foreground">
                                                        {st}
                                                    </option>
                                                ))}
                                            </select>
                                        </div>

                                        {/* Notes / Connection 1-line preview */}
                                        {(recruit.clubConnection || recruit.notes) && (
                                            <div
                                                onClick={() => setEnlargedRecruit(recruit)}
                                                className="text-[11px] text-muted-foreground bg-surface-2/70 rounded-xl px-2.5 py-1.5 border border-border line-clamp-2 cursor-pointer"
                                            >
                                                {recruit.clubConnection && (
                                                    <span className="text-brand font-semibold mr-1.5">
                                                        🔗 {recruit.clubConnection}:
                                                    </span>
                                                )}
                                                {recruit.notes}
                                            </div>
                                        )}

                                        {/* Bottom Thumb Action Bar: WhatsApp, Call, Compare, Edit, Dossier, Sign */}
                                        <div className="flex items-center justify-between gap-1.5 pt-0.5 flex-wrap">
                                            <div className="flex items-center gap-1.5">
                                                {waUrl && (
                                                    <a
                                                        href={waUrl}
                                                        target="_blank"
                                                        rel="noreferrer"
                                                        className="h-7 px-2.5 rounded-lg bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 text-[10px] font-extrabold flex items-center gap-1"
                                                    >
                                                        <MessageCircle className="h-3 w-3" />
                                                        WhatsApp
                                                    </a>
                                                )}
                                                {recruit.phone && (
                                                    <a
                                                        href={`tel:${recruit.phone}`}
                                                        className="h-7 px-2 rounded-lg bg-sky-500/15 text-sky-400 border border-sky-500/30 text-[10px] font-bold flex items-center gap-1"
                                                    >
                                                        <Phone className="h-3 w-3" />
                                                    </a>
                                                )}
                                                {isCompareMode && (
                                                    <button
                                                        type="button"
                                                        onClick={() => toggleCompareRecruit(recruit.id)}
                                                        className={`h-7 px-2 rounded-lg border text-[10px] font-bold flex items-center gap-1 ${
                                                            isCompared
                                                                ? "bg-brand text-white border-brand"
                                                                : "bg-surface-2 text-foreground border-border"
                                                        }`}
                                                    >
                                                        <GitCompare className="h-3 w-3" />
                                                        {isCompared ? "Selected ✓" : "Select"}
                                                    </button>
                                                )}
                                            </div>

                                            <div className="flex items-center gap-1">
                                                <button
                                                    type="button"
                                                    onClick={() => handleEdit(recruit)}
                                                    className="h-7 px-2 rounded-lg bg-surface-2 border border-border text-muted-foreground hover:text-foreground text-[10px] font-bold"
                                                >
                                                    Edit
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => setEnlargedRecruit(recruit)}
                                                    className="h-7 px-2.5 rounded-lg bg-surface-2 border border-border text-foreground text-[10px] font-bold"
                                                >
                                                    Dossier
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => handleSignPlayer(recruit)}
                                                    className="h-7 px-2.5 rounded-lg bg-brand text-white text-[10px] font-extrabold"
                                                >
                                                    Sign
                                                </button>
                                            </div>
                                        </div>
                                    </div>
                                );
                            })
                        )}
                    </div>
                )}

                {/* 7. Floating Mobile Comparison Bar when targets are selected */}
                {isCompareMode && compareIds.length > 0 && (
                    <div className="fixed bottom-16 left-3 right-3 z-40 rounded-2xl bg-surface-1/95 backdrop-blur-md border border-brand/40 p-2.5 shadow-2xl flex items-center justify-between gap-2">
                        <span className="text-xs font-extrabold text-brand pl-1">
                            {compareIds.length} {compareIds.length === 1 ? "Target" : "Targets"} Selected
                        </span>
                        <div className="flex items-center gap-1.5">
                            <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => setCompareIds([])}
                                className="h-8 px-2.5 text-xs text-muted-foreground"
                            >
                                Clear
                            </Button>
                            <Button
                                size="sm"
                                onClick={() => openComparisonModal()}
                                className="h-8 px-3 rounded-xl bg-brand hover:bg-brand/90 text-white text-xs font-black"
                            >
                                <GitCompare className="h-3.5 w-3.5 mr-1" />
                                Compare Side-by-Side
                            </Button>
                        </div>
                    </div>
                )}
            </div>

            {/* ================================================================= */}
            {/* DESKTOP HEADER, 1-LINE PIPELINE SUMMARY & SINGLE TOOLBAR ROW      */}
            {/* ================================================================= */}
            <div className="hidden md:block space-y-4">
                <div className="flex items-start justify-between gap-4">
                    <div>
                        <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-foreground">
                            Recruitment
                        </h1>
                        <div className="flex items-center gap-1.5 flex-wrap text-xs sm:text-sm text-muted-foreground mt-1">
                            <button
                                type="button"
                                onClick={() => setStageFilter("ALL")}
                                className={`transition-colors ${
                                    stageFilter === "ALL"
                                        ? "font-bold text-foreground"
                                        : "font-medium hover:text-foreground"
                                }`}
                            >
                                {recruits.length} {recruits.length === 1 ? "target" : "targets"}
                            </button>
                            {visiblePipelineStages.map((stage) => {
                                const isSelected = stageFilter === stage;
                                return (
                                    <span key={stage} className="inline-flex items-center gap-1.5">
                                        <span className="text-border">•</span>
                                        <button
                                            type="button"
                                            onClick={() => setStageFilter(isSelected ? "ALL" : stage)}
                                            className={`transition-colors ${
                                                isSelected
                                                    ? "text-brand font-extrabold underline underline-offset-4"
                                                    : "font-medium hover:text-foreground"
                                            }`}
                                        >
                                            {stageCounts[stage] || 0} {stage.toLowerCase()}
                                        </button>
                                    </span>
                                );
                            })}
                        </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                        <Button
                            size="sm"
                            onClick={() => setIsDialogOpen(true)}
                            className="h-9 px-3.5 text-xs font-extrabold bg-brand hover:bg-brand/90 text-white"
                        >
                            <Plus className="h-4 w-4 mr-1.5" />
                            Add Target
                        </Button>

                        <div className="relative" ref={headerMenuRef}>
                            <Button
                                type="button"
                                variant="outline"
                                size="icon"
                                onClick={() => setHeaderMenuOpen((v) => !v)}
                                className="h-9 w-9 border-border bg-surface-1 hover:bg-surface-2"
                                title="More options"
                            >
                                <MoreHorizontal className="h-4 w-4" />
                            </Button>

                            {headerMenuOpen && (
                                <div className="absolute right-0 mt-1.5 w-52 rounded-xl border border-border bg-surface-1 shadow-xl p-1.5 z-50 space-y-0.5">
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setHeaderMenuOpen(false);
                                            setIsCompareMode((prev) => {
                                                if (prev) setCompareIds([]);
                                                return !prev;
                                            });
                                        }}
                                        className="w-full flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-semibold text-foreground hover:bg-surface-2 text-left cursor-pointer"
                                    >
                                        <GitCompare className="h-3.5 w-3.5 text-amber-500" />
                                        {isCompareMode ? "Exit Compare Mode" : "Compare targets"}
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setHeaderMenuOpen(false);
                                            setIsImportModalOpen(true);
                                        }}
                                        className="w-full flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-semibold text-foreground hover:bg-surface-2 text-left cursor-pointer"
                                    >
                                        <Upload className="h-3.5 w-3.5 text-indigo-500" />
                                        Import Excel / CSV
                                    </button>
                                    <div className="my-1 border-t border-border" />
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setHeaderMenuOpen(false);
                                            exportRecruitsToExcelXLS(filteredRecruits, settings.name);
                                        }}
                                        className="w-full flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-semibold text-foreground hover:bg-surface-2 text-left cursor-pointer"
                                    >
                                        <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-500" />
                                        Export Excel (.xls)
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setHeaderMenuOpen(false);
                                            exportRecruitsToCSV(filteredRecruits, settings.name);
                                        }}
                                        className="w-full flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-semibold text-foreground hover:bg-surface-2 text-left cursor-pointer"
                                    >
                                        <Download className="h-3.5 w-3.5 text-sky-500" />
                                        Export CSV
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setHeaderMenuOpen(false);
                                            handleExportPDF();
                                        }}
                                        className="w-full flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-semibold text-foreground hover:bg-surface-2 text-left cursor-pointer"
                                    >
                                        <FileDown className="h-3.5 w-3.5 text-rose-500" />
                                        PDF Report
                                    </button>
                                </div>
                            )}
                        </div>
                    </div>
                </div>

                {isCompareMode && (
                    <div className="rounded-xl border border-brand/35 bg-brand/10 px-4 py-2.5 flex items-center justify-between gap-3 text-xs">
                        <span className="font-semibold text-foreground">
                            <strong>Compare Mode:</strong> Tick up to 2 targets below ({compareIds.length}/2 selected), or open the comparison view directly.
                        </span>
                        <div className="flex items-center gap-2 shrink-0">
                            <Button
                                type="button"
                                size="sm"
                                onClick={() => openComparisonModal()}
                                className="h-8 px-3 text-xs font-extrabold bg-brand hover:bg-brand/90 text-white"
                            >
                                <GitCompare className="h-3.5 w-3.5 mr-1.5" />
                                Compare Side-by-Side
                            </Button>
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => {
                                    setIsCompareMode(false);
                                    setCompareIds([]);
                                }}
                                className="h-8 px-2.5 text-xs font-bold border-border bg-surface-1"
                            >
                                Done
                            </Button>
                        </div>
                    </div>
                )}

                {/* Single Clean Toolbar Row: Position Pills + Search + Filter Popover + View Toggle */}
                <div className="flex flex-wrap items-center justify-between gap-2.5 pb-2 border-b border-border">
                    <div className="inline-flex items-center gap-1 bg-surface-1 p-1 rounded-xl border border-border">
                        {(
                            [
                                { id: "ALL", label: "All" },
                                { id: "GK", label: "GK" },
                                { id: "DEF", label: "DEF" },
                                { id: "MID", label: "MID" },
                                { id: "FWD", label: "FWD" },
                            ] as const
                        ).map((u) => {
                            const isSel = positionFilter === u.id;
                            return (
                                <button
                                    key={u.id}
                                    type="button"
                                    onClick={() => setPositionFilter(isSel && u.id !== "ALL" ? "ALL" : u.id)}
                                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                                        isSel
                                            ? "bg-brand text-white shadow-xs"
                                            : "text-muted-foreground hover:text-foreground"
                                    }`}
                                >
                                    {u.label}
                                </button>
                            );
                        })}
                    </div>

                    <div className="flex items-center gap-2 flex-1 sm:justify-end">
                        <div className="relative flex-1 sm:max-w-[250px]">
                            <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground pointer-events-none" />
                            <Input
                                placeholder="Search targets..."
                                className="pl-9 pr-7 h-9 text-xs bg-surface-1 border-border"
                                value={searchTerm}
                                onChange={(e) => setSearchTerm(e.target.value)}
                            />
                            {searchTerm && (
                                <button
                                    type="button"
                                    onClick={() => setSearchTerm("")}
                                    className="absolute right-2.5 top-2.5 text-xs text-muted-foreground hover:text-foreground font-bold"
                                >
                                    ✕
                                </button>
                            )}
                        </div>

                        <div className="relative" ref={filterPopoverRef}>
                            <button
                                type="button"
                                onClick={() => setFilterPopoverOpen((v) => !v)}
                                className={`h-9 px-3 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 transition-colors ${
                                    filterPopoverOpen || popoverFilterCount > 0
                                        ? "bg-brand/15 text-brand border-brand/40"
                                        : "bg-surface-1 text-foreground border-border hover:bg-surface-2"
                                }`}
                            >
                                <Filter className="h-3.5 w-3.5" />
                                <span>Filter{popoverFilterCount > 0 ? ` (${popoverFilterCount})` : ""}</span>
                                <ChevronDown className="h-3.5 w-3.5 opacity-70" />
                            </button>

                            {filterPopoverOpen && (
                                <div className="absolute right-0 mt-1.5 w-80 rounded-2xl border border-border bg-surface-1 shadow-xl p-3.5 z-50 space-y-3 text-xs">
                                    <div className="flex items-center justify-between">
                                        <span className="font-extrabold text-foreground">Filter &amp; Sort</span>
                                        {popoverFilterCount > 0 && (
                                            <button
                                                type="button"
                                                onClick={resetAllFilters}
                                                className="text-[11px] font-bold text-brand hover:underline"
                                            >
                                                Reset all
                                            </button>
                                        )}
                                    </div>

                                    <div className="grid grid-cols-2 gap-2">
                                        <div className="space-y-1">
                                            <label className="text-[10px] font-bold uppercase text-muted-foreground">Stage</label>
                                            <select
                                                value={stageFilter}
                                                onChange={(e) => setStageFilter(e.target.value)}
                                                className="w-full h-8 rounded-lg border border-border bg-surface-2 px-2 text-xs font-semibold text-foreground"
                                            >
                                                <option value="ALL">All Stages</option>
                                                {PIPELINE_STAGES.map((s) => (
                                                    <option key={s} value={s}>
                                                        {s} ({stageCounts[s] || 0})
                                                    </option>
                                                ))}
                                            </select>
                                        </div>

                                        <div className="space-y-1">
                                            <label className="text-[10px] font-bold uppercase text-muted-foreground">Exact Position</label>
                                            <select
                                                value={positionFilter}
                                                onChange={(e) => setPositionFilter(e.target.value)}
                                                className="w-full h-8 rounded-lg border border-border bg-surface-2 px-2 text-xs font-semibold text-foreground"
                                            >
                                                <option value="ALL">All Positions</option>
                                                <option value="GK">Goalkeepers (GK)</option>
                                                <option value="DEF">Defenders (DEF)</option>
                                                <option value="MID">Midfielders (MID)</option>
                                                <option value="FWD">Forwards (FWD)</option>
                                                {ALL_RECRUIT_POSITIONS.map((pos) => (
                                                    <option key={pos} value={pos}>
                                                        {pos}
                                                    </option>
                                                ))}
                                            </select>
                                        </div>

                                        <div className="space-y-1">
                                            <label className="text-[10px] font-bold uppercase text-muted-foreground">Status</label>
                                            <select
                                                value={statusFilter}
                                                onChange={(e) => setStatusFilter(e.target.value)}
                                                className="w-full h-8 rounded-lg border border-border bg-surface-2 px-2 text-xs font-semibold text-foreground"
                                            >
                                                <option value="ALL">All</option>
                                                <option value="Unattached">Free Agents</option>
                                                <option value="Attached">Attached</option>
                                            </select>
                                        </div>

                                        <div className="space-y-1">
                                            <label className="text-[10px] font-bold uppercase text-muted-foreground">Foot</label>
                                            <select
                                                value={footFilter}
                                                onChange={(e) => setFootFilter(e.target.value)}
                                                className="w-full h-8 rounded-lg border border-border bg-surface-2 px-2 text-xs font-semibold text-foreground"
                                            >
                                                <option value="ALL">Any Foot</option>
                                                <option value="Right">Right</option>
                                                <option value="Left">Left</option>
                                                <option value="Both">Both</option>
                                            </select>
                                        </div>

                                        <div className="space-y-1">
                                            <label className="text-[10px] font-bold uppercase text-muted-foreground">Min Rating</label>
                                            <select
                                                value={minRatingFilter}
                                                onChange={(e) => setMinRatingFilter(Number(e.target.value))}
                                                className="w-full h-8 rounded-lg border border-border bg-surface-2 px-2 text-xs font-semibold text-foreground"
                                            >
                                                <option value={0}>Any ★</option>
                                                <option value={5}>5★ Only</option>
                                                <option value={4}>4★ &amp; Up</option>
                                                <option value={3}>3★ &amp; Up</option>
                                            </select>
                                        </div>

                                        <div className="space-y-1">
                                            <label className="text-[10px] font-bold uppercase text-muted-foreground">Commute</label>
                                            <select
                                                value={commuteFilter}
                                                onChange={(e) => setCommuteFilter(e.target.value)}
                                                className="w-full h-8 rounded-lg border border-border bg-surface-2 px-2 text-xs font-semibold text-foreground"
                                            >
                                                <option value="ALL">Any</option>
                                                {COMMUTE_OPTIONS.map((c) => (
                                                    <option key={c} value={c}>
                                                        {c}
                                                    </option>
                                                ))}
                                            </select>
                                        </div>
                                    </div>

                                    <div className="pt-2 border-t border-border space-y-2">
                                        <div className="flex items-center gap-1.5">
                                            <select
                                                value={sortBy}
                                                onChange={(e) => handleSortSelect(e.target.value as RecruitSortField)}
                                                className="flex-1 h-8 rounded-lg border border-border bg-surface-2 px-2 text-xs font-semibold text-foreground"
                                            >
                                                <option value="position">Sort: Position (GK → ST)</option>
                                                <option value="rating">Sort: Highest ★ Rating</option>
                                                <option value="name">Sort: Name (A–Z)</option>
                                                <option value="age">Sort: Age</option>
                                                <option value="stage">Sort: Pipeline Stage</option>
                                                <option value="club">Sort: Club / Status</option>
                                                <option value="commute">Sort: Commute</option>
                                                <option value="recent">Sort: Recently Updated</option>
                                            </select>
                                            <button
                                                type="button"
                                                onClick={() => setSortDirection((prev) => (prev === "asc" ? "desc" : "asc"))}
                                                className="h-8 px-2.5 rounded-lg border border-border bg-surface-2 text-xs font-bold text-foreground hover:bg-surface-1 flex items-center gap-1"
                                            >
                                                {sortDirection === "asc" ? (
                                                    <ArrowUp className="h-3.5 w-3.5 text-brand" />
                                                ) : (
                                                    <ArrowDown className="h-3.5 w-3.5 text-brand" />
                                                )}
                                                <span>{sortDirection === "asc" ? "Asc" : "Desc"}</span>
                                            </button>
                                        </div>

                                        <button
                                            type="button"
                                            onClick={() => setOnlyTrialists((v) => !v)}
                                            className={`w-full h-8 rounded-lg border text-xs font-bold transition-colors ${
                                                onlyTrialists
                                                    ? "bg-amber-500/20 text-amber-700 dark:text-amber-300 border-amber-500/40"
                                                    : "bg-surface-2 text-muted-foreground border-border hover:text-foreground"
                                            }`}
                                        >
                                            {onlyTrialists ? "✓ Showing Active Trialists Only" : "Filter: Active Trialists Only"}
                                        </button>
                                    </div>
                                </div>
                            )}
                        </div>

                        <div className="inline-flex rounded-xl border border-border bg-surface-1 p-1 shrink-0">
                            <button
                                type="button"
                                onClick={() => setViewMode("table")}
                                className={`px-2.5 py-1 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors ${
                                    viewMode === "table"
                                        ? "bg-brand text-white shadow-xs"
                                        : "text-muted-foreground hover:text-foreground"
                                }`}
                                title="Table view"
                            >
                                <TableIcon className="h-3.5 w-3.5" />
                                <span>Table</span>
                            </button>
                            <button
                                type="button"
                                onClick={() => setViewMode("cards")}
                                className={`px-2.5 py-1 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors ${
                                    viewMode === "cards"
                                        ? "bg-brand text-white shadow-xs"
                                        : "text-muted-foreground hover:text-foreground"
                                }`}
                                title="Cards view"
                            >
                                <LayoutGrid className="h-3.5 w-3.5" />
                                <span>Cards</span>
                            </button>
                        </div>
                    </div>
                </div>
            </div>

            {/* ================================================================= */}
            {/* #21 VIEW MODE A: COMPACT SPREADSHEET TABLE VIEW (Desktop Only)    */}
            {/* ================================================================= */}
            {viewMode === "table" ? (
                <Card className="hidden md:block bg-surface-1 border-border overflow-hidden">
                    <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse text-xs">
                            <thead>
                                <tr className="border-b border-border bg-surface-2/80 text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground select-none">
                                    {isCompareMode && <th className="p-3 w-8 text-center">Cmp</th>}
                                    <th className="p-3">
                                        <button
                                            type="button"
                                            onClick={() => handleSortSelect("name")}
                                            className={`inline-flex items-center gap-1 uppercase tracking-wider font-extrabold hover:text-foreground transition-colors ${
                                                sortBy === "name" ? "text-brand" : ""
                                            }`}
                                            title="Click to sort by Player Name"
                                        >
                                            <span>Player</span>
                                            {sortBy === "name" ? (
                                                sortDirection === "asc" ? (
                                                    <ArrowUp className="h-3 w-3" />
                                                ) : (
                                                    <ArrowDown className="h-3 w-3" />
                                                )
                                            ) : (
                                                <ArrowUpDown className="h-3 w-3 opacity-40" />
                                            )}
                                        </button>
                                    </th>
                                    <th className="p-3">
                                        <button
                                            type="button"
                                            onClick={() => handleSortSelect("position")}
                                            className={`inline-flex items-center gap-1 uppercase tracking-wider font-extrabold hover:text-foreground transition-colors ${
                                                sortBy === "position" ? "text-brand" : ""
                                            }`}
                                            title="Click to sort by Position Order (GK → DEF → MID → FWD)"
                                        >
                                            <span>Pos &amp; Foot</span>
                                            {sortBy === "position" ? (
                                                sortDirection === "asc" ? (
                                                    <ArrowUp className="h-3 w-3" />
                                                ) : (
                                                    <ArrowDown className="h-3 w-3" />
                                                )
                                            ) : (
                                                <ArrowUpDown className="h-3 w-3 opacity-40" />
                                            )}
                                        </button>
                                    </th>
                                    <th className="p-3">
                                        <button
                                            type="button"
                                            onClick={() => handleSortSelect("rating")}
                                            className={`inline-flex items-center gap-1 uppercase tracking-wider font-extrabold hover:text-foreground transition-colors ${
                                                sortBy === "rating" ? "text-brand" : ""
                                            }`}
                                            title="Click to sort by Scout Rating"
                                        >
                                            <span>Scout Rating</span>
                                            {sortBy === "rating" ? (
                                                sortDirection === "asc" ? (
                                                    <ArrowUp className="h-3 w-3" />
                                                ) : (
                                                    <ArrowDown className="h-3 w-3" />
                                                )
                                            ) : (
                                                <ArrowUpDown className="h-3 w-3 opacity-40" />
                                            )}
                                        </button>
                                    </th>
                                    <th className="p-3">
                                        <button
                                            type="button"
                                            onClick={() => handleSortSelect("stage")}
                                            className={`inline-flex items-center gap-1 uppercase tracking-wider font-extrabold hover:text-foreground transition-colors ${
                                                sortBy === "stage" ? "text-brand" : ""
                                            }`}
                                            title="Click to sort by Pipeline Stage"
                                        >
                                            <span>Pipeline Stage</span>
                                            {sortBy === "stage" ? (
                                                sortDirection === "asc" ? (
                                                    <ArrowUp className="h-3 w-3" />
                                                ) : (
                                                    <ArrowDown className="h-3 w-3" />
                                                )
                                            ) : (
                                                <ArrowUpDown className="h-3 w-3 opacity-40" />
                                            )}
                                        </button>
                                    </th>
                                    <th className="p-3">
                                        <button
                                            type="button"
                                            onClick={() => handleSortSelect("club")}
                                            className={`inline-flex items-center gap-1 uppercase tracking-wider font-extrabold hover:text-foreground transition-colors ${
                                                sortBy === "club" ? "text-brand" : ""
                                            }`}
                                            title="Click to sort by Club / Free Agent Status"
                                        >
                                            <span>Club &amp; Pedigree</span>
                                            {sortBy === "club" ? (
                                                sortDirection === "asc" ? (
                                                    <ArrowUp className="h-3 w-3" />
                                                ) : (
                                                    <ArrowDown className="h-3 w-3" />
                                                )
                                            ) : (
                                                <ArrowUpDown className="h-3 w-3 opacity-40" />
                                            )}
                                        </button>
                                    </th>
                                    <th className="p-3">
                                        <button
                                            type="button"
                                            onClick={() => handleSortSelect("commute")}
                                            className={`inline-flex items-center gap-1 uppercase tracking-wider font-extrabold hover:text-foreground transition-colors ${
                                                sortBy === "commute" ? "text-brand" : ""
                                            }`}
                                            title="Click to sort by Location / Commute Practicality"
                                        >
                                            <span>Location / Commute</span>
                                            {sortBy === "commute" ? (
                                                sortDirection === "asc" ? (
                                                    <ArrowUp className="h-3 w-3" />
                                                ) : (
                                                    <ArrowDown className="h-3 w-3" />
                                                )
                                            ) : (
                                                <ArrowUpDown className="h-3 w-3 opacity-40" />
                                            )}
                                        </button>
                                    </th>
                                    <th className="p-3">Direct Contact</th>
                                    <th className="p-3 text-right">Actions</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-border">
                                {filteredRecruits.length === 0 ? (
                                    <tr>
                                        <td colSpan={isCompareMode ? 9 : 8} className="p-8 text-center text-muted-foreground">
                                            No recruitment targets match your current filters.
                                        </td>
                                    </tr>
                                ) : (
                                    filteredRecruits.map((recruit) => {
                                        const waUrl = formatWhatsAppUrl(recruit.phone || "", recruit.name, settings.name);
                                        const isCompared = compareIds.includes(recruit.id);
                                        const unitOrder = getPositionUnitOrder(recruit.primaryPosition);
                                        const posBadgeClass =
                                            unitOrder === 1
                                                ? "bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/30"
                                                : unitOrder === 2
                                                ? "bg-sky-500/15 text-sky-700 dark:text-sky-400 border-sky-500/30"
                                                : unitOrder === 3
                                                ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/30"
                                                : "bg-rose-500/15 text-rose-700 dark:text-rose-400 border-rose-500/30";
                                        return (
                                            <tr
                                                key={recruit.id}
                                                className="hover:bg-surface-2/40 transition-colors"
                                            >
                                                {isCompareMode && (
                                                    <td className="p-3 text-center">
                                                        <input
                                                            type="checkbox"
                                                            checked={isCompared}
                                                            onChange={() => toggleCompareRecruit(recruit.id)}
                                                            title="Select for side-by-side comparison"
                                                            className="h-3.5 w-3.5 rounded border-border accent-red-600 cursor-pointer"
                                                        />
                                                    </td>
                                                )}
                                                <td className="p-3">
                                                    <button
                                                        type="button"
                                                        onClick={() => setEnlargedRecruit(recruit)}
                                                        className="font-bold text-foreground hover:text-red-400 text-left block"
                                                    >
                                                        {recruit.name}
                                                    </button>
                                                    <div className="text-[10px] text-muted-foreground">
                                                        {recruit.age ? `${recruit.age} yo` : "Age —"} • {recruit.scoutedRole}
                                                    </div>
                                                    {recruit.clubConnection && (
                                                        <div className="text-[10px] text-red-400 italic truncate max-w-[190px]">
                                                            🔗 {recruit.clubConnection}
                                                        </div>
                                                    )}
                                                </td>
                                                <td className="p-3">
                                                    <div className="flex items-center gap-1 flex-wrap">
                                                        <button
                                                            type="button"
                                                            onClick={() =>
                                                                setPositionFilter(
                                                                    positionFilter === recruit.primaryPosition
                                                                        ? "ALL"
                                                                        : recruit.primaryPosition
                                                                )
                                                            }
                                                            title={`Click to filter by ${recruit.primaryPosition}`}
                                                            className={`font-extrabold text-[10px] px-2 py-0.5 rounded-md border transition-opacity hover:opacity-80 ${posBadgeClass}`}
                                                        >
                                                            {recruit.primaryPosition}
                                                        </button>
                                                        {recruit.secondaryPosition && (
                                                            <span className="text-[10px] text-muted-foreground">
                                                                ({recruit.secondaryPosition})
                                                            </span>
                                                        )}
                                                    </div>
                                                    <div className="text-[10px] text-muted-foreground mt-0.5">
                                                        🦶 {recruit.preferredFoot || "Right"}
                                                    </div>
                                                </td>
                                                <td className="p-3">
                                                    <div className="flex items-center gap-0.5">
                                                        {[1, 2, 3, 4, 5].map((star) => (
                                                            <button
                                                                key={star}
                                                                type="button"
                                                                onClick={() =>
                                                                    handleQuickUpdateRecruit(recruit, { starRating: star })
                                                                }
                                                                className="focus:outline-none"
                                                                title={`Set rating to ${star} stars`}
                                                            >
                                                                <Star
                                                                    className={`h-3.5 w-3.5 ${
                                                                        star <= (recruit.starRating || 3)
                                                                            ? "fill-amber-400 text-amber-400"
                                                                            : "text-slate-600"
                                                                    }`}
                                                                />
                                                            </button>
                                                        ))}
                                                    </div>
                                                </td>
                                                <td className="p-3">
                                                    <select
                                                        value={
                                                            recruit.pipelineStage ||
                                                            (recruit.onTrial ? "On Trial" : "Scouted")
                                                        }
                                                        onChange={(e) =>
                                                            handleQuickUpdateRecruit(recruit, {
                                                                pipelineStage: e.target.value as RecruitPipelineStage,
                                                            })
                                                        }
                                                        className={`rounded-lg border px-2 py-1 text-[11px] font-bold bg-surface-1 ${getPipelineBadgeStyle(
                                                            recruit.pipelineStage
                                                        )}`}
                                                    >
                                                        {PIPELINE_STAGES.map((st) => (
                                                            <option key={st} value={st} className="bg-surface-1 text-foreground">
                                                                {st}
                                                            </option>
                                                        ))}
                                                    </select>
                                                </td>
                                                <td className="p-3">
                                                    <div className="font-semibold text-foreground">
                                                        {recruit.status === "Unattached" ? (
                                                            <span className="text-emerald-400">Free Agent</span>
                                                        ) : (
                                                            recruit.currentClub || "Attached"
                                                        )}
                                                    </div>
                                                    {recruit.highestLevel && (
                                                        <div className="text-[10px] text-amber-400 font-semibold">
                                                            🏆 {recruit.highestLevel}
                                                        </div>
                                                    )}
                                                    {recruit.previousClubs && (
                                                        <div className="text-[10px] text-muted-foreground truncate max-w-[180px]">
                                                            Prev: {recruit.previousClubs}
                                                        </div>
                                                    )}
                                                </td>
                                                <td className="p-3">
                                                    <div className="text-foreground">{recruit.location || "—"}</div>
                                                    <span
                                                        className={`inline-block mt-0.5 text-[9px] font-bold px-1.5 py-0.2 rounded border ${getCommuteBadgeStyle(
                                                            recruit.commutePracticality
                                                        )}`}
                                                    >
                                                        {recruit.commutePracticality || "Easy / Local"}
                                                    </span>
                                                </td>
                                                <td className="p-3">
                                                    <div className="flex items-center gap-1.5">
                                                        {waUrl && (
                                                            <a
                                                                href={waUrl}
                                                                target="_blank"
                                                                rel="noreferrer"
                                                                className="p-1.5 rounded-lg bg-emerald-500/15 text-emerald-400 hover:bg-emerald-500/25 border border-emerald-500/30"
                                                                title={`WhatsApp ${recruit.name} (${recruit.phone})`}
                                                            >
                                                                <MessageCircle className="h-3.5 w-3.5" />
                                                            </a>
                                                        )}
                                                        {recruit.phone && (
                                                            <a
                                                                href={`tel:${recruit.phone}`}
                                                                className="p-1.5 rounded-lg bg-sky-500/15 text-sky-400 hover:bg-sky-500/25 border border-sky-500/30"
                                                                title={`Call ${recruit.phone}`}
                                                            >
                                                                <Phone className="h-3.5 w-3.5" />
                                                            </a>
                                                        )}
                                                        {recruit.instagram && (
                                                            <a
                                                                href={`https://instagram.com/${recruit.instagram.replace(/^@/, "")}`}
                                                                target="_blank"
                                                                rel="noreferrer"
                                                                className="p-1.5 rounded-lg bg-pink-500/15 text-pink-400 hover:bg-pink-500/25 border border-pink-500/30"
                                                                title={`Instagram: ${recruit.instagram}`}
                                                            >
                                                                <Instagram className="h-3.5 w-3.5" />
                                                            </a>
                                                        )}
                                                        {!recruit.phone && !recruit.instagram && !recruit.email && (
                                                            <span className="text-[10px] text-muted-foreground">—</span>
                                                        )}
                                                    </div>
                                                </td>
                                                <td className="p-3 text-right">
                                                    <div className="flex items-center justify-end gap-1">
                                                        <Button
                                                            size="sm"
                                                            variant="ghost"
                                                            onClick={() => handleEdit(recruit)}
                                                            className="h-7 w-7 p-0"
                                                            title="Edit Recruit"
                                                        >
                                                            <Edit2 className="h-3.5 w-3.5" />
                                                        </Button>
                                                        <Button
                                                            size="sm"
                                                            onClick={() => handleSignPlayer(recruit)}
                                                            className="h-7 px-2 text-[10px] font-bold bg-red-600 hover:bg-red-700 text-white"
                                                        >
                                                            Sign
                                                        </Button>
                                                        <Button
                                                            size="sm"
                                                            variant="ghost"
                                                            onClick={() => handleDelete(recruit.id)}
                                                            className="h-7 w-7 p-0 text-rose-500 hover:text-rose-400"
                                                            title="Delete"
                                                        >
                                                            <Trash2 className="h-3.5 w-3.5" />
                                                        </Button>
                                                    </div>
                                                </td>
                                            </tr>
                                        );
                                    })
                                )}
                            </tbody>
                        </table>
                    </div>
                </Card>
            ) : (
                /* ================================================================= */
                /* #21 VIEW MODE B: POSITION GROUP CARDS VIEW                        */
                /* ================================================================= */
                <Card className={`${mobileViewMode === "cards" ? "block" : "hidden md:block"} bg-surface-1 border-border`}>
                    <CardContent className="p-0">
                        <div className="divide-y divide-border">
                            {sections.map((section) => {
                                const sectionRecruits = getRecruitsForSection(section.positions);
                                const isExpanded = expandedPositions.includes(section.id);

                                return (
                                    <div key={section.id} className="w-full">
                                        <button
                                            type="button"
                                            onClick={() => togglePosition(section.id)}
                                            className="w-full flex items-center justify-between p-4 hover:bg-surface-2/50 transition-colors"
                                        >
                                            <div className="flex items-center gap-3">
                                                {isExpanded ? (
                                                    <ChevronDown className="h-5 w-5 text-muted-foreground" />
                                                ) : (
                                                    <ChevronRight className="h-5 w-5 text-muted-foreground" />
                                                )}
                                                <h3 className="font-bold text-foreground">{section.title}</h3>
                                                <Badge variant="outline" className="ml-1">
                                                    {sectionRecruits.length}
                                                </Badge>
                                            </div>
                                        </button>

                                        {isExpanded && (
                                            <div className="p-4 bg-surface-2/20">
                                                {sectionRecruits.length === 0 ? (
                                                    <div className="py-6 text-center text-muted-foreground text-xs">
                                                        No {section.title.toLowerCase()} matching current filters.
                                                    </div>
                                                ) : (
                                                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
                                                        {sectionRecruits.map((recruit) => {
                                                            const waUrl = formatWhatsAppUrl(
                                                                recruit.phone || "",
                                                                recruit.name,
                                                                settings.name
                                                            );
                                                            const isCompared = compareIds.includes(recruit.id);

                                                            return (
                                                                <Card
                                                                    key={recruit.id}
                                                                    className="overflow-hidden hover:border-brand/40 hover:shadow-md transition-all duration-200 group border border-border bg-surface-1 rounded-2xl flex flex-col h-full"
                                                                >
                                                                    {/* Clean Structured Header — Full Player Name, Position Badge, Rating & Actions */}
                                                                    <CardHeader className="p-4 pb-3 border-b border-border bg-surface-2/40 space-y-2.5">
                                                                        <div className="flex items-center justify-between gap-2">
                                                                            <div className="flex items-center gap-1.5 flex-wrap">
                                                                                <span className="px-2 py-0.5 rounded-lg bg-brand/15 text-brand border border-brand/30 text-xs font-black">
                                                                                    {recruit.primaryPosition}
                                                                                </span>
                                                                                {recruit.secondaryPosition && (
                                                                                    <span className="px-1.5 py-0.5 rounded-md bg-surface-2 text-muted-foreground border border-border text-[10px] font-bold">
                                                                                        {recruit.secondaryPosition}
                                                                                    </span>
                                                                                )}
                                                                                <Badge
                                                                                    className={`text-[9px] px-1.5 py-0.5 border ${
                                                                                        recruit.status === "Unattached"
                                                                                            ? "bg-emerald-500/15 text-emerald-400 border-emerald-500/30"
                                                                                            : "bg-sky-500/15 text-sky-400 border-sky-500/30"
                                                                                    }`}
                                                                                >
                                                                                    {recruit.status === "Unattached"
                                                                                        ? "Free Agent"
                                                                                        : "Attached"}
                                                                                </Badge>
                                                                            </div>

                                                                            <div className="flex items-center gap-1 shrink-0">
                                                                                {isCompareMode && (
                                                                                    <button
                                                                                        type="button"
                                                                                        onClick={(e) => {
                                                                                            e.stopPropagation();
                                                                                            toggleCompareRecruit(recruit.id);
                                                                                        }}
                                                                                        className={`px-2 py-1 rounded-lg text-[10px] font-bold border transition-colors flex items-center gap-1 ${
                                                                                            isCompared
                                                                                                ? "bg-brand text-white border-brand"
                                                                                                : "bg-surface-2 text-muted-foreground border-border hover:text-foreground"
                                                                                        }`}
                                                                                        title="Compare player side-by-side"
                                                                                    >
                                                                                        <GitCompare className="h-3 w-3" />
                                                                                        {isCompared ? "Comparing" : "Compare"}
                                                                                    </button>
                                                                                )}
                                                                                <button
                                                                                    type="button"
                                                                                    onClick={(e) => {
                                                                                        e.stopPropagation();
                                                                                        handleEdit(recruit);
                                                                                    }}
                                                                                    className="p-1.5 bg-surface-2 hover:bg-surface-1 border border-border rounded-lg text-muted-foreground hover:text-foreground transition-colors"
                                                                                    title="Edit Recruit"
                                                                                >
                                                                                    <Edit2 className="h-3.5 w-3.5" />
                                                                                </button>
                                                                                <button
                                                                                    type="button"
                                                                                    onClick={(e) => {
                                                                                        e.stopPropagation();
                                                                                        handleDelete(recruit.id);
                                                                                    }}
                                                                                    className="p-1.5 bg-surface-2 hover:bg-rose-500/15 border border-border rounded-lg text-muted-foreground hover:text-rose-400 transition-colors"
                                                                                    title="Delete Recruit"
                                                                                >
                                                                                    <Trash2 className="h-3.5 w-3.5" />
                                                                                </button>
                                                                            </div>
                                                                        </div>

                                                                        <div className="flex items-start justify-between gap-2 pt-0.5">
                                                                            <div className="min-w-0 flex-1">
                                                                                <CardTitle
                                                                                    onClick={() => setEnlargedRecruit(recruit)}
                                                                                    className="text-foreground text-base font-black truncate hover:text-brand cursor-pointer transition-colors"
                                                                                >
                                                                                    {recruit.name}
                                                                                </CardTitle>
                                                                                <p className="text-muted-foreground text-xs font-semibold mt-0.5">
                                                                                    {recruit.age ? `${recruit.age} yrs` : "Age TBC"} •{" "}
                                                                                    {recruit.preferredFoot || "Right"} Foot
                                                                                    {recruit.location ? ` • ${recruit.location}` : ""}
                                                                                </p>
                                                                            </div>

                                                                            {/* Interactive 5-Star Rating (#10) */}
                                                                            <div className="flex items-center gap-0.5 shrink-0 pt-0.5">
                                                                                {[1, 2, 3, 4, 5].map((star) => (
                                                                                    <button
                                                                                        key={star}
                                                                                        type="button"
                                                                                        onClick={() =>
                                                                                            handleQuickUpdateRecruit(recruit, {
                                                                                                starRating: star,
                                                                                            })
                                                                                        }
                                                                                        title={`Rate ${star} stars`}
                                                                                    >
                                                                                        <Star
                                                                                            className={`h-3.5 w-3.5 ${
                                                                                                star <= (recruit.starRating || 3)
                                                                                                    ? "fill-amber-400 text-amber-400"
                                                                                                    : "text-muted-foreground/30"
                                                                                            }`}
                                                                                        />
                                                                                    </button>
                                                                                ))}
                                                                            </div>
                                                                        </div>
                                                                    </CardHeader>

                                                                    <CardContent className="p-4 space-y-2.5 text-xs flex-1">
                                                                        {/* Inline Pipeline Stage + Commute Row */}
                                                                        <div className="flex items-center justify-between gap-2 bg-surface-2/70 px-3 py-2 rounded-xl border border-border">
                                                                            <div className="flex items-center gap-1.5">
                                                                                <span className="text-[10px] uppercase font-bold text-muted-foreground">
                                                                                    Stage:
                                                                                </span>
                                                                                <select
                                                                                    value={
                                                                                        recruit.pipelineStage ||
                                                                                        (recruit.onTrial ? "On Trial" : "Scouted")
                                                                                    }
                                                                                    onChange={(e) =>
                                                                                        handleQuickUpdateRecruit(recruit, {
                                                                                            pipelineStage: e.target
                                                                                                .value as RecruitPipelineStage,
                                                                                        })
                                                                                    }
                                                                                    className={`rounded-lg px-2 py-0.5 text-[10px] font-extrabold border bg-surface-1 ${getPipelineBadgeStyle(
                                                                                        recruit.pipelineStage
                                                                                    )}`}
                                                                                >
                                                                                    {PIPELINE_STAGES.map((st) => (
                                                                                        <option
                                                                                            key={st}
                                                                                            value={st}
                                                                                            className="bg-surface-1 text-foreground"
                                                                                        >
                                                                                            {st}
                                                                                        </option>
                                                                                    ))}
                                                                                </select>
                                                                            </div>

                                                                            <span
                                                                                className={`text-[9px] font-bold px-2 py-0.5 rounded-md border ${getCommuteBadgeStyle(
                                                                                    recruit.commutePracticality
                                                                                )}`}
                                                                            >
                                                                                {recruit.commutePracticality || "Easy / Local"}
                                                                            </span>
                                                                        </div>

                                                                        <div className="grid grid-cols-2 gap-2 text-[11px]">
                                                                            <div className="bg-surface-2/50 p-2 rounded-xl border border-border">
                                                                                <div className="text-muted-foreground text-[9px] font-bold uppercase tracking-wider">
                                                                                    Current Club
                                                                                </div>
                                                                                <div className="font-bold text-foreground truncate mt-0.5">
                                                                                    {recruit.status === "Unattached"
                                                                                        ? "Free Agent"
                                                                                        : recruit.currentClub || "Unknown"}
                                                                                </div>
                                                                            </div>
                                                                            <div className="bg-surface-2/50 p-2 rounded-xl border border-border">
                                                                                <div className="text-muted-foreground text-[9px] font-bold uppercase tracking-wider">
                                                                                    Level / Role
                                                                                </div>
                                                                                <div className="font-bold text-brand truncate mt-0.5">
                                                                                    {recruit.highestLevel || recruit.scoutedRole || "First Team"}
                                                                                </div>
                                                                            </div>
                                                                        </div>

                                                                        {recruit.previousClubs && (
                                                                            <div className="text-[11px] text-muted-foreground bg-surface-2/40 px-2.5 py-1.5 rounded-xl border border-border truncate">
                                                                                <span className="font-bold text-foreground">
                                                                                    Prev:{" "}
                                                                                </span>
                                                                                {recruit.previousClubs}
                                                                            </div>
                                                                        )}

                                                                        {(recruit.clubConnection || recruit.notes) && (
                                                                            <div
                                                                                onClick={() => setEnlargedRecruit(recruit)}
                                                                                className="text-[11px] text-muted-foreground bg-surface-2/40 border border-border px-2.5 py-2 rounded-xl line-clamp-2 cursor-pointer"
                                                                            >
                                                                                {recruit.clubConnection && (
                                                                                    <span className="text-brand font-bold mr-1">
                                                                                        🔗 {recruit.clubConnection}:
                                                                                    </span>
                                                                                )}
                                                                                {recruit.notes}
                                                                            </div>
                                                                        )}

                                                                        {/* Direct Contact Bar (#6) */}
                                                                        {(recruit.phone || recruit.instagram || recruit.email) && (
                                                                            <div className="flex items-center justify-center gap-2 pt-0.5">
                                                                                {waUrl && (
                                                                                    <a
                                                                                        href={waUrl}
                                                                                        target="_blank"
                                                                                        rel="noreferrer"
                                                                                        className="flex-1 py-1.5 px-2.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-400 border border-emerald-500/30 text-[10px] font-bold flex items-center justify-center gap-1"
                                                                                    >
                                                                                        <MessageCircle className="h-3 w-3" />
                                                                                        WhatsApp
                                                                                    </a>
                                                                                )}
                                                                                {recruit.phone && (
                                                                                    <a
                                                                                        href={`tel:${recruit.phone}`}
                                                                                        className="py-1.5 px-2.5 rounded-xl bg-surface-2 hover:bg-surface-2/80 text-foreground border border-border text-[10px] font-bold flex items-center gap-1"
                                                                                        title={recruit.phone}
                                                                                    >
                                                                                        <Phone className="h-3 w-3" />
                                                                                    </a>
                                                                                )}
                                                                                {recruit.instagram && (
                                                                                    <a
                                                                                        href={`https://instagram.com/${recruit.instagram.replace(
                                                                                            /^@/,
                                                                                            ""
                                                                                        )}`}
                                                                                        target="_blank"
                                                                                        rel="noreferrer"
                                                                                        className="py-1.5 px-2.5 rounded-xl bg-pink-500/15 hover:bg-pink-500/25 text-pink-400 border border-pink-500/30 text-[10px] font-bold flex items-center gap-1"
                                                                                        title={recruit.instagram}
                                                                                    >
                                                                                        <Instagram className="h-3 w-3" />
                                                                                    </a>
                                                                                )}
                                                                            </div>
                                                                        )}
                                                                    </CardContent>

                                                                    <CardFooter className="p-4 pt-0 mt-auto grid grid-cols-2 gap-2">
                                                                        <Button
                                                                            variant="outline"
                                                                            onClick={() => setEnlargedRecruit(recruit)}
                                                                            className="w-full h-8 text-xs font-bold bg-surface-2 hover:bg-surface-2/80 text-foreground border-border"
                                                                        >
                                                                            Full Dossier
                                                                        </Button>
                                                                        <Button
                                                                            onClick={() => handleSignPlayer(recruit)}
                                                                            className="w-full bg-brand hover:bg-brand/90 text-white text-xs h-8 font-extrabold"
                                                                        >
                                                                            Sign Player
                                                                        </Button>
                                                                    </CardFooter>
                                                                </Card>
                                                            );
                                                        })}
                                                    </div>
                                                )}
                                            </div>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    </CardContent>
                </Card>
            )}

            {/* ================================================================= */}
            {/* UNIFIED ADD / EDIT TARGET DIALOG (Core Fields + More Details)     */}
            {/* ================================================================= */}
            <Dialog open={isDialogOpen} onOpenChange={(open) => !open && handleCloseDialog()}>
                <DialogContent className="sm:max-w-[560px] max-h-[90vh] flex flex-col p-0 overflow-hidden bg-surface-1 border-border text-foreground">
                    <DialogHeader className="p-4 sm:p-5 pb-3 border-b border-border">
                        <DialogTitle className="text-base sm:text-lg font-black">
                            {editingRecruit ? `Edit Target: ${editingRecruit.name}` : "Add Recruitment Target"}
                        </DialogTitle>
                    </DialogHeader>

                    <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3.5 text-xs">
                        {/* Core Row 1: Full Name */}
                        <div className="space-y-1">
                            <Label className="text-xs font-bold">Player Full Name *</Label>
                            <Input
                                placeholder="e.g. Marcus Sterling"
                                value={formData.name}
                                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                                className="h-9 text-xs"
                            />
                        </div>

                        {/* Core Row 2: Position, Foot, Star Rating */}
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            <div className="space-y-1">
                                <Label className="text-xs font-bold">Position</Label>
                                <select
                                    className="w-full h-9 rounded-md border border-border bg-surface-2 px-2.5 text-xs font-semibold"
                                    value={formData.primaryPosition}
                                    onChange={(e) => setFormData({ ...formData, primaryPosition: e.target.value })}
                                >
                                    {ALL_RECRUIT_POSITIONS.map((pos) => (
                                        <option key={pos} value={pos}>
                                            {pos}
                                        </option>
                                    ))}
                                </select>
                            </div>
                            <div className="space-y-1">
                                <Label className="text-xs font-bold">Preferred Foot</Label>
                                <select
                                    className="w-full h-9 rounded-md border border-border bg-surface-2 px-2.5 text-xs font-semibold"
                                    value={formData.preferredFoot}
                                    onChange={(e) =>
                                        setFormData({
                                            ...formData,
                                            preferredFoot: e.target.value as "Right" | "Left" | "Both",
                                        })
                                    }
                                >
                                    <option value="Right">Right Foot</option>
                                    <option value="Left">Left Foot</option>
                                    <option value="Both">Both Feet</option>
                                </select>
                            </div>
                            <div className="space-y-1">
                                <Label className="text-xs font-bold">Scout Rating</Label>
                                <div className="h-9 px-2.5 rounded-md border border-border bg-surface-2 flex items-center gap-1">
                                    {[1, 2, 3, 4, 5].map((star) => (
                                        <button
                                            key={star}
                                            type="button"
                                            onClick={() => setFormData({ ...formData, starRating: star })}
                                            className="p-0.5"
                                        >
                                            <Star
                                                className={`h-4 w-4 ${
                                                    star <= formData.starRating
                                                        ? "fill-amber-400 text-amber-400"
                                                        : "text-muted-foreground"
                                                }`}
                                            />
                                        </button>
                                    ))}
                                    <span className="ml-auto text-[11px] font-bold text-amber-500">
                                        {formData.starRating}/5
                                    </span>
                                </div>
                            </div>
                        </div>

                        {/* Core Row 3: Status, Current Club, Phone / WhatsApp */}
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            <div className="space-y-1">
                                <Label className="text-xs font-bold">Status</Label>
                                <select
                                    className="w-full h-9 rounded-md border border-border bg-surface-2 px-2.5 text-xs font-semibold"
                                    value={formData.status}
                                    onChange={(e) =>
                                        setFormData({
                                            ...formData,
                                            status: e.target.value as "Attached" | "Unattached",
                                        })
                                    }
                                >
                                    <option value="Attached">Attached</option>
                                    <option value="Unattached">Free Agent</option>
                                </select>
                            </div>
                            <div className="space-y-1">
                                <Label className="text-xs font-bold">Current Club</Label>
                                <Input
                                    placeholder={formData.status === "Unattached" ? "Free Agent" : "e.g. Stonewall FC"}
                                    disabled={formData.status === "Unattached"}
                                    value={formData.currentClub}
                                    onChange={(e) => setFormData({ ...formData, currentClub: e.target.value })}
                                    className="h-9 text-xs"
                                />
                            </div>
                            <div className="space-y-1">
                                <Label className="text-xs font-bold flex items-center gap-1">
                                    <Phone className="h-3 w-3 text-emerald-500" /> Phone / WhatsApp
                                </Label>
                                <Input
                                    placeholder="07700 900123"
                                    value={formData.phone}
                                    onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                                    className="h-9 text-xs"
                                />
                            </div>
                        </div>

                        {/* Core Row 4: Scouting Notes */}
                        <div className="space-y-1">
                            <Label className="text-xs font-bold">Scouting Notes</Label>
                            <Textarea
                                value={formData.notes}
                                onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                                className="h-20 text-xs"
                                placeholder="Strengths, weaknesses, availability, or referral..."
                            />
                        </div>

                        {/* Progressive Disclosure Toggle */}
                        <div className="pt-1">
                            <button
                                type="button"
                                onClick={() => setShowMoreFormDetails((v) => !v)}
                                className="inline-flex items-center gap-1.5 text-xs font-bold text-brand hover:underline"
                            >
                                <ChevronDown
                                    className={`h-3.5 w-3.5 transition-transform ${showMoreFormDetails ? "rotate-180" : ""}`}
                                />
                                {showMoreFormDetails
                                    ? "Hide extra details"
                                    : "More details (age, secondary pos, step/level, previous clubs, location, socials)"}
                            </button>
                        </div>

                        {showMoreFormDetails && (
                            <div className="space-y-3.5 pt-2 border-t border-border">
                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                    <div className="space-y-1">
                                        <Label className="text-xs font-bold">Age</Label>
                                        <Input
                                            type="number"
                                            placeholder="22"
                                            value={formData.age}
                                            onChange={(e) => setFormData({ ...formData, age: e.target.value })}
                                            className="h-9 text-xs"
                                        />
                                    </div>
                                    <div className="space-y-1">
                                        <Label className="text-xs font-bold">Secondary Pos</Label>
                                        <Input
                                            placeholder="e.g. LW, CAM"
                                            value={formData.secondaryPosition}
                                            onChange={(e) =>
                                                setFormData({ ...formData, secondaryPosition: e.target.value })
                                            }
                                            className="h-9 text-xs"
                                        />
                                    </div>
                                    <div className="space-y-1">
                                        <Label className="text-xs font-bold">Pipeline Stage</Label>
                                        <select
                                            className="w-full h-9 rounded-md border border-border bg-surface-2 px-2.5 text-xs font-semibold"
                                            value={formData.pipelineStage}
                                            onChange={(e) => {
                                                const nextStage = e.target.value as RecruitPipelineStage;
                                                setFormData({
                                                    ...formData,
                                                    pipelineStage: nextStage,
                                                    onTrial: nextStage === "On Trial" ? true : formData.onTrial,
                                                });
                                            }}
                                        >
                                            {PIPELINE_STAGES.map((st) => (
                                                <option key={st} value={st}>
                                                    {st}
                                                </option>
                                            ))}
                                        </select>
                                    </div>
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                    <div className="space-y-1">
                                        <Label className="text-xs font-bold">Projected Squad Role</Label>
                                        <select
                                            className="w-full h-9 rounded-md border border-border bg-surface-2 px-2.5 text-xs font-semibold"
                                            value={formData.scoutedRole}
                                            onChange={(e) =>
                                                setFormData({
                                                    ...formData,
                                                    scoutedRole: e.target.value as Recruit["scoutedRole"],
                                                })
                                            }
                                        >
                                            {RECRUIT_ROLES.map((role) => (
                                                <option key={role} value={role}>
                                                    {role === "Star Player" ? "⭐ " : ""}
                                                    {role}
                                                </option>
                                            ))}
                                        </select>
                                    </div>
                                    <div className="space-y-1">
                                        <Label className="text-xs font-bold">Highest Level / Step</Label>
                                        <Input
                                            list="step-level-options"
                                            placeholder="e.g. Step 5 / County Prem"
                                            value={formData.highestLevel}
                                            onChange={(e) =>
                                                setFormData({ ...formData, highestLevel: e.target.value })
                                            }
                                            className="h-9 text-xs"
                                        />
                                        <datalist id="step-level-options">
                                            {STEP_LEVEL_OPTIONS.map((lvl) => (
                                                <option key={lvl} value={lvl} />
                                            ))}
                                        </datalist>
                                    </div>
                                </div>

                                <div className="space-y-1">
                                    <Label className="text-xs font-bold">Previous Clubs</Label>
                                    <Input
                                        placeholder="e.g. Hendon U23, Wingate & Finchley"
                                        value={formData.previousClubs}
                                        onChange={(e) =>
                                            setFormData({ ...formData, previousClubs: e.target.value })
                                        }
                                        className="h-9 text-xs"
                                    />
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                    <div className="space-y-1">
                                        <Label className="text-xs font-bold">Location / Area</Label>
                                        <Input
                                            placeholder="e.g. Camden, NW London"
                                            value={formData.location}
                                            onChange={(e) =>
                                                setFormData({ ...formData, location: e.target.value })
                                            }
                                            className="h-9 text-xs"
                                        />
                                    </div>
                                    <div className="space-y-1">
                                        <Label className="text-xs font-bold">Commute</Label>
                                        <select
                                            className="w-full h-9 rounded-md border border-border bg-surface-2 px-2.5 text-xs font-semibold"
                                            value={formData.commutePracticality}
                                            onChange={(e) =>
                                                setFormData({
                                                    ...formData,
                                                    commutePracticality: e.target.value as CommutePracticality,
                                                })
                                            }
                                        >
                                            {COMMUTE_OPTIONS.map((c) => (
                                                <option key={c} value={c}>
                                                    {c}
                                                </option>
                                            ))}
                                        </select>
                                    </div>
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                    <div className="space-y-1">
                                        <Label className="text-xs font-bold flex items-center gap-1">
                                            <Instagram className="h-3 w-3 text-pink-500" /> Instagram
                                        </Label>
                                        <Input
                                            placeholder="@playerhandle"
                                            value={formData.instagram}
                                            onChange={(e) =>
                                                setFormData({ ...formData, instagram: e.target.value })
                                            }
                                            className="h-9 text-xs"
                                        />
                                    </div>
                                    <div className="space-y-1">
                                        <Label className="text-xs font-bold flex items-center gap-1">
                                            <Mail className="h-3 w-3 text-sky-500" /> Email
                                        </Label>
                                        <Input
                                            placeholder="player@email.com"
                                            value={formData.email}
                                            onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                                            className="h-9 text-xs"
                                        />
                                    </div>
                                </div>

                                <div className="space-y-1">
                                    <Label className="text-xs font-bold">Club Connection / Referral</Label>
                                    <Input
                                        placeholder="e.g. Recommended by current player, scouted in league game..."
                                        value={formData.clubConnection}
                                        onChange={(e) =>
                                            setFormData({ ...formData, clubConnection: e.target.value })
                                        }
                                        className="h-9 text-xs"
                                    />
                                </div>
                            </div>
                        )}
                    </div>

                    <DialogFooter className="p-4 border-t border-border bg-surface-2/40 flex justify-end gap-2">
                        <Button type="button" variant="outline" size="sm" onClick={handleCloseDialog}>
                            Cancel
                        </Button>
                        <Button
                            type="button"
                            size="sm"
                            onClick={handleAddOrEdit}
                            className="bg-brand hover:bg-brand/90 text-white font-bold"
                        >
                            {editingRecruit ? "Save Changes" : "Save Target"}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* ================================================================= */}
            {/* #2: BULK EXCEL / CSV IMPORT MODAL                                 */}
            {/* ================================================================= */}
            <Dialog open={isImportModalOpen} onOpenChange={setIsImportModalOpen}>
                <DialogContent className="sm:max-w-[650px] max-h-[90vh] flex flex-col p-0 overflow-hidden bg-surface-1 border-border text-foreground">
                    <DialogHeader className="p-5 pb-3 border-b border-border">
                        <DialogTitle className="text-lg font-black flex items-center gap-2">
                            <Upload className="h-5 w-5 text-indigo-500" />
                            Bulk Import Players from Excel / CSV
                        </DialogTitle>
                    </DialogHeader>

                    <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-surface-2 border border-border">
                            <div>
                                <div className="font-bold text-foreground">
                                    Upload a `.csv` file or paste directly from Excel
                                </div>
                                <div className="text-[11px] text-muted-foreground">
                                    Supports columns: Name, Primary Position, Secondary Position, Age, Preferred Foot, Star Rating, Pipeline Stage, Status, Current Club, Highest Level, Previous Clubs, Location, Commute, Phone, Instagram, Connection, Notes
                                </div>
                            </div>
                            <div className="flex items-center gap-2">
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={downloadBlankRecruitTemplateCSV}
                                    className="h-8 text-xs font-bold"
                                >
                                    <Download className="h-3.5 w-3.5 mr-1.5 text-emerald-500" />
                                    Template CSV
                                </Button>
                                <input
                                    ref={fileInputRef}
                                    type="file"
                                    accept=".csv,.tsv,.txt"
                                    className="hidden"
                                    onChange={handleFileUpload}
                                />
                                <Button
                                    type="button"
                                    size="sm"
                                    onClick={() => fileInputRef.current?.click()}
                                    className="h-8 text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white"
                                >
                                    Choose CSV File
                                </Button>
                            </div>
                        </div>

                        <div className="space-y-1.5">
                            <Label className="text-xs font-bold">
                                Or Paste CSV / Excel Rows (including header row):
                            </Label>
                            <Textarea
                                value={importRawText}
                                onChange={(e) => setImportRawText(e.target.value)}
                                placeholder={`Name,Primary Position,Age,Preferred Foot,Star Rating,Current Club,Highest Level,Phone,Scouting Notes\nMarcus Sterling,ST,23,Right,5,Hendon Reserves,Step 5,07700900123,Rapid in behind`}
                                className="h-32 font-mono text-[11px]"
                            />
                        </div>

                        {previewImportedRecruits.length > 0 && (
                            <div className="space-y-2">
                                <div className="font-bold text-emerald-500">
                                    ✓ Ready to import {previewImportedRecruits.length} players:
                                </div>
                                <div className="max-h-48 overflow-y-auto border border-border rounded-lg">
                                    <table className="w-full text-left text-[11px]">
                                        <thead className="bg-surface-2 border-b border-border">
                                            <tr>
                                                <th className="p-2">Name</th>
                                                <th className="p-2">Pos</th>
                                                <th className="p-2">Foot</th>
                                                <th className="p-2">Rating</th>
                                                <th className="p-2">Stage</th>
                                                <th className="p-2">Club / Level</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-border">
                                            {previewImportedRecruits.map((p, idx) => (
                                                <tr key={idx}>
                                                    <td className="p-2 font-bold">{p.name}</td>
                                                    <td className="p-2">
                                                        {p.primaryPosition}
                                                        {p.secondaryPosition ? ` (${p.secondaryPosition})` : ""}
                                                    </td>
                                                    <td className="p-2">{p.preferredFoot}</td>
                                                    <td className="p-2 text-amber-400">{"★".repeat(p.starRating || 3)}</td>
                                                    <td className="p-2">{p.pipelineStage}</td>
                                                    <td className="p-2">
                                                        {p.currentClub || "Free Agent"}
                                                        {p.highestLevel ? ` • ${p.highestLevel}` : ""}
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            </div>
                        )}
                    </div>

                    <DialogFooter className="p-4 border-t border-border bg-surface-2/40 flex justify-end gap-2">
                        <Button variant="outline" size="sm" onClick={() => setIsImportModalOpen(false)}>
                            Cancel
                        </Button>
                        <Button
                            size="sm"
                            disabled={previewImportedRecruits.length === 0 || isImporting}
                            onClick={handleConfirmBulkImport}
                            className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
                        >
                            {isImporting
                                ? "Importing..."
                                : `Import ${previewImportedRecruits.length} Players to Black Book`}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* ================================================================= */}
            {/* #24: SIDE-BY-SIDE TARGET COMPARISON MODAL                         */}
            {/* ================================================================= */}
            <Dialog open={isCompareModalOpen} onOpenChange={setIsCompareModalOpen}>
                <DialogContent className="sm:max-w-[740px] max-h-[90vh] flex flex-col p-0 overflow-hidden bg-surface-1 border-border text-foreground">
                    <DialogHeader className="p-5 pb-3 border-b border-border">
                        <DialogTitle className="text-lg font-black flex items-center gap-2">
                            <GitCompare className="h-5 w-5 text-amber-500" />
                            Side-by-Side Recruitment Comparison
                        </DialogTitle>
                    </DialogHeader>

                    <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
                        {/* Player Selectors */}
                        <div className="grid grid-cols-2 gap-4">
                            <div className="space-y-1">
                                <Label className="text-[11px] font-bold uppercase text-muted-foreground">
                                    Target A (Recruitment Black Book)
                                </Label>
                                <select
                                    value={compareSlotA}
                                    onChange={(e) => setCompareSlotA(e.target.value)}
                                    className="w-full h-9 rounded-lg border border-border bg-surface-2 px-2.5 text-xs font-bold"
                                >
                                    <option value="">Select Target A...</option>
                                    {recruits.map((r) => (
                                        <option key={r.id} value={r.id}>
                                            🎯 {r.name} ({r.primaryPosition} • {r.starRating || 3}★)
                                        </option>
                                    ))}
                                </select>
                            </div>

                            <div className="space-y-1">
                                <Label className="text-[11px] font-bold uppercase text-muted-foreground">
                                    Target B (Black Book or Current Squad Player)
                                </Label>
                                <select
                                    value={compareSlotB}
                                    onChange={(e) => setCompareSlotB(e.target.value)}
                                    className="w-full h-9 rounded-lg border border-border bg-surface-2 px-2.5 text-xs font-bold"
                                >
                                    <option value="">Select Target B or Squad Player...</option>
                                    <optgroup label="Recruitment Black Book">
                                        {recruits.map((r) => (
                                            <option key={r.id} value={r.id}>
                                                🎯 {r.name} ({r.primaryPosition} • {r.starRating || 3}★)
                                            </option>
                                        ))}
                                    </optgroup>
                                    <optgroup label="Current First Team Squad">
                                        {squadPlayers.map((sp) => (
                                            <option key={`squad:${sp.id}`} value={`squad:${sp.id}`}>
                                                🛡️ {sp.name} ({sp.primaryPosition} • In Squad)
                                            </option>
                                        ))}
                                    </optgroup>
                                </select>
                            </div>
                        </div>

                        {entityA && entityB ? (
                            <div className="border border-border rounded-xl overflow-hidden">
                                <table className="w-full text-xs border-collapse">
                                    <thead>
                                        <tr className="bg-surface-2 border-b border-border">
                                            <th className="p-3 w-[24%] text-muted-foreground uppercase text-[10px]">
                                                Attribute
                                            </th>
                                            <th className="p-3 w-[38%] font-black text-sm text-red-400 border-l border-border">
                                                {entityA.name}
                                            </th>
                                            <th className="p-3 w-[38%] font-black text-sm text-sky-400 border-l border-border">
                                                {entityB.name}
                                            </th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-border">
                                        <tr>
                                            <td className="p-2.5 font-bold text-muted-foreground">Primary / Sec Pos</td>
                                            <td className="p-2.5 font-bold border-l border-border">
                                                {entityA.primaryPosition} ({entityA.secondaryPosition})
                                            </td>
                                            <td className="p-2.5 font-bold border-l border-border">
                                                {entityB.primaryPosition} ({entityB.secondaryPosition})
                                            </td>
                                        </tr>
                                        <tr>
                                            <td className="p-2.5 font-bold text-muted-foreground">Age &amp; Foot</td>
                                            <td className="p-2.5 border-l border-border">
                                                {entityA.age} yo • <strong>{entityA.preferredFoot} Foot</strong>
                                            </td>
                                            <td className="p-2.5 border-l border-border">
                                                {entityB.age} yo • <strong>{entityB.preferredFoot} Foot</strong>
                                            </td>
                                        </tr>
                                        <tr>
                                            <td className="p-2.5 font-bold text-muted-foreground">Scout Rating &amp; Role</td>
                                            <td className="p-2.5 border-l border-border">
                                                {entityA.starRating ? (
                                                    <span className="text-amber-400 font-bold">
                                                        {"★".repeat(entityA.starRating)} ({entityA.starRating}/5)
                                                    </span>
                                                ) : (
                                                    "In Squad"
                                                )}{" "}
                                                • {entityA.scoutedRole}
                                            </td>
                                            <td className="p-2.5 border-l border-border">
                                                {entityB.starRating ? (
                                                    <span className="text-amber-400 font-bold">
                                                        {"★".repeat(entityB.starRating)} ({entityB.starRating}/5)
                                                    </span>
                                                ) : (
                                                    "In Squad"
                                                )}{" "}
                                                • {entityB.scoutedRole}
                                            </td>
                                        </tr>
                                        <tr>
                                            <td className="p-2.5 font-bold text-muted-foreground">Pipeline Stage</td>
                                            <td className="p-2.5 border-l border-border font-semibold">
                                                {entityA.pipelineStage}
                                            </td>
                                            <td className="p-2.5 border-l border-border font-semibold">
                                                {entityB.pipelineStage}
                                            </td>
                                        </tr>
                                        <tr>
                                            <td className="p-2.5 font-bold text-muted-foreground">Current Club / Status</td>
                                            <td className="p-2.5 border-l border-border">{entityA.clubOrStatus}</td>
                                            <td className="p-2.5 border-l border-border">{entityB.clubOrStatus}</td>
                                        </tr>
                                        <tr>
                                            <td className="p-2.5 font-bold text-muted-foreground">Highest Level / Step</td>
                                            <td className="p-2.5 border-l border-border text-amber-400 font-semibold">
                                                {entityA.highestLevel}
                                            </td>
                                            <td className="p-2.5 border-l border-border text-amber-400 font-semibold">
                                                {entityB.highestLevel}
                                            </td>
                                        </tr>
                                        <tr>
                                            <td className="p-2.5 font-bold text-muted-foreground">Previous Clubs</td>
                                            <td className="p-2.5 border-l border-border">{entityA.previousClubs}</td>
                                            <td className="p-2.5 border-l border-border">{entityB.previousClubs}</td>
                                        </tr>
                                        <tr>
                                            <td className="p-2.5 font-bold text-muted-foreground">Location &amp; Commute</td>
                                            <td className="p-2.5 border-l border-border">
                                                {entityA.location} ({entityA.commute})
                                            </td>
                                            <td className="p-2.5 border-l border-border">
                                                {entityB.location} ({entityB.commute})
                                            </td>
                                        </tr>
                                        <tr>
                                            <td className="p-2.5 font-bold text-muted-foreground">Club Connection</td>
                                            <td className="p-2.5 border-l border-border italic">{entityA.connection}</td>
                                            <td className="p-2.5 border-l border-border italic">{entityB.connection}</td>
                                        </tr>
                                        <tr>
                                            <td className="p-2.5 font-bold text-muted-foreground">Scouting Notes</td>
                                            <td className="p-2.5 border-l border-border whitespace-pre-wrap leading-relaxed">
                                                {entityA.notes}
                                            </td>
                                            <td className="p-2.5 border-l border-border whitespace-pre-wrap leading-relaxed">
                                                {entityB.notes}
                                            </td>
                                        </tr>
                                    </tbody>
                                </table>
                            </div>
                        ) : (
                            <div className="p-8 text-center text-muted-foreground">
                                Select two players above to compare them side by side.
                            </div>
                        )}
                    </div>

                    <DialogFooter className="p-4 border-t border-border bg-surface-2/40">
                        <Button variant="outline" size="sm" onClick={() => setIsCompareModalOpen(false)}>
                            Close Comparison
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* ================================================================= */}
            {/* ENLARGED PLAYER DOSSIER DIALOG                                    */}
            {/* ================================================================= */}
            <Dialog open={enlargedRecruit !== null} onOpenChange={(open) => !open && setEnlargedRecruit(null)}>
                {enlargedRecruit && (
                    <DialogContent className="sm:max-w-[480px] max-h-[90vh] flex flex-col bg-slate-950 text-white border-2 border-red-600 p-0 overflow-hidden shadow-2xl">
                        <DialogHeader className="p-4 bg-slate-900 border-b border-slate-800 flex flex-row items-center justify-between shrink-0">
                            <DialogTitle className="text-white font-bold flex items-center gap-2 text-base">
                                Black Book Dossier: {enlargedRecruit.name}
                            </DialogTitle>
                        </DialogHeader>

                        <div className="p-5 space-y-4 flex-1 overflow-y-auto">
                            <div
                                className={`relative p-5 rounded-xl bg-slate-900 border-2 ${getPositionBorder(
                                    enlargedRecruit.primaryPosition
                                )} shadow-lg flex flex-col items-center text-center space-y-3`}
                            >
                                <div className="absolute top-3 right-3 flex flex-col items-end gap-1">
                                    <Badge
                                        className={`text-[10px] py-0.5 px-2 border ${getPipelineBadgeStyle(
                                            enlargedRecruit.pipelineStage
                                        )}`}
                                    >
                                        {enlargedRecruit.pipelineStage || "Scouted"}
                                    </Badge>
                                    <Badge
                                        className={`text-[10px] py-0.5 px-2 border ${
                                            enlargedRecruit.status === "Unattached"
                                                ? "bg-emerald-500/20 text-emerald-400 border-emerald-500/40"
                                                : "bg-indigo-500/20 text-indigo-400 border-indigo-500/40"
                                        }`}
                                    >
                                        {enlargedRecruit.status === "Unattached" ? "Free Agent" : "Contracted"}
                                    </Badge>
                                </div>

                                <div className="h-20 w-20 rounded-full bg-slate-800 border-4 border-slate-700 shadow-2xl flex items-center justify-center">
                                    <span className="text-2xl font-extrabold bg-gradient-to-br from-red-400 to-red-600 bg-clip-text text-transparent">
                                        {enlargedRecruit.name
                                            .split(/\s+/)
                                            .map((n) => n[0])
                                            .join("")
                                            .toUpperCase()
                                            .slice(0, 2)}
                                    </span>
                                </div>

                                <div className="flex items-center gap-1">
                                    {[1, 2, 3, 4, 5].map((star) => (
                                        <Star
                                            key={star}
                                            className={`h-4 w-4 ${
                                                star <= (enlargedRecruit.starRating || 3)
                                                    ? "fill-amber-400 text-amber-400"
                                                    : "text-slate-700"
                                            }`}
                                        />
                                    ))}
                                </div>

                                <div>
                                    <h3 className="text-xl font-extrabold tracking-tight text-white">
                                        {enlargedRecruit.name}
                                    </h3>
                                    <p className="text-red-400 font-bold text-sm mt-0.5">
                                        {enlargedRecruit.primaryPosition}{" "}
                                        {enlargedRecruit.secondaryPosition
                                            ? `(Secondary: ${enlargedRecruit.secondaryPosition})`
                                            : ""}{" "}
                                        • {enlargedRecruit.preferredFoot || "Right"} Foot
                                    </p>
                                    <p className="text-slate-400 text-xs mt-0.5">
                                        {enlargedRecruit.age} years old • {enlargedRecruit.location || "Location TBD"} (
                                        {enlargedRecruit.commutePracticality || "Easy / Local"})
                                    </p>
                                </div>

                                <div className="w-full grid grid-cols-2 gap-2.5 text-left text-xs pt-2">
                                    <div className="bg-slate-950/80 p-2.5 rounded-lg border border-slate-800">
                                        <span className="text-slate-500 text-[10px] block">Projected Role</span>
                                        <span className="text-white font-bold text-xs block mt-0.5">
                                            {enlargedRecruit.scoutedRole}
                                        </span>
                                    </div>
                                    <div className="bg-slate-950/80 p-2.5 rounded-lg border border-slate-800">
                                        <span className="text-slate-500 text-[10px] block">Current Club</span>
                                        <span className="text-white font-bold text-xs block mt-0.5 truncate">
                                            {enlargedRecruit.status === "Unattached"
                                                ? "Free Agent"
                                                : enlargedRecruit.currentClub || "Unknown"}
                                        </span>
                                    </div>
                                    <div className="bg-slate-950/80 p-2.5 rounded-lg border border-slate-800">
                                        <span className="text-slate-500 text-[10px] block">Highest Level / Step</span>
                                        <span className="text-amber-400 font-bold text-xs block mt-0.5">
                                            {enlargedRecruit.highestLevel || "Not specified"}
                                        </span>
                                    </div>
                                    <div className="bg-slate-950/80 p-2.5 rounded-lg border border-slate-800">
                                        <span className="text-slate-500 text-[10px] block">Previous Clubs</span>
                                        <span className="text-white font-bold text-xs block mt-0.5 truncate">
                                            {enlargedRecruit.previousClubs || "None logged"}
                                        </span>
                                    </div>
                                </div>

                                {/* Direct Contact Actions */}
                                {(enlargedRecruit.phone || enlargedRecruit.instagram || enlargedRecruit.email) && (
                                    <div className="w-full flex flex-wrap items-center justify-center gap-2 pt-1">
                                        {formatWhatsAppUrl(
                                            enlargedRecruit.phone || "",
                                            enlargedRecruit.name,
                                            settings.name
                                        ) && (
                                            <a
                                                href={
                                                    formatWhatsAppUrl(
                                                        enlargedRecruit.phone || "",
                                                        enlargedRecruit.name,
                                                        settings.name
                                                    )!
                                                }
                                                target="_blank"
                                                rel="noreferrer"
                                                className="px-3 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/40 text-xs font-bold flex items-center gap-1.5"
                                            >
                                                <MessageCircle className="h-3.5 w-3.5" />
                                                WhatsApp ({enlargedRecruit.phone})
                                            </a>
                                        )}
                                        {enlargedRecruit.instagram && (
                                            <a
                                                href={`https://instagram.com/${enlargedRecruit.instagram.replace(
                                                    /^@/,
                                                    ""
                                                )}`}
                                                target="_blank"
                                                rel="noreferrer"
                                                className="px-3 py-1.5 rounded-lg bg-pink-500/20 hover:bg-pink-500/30 text-pink-300 border border-pink-500/40 text-xs font-bold flex items-center gap-1.5"
                                            >
                                                <Instagram className="h-3.5 w-3.5" />
                                                {enlargedRecruit.instagram}
                                            </a>
                                        )}
                                        {enlargedRecruit.email && (
                                            <a
                                                href={`mailto:${enlargedRecruit.email}`}
                                                className="px-3 py-1.5 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 text-sky-300 border border-sky-500/40 text-xs font-bold flex items-center gap-1.5"
                                            >
                                                <Mail className="h-3.5 w-3.5" />
                                                {enlargedRecruit.email}
                                            </a>
                                        )}
                                    </div>
                                )}

                                {enlargedRecruit.clubConnection && (
                                    <div className="w-full bg-red-950/20 border border-red-900/40 p-2.5 rounded-lg text-left text-xs italic text-red-300">
                                        <span className="font-bold text-[9px] uppercase block tracking-wider not-italic text-red-400">
                                            🔗 Club Connection
                                        </span>
                                        {enlargedRecruit.clubConnection}
                                    </div>
                                )}
                            </div>

                            {enlargedRecruit.notes && (
                                <div className="space-y-1.5">
                                    <span className="text-slate-400 font-semibold text-[10px] uppercase tracking-wider block">
                                        Scouting Report &amp; Notes
                                    </span>
                                    <div className="bg-slate-900 p-3 rounded-lg border border-slate-800 text-slate-300 text-xs whitespace-pre-wrap max-h-[140px] overflow-y-auto">
                                        {enlargedRecruit.notes}
                                    </div>
                                </div>
                            )}
                        </div>

                        <DialogFooter className="p-3 bg-slate-900 border-t border-slate-800 flex gap-2 shrink-0">
                            <Button
                                variant="outline"
                                onClick={() => {
                                    const r = enlargedRecruit;
                                    setEnlargedRecruit(null);
                                    openComparisonModal(r.id);
                                }}
                                className="bg-slate-800 hover:bg-slate-700 border-slate-700 text-amber-400 h-9 text-xs font-bold"
                            >
                                <GitCompare className="h-3.5 w-3.5 mr-1.5" />
                                Compare
                            </Button>
                            <Button
                                variant="outline"
                                onClick={() => {
                                    const r = enlargedRecruit;
                                    setEnlargedRecruit(null);
                                    handleEdit(r);
                                }}
                                className="bg-slate-800 hover:bg-slate-700 border-slate-700 text-white h-9 text-xs"
                            >
                                <Edit2 className="h-3.5 w-3.5 mr-1.5" />
                                Edit
                            </Button>
                            <Button
                                onClick={() => {
                                    const r = enlargedRecruit;
                                    setEnlargedRecruit(null);
                                    handleSignPlayer(r);
                                }}
                                className="bg-red-600 hover:bg-red-700 text-white font-bold h-9 text-xs"
                            >
                                <ArrowUpRight className="h-3.5 w-3.5 mr-1.5" />
                                Sign Player
                            </Button>
                        </DialogFooter>
                    </DialogContent>
                )}
            </Dialog>
        </div>
    );
}
