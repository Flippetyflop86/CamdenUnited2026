import crypto from "crypto";
import { User } from "@supabase/supabase-js";
import { getServerSupabase } from "@/lib/supabase";

export const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidUuid(value: unknown): value is string {
    return typeof value === "string" && UUID_REGEX.test(value.trim());
}

/**
 * Constant-time bearer secret check for scheduled cron jobs.
 * Never trusts spoofable `x-vercel-cron` headers.
 */
export function isAuthorizedCronRequest(request: Request): boolean {
    const cronSecret = process.env.CRON_SECRET;
    const authHeader = request.headers.get("authorization") || "";

    if (cronSecret && cronSecret.length >= 12) {
        const expected = `Bearer ${cronSecret}`;
        const a = Buffer.from(authHeader, "utf8");
        const b = Buffer.from(expected, "utf8");
        if (a.length !== b.length) return false;
        try {
            return crypto.timingSafeEqual(a, b);
        } catch {
            return false;
        }
    }

    // In local development without CRON_SECRET set, allow local testing only
    return process.env.NODE_ENV !== "production" && !authHeader;
}

/**
 * Validates the Origin header against an explicit allowlist so attacker-controlled
 * `Origin: https://evil.com` headers can never cause open redirects in Stripe or emails.
 */
export function getSafeSiteOrigin(request?: Request | null): string {
    const configured = (process.env.NEXT_PUBLIC_SITE_URL || "https://www.clubflow.org.uk")
        .trim()
        .replace(/\/+$/, "");

    if (!request) return configured;

    const rawOrigin = (request.headers.get("origin") || "").trim().replace(/\/+$/, "");
    if (!rawOrigin) return configured;

    try {
        const parsed = new URL(rawOrigin);
        const host = parsed.hostname.toLowerCase();
        if (
            parsed.protocol === "https:" &&
            (host === "clubflow.org.uk" ||
                host === "www.clubflow.org.uk" ||
                rawOrigin === configured)
        ) {
            return `${parsed.protocol}//${parsed.host}`;
        }
        if (
            process.env.NODE_ENV !== "production" &&
            (host === "localhost" || host === "127.0.0.1")
        ) {
            return `${parsed.protocol}//${parsed.host}`;
        }
    } catch {
        // Ignore malformed Origin header
    }

    return configured;
}

export async function verifyBearerUser(
    request: Request
): Promise<{ ok: true; user: User; token: string } | { ok: false; status: number; error: string }> {
    const authHeader = request.headers.get("authorization") || "";
    const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
    if (!token) {
        return { ok: false, status: 401, error: "Unauthorized: Missing authentication token" };
    }

    const supabase = getServerSupabase();
    const {
        data: { user },
        error,
    } = await supabase.auth.getUser(token);

    if (error || !user) {
        return { ok: false, status: 401, error: "Unauthorized: Invalid or expired session" };
    }

    return { ok: true, user, token };
}

/**
 * Salted scrypt KDF hashing for Player Portal PINs (`scrypt$<saltHex>$<hashHex>`).
 */
export function hashPlayerPin(pin: string): string {
    const cleanPin = String(pin || "").trim();
    const salt = crypto.randomBytes(16).toString("hex");
    const derived = crypto.scryptSync(cleanPin, salt, 64).toString("hex");
    return `scrypt$${salt}$${derived}`;
}

/**
 * Constant-time verification supporting both salted `scrypt$...` hashes and
 * legacy 64-char SHA-256 hex hashes (indicating `needsRehash: true` for transparent upgrade).
 */
export function verifyPlayerPin(
    pin: string,
    storedHash: string | null | undefined
): { valid: boolean; needsRehash: boolean } {
    const cleanPin = String(pin || "").trim();
    const rawStored = String(storedHash || "").trim();
    if (!cleanPin || !rawStored) {
        return { valid: false, needsRehash: false };
    }

    if (rawStored.startsWith("scrypt$")) {
        const parts = rawStored.split("$");
        if (parts.length !== 3) return { valid: false, needsRehash: false };
        const [, salt, expectedHex] = parts;
        if (!salt || !/^[0-9a-f]{128}$/i.test(expectedHex)) {
            return { valid: false, needsRehash: false };
        }
        try {
            const candidate = crypto.scryptSync(cleanPin, salt, 64);
            const expected = Buffer.from(expectedHex, "hex");
            if (candidate.length !== expected.length) return { valid: false, needsRehash: false };
            return {
                valid: crypto.timingSafeEqual(candidate, expected),
                needsRehash: false,
            };
        } catch {
            return { valid: false, needsRehash: false };
        }
    }

    // Legacy 64-char SHA-256 hex digest fallback (auto-upgraded to scrypt on match)
    if (/^[0-9a-f]{64}$/i.test(rawStored)) {
        const candidateHex = crypto.createHash("sha256").update(cleanPin).digest("hex");
        try {
            const match = crypto.timingSafeEqual(
                Buffer.from(candidateHex, "hex"),
                Buffer.from(rawStored, "hex")
            );
            return { valid: match, needsRehash: match };
        } catch {
            return { valid: false, needsRehash: false };
        }
    }

    return { valid: false, needsRehash: false };
}
