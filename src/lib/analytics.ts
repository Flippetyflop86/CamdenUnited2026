"use client";

/**
 * ClubFlow Product & Onboarding Analytics
 *
 * Supports Mixpanel (via first-party `/api/telemetry` server ingestion proxy + optional `window.mixpanel`)
 * with strict UK GDPR PII scrubbing, step duration timers, event deduplication, and Weekly Active Club (WAC)
 * repeat engagement tracking.
 *
 * Required Environment Variables for live Mixpanel forwarding:
 * - `MIXPANEL_TOKEN` or `NEXT_PUBLIC_MIXPANEL_TOKEN`: Mixpanel Project Token
 * - `MIXPANEL_API_HOST` or `NEXT_PUBLIC_MIXPANEL_API_HOST` (optional): Defaults to `https://api-eu.mixpanel.com`
 */

export type ClubFlowAnalyticsEvent =
    | "signup_started"
    | "signup_completed"
    | "onboarding_started"
    | "club_profile_completed"
    | "role_selected"
    | "squad_setup_started"
    | "player_added"
    | "squad_setup_completed"
    | "weekly_schedule_completed"
    | "priorities_selected"
    | "dashboard_first_view"
    | "first_value_action"
    | "onboarding_step_skipped"
    | "onboarding_completed"
    | "onboarding_step_viewed"
    | "club_weekly_active"
    | "full_time_whistle_logged"
    | "weekly_training_one_tap_confirmed"
    | "social_graphic_exported";

const FORBIDDEN_PII_KEY_PATTERN =
    /^(email|e_mail|password|pass|first_?name|last_?name|full_?name|player_?name|manager_?name|display_?name|phone|mobile|mobile_?number|dob|date_?of_?birth|birth_?date|address|postcode|emergency_?contact)$/i;

const inMemoryOnceKeys = new Set<string>();
const stepStartTimestamps = new Map<string, number>();

const ANON_ID_STORAGE_KEY = "clubflow_analytics_anon_id";
const FIRST_TOUCH_ATTRIBUTION_KEY = "clubflow_first_touch_attribution";
const LAST_TOUCH_ATTRIBUTION_KEY = "clubflow_last_touch_attribution";

export interface AttributionParams {
    utm_source?: string;
    utm_medium?: string;
    utm_campaign?: string;
    utm_content?: string;
    utm_term?: string;
    creator_ref?: string;
    landing_path?: string;
}

/**
 * Captures UTM & Creator referral tags (`?utm_source=tiktok&utm_campaign=...&ref=...`)
 * on landing and stores both first-touch and latest-touch attribution for Mixpanel cohorts.
 */
export function captureAttributionFromUrl(): AttributionParams {
    if (typeof window === "undefined") return {};
    try {
        const params = new URLSearchParams(window.location.search);
        const found: AttributionParams = {};
        const utmSource = params.get("utm_source")?.trim();
        const utmMedium = params.get("utm_medium")?.trim();
        const utmCampaign = params.get("utm_campaign")?.trim();
        const utmContent = params.get("utm_content")?.trim();
        const utmTerm = params.get("utm_term")?.trim();
        const creatorRef = (params.get("ref") || params.get("creator") || params.get("via"))?.trim();

        if (utmSource) found.utm_source = utmSource.slice(0, 80);
        if (utmMedium) found.utm_medium = utmMedium.slice(0, 80);
        if (utmCampaign) found.utm_campaign = utmCampaign.slice(0, 120);
        if (utmContent) found.utm_content = utmContent.slice(0, 120);
        if (utmTerm) found.utm_term = utmTerm.slice(0, 80);
        if (creatorRef) found.creator_ref = creatorRef.slice(0, 80);

        if (Object.keys(found).length > 0) {
            found.landing_path = window.location.pathname.slice(0, 120);
            localStorage.setItem(LAST_TOUCH_ATTRIBUTION_KEY, JSON.stringify(found));
            if (!localStorage.getItem(FIRST_TOUCH_ATTRIBUTION_KEY)) {
                localStorage.setItem(FIRST_TOUCH_ATTRIBUTION_KEY, JSON.stringify(found));
            }
            return found;
        }
    } catch {}
    return getStoredAttribution();
}

