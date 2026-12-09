"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { cn } from "@/lib/utils";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { getSubscription } from "@/lib/subscription-utils";
import {
    ChevronDown,
    ChevronRight,
    Copy,
    Check,
    LayoutDashboard,
    Users,
    CalendarDays,
    Activity,
    Trophy,
    Settings,
    ShieldHalf,
    FileText,
    UserPlus,
    Clipboard,
    Shield,
    BarChart,
    Briefcase,
    X,
    Target,
    ShieldAlert,
    Twitter,
    Instagram,
    Coins,
    Wallet,
    Lock,
    CreditCard,
    Search,
    Mail,
    History,
    Sun,
    Moon,
    Layers
} from "lucide-react";

import { useClub } from "@/context/club-context";
import { useAuth } from "@/context/auth-context";
import { canAccess } from "@/lib/permissions";
import { SUBS_PAYMENTS_COMING_SOON, canAccessSubsPayments } from "@/lib/feature-flags";
import { Button } from "@/components/ui/button";
import { FeedbackDialog } from "@/components/feedback/feedback-dialog";
import { MessageSquarePlus, Plus, Pin, Sparkles } from "lucide-react";


type NavItem = {
    label: string;
    href?: string;
    icon?: any;
    isComingSoon?: boolean;
    subItems?: {
        label: string;
        href: string;
        isComingSoon?: boolean;
    }[];
};

