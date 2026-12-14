"use client";

import { useState, useEffect } from "react";
import { useAuth } from "@/context/auth-context";
import { canAccess } from "@/lib/permissions";
import { usePathname, useRouter } from "next/navigation";
import { Lock } from "lucide-react";

interface PageGuardProps {
    children: React.ReactNode;
}

/**
 * Enforces fail-closed RBAC on workspace & admin pages.
 */
export function PageGuard({ children }: PageGuardProps) {
    const { user, role, pagePermissions, isLoading } = useAuth();
    const pathname = usePathname();
    const router = useRouter();
    const [isMounted, setIsMounted] = useState(false);

    useEffect(() => {
        setIsMounted(true);
    }, []);

    useEffect(() => {
        if (!isMounted || isLoading) return;
        if (!user) {
            router.replace("/login");
            return;
        }
        const cleanRole = (role || "").trim().toLowerCase();
        if (cleanRole === "player" && pathname !== "/player" && !pathname.startsWith("/player/")) {
            router.replace("/player");
        }
    }, [isMounted, isLoading, user, role, pathname, router]);

    // While auth is hydrating, render nothing (fail-closed — never flash restricted content)
    if (!isMounted || (isLoading && !role)) return null;
    if (!user) return null;

    if (!canAccess(pathname, role, pagePermissions)) {
        return (
            <div className="flex flex-col items-center justify-center min-h-[60vh] text-center px-4">
                <div className="h-16 w-16 rounded-full bg-slate-100 flex items-center justify-center mb-4">
                    <Lock className="h-8 w-8 text-slate-400" />
                </div>
                <h2 className="text-xl font-bold text-slate-800 mb-2">Access Restricted</h2>
                <p className="text-slate-500 max-w-sm">
                    You don&apos;t have permission to view this section. Contact your club manager to request access.
                </p>
            </div>
        );
    }

    return <>{children}</>;
}