export function getStoredAttribution(): AttributionParams {
    if (typeof window === "undefined") return {};
    try {
        const firstRaw = localStorage.getItem(FIRST_TOUCH_ATTRIBUTION_KEY);
        const lastRaw = localStorage.getItem(LAST_TOUCH_ATTRIBUTION_KEY);
        const first = firstRaw ? (JSON.parse(firstRaw) as AttributionParams) : {};
        const last = lastRaw ? (JSON.parse(lastRaw) as AttributionParams) : {};
        return { ...first, ...last };
    } catch {
        return {};
    }
}

function generateRandomId(): string {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
        return crypto.randomUUID();
    }
    return `cf_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export function getAnonymousDistinctId(): string {
    if (typeof window === "undefined") return "server";
    try {
        const existing = localStorage.getItem(ANON_ID_STORAGE_KEY);
        if (existing) return existing;
        const created = generateRandomId();
        localStorage.setItem(ANON_ID_STORAGE_KEY, created);
        return created;
    } catch {
        return generateRandomId();
    }
}

/**
 * Computes ISO-8601 Year-Week string (e.g. "2026-W50") for Weekly Active Club (WAC) cohorting.
 */
export function getIsoYearWeek(date: Date = new Date()): string {
    const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
    const dayNum = d.getUTCDay() || 7;
    d.setUTCDate(d.getUTCDate() + 4 - dayNum);
    const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
    const weekNo = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
    return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, "0")}`;
}

/**
 * Strips any personal/sensitive fields so player names, emails, DOBs, or phone numbers
 * are never sent to Mixpanel or telemetry logs.
 */
export function sanitizeAnalyticsProperties(
    raw?: Record<string, unknown>
): Record<string, string | number | boolean | string[] | null> {
    if (!raw) return {};
    const clean: Record<string, string | number | boolean | string[] | null> = {};
    for (const [key, val] of Object.entries(raw)) {
        if (!key || FORBIDDEN_PII_KEY_PATTERN.test(key)) continue;
        if (val === undefined) continue;
        if (val === null || typeof val === "boolean" || typeof val === "number") {
            clean[key] = val;
        } else if (typeof val === "string") {
            // Guard against accidental email strings in generic values
            if (val.includes("@") && /\S+@\S+\.\S+/.test(val)) continue;
            clean[key] = val.slice(0, 200);
        } else if (Array.isArray(val)) {
            clean[key] = val
                .filter((item) => typeof item === "string" || typeof item === "number")
                .map((item) => String(item).slice(0, 100))
                .slice(0, 25);
        }
    }
    return clean;
}

/**
 * Starts (or resets) a duration timer for an onboarding step so we can measure
 * which steps take longest and where friction occurs.
 */
export function startOnboardingStepTimer(stepKey: string) {
    stepStartTimestamps.set(stepKey, Date.now());
}

/**
 * Returns elapsed seconds spent on a step (if started), capped cleanly.
 */
export function getOnboardingStepDurationSeconds(stepKey: string): number | undefined {
    const started = stepStartTimestamps.get(stepKey);
    if (!started) return undefined;
    const elapsedSec = Math.max(0, Math.round(((Date.now() - started) / 1000) * 10) / 10);
    return Math.min(elapsedSec, 7200);
}

export interface TrackEventOptions {
    clubId?: string | null;
    userId?: string | null;
    properties?: Record<string, unknown>;
    /**
     * Optional deduplication key.
     * - `scope: "session"` prevents duplicate firing within the current browser tab session.
     * - `scope: "persistent"` prevents duplicate firing permanently for that key on this browser (e.g. `dashboard_first_view:<clubId>`).
     */
    onceKey?: string;
    onceScope?: "session" | "persistent";
}

function checkAndMarkOnce(onceKey: string, scope: "session" | "persistent"): boolean {
    const fullKey = `cf_analytics_once_${scope}_${onceKey}`;
    if (inMemoryOnceKeys.has(fullKey)) return true;

    if (typeof window !== "undefined") {
        try {
            const storage = scope === "persistent" ? window.localStorage : window.sessionStorage;
            if (storage.getItem(fullKey) === "1") {
                inMemoryOnceKeys.add(fullKey);
                return true;
            }
            storage.setItem(fullKey, "1");
        } catch {}
    }

    inMemoryOnceKeys.add(fullKey);
    return false;
}

