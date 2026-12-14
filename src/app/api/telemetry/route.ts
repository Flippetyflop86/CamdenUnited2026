import { NextResponse } from "next/server";
import { sendEmail, isEmailConfigured } from "@/lib/email-service";

const FORBIDDEN_PII_KEY_PATTERN =
    /^(email|e_mail|password|pass|first_?name|last_?name|full_?name|player_?name|manager_?name|display_?name|phone|mobile|mobile_?number|dob|date_?of_?birth|birth_?date|address|postcode|emergency_?contact)$/i;

function scrubServerProperties(raw: unknown): Record<string, unknown> {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
    const safe: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
        if (!key || FORBIDDEN_PII_KEY_PATTERN.test(key)) continue;
        if (val === null || typeof val === "boolean" || typeof val === "number") {
            safe[key] = val;
        } else if (typeof val === "string") {
            if (val.includes("@") && /\S+@\S+\.\S+/.test(val)) continue;
            safe[key] = val.slice(0, 200);
        } else if (Array.isArray(val)) {
            safe[key] = val
                .filter((v) => typeof v === "string" || typeof v === "number")
                .map((v) => String(v).slice(0, 100))
                .slice(0, 25);
        }
    }
    return safe;
}

async function forwardToMixpanel(params: {
    event: string;
    distinctId: string;
    anonId?: string;
    userId?: string;
    clubId?: string;
    insertId?: string;
    path: string;
    userAgent?: string;
    properties: Record<string, unknown>;
}): Promise<boolean> {
    const token = process.env.MIXPANEL_TOKEN || process.env.NEXT_PUBLIC_MIXPANEL_TOKEN;
    if (!token) return false;

    const rawHost =
        process.env.MIXPANEL_API_HOST ||
        process.env.NEXT_PUBLIC_MIXPANEL_API_HOST ||
        "https://api-eu.mixpanel.com";
    const apiHost = rawHost.replace(/\/+$/, "");

    const eventPayload = [
        {
            event: params.event,
            properties: {
                token,
                distinct_id: params.distinctId,
                ...(params.anonId ? { $anon_id: params.anonId } : {}),
                ...(params.userId ? { $user_id: params.userId } : {}),
                ...(params.insertId ? { $insert_id: params.insertId } : {}),
                ...(params.clubId
                    ? {
                          club_id: params.clubId,
                          $groups: { club_id: params.clubId },
                      }
                    : {}),
                time: Math.floor(Date.now() / 1000),
                current_path: params.path,
                ...(params.userAgent ? { $browser_agent: params.userAgent } : {}),
                ...params.properties,
            },
        },
    ];

    try {
        const res = await fetch(`${apiHost}/track?verbose=0`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Accept: "text/plain",
            },
            body: JSON.stringify(eventPayload),
        });

        // Update Mixpanel Club Group profile on key club milestones & weekly active club pings
        if (
            params.clubId &&
            (params.event === "club_weekly_active" ||
                params.event === "onboarding_completed" ||
                params.event === "first_value_action")
        ) {
            const groupUpdate = [
                {
                    $token: token,
                    $group_key: "club_id",
                    $group_id: params.clubId,
                    $set: {
                        last_active_at: new Date().toISOString(),
                        last_active_week: params.properties.iso_year_week || undefined,
                        ...(params.event === "onboarding_completed"
                            ? { onboarding_completed: true, onboarding_completed_at: new Date().toISOString() }
                            : {}),
                        ...(params.event === "first_value_action"
                            ? { first_value_action_completed: true, first_value_action_type: params.properties.action_type }
                            : {}),
                    },
                },
            ];
            fetch(`${apiHost}/groups`, {
                method: "POST",
                headers: { "Content-Type": "application/json", Accept: "text/plain" },
                body: JSON.stringify(groupUpdate),
            }).catch(() => {});
        }

        return res.ok;
    } catch {
        return false;
    }
}

export async function POST(request: Request) {
    try {
        const body = await request.json().catch(() => ({}));
        const type = String(body.type || "event").slice(0, 32);
        const name = String(body.name || "unknown").slice(0, 120);
        const path = String(body.path || "/").slice(0, 240);
        const message = body.message ? String(body.message).slice(0, 1500) : undefined;
        const stack = body.stack ? String(body.stack).slice(0, 2000) : undefined;
        const clubId = body.clubId ? String(body.clubId).slice(0, 64) : undefined;
        const userId = body.userId ? String(body.userId).slice(0, 64) : undefined;
        const anonId = body.anonId ? String(body.anonId).slice(0, 64) : undefined;
        const insertId = body.insertId ? String(body.insertId).slice(0, 64) : undefined;
        const userAgent = request.headers.get("user-agent")?.slice(0, 200);
        const safeProperties = scrubServerProperties(body.properties);

        const payload = {
            ts: new Date().toISOString(),
            type,
            name,
            path,
            clubId,
            userId,
            ...(Object.keys(safeProperties).length > 0 ? { properties: safeProperties } : {}),
            ...(message ? { message } : {}),
            userAgent,
        };

        if (type === "crash") {
            console.error("[ClubFlow Crash]", JSON.stringify({ ...payload, stack }));

            const alertTo = process.env.CRASH_ALERT_EMAIL || process.env.FEEDBACK_EMAIL || "info@clubflow.org.uk";
            if (alertTo) {
                await sendEmail({
                    to: alertTo,
                    subject: `[ClubFlow Crash] ${name} on ${path}`,
                    text: `Timestamp: ${payload.ts}\nPath: ${path}\nClub ID: ${clubId || "N/A"}\nUser ID: ${userId || "N/A"}\n\nError:\n${message || "No message"}\n\nStack:\n${stack || "N/A"}`,
                }).catch(() => {});
            }
            return NextResponse.json({ ok: true });
        }

        if (type === "analytics") {
            const distinctId = userId || anonId || clubId || "anonymous";
            const mixpanelForwarded = await forwardToMixpanel({
                event: name,
                distinctId,
                anonId,
                userId,
                clubId,
                insertId,
                path,
                userAgent,
                properties: safeProperties,
            });
            console.log("[ClubFlow Analytics]", JSON.stringify({ ...payload, mixpanelForwarded }));
            return NextResponse.json({ ok: true, mixpanelForwarded });
        }

        console.log("[ClubFlow Telemetry]", JSON.stringify(payload));
        return NextResponse.json({ ok: true });
    } catch {
        return NextResponse.json({ ok: false }, { status: 400 });
    }
}
