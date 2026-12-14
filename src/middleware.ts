import { NextRequest, NextResponse } from "next/server";

import { isPlatformFounder } from "@/lib/feature-flags";

const PROTECTED_PREFIXES = [
    "/waitlist",
    "/admin",
    "/staff",
    "/finance",
    "/budgets",
    "/player-payments",
    "/dashboard",
    "/squad",
    "/matches",
    "/matchday-xi",
    "/training",
    "/league",
    "/league-setup",
    "/scout",
    "/opposition",
    "/analysis",
    "/recruitment",
    "/sponsors",
    "/inventory",
    "/documents",
    "/stats",
    "/onboarding",
    "/player",
];

function isProtectedPath(pathname: string): boolean {
    return PROTECTED_PREFIXES.some(
        (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
    );
}

function buildLoginRedirect(request: NextRequest, clearCookie = false): NextResponse {
    const loginUrl = request.nextUrl.clone();
    const safeNext = `${request.nextUrl.pathname}${request.nextUrl.search}`;
    loginUrl.pathname = "/login";
    loginUrl.search = safeNext && safeNext !== "/" ? `?next=${encodeURIComponent(safeNext)}` : "";
    const res = NextResponse.redirect(loginUrl);
    if (clearCookie) {
        res.cookies.delete("cf_access_token");
    }
    return res;
}

export async function middleware(request: NextRequest) {
    const { pathname } = request.nextUrl;
    if (!isProtectedPath(pathname)) {
        return NextResponse.next();
    }

    const accessToken = request.cookies.get("cf_access_token")?.value?.trim();
    if (!accessToken) {
        return buildLoginRedirect(request);
    }

    const supabaseUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL || "").replace(/\/+$/, "");
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "";

    if (!supabaseUrl || !anonKey) {
        return NextResponse.next();
    }

    const isAdminOrStaffRoute =
        pathname === "/admin" ||
        pathname.startsWith("/admin/") ||
        pathname === "/staff" ||
        pathname.startsWith("/staff/");

    try {
        // Verify JWT authenticity against Supabase Auth
        const userRes = await fetch(`${supabaseUrl}/auth/v1/user`, {
            headers: {
                apikey: anonKey,
                Authorization: `Bearer ${accessToken}`,
            },
            cache: "no-store",
        });

        if (!userRes.ok) {
            return buildLoginRedirect(request, true);
        }

        const user = await userRes.json();
        if (!user?.id) {
            return buildLoginRedirect(request, true);
        }

        if ((pathname === "/waitlist" || pathname.startsWith("/waitlist/")) && !isPlatformFounder(user.email)) {
            const dashUrl = request.nextUrl.clone();
            dashUrl.pathname = "/dashboard";
            dashUrl.search = "";
            return NextResponse.redirect(dashUrl);
        }

        // Server-side RBAC check against club_members for admin routes and player isolation
        const restKey = serviceKey || anonKey;
        const restAuth = serviceKey ? serviceKey : accessToken;
        const memberRes = await fetch(
            `${supabaseUrl}/rest/v1/club_members?user_id=eq.${encodeURIComponent(
                user.id
            )}&select=club_id,role,page_permissions&limit=1`,
            {
                headers: {
                    apikey: restKey,
                    Authorization: `Bearer ${restAuth}`,
                },
                cache: "no-store",
            }
        );

        if (memberRes.ok) {
            const rows = await memberRes.json();
            const member = Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
            const roleClean = String(member?.role || "").trim().toLowerCase();
            const perms: string[] = Array.isArray(member?.page_permissions)
                ? member.page_permissions
                : [];

            // Isolate player accounts strictly to /player
            const isPlayerPortalPath =
                pathname === "/player" || pathname.startsWith("/player/");
            if (roleClean === "player" && !isPlayerPortalPath) {
                const playerUrl = request.nextUrl.clone();
                playerUrl.pathname = "/player";
                playerUrl.search = "";
                return NextResponse.redirect(playerUrl);
            }

            // Enforce server-side authorization on /admin and /staff
            if (isAdminOrStaffRoute) {
                const isManager = roleClean === "manager" || roleClean === "super admin";
                const requiredKey =
                    pathname === "/admin" || pathname.startsWith("/admin/")
                        ? "admin"
                        : "staff";
                if (!member || (!isManager && !perms.includes(requiredKey))) {
                    const dashUrl = request.nextUrl.clone();
                    dashUrl.pathname = roleClean === "player" ? "/player" : "/dashboard";
                    dashUrl.search = "";
                    return NextResponse.redirect(dashUrl);
                }
            }
        }
    } catch {
        // Fail closed on /admin and /staff if verification throws
        if (isAdminOrStaffRoute) {
            return buildLoginRedirect(request);
        }
    }

    return NextResponse.next();
}

export const config = {
    matcher: [
        "/waitlist",
        "/waitlist/:path*",
        "/admin/:path*",
        "/staff/:path*",
        "/finance/:path*",
        "/budgets/:path*",
        "/player-payments/:path*",
        "/dashboard/:path*",
        "/squad/:path*",
        "/matches/:path*",
        "/matchday-xi/:path*",
        "/training/:path*",
        "/league/:path*",
        "/league-setup/:path*",
        "/scout/:path*",
        "/opposition/:path*",
        "/analysis/:path*",
        "/recruitment/:path*",
        "/sponsors/:path*",
        "/inventory/:path*",
        "/documents/:path*",
        "/stats/:path*",
        "/onboarding/:path*",
        "/player",
        "/player/:path*",
    ],
};