export function trackAnalyticsEvent(event: ClubFlowAnalyticsEvent, options?: TrackEventOptions): boolean {
    if (typeof window === "undefined") return false;

    if (options?.onceKey) {
        const alreadyFired = checkAndMarkOnce(options.onceKey, options.onceScope || "session");
        if (alreadyFired) return false;
    }

    const anonId = getAnonymousDistinctId();
    const attributionProps = sanitizeAnalyticsProperties(getStoredAttribution() as Record<string, unknown>);
    const safeProps = sanitizeAnalyticsProperties(options?.properties);
    const isoWeek = getIsoYearWeek();
    const insertId = generateRandomId();
    const pathname = window.location.pathname;

    const enrichedProps = {
        ...attributionProps,
        ...safeProps,
        iso_year_week: isoWeek,
        viewport_type: window.innerWidth < 768 ? "mobile" : "desktop",
        path: pathname,
    };

    // Expose sanitized event in debug ring buffer for non-invasive E2E verification
    try {
        const w = window as unknown as { __CLUBFLOW_ANALYTICS_QUEUE__?: Array<Record<string, unknown>> };
        if (!Array.isArray(w.__CLUBFLOW_ANALYTICS_QUEUE__)) {
            w.__CLUBFLOW_ANALYTICS_QUEUE__ = [];
        }
        w.__CLUBFLOW_ANALYTICS_QUEUE__.push({
            event,
            clubId: options?.clubId || null,
            userId: options?.userId || null,
            properties: enrichedProps,
            ts: new Date().toISOString(),
        });
        if (w.__CLUBFLOW_ANALYTICS_QUEUE__.length > 50) {
            w.__CLUBFLOW_ANALYTICS_QUEUE__.shift();
        }
    } catch {}

    // Forward to global Mixpanel JS SDK if present on window
    try {
        const w = window as unknown as {
            mixpanel?: {
                identify?: (id: string) => void;
                track?: (ev: string, props?: Record<string, unknown>) => void;
                set_group?: (groupKey: string, groupId: string) => void;
            };
        };
        if (w.mixpanel?.track) {
            if (options?.userId && w.mixpanel.identify) {
                w.mixpanel.identify(options.userId);
            }
            if (options?.clubId && w.mixpanel.set_group) {
                w.mixpanel.set_group("club_id", options.clubId);
            }
            w.mixpanel.track(event, {
                ...enrichedProps,
                ...(options?.clubId ? { club_id: options.clubId } : {}),
            });
        }
    } catch {}

    // Send via first-party `/api/telemetry` endpoint (forwards server-side to Mixpanel HTTP Ingestion API)
    try {
        const payload = JSON.stringify({
            type: "analytics",
            name: event,
            path: pathname,
            clubId: options?.clubId || undefined,
            userId: options?.userId || undefined,
            anonId,
            insertId,
            properties: enrichedProps,
        });

        if (navigator.sendBeacon) {
            navigator.sendBeacon("/api/telemetry", new Blob([payload], { type: "application/json" }));
        } else {
            fetch("/api/telemetry", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: payload,
                keepalive: true,
            }).catch(() => {});
        }
    } catch {}

    return true;
}

/**
 * Tracks Weekly Active Clubs (WAC) and repeat weekly club engagement.
 * Fires at most once per (clubId, ISO week) and records how many distinct weeks
 * this club has been active on this device + whether it is a returning club.
 */
export function trackWeeklyActiveClub(params: {
    clubId: string;
    userId?: string | null;
    role?: string | null;
    isOnboarded?: boolean;
}) {
    if (typeof window === "undefined" || !params.clubId) return;
    const isoWeek = getIsoYearWeek();
    const historyKey = `clubflow_wac_weeks_${params.clubId}`;
    let activeWeeks: string[] = [];

    try {
        const raw = localStorage.getItem(historyKey);
        if (raw) {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed)) {
                activeWeeks = parsed.filter((w) => typeof w === "string");
            }
        }
    } catch {}

    const alreadyRecordedWeek = activeWeeks.includes(isoWeek);
    if (!alreadyRecordedWeek) {
        activeWeeks = [...activeWeeks.slice(-51), isoWeek];
        try {
            localStorage.setItem(historyKey, JSON.stringify(activeWeeks));
        } catch {}
    }

    trackAnalyticsEvent("club_weekly_active", {
        clubId: params.clubId,
        userId: params.userId,
        onceKey: `wac_${params.clubId}_${isoWeek}`,
        onceScope: "persistent",
        properties: {
            role: params.role || "member",
            is_onboarded: Boolean(params.isOnboarded),
            active_weeks_count: activeWeeks.length,
            is_repeat_weekly_club: activeWeeks.length > 1,
        },
    });
}