const navItems: NavItem[] = [
    { label: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
    { label: "Squad", href: "/squad", icon: Users },
    { label: "Matchday Planner", href: "/matchday-xi", icon: ShieldHalf },
    { label: "Training", href: "/training", icon: Activity },
    { label: "Fixtures", href: "/matches", icon: CalendarDays },
    { label: "League Table", href: "/league", icon: Trophy },
    { label: "Opposition Scout", href: "/scout", icon: Sparkles },
    { label: "Opposition Reports", href: "/opposition", icon: Target },
    { label: "Recruitment", href: "/recruitment", icon: UserPlus },
    { label: "Subs & Payments", href: "/player-payments", icon: CreditCard },
    {
        label: "Administration",
        icon: Settings,
        href: "/admin",
        subItems: [
            { label: "Sponsorships", href: "/sponsors" },
            { label: "Inventory", href: "/inventory" },
            { label: "Documents", href: "/documents" },
            { label: "Staff", href: "/staff" },
            { label: "Settings", href: "/admin" },
        ]
    }
];

export function Sidebar({ onClose }: { onClose?: () => void }) {
    const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});

    useEffect(() => {
        try {
            const saved = localStorage.getItem("clubflow-sidebar-expanded");
            if (saved) {
                setExpandedGroups(JSON.parse(saved));
            }
        } catch (e) {}
    }, []);

    // Automatically expand parent group if a child is active, but only if not already initialized
    useEffect(() => {
        setExpandedGroups(prev => {
            const next = { ...prev };
            let changed = false;
            navItems.forEach(item => {
                if (item.subItems) {
                    const hasActiveChild = item.subItems.some(sub => typeof window !== "undefined" && window.location.pathname.startsWith(sub.href));
                    if (hasActiveChild && next[item.label] === undefined) {
                        next[item.label] = true;
                        changed = true;
                    }
                }
            });
            if (changed) {
                localStorage.setItem("clubflow-sidebar-expanded", JSON.stringify(next));
                return next;
            }
            return prev;
        });
    }, []);

    const toggleGroup = (label: string) => {
        setExpandedGroups(prev => {
            const next = { ...prev, [label]: !prev[label] };
            localStorage.setItem("clubflow-sidebar-expanded", JSON.stringify(next));
            return next;
        });
    };

    const pathname = usePathname();
    const router = useRouter();
    const { settings, activeSquad, setActiveSquad, updateSettings } = useClub();
    const { user, role, pagePermissions, displayName, signOut, isManager } = useAuth();
    const hasPrivatePaymentsAccess = canAccessSubsPayments(user?.email);
    const [copiedEmail, setCopiedEmail] = useState(false);
    const [theme, setTheme] = useState<"light" | "dark">("light");
    const [feedbackOpen, setFeedbackOpen] = useState(false);
    const [squadPickerOpen, setSquadPickerOpen] = useState(false);
    const [addingNewSquad, setAddingNewSquad] = useState(false);
    const [newSquadNameInput, setNewSquadNameInput] = useState("");

    const availableSquads = settings.squads && settings.squads.length > 0 ? settings.squads : ["First Team"];

    // #7 Role-Personalised Sidebar Pinning (auto-derived from Onboarding Role & Priorities, customisable per club)
    const allPinnableItems: { label: string; href: string; icon: any }[] = [
        { label: "Squad", href: "/squad", icon: Users },
        { label: "Matchday Planner", href: "/matchday-xi", icon: ShieldHalf },
        { label: "Training", href: "/training", icon: Activity },
        { label: "Fixtures", href: "/matches", icon: CalendarDays },
        { label: "League Table", href: "/league", icon: Trophy },
        { label: "Opposition Scout", href: "/scout", icon: Sparkles },
        { label: "Opposition Reports", href: "/opposition", icon: Target },
        { label: "Recruitment", href: "/recruitment", icon: UserPlus },
        { label: "Documents", href: "/documents", icon: FileText },
        { label: "Staff", href: "/staff", icon: Shield },
        { label: "Inventory", href: "/inventory", icon: Briefcase },
        { label: "Sponsorships", href: "/sponsors", icon: Coins },
    ];

    const defaultRolePins = (() => {
        const roleLower = (settings.onboardingRole || "").toLowerCase();
        if (roleLower.includes("secretary")) {
            return ["/matches", "/league", "/documents"];
        }
        if (roleLower.includes("coach") && !roleLower.includes("manager")) {
            return ["/training", "/matchday-xi", "/squad"];
        }
        if (roleLower.includes("administrator") || roleLower.includes("admin")) {
            return ["/squad", "/staff", "/matches"];
        }
        const priorityToHref: Record<string, string> = {
            starting_xi: "/matchday-xi",
            availability: "/squad",
            training: "/training",
            performance: "/squad",
            opposition: "/opposition",
            club_management: "/staff",
        };
        const fromPriorities = (settings.selectedPriorities || [])
            .map((p) => priorityToHref[p])
            .filter(Boolean);
        const merged = Array.from(
            new Set([...fromPriorities, "/matchday-xi", "/squad", "/opposition"])
        );
        return merged.slice(0, 3);
    })();

    const effectivePinnedHrefs =
        Array.isArray(settings.pinnedNavHrefs) && settings.pinnedNavHrefs.length > 0
            ? settings.pinnedNavHrefs
            : defaultRolePins;

    const pinnedShortcutItems = effectivePinnedHrefs
        .map((href) => allPinnableItems.find((i) => i.href === href))
        .filter((i): i is { label: string; href: string; icon: any } =>
            Boolean(i && canAccess(i.href, role, pagePermissions))
        );

    const handleTogglePinHref = (href: string) => {
        const next = effectivePinnedHrefs.includes(href)
            ? effectivePinnedHrefs.filter((h) => h !== href)
            : [...effectivePinnedHrefs, href].slice(-4);
        updateSettings({ pinnedNavHrefs: next }).catch(() => {});
    };

    const handleQuickAddSquad = async (e: React.FormEvent) => {
        e.preventDefault();
        const trimmed = newSquadNameInput.trim();
        if (!trimmed) return;
        const exists = availableSquads.some((s) => s.toLowerCase() === trimmed.toLowerCase());
        const nextList = exists ? availableSquads : [...availableSquads, trimmed];
        try {
            if (!exists) {
                await updateSettings({ squads: nextList });
            }
            setActiveSquad(trimmed);
            setNewSquadNameInput("");
            setAddingNewSquad(false);
            setSquadPickerOpen(false);
        } catch {}
    };

    useEffect(() => {
        const storedTheme = (localStorage.getItem("theme") as "light" | "dark") || "light";
        setTheme(storedTheme);
    }, []);

    const toggleTheme = () => {
        const newTheme = theme === "light" ? "dark" : "light";
        setTheme(newTheme);
        localStorage.setItem("theme", newTheme);
        if (newTheme === "dark") {
            document.documentElement.classList.add("dark");
        } else {
            document.documentElement.classList.remove("dark");
        }
        window.dispatchEvent(new CustomEvent("theme-changed", { detail: newTheme }));
    };

    // Subscription & Gating State
    const [sub, setSub] = useState(() => getSubscription());
    const [upgradeModalOpen, setUpgradeModalOpen] = useState(false);
    const [comingSoonModalOpen, setComingSoonModalOpen] = useState(false);
    const [requiredTier, setRequiredTier] = useState<"Medium" | "High">("Medium");

    useEffect(() => {
        const handleSubChange = () => {
            setSub(getSubscription());
        };
        window.addEventListener("subscription-changed", handleSubChange);
        return () => window.removeEventListener("subscription-changed", handleSubChange);
    }, []);

    const now = new Date();
    const trialEnds = new Date(sub.trialEndsAt);
    const daysLeft = Math.max(0, Math.ceil((trialEnds.getTime() - now.getTime()) / (1000 * 60 * 60 * 24)));
    const isTrialExpired = !sub.isPaymentConfigured && now > trialEnds;

    // Billing route is always dashboard billing
    const billingHref = "/dashboard/billing";

    const isRouteLocked = (href: string) => {
        return false;
    };

    const handleItemClick = (e: React.MouseEvent, href: string, isComingSoon?: boolean) => {
        if (isComingSoon) {
            e.preventDefault();
            setComingSoonModalOpen(true);
            return;
        }
        if (isRouteLocked(href)) {
            e.preventDefault();
            if (isTrialExpired) {
                router.push(billingHref);
                if (onClose) onClose();
            } else {
                if (["/opposition"].includes(href)) {
                    setRequiredTier("High");
                } else {
                    setRequiredTier("Medium");
                }
                setUpgradeModalOpen(true);
            }
        } else {
            if (onClose) onClose();
        }
    };

    // The display name shown at the bottom of the sidebar
    const shownName = displayName
        || user?.user_metadata?.full_name


        || user?.email?.split("@")[0]
        || "Club Member";

    const avatarLetter = shownName.charAt(0).toUpperCase();

    return (
        <div className="flex h-full w-64 flex-col bg-[#171717] border-r border-[#171717] text-zinc-300 overflow-x-hidden">
            <div className="border-b border-white/5 px-6 pt-4 pb-3 shrink-0 space-y-2.5">
                <div className="flex items-center gap-3">
                    {settings.logo ? (
                        <img src={settings.logo} alt={settings.name} className="h-8 w-8 object-contain shrink-0" />
                    ) : (
                        <div className="h-8 w-8 rounded-full bg-white/10 flex items-center justify-center shrink-0">
                            <span className="text-sm font-medium text-zinc-200">
                                {settings.name.charAt(0).toUpperCase()}
                            </span>
                        </div>
                    )}
                    <h1 className="flex-1 text-base font-bold text-zinc-100 truncate text-ellipsis">
                        {settings.name}
                    </h1>
                    {onClose && (
                        <button
                            onClick={onClose}
                            className="p-2 text-zinc-500 hover:text-zinc-300 md:hidden"
                            aria-label="Close sidebar"
                        >
                            <X className="h-6 w-6" />
                        </button>
                    )}
                </div>

                {/* Quick Team / Squad Switcher Pill (#13) */}
                <div className="relative">
                    <button
                        type="button"
                        onClick={() => {
                            setSquadPickerOpen((v) => !v);
                            setAddingNewSquad(false);
                        }}
                        className="w-full flex items-center justify-between gap-2 rounded-lg bg-white/[0.06] hover:bg-white/[0.10] border border-white/10 px-2.5 py-1.5 text-xs font-semibold text-zinc-200 transition-colors cursor-pointer"
                        title="Switch active team / squad"
                    >
                        <span className="flex items-center gap-2 min-w-0 truncate">
                            <Layers className="h-3.5 w-3.5 text-brand shrink-0" />
                            <span className="truncate">{activeSquad || availableSquads[0]}</span>
                        </span>
                        <ChevronDown
                            className={cn(
                                "h-3.5 w-3.5 text-zinc-400 shrink-0 transition-transform",
                                squadPickerOpen && "rotate-180"
                            )}
                        />
                    </button>

                    {squadPickerOpen && (
                        <div className="mt-1.5 rounded-xl bg-[#222225] border border-white/10 p-1.5 shadow-xl space-y-1 z-30">
                            {availableSquads.map((sq) => {
                                const isCurrent = sq === activeSquad;
                                return (
                                    <button
                                        key={sq}
                                        type="button"
                                        onClick={() => {
                                            setActiveSquad(sq);
                                            setSquadPickerOpen(false);
                                        }}
                                        className={cn(
                                            "w-full flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-left transition-colors cursor-pointer",
                                            isCurrent
                                                ? "bg-brand/20 text-white font-bold"
                                                : "text-zinc-300 hover:bg-white/5 hover:text-white"
                                        )}
                                    >
                                        <span className="truncate">{sq}</span>
                                        {isCurrent && <Check className="h-3.5 w-3.5 text-brand shrink-0" />}
                                    </button>
                                );
                            })}

                            {isManager && (
                                <div className="pt-1 border-t border-white/10">
                                    {addingNewSquad ? (
                                        <form onSubmit={handleQuickAddSquad} className="flex items-center gap-1 p-0.5">
                                            <input
                                                type="text"
                                                value={newSquadNameInput}
                                                onChange={(e) => setNewSquadNameInput(e.target.value)}
                                                placeholder="e.g. Reserves, U16s"
                                                autoFocus
                                                className="flex-1 min-w-0 h-7 px-2 rounded bg-zinc-900 border border-white/15 text-[11px] text-white placeholder:text-zinc-500 focus:outline-none focus:border-brand"
                                            />
                                            <button
                                                type="submit"
                                                className="h-7 px-2 rounded bg-brand text-white text-[11px] font-bold shrink-0 cursor-pointer"
                                            >
                                                Add
                                            </button>
                                        </form>
                                    ) : (
                                        <button
                                            type="button"
                                            onClick={() => setAddingNewSquad(true)}
                                            className="w-full flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold text-zinc-400 hover:text-white hover:bg-white/5 transition-colors cursor-pointer"
                                        >
                                            <Plus className="h-3 w-3 text-brand" />
                                            <span>Add another team</span>
                                        </button>
                                    )}
                                </div>
                            )}
                        </div>
                    )}
                </div>
            </div>

            <nav className="flex-1 overflow-y-auto overflow-x-hidden py-6 scrollbar-thin scrollbar-thumb-white/10">
                <div className="px-4 space-y-6">
                    {/* Global Search Button */}
                    <div className="px-2">
                        <button
                            onClick={() => window.dispatchEvent(new CustomEvent("open-global-search"))}
                            className="flex w-full items-center gap-2 rounded border border-white/5 bg-white/5 px-3 py-2 text-xs text-zinc-400 hover:text-zinc-200 hover:bg-white/10 transition-all outline-none group"
                            title="Search club database (Ctrl+K)"
                        >
                            <Search className="h-3.5 w-3.5 shrink-0 text-zinc-500 group-hover:text-brand transition-colors" />
                            <span className="flex-1 text-left">Search database...</span>
                            <kbd className="hidden sm:inline-flex items-center gap-0.5 rounded bg-black/20 px-1.5 font-mono text-[9px] font-medium text-zinc-400">
                                Ctrl+K
                            </kbd>
                        </button>
                    </div>

                    {/* #7 Role-Personalised Pinned Shortcuts */}
                    {isManager && pinnedShortcutItems.length > 0 && (
                        <div className="space-y-1">
                            <div className="px-4 flex items-center justify-between">
                                <span className="text-[10px] font-extrabold uppercase tracking-widest text-zinc-500">
                                    Pinned for you
                                </span>
                                {Array.isArray(settings.pinnedNavHrefs) && settings.pinnedNavHrefs.length > 0 && (
                                    <button
                                        type="button"
                                        onClick={() => updateSettings({ pinnedNavHrefs: [] }).catch(() => {})}
                                        className="text-[10px] text-zinc-500 hover:text-zinc-300 cursor-pointer"
                                        title="Reset pins to your role defaults"
                                    >
                                        Reset
                                    </button>
                                )}
                            </div>
                            {pinnedShortcutItems.map((pinItem) => {
                                const isActivePin =
                                    pathname === pinItem.href || pathname?.startsWith(`${pinItem.href}/`);
                                const PinIcon = pinItem.icon;
                                return (
                                    <div key={`pin-${pinItem.href}`} className="flex items-center gap-1 group/pin">
                                        <Link
                                            href={pinItem.href}
                                            onClick={(e) => handleItemClick(e, pinItem.href, false)}
                                            className={cn(
                                                "flex flex-1 items-center gap-3 rounded-md px-4 py-2 text-xs font-semibold transition-all outline-none",
                                                isActivePin
                                                    ? "bg-brand/15 text-brand border-l-2 border-brand rounded-l-none"
                                                    : "text-zinc-300 hover:bg-white/5 hover:text-white"
                                            )}
                                        >
                                            <PinIcon className="h-3.5 w-3.5 shrink-0 text-brand" />
                                            <span className="truncate flex-1">{pinItem.label}</span>
                                        </Link>
                                        <button
                                            type="button"
                                            onClick={() => handleTogglePinHref(pinItem.href)}
                                            title="Unpin shortcut"
                                            className="opacity-0 group-hover/pin:opacity-100 p-1.5 rounded text-zinc-500 hover:text-zinc-200 transition-opacity shrink-0 cursor-pointer"
                                        >
                                            <Pin className="h-3 w-3 fill-current" />
                                        </button>
                                    </div>
                                );
                            })}
                        </div>
                    )}

                    <div className="space-y-1 mt-2">
                        {isManager && pinnedShortcutItems.length > 0 && (
                            <div className="px-4 pb-1">
                                <span className="text-[10px] font-extrabold uppercase tracking-widest text-zinc-500">
                                    Club Workspace
                                </span>
                            </div>
                        )}
                        {navItems.map((item) => {
                            // Determine if this entire group or item should be visible based on permissions
                            const canAccessTop = item.href ? canAccess(item.href, role, pagePermissions) : false;
                            
                            let visibleSubItems: typeof item.subItems = undefined;
                            let canAccessAnyChild = false;

                            if (item.subItems) {
                                visibleSubItems = item.subItems.filter(sub => canAccess(sub.href, role, pagePermissions));
                                canAccessAnyChild = visibleSubItems.length > 0;
                            }

                            // If we can't access the top link and we can't access any children, hide it
                            if (!canAccessTop && !canAccessAnyChild) return null;

                            const isGroup = !!item.subItems;
                            const isExpanded = !!expandedGroups[item.label];
                            const isActiveTop = item.href && (pathname === item.href || pathname?.startsWith(`${item.href}/`));
                            const hasActiveChild = visibleSubItems?.some(sub => pathname === sub.href || pathname?.startsWith(`${sub.href}/`));

                            const locked = item.href ? isRouteLocked(item.href) : false;
                            
                            return (
                                <div key={item.label} className="mb-0.5">
                                    <div className="flex items-center gap-1">
                                        <Link
                                            href={item.href || "#"}
                                            onClick={(e) => {
                                                if (!item.href) {
                                                    e.preventDefault();
                                                    toggleGroup(item.label);
                                                    return;
                                                }
                                                handleItemClick(e, item.href, !!item.isComingSoon);
                                            }}
                                            aria-current={isActiveTop || hasActiveChild ? "page" : undefined}
                                            className={cn(
                                                "flex flex-1 items-center gap-3 rounded-md px-4 py-2.5 text-sm font-normal transition-all outline-none group relative",
                                                (isActiveTop || hasActiveChild) && !isGroup
                                                    ? "bg-brand/10 text-brand font-medium border-l-2 border-brand rounded-l-none"
                                                    : "text-zinc-400 hover:bg-white/5 hover:text-zinc-200",
                                                locked && "opacity-60 cursor-not-allowed"
                                            )}
                                        >
                                            {item.icon && <item.icon className="h-4 w-4 shrink-0 transition-transform group-hover:scale-110 group-hover:translate-x-0.5" aria-hidden="true" />}
                                            <span className={cn("truncate flex-1", (isActiveTop || hasActiveChild) && isGroup && "font-medium text-brand")}>{item.label}</span>
                                            {SUBS_PAYMENTS_COMING_SOON && item.href === "/player-payments" && (
                                                hasPrivatePaymentsAccess ? (
                                                    <span className="inline-flex items-center gap-1 rounded bg-emerald-500/15 border border-emerald-500/30 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-emerald-400 shrink-0">
                                                        <Lock className="h-2.5 w-2.5" />
                                                        Private
                                                    </span>
                                                ) : (
                                                    <span className="rounded bg-amber-500/15 border border-amber-500/30 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-amber-400 shrink-0">
                                                        Soon
                                                    </span>
                                                )
                                            )}
                                            {locked && <Lock className="h-3.5 w-3.5 text-slate-500 shrink-0" />}
                                        </Link>
                                        
                                        {isManager &&
                                            !isGroup &&
                                            item.href &&
                                            item.href !== "/dashboard" &&
                                            item.href !== "/player-payments" && (
                                                <button
                                                    type="button"
                                                    onClick={(e) => {
                                                        e.preventDefault();
                                                        e.stopPropagation();
                                                        handleTogglePinHref(item.href!);
                                                    }}
                                                    title={
                                                        effectivePinnedHrefs.includes(item.href)
                                                            ? "Unpin from top"
                                                            : "Pin to top of sidebar"
                                                    }
                                                    className={cn(
                                                        "p-1.5 rounded transition-all shrink-0 cursor-pointer",
                                                        effectivePinnedHrefs.includes(item.href)
                                                            ? "text-brand opacity-80 hover:opacity-100"
                                                            : "text-zinc-600 opacity-0 hover:opacity-100 hover:text-zinc-300"
                                                    )}
                                                >
                                                    <Pin
                                                        className={cn(
                                                            "h-3 w-3",
                                                            effectivePinnedHrefs.includes(item.href) && "fill-current"
                                                        )}
                                                    />
                                                </button>
                                            )}

                                        {isGroup && (
                                            <button
                                                onClick={(e) => {
                                                    e.preventDefault();
                                                    e.stopPropagation();
                                                    toggleGroup(item.label);
                                                }}
                                                className="p-1.5 rounded text-zinc-500 hover:text-zinc-300 hover:bg-white/5 transition-colors shrink-0"
                                            >
                                                {isExpanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                                            </button>
                                        )}
                                    </div>
                                    
                                    {isGroup && isExpanded && visibleSubItems && visibleSubItems.length > 0 && (
                                        <div className="ml-6 mt-1 space-y-0.5 border-l border-white/5 pl-2">
                                            {visibleSubItems.map(sub => {
                                                const subLocked = isRouteLocked(sub.href);
                                                const isBilling = sub.href === "/dashboard/billing";
                                                const labelOverride = isBilling ? "Billing & Subs (Soon)" : sub.label;
                                                const linkHref = isBilling ? "/dashboard/billing" : sub.href;
                                                const subActive = pathname === linkHref || pathname?.startsWith(`${linkHref}/`);
                                                
                                                return (
                                                    <Link
                                                        key={sub.label}
                                                        href={linkHref}
                                                        onClick={(e) => handleItemClick(e, linkHref, !!sub.isComingSoon)}
                                                        className={cn(
                                                            "flex items-center gap-3 rounded-md px-4 py-2 text-xs font-normal transition-all outline-none group relative",
                                                            subActive
                                                                ? "text-brand font-medium"
                                                                : "text-zinc-500 hover:text-zinc-300 hover:bg-white/5",
                                                            subLocked && "opacity-60 cursor-not-allowed"
                                                        )}
                                                    >
                                                        <span className="truncate flex-1">{labelOverride}</span>
                                                        {subLocked && <Lock className="h-3 w-3 text-slate-500 shrink-0" />}
                                                    </Link>
                                                )
                                            })}
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                </div>
            </nav>

            <div className="border-t border-white/5 p-6">
                <button
                    type="button"
                    onClick={() => setFeedbackOpen(true)}
                    className="mb-4 w-full flex items-center justify-center gap-2 rounded-lg border border-white/10 bg-white/5 hover:bg-white/10 px-3 py-2 text-xs font-medium text-zinc-300 hover:text-white transition-colors"
                >
                    <MessageSquarePlus className="h-3.5 w-3.5 text-brand" />
                    <span>Send Feedback / Report Bug</span>
                </button>
                {(settings.twitterUrl || settings.instagramUrl) && (
                    <div className="flex flex-col gap-2 mb-4">
                        {settings.instagramUrl && (
                            <a href={settings.instagramUrl} target="_blank" rel="noopener noreferrer" className="text-[11px] text-zinc-500 hover:text-zinc-300 transition-colors flex items-center gap-2">
                                <Instagram className="h-3.5 w-3.5" /> @{settings.instagramUrl.split('/').pop() || 'Instagram'}
                            </a>
                        )}
                        {settings.twitterUrl && (
                            <a href={settings.twitterUrl} target="_blank" rel="noopener noreferrer" className="text-[11px] text-zinc-500 hover:text-zinc-300 transition-colors flex items-center gap-2">
                                <Twitter className="h-3.5 w-3.5" /> @{settings.twitterUrl.split('/').pop() || 'Twitter'}
                            </a>
                        )}
                    </div>
                )}

                <div className="flex items-center justify-between gap-2 mt-auto">
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <div className="h-8 w-8 shrink-0 rounded-full bg-brand/20 text-brand flex items-center justify-center font-bold text-xs shadow-sm">
                            {avatarLetter}
                        </div>
                        <div className="flex flex-col min-w-0 flex-1">
                            <span className="text-xs font-medium text-zinc-200 truncate">{shownName}</span>
                            <span className="text-[10px] text-zinc-400 capitalize truncate">
                                {isManager && settings.onboardingRole?.trim()
                                    ? settings.onboardingRole.trim()
                                    : role}
                            </span>
                        </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                        <button 
                            onClick={toggleTheme}
                            className="p-1.5 rounded hover:bg-white/10 text-zinc-500 hover:text-zinc-200 transition-colors shrink-0"
                            title={theme === "dark" ? "Switch to Light Mode" : "Switch to Dark Mode"}
                        >
                            {theme === "dark" ? (
                                <Sun className="h-3.5 w-3.5" />
                            ) : (
                                <Moon className="h-3.5 w-3.5" />
                            )}
                        </button>
                        <button onClick={signOut} className="text-[11px] text-zinc-400 hover:text-red-400 transition-colors px-1.5 py-1 shrink-0" title="Sign out">
                            Logout
                        </button>
                    </div>
                </div>
            </div>

            {/* Paywall Upgrade Dialog */}
            <Dialog open={upgradeModalOpen} onOpenChange={setUpgradeModalOpen}>
                <DialogContent className="max-w-md bg-white rounded-2xl p-6 text-slate-900">
                    <DialogHeader>
                        <DialogTitle className="text-xl font-bold flex items-center gap-2 text-indigo-900">
                            <Lock className="h-5 w-5 text-indigo-600 animate-bounce" />
                            Feature Locked During Trial
                        </DialogTitle>
                    </DialogHeader>
                    <div className="space-y-4 mt-2">
                        <p className="text-sm text-slate-600 leading-relaxed">
                            Your 30-day free trial gives you full access to every ClubFlow feature — no card required upfront.
                        </p>
                        <div className="bg-indigo-50 border border-indigo-100 p-3.5 rounded-xl text-xs text-indigo-950 space-y-1.5">
                            <p className="font-bold flex items-center gap-1">Default Subscription Plan:</p>
                            <ul className="list-disc list-inside space-y-1 text-slate-700">
                                <li><strong>Medium Tier</strong> Plan selected</li>
                                <li>Plans from £4.99 / month starting after your 30-day trial</li>
                                <li>No charge will be made before trial finishes</li>
                                <li>Cancel anytime inside the billing portal</li>
                            </ul>
                        </div>
                        <div className="flex gap-3 pt-2">
                            <Button 
                                onClick={() => {
                                    setUpgradeModalOpen(false);
                                    router.push(billingHref);
                                }}
                                className="flex-1 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold"
                            >
                                Configure Stripe Auto-Billing
                            </Button>
                            <Button 
                                variant="outline" 
                                onClick={() => setUpgradeModalOpen(false)}
                                className="flex-1 border-slate-200"
                            >
                                Continue Trial
                            </Button>
                        </div>
                    </div>
                </DialogContent>
            </Dialog>
            <FeedbackDialog open={feedbackOpen} onOpenChange={setFeedbackOpen} />

            {/* Coming Soon Dialog */}
            <Dialog open={comingSoonModalOpen} onOpenChange={setComingSoonModalOpen}>
                <DialogContent className="max-w-md bg-white rounded-2xl p-6 text-slate-900">
                    <DialogHeader>
                        <DialogTitle className="text-xl font-bold flex items-center gap-2 text-indigo-900">
                            <CreditCard className="h-5 w-5 text-indigo-600" />
                            Billing & Subscription
                        </DialogTitle>
                    </DialogHeader>
                    <div className="space-y-4 mt-2">
                        <p className="text-sm text-slate-600 leading-relaxed">
                            Subscription billing and membership tiers are currently under development and will be launching soon.
                        </p>
                        <div className="bg-slate-50 border border-slate-100 p-3.5 rounded-xl text-xs text-slate-500 text-center font-medium">
                            Thank you for testing the ClubFlow preview!
                        </div>
                        <div className="flex justify-end pt-2">
                            <Button 
                                onClick={() => setComingSoonModalOpen(false)}
                                className="bg-indigo-600 hover:bg-indigo-700 text-white font-semibold px-6"
                            >
                                Close
                            </Button>
                        </div>
                    </div>
                </DialogContent>
            </Dialog>
            <FeedbackDialog open={feedbackOpen} onOpenChange={setFeedbackOpen} />
        </div>
    );
}
