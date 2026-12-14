// Central definition of all controllable pages and their permission keys.
// The 'key' is what gets stored in the page_permissions JSON array on club_members.
// 'manager' role always bypasses this — they see everything.

export interface PagePermission {
    key: string;
    label: string;
    href: string;
    description: string;
    group: string;
}

export const ALL_PAGE_PERMISSIONS: PagePermission[] = [
    { key: "squad",       label: "Squad",         href: "/squad",       description: "View and manage players",         group: "On the Pitch" },
    { key: "training",    label: "Training",       href: "/training",    description: "Training sessions and plans",     group: "On the Pitch" },
    { key: "matches",     label: "Fixtures",       href: "/matches",     description: "Fixtures and results",            group: "On the Pitch" },
    { key: "matchday-xi", label: "Matchday Planner", href: "/matchday-xi", description: "Lineup and tactics board",      group: "On the Pitch" },
    // Analysis
    { key: "scout",      label: "Opposition Scout",   href: "/scout",      description: "Live division & opposition scouting cards", group: "Analysis" },
    { key: "opposition", label: "Opposition Reports", href: "/opposition", description: "Scouting and opposition notes", group: "Analysis" },
    { key: "league",     label: "League Table",        href: "/league",     description: "Live league standings",         group: "Analysis" },
    // Off the Pitch
    { key: "sponsors",     label: "Sponsorships", href: "/sponsors",     description: "Sponsor deals and contacts",     group: "Off the Pitch" },
    { key: "recruitment",  label: "Recruitment",  href: "/recruitment",  description: "Player recruitment pipeline",    group: "Off the Pitch" },
    { key: "finance",      label: "Finance",      href: "/finance",      description: "Income, expenses and balances",  group: "Off the Pitch" },
    { key: "payments",     label: "Player Payments", href: "/player-payments", description: "Collect payments and fees", group: "Off the Pitch" },
    { key: "budgets",      label: "Budget",         href: "/budgets",    description: "Playing & staff budget and payouts", group: "Off the Pitch" },
    { key: "inventory",    label: "Inventory",    href: "/inventory",    description: "Kit and equipment tracker",      group: "Off the Pitch" },
    { key: "staff",        label: "Staff",        href: "/staff",        description: "Staff profiles and contracts",   group: "Off the Pitch" },
    { key: "documents",    label: "Documents",    href: "/documents",    description: "Club documents and files",       group: "Off the Pitch" },
    { key: "admin",        label: "Access Control", href: "/admin",       description: "Invite staff members and manage page permissions", group: "Off the Pitch" },
];

// Pages that are always manager-only (never shown to staff regardless of permissions)
export const MANAGER_ONLY_PAGES: string[] = [];

// Dashboard and Fines & Payments are always visible to logged-in managers/users.
export const ALWAYS_VISIBLE_PAGES = ["/dashboard", "/player-payments"];

// These pages are pre-ticked by default when creating an invite, but can be revoked.
export const DEFAULT_GRANTED_PERMISSIONS = ["sponsors", "finance", "budgets", "payments"];

export const PERMISSION_GROUPS = [...new Set(ALL_PAGE_PERMISSIONS.map(p => p.group))];

/** Returns true if a user with the given permissions can view the given href */
export function canAccess(href: string, role: string | null, pagePermissions: string[]): boolean {
    const cleanRole = (role || "").trim().toLowerCase();

    // Fail-closed whenever no verified role is present
    if (!cleanRole) {
        return false;
    }

    // Players are strictly isolated to the /player portal (never /player-payments or club admin tabs)
    if (cleanRole === "player") {
        return href === "/player" || href.startsWith("/player/");
    }

    const isManager = cleanRole === "manager" || cleanRole === "super admin";

    // Admin & Waitlist Inbox are accessible to managers or staff explicitly granted 'admin' permission (Waitlist further restricted to founder)
    if (href.startsWith("/admin") || href.startsWith("/waitlist")) {
        return isManager || pagePermissions.includes("admin");
    }

    // Always-visible pages for authenticated club staff/managers
    if (ALWAYS_VISIBLE_PAGES.some(p => href.startsWith(p))) return true;

    // Managers without a custom personal filter have full workspace access
    if (isManager && pagePermissions.length === 0) return true;

    if (href.startsWith("/scout")) {
        return pagePermissions.includes("scout") || pagePermissions.includes("opposition");
    }

    const page = ALL_PAGE_PERMISSIONS.find(p => href.startsWith(p.href));
    if (!page) return isManager;
    return pagePermissions.includes(page.key);
}
