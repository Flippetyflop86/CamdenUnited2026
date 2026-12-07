"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { useAuth } from "@/context/auth-context";
import { useClub } from "@/context/club-context";
import { trackWeeklyActiveClub, captureAttributionFromUrl } from "@/lib/analytics";

export function trackTelemetryEvent(
    name: string,
    extra?: { path?: string; clubId?: string | null; userId?: string | null; message?: string }
) {
    if (typeof window === "undefined") return;
    try {
        const body = JSON.stringify({
            type: "event",
            name,
            path: extra?.path || window.location.pathname,
            clubId: extra?.clubId ?? undefined,
            userId: extra?.userId ?? undefined,
            message: extra?.message,
        });
        if (navigator.sendBeacon) {
            navigator.sendBeacon("/api/telemetry", new Blob([body], { type: "application/json" }));
        } else {
            fetch("/api/telemetry", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body,
                keepalive: true,
            }).catch(() => {});
        }
    } catch {}
}

export function reportClientCrash(
    name: string,
    err: unknown,
    extra?: { path?: string; clubId?: string | null; userId?: string | null }
) {
    if (typeof window === "undefined") return;
    try {
        const message = err instanceof Error ? err.message : String(err || "Unknown client error");
        const stack = err instanceof Error ? err.stack : undefined;
        fetch("/api/telemetry", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                type: "crash",
                name,
                path: extra?.path || window.location.pathname,
                clubId: extra?.clubId ?? undefined,
                userId: extra?.userId ?? undefined,
                message,
                stack,
            }),
            keepalive: true,
        }).catch(() => {});
    } catch {}
}

export function AppTelemetry() {
    const pathname = usePathname();
    const { user, clubId, role } = useAuth();
    const { settings, isLoaded } = useClub();
    const lastTrackedPathRef = useRef<string | null>(null);

    useEffect(() => {
        captureAttributionFromUrl();
        if (!pathname || lastTrackedPathRef.current === pathname) return;
        lastTrackedPathRef.current = pathname;
        trackTelemetryEvent("page_view", {
            path: pathname,
            clubId,
            userId: user?.id,
        });
    }, [pathname, clubId, user?.id]);

    useEffect(() => {
        if (!clubId || !user?.id || !isLoaded) return;
        trackWeeklyActiveClub({
            clubId,
            userId: user.id,
            role,
            isOnboarded: settings.isOnboarded,
        });
    }, [clubId, user?.id, role, isLoaded, settings.isOnboarded]);

    useEffect(() => {
        const onError = (event: ErrorEvent) => {
            reportClientCrash("window_error", event.error || event.message, {
                clubId,
                userId: user?.id,
            });
        };

        const onUnhandledRejection = (event: PromiseRejectionEvent) => {
            reportClientCrash("unhandled_rejection", event.reason, {
                clubId,
                userId: user?.id,
            });
        };

        window.addEventListener("error", onError);
        window.addEventListener("unhandledrejection", onUnhandledRejection);
        return () => {
            window.removeEventListener("error", onError);
            window.removeEventListener("unhandledrejection", onUnhandledRejection);
        };
    }, [clubId, user?.id]);

    return null;
}
