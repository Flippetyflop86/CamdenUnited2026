"use client";

import { useState, useEffect } from "react";
import Image from "next/image";
import { supabase } from "@/lib/supabase";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
    Card,
    CardContent,
    CardDescription,
    CardFooter,
    CardHeader,
    CardTitle,
} from "@/components/ui/card";
import {
    AlertCircle,
    ArrowRight,
    CheckCircle2,
    Eye,
    EyeOff,
    Sparkles,
} from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import Link from "next/link";
import {
    trackAnalyticsEvent,
    startOnboardingStepTimer,
    getOnboardingStepDurationSeconds,
} from "@/lib/analytics";

export default function SignupPage() {
    // Waitlist fields (default mode ahead of January 2027 launch)
    const [clubName, setClubName] = useState("");
    const [managerName, setManagerName] = useState("");
    const [role, setRole] = useState("Manager");
    const [email, setEmail] = useState("");
    const [contactHandle, setContactHandle] = useState("");
    const [leagueUrl, setLeagueUrl] = useState("");
    const [founderMessage, setFounderMessage] = useState("");
    const [followUpNote, setFollowUpNote] = useState("");
    const [selectedTopics, setSelectedTopics] = useState<string[]>([]);
    const [followUpSending, setFollowUpSending] = useState(false);
    const [followUpSent, setFollowUpSent] = useState(false);

    const WAITLIST_QUICK_TOPICS = [
        "🔍 Send our next opponent's scouting card",
        "📲 Chasing weekly WhatsApp availability",
        "💷 Collecting match subs & fines",
        "📋 Managing player pay / weekly budget",
        "🏟️ Multi-team club setup (Firsts / Reserves / Youth)",
    ];

    const toggleTopic = (topic: string) => {
        setSelectedTopics((prev) =>
            prev.includes(topic) ? prev.filter((t) => t !== topic) : [...prev, topic]
        );
    };
    const [honeypotWebsite, setHoneypotWebsite] = useState("");
    const [claimId, setClaimId] = useState("");
    const [refSource, setRefSource] = useState("");
    const [waitlistSubmitted, setWaitlistSubmitted] = useState(false);
    const [waitlistEmailSent, setWaitlistEmailSent] = useState(false);

    // Private Founder Invite account-creation mode (?founder_invite=clubflow2027)
    const [isFounderInviteMode, setIsFounderInviteMode] = useState(false);
    const [password, setPassword] = useState("");
    const [confirmPassword, setConfirmPassword] = useState("");
    const [showPassword, setShowPassword] = useState(false);

    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState("");
    const [hasTrackedStart, setHasTrackedStart] = useState(false);
    const [claimBannerClub, setClaimBannerClub] = useState<string | null>(null);
    const router = useRouter();

    useEffect(() => {
        if (typeof window === "undefined") return;
        try {
            const params = new URLSearchParams(window.location.search);
            const prefillClub = params.get("club")?.trim();
            const claimParam = params.get("claim")?.trim();
            const inviteKey = params.get("founder_invite")?.trim();
            const refParam =
                params.get("ref")?.trim() ||
                params.get("src")?.trim() ||
                params.get("utm_source")?.trim() ||
                sessionStorage.getItem("clubflow_ref_source") ||
                "";

            if (refParam) {
                setRefSource(refParam);
                sessionStorage.setItem("clubflow_ref_source", refParam);
            }
            if (prefillClub) {
                setClubName(prefillClub);
            }
            if (inviteKey && prefillClub) {
                fetch(
                    `/api/public/waitlist?verify_invite=${encodeURIComponent(
                        inviteKey
                    )}&club=${encodeURIComponent(prefillClub)}`
                )
                    .then((r) => r.json())
                    .then((d) => {
                        if (d?.valid === true) {
                            setIsFounderInviteMode(true);
                        }
                    })
                    .catch(() => {});
            }
            if (claimParam) {
                setClaimId(claimParam);
                setClaimBannerClub(prefillClub || "your club");
                const cachedRaw = localStorage.getItem("clubflow_claimed_preview");
                const cachedParsed = cachedRaw ? JSON.parse(cachedRaw) : null;
                if (cachedParsed && cachedParsed.id === claimParam) {
                    if (cachedParsed.clubName) {
                        setClubName(cachedParsed.clubName);
                        setClaimBannerClub(cachedParsed.clubName);
                    }
                    if (cachedParsed.leagueUrl) {
                        setLeagueUrl(cachedParsed.leagueUrl);
                    }
                } else {
                    fetch(`/api/public/club-preview/${encodeURIComponent(claimParam)}`)
                        .then((r) => r.json())
                        .then((d) => {
                            if (d?.success && d?.preview) {
                                localStorage.setItem(
                                    "clubflow_claimed_preview",
                                    JSON.stringify(d.preview)
                                );
                                if (d.preview.clubName) {
                                    setClubName(d.preview.clubName);
                                    setClaimBannerClub(d.preview.clubName);
                                }
                                if (d.preview.leagueUrl) {
                                    setLeagueUrl(d.preview.leagueUrl);
                                }
                            }
                        })
                        .catch(() => {});
                }
            }
        } catch {}
    }, []);

    const handleFormEngagement = () => {
        if (hasTrackedStart) return;
        setHasTrackedStart(true);
        startOnboardingStepTimer("signup");
        trackAnalyticsEvent("signup_started", {
            onceKey: "signup_started",
            onceScope: "session",
        });
    };

    const handleWaitlistSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setIsLoading(true);
        setError("");

        if (!clubName.trim()) {
            setError("Please enter your club name.");
            setIsLoading(false);
            return;
        }
        if (!email.trim() || !email.includes("@")) {
            setError("Please enter a valid email address.");
            setIsLoading(false);
            return;
        }

        try {
            const res = await fetch("/api/public/waitlist", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    clubName: clubName.trim(),
                    name: managerName.trim(),
                    role,
                    email: email.trim(),
                    contactHandle: contactHandle.trim() || undefined,
                    leagueUrl: leagueUrl.trim() || undefined,
                    message: founderMessage.trim() || undefined,
                    website: honeypotWebsite || undefined,
                    claimPreviewId: claimId || undefined,
                    ref: refSource || undefined,
                    referrer: typeof document !== "undefined" ? document.referrer : undefined,
                }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok || !data?.success) {
                throw new Error(data?.error || "Could not join waitlist right now.");
            }
            if (founderMessage.trim()) {
                setFollowUpSent(true);
            }
            setWaitlistEmailSent(Boolean(data?.emailSent));
            setWaitlistSubmitted(true);
        } catch (err: any) {
            setError(err?.message || "Could not join waitlist right now.");
        } finally {
            setIsLoading(false);
        }
    };

    const handleSendFollowUpMessage = async (e: React.FormEvent) => {
        e.preventDefault();
        const combinedParts: string[] = [];
        if (selectedTopics.length > 0) {
            combinedParts.push(`Priorities: ${selectedTopics.join(" • ")}`);
        }
        if (followUpNote.trim()) {
            combinedParts.push(followUpNote.trim());
        }
        const finalMessage = combinedParts.join("\n");
        if (!finalMessage) {
            setError("Tap a priority chip or drop your league & division first.");
            return;
        }
        setFollowUpSending(true);
        setError("");
        try {
            const res = await fetch("/api/public/waitlist", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    clubName: clubName.trim(),
                    name: managerName.trim() || undefined,
                    role,
                    email: email.trim(),
                    leagueUrl: leagueUrl.trim() || undefined,
                    message: finalMessage,
                    isFollowUpMessage: true,
                    website: honeypotWebsite || undefined,
                    claimPreviewId: claimId || undefined,
                    ref: refSource || "post-waitlist-preview-request",
                }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok || !data?.success) {
                throw new Error(data?.error || "Could not send request right now.");
            }
            setFollowUpSent(true);
            setFollowUpNote("");
            setSelectedTopics([]);
        } catch (err: any) {
            setError(err?.message || "Could not send request right now.");
        } finally {
            setFollowUpSending(false);
        }
    };

    const tryReprovisionDeletedAccount = async (): Promise<boolean> => {
        const { data: signInData, error: signInErr } = await supabase.auth.signInWithPassword({
            email: email.trim(),
            password,
        });

        if (signInErr || !signInData.session) {
            return false;
        }

        await supabase.auth.updateUser({
            data: { club_name: clubName.trim() },
        });

        const syncRes = await fetch("/api/auth/sync", {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${signInData.session.access_token}`,
            },
            body: JSON.stringify({
                clubName: clubName.trim(),
                provisionIfOrphaned: true,
            }),
        });

        if (syncRes.ok) {
            const syncData = await syncRes.json();
            if (syncData.membership?.club_id) {
                try {
                    localStorage.setItem(
                        "clubflow_cache_clubId",
                        JSON.stringify(syncData.membership.club_id)
                    );
                } catch {}
                window.location.href = syncData.provisionedNewClub ? "/onboarding" : "/dashboard";
                return true;
            }
        }
        return false;
    };

    const handleFounderInviteSignup = async (e: React.FormEvent) => {
        e.preventDefault();
        setIsLoading(true);
        setError("");

        if (!clubName.trim()) {
            setError("Please enter a name for your Club.");
            setIsLoading(false);
            return;
        }
        if (password !== confirmPassword) {
            setError("Passwords do not match.");
            setIsLoading(false);
            return;
        }

        try {
            const { data, error: signupError } = await supabase.auth.signUp({
                email: email.trim(),
                password,
                options: {
                    data: {
                        club_name: clubName.trim(),
                    },
                },
            });

            if (signupError) {
                if (signupError.message?.toLowerCase().includes("already registered")) {
                    const recovered = await tryReprovisionDeletedAccount();
                    if (recovered) return;
                }
                throw signupError;
            }

            if (data.user && data.user.identities && data.user.identities.length === 0) {
                const recovered = await tryReprovisionDeletedAccount();
                if (recovered) return;

                setError(
                    "An account with this email already exists. Please sign in with your existing password."
                );
                setIsLoading(false);
                return;
            }

            if (data.session) {
                let syncedClubId: string | null = null;
                let provisionedNew = true;
                try {
                    const syncRes = await fetch("/api/auth/sync", {
                        method: "POST",
                        headers: {
                            "Content-Type": "application/json",
                            Authorization: `Bearer ${data.session.access_token}`,
                        },
                        body: JSON.stringify({
                            clubName: clubName.trim(),
                            provisionIfOrphaned: true,
                            sendWelcome: true,
                        }),
                    });
                    if (syncRes.ok) {
                        const syncJson = await syncRes.json();
                        syncedClubId = syncJson?.membership?.club_id || null;
                        if (syncJson?.alreadyExisted) {
                            provisionedNew = false;
                        }
                        if (syncedClubId) {
                            localStorage.setItem(
                                "clubflow_cache_clubId",
                                JSON.stringify(syncedClubId)
                            );
                        }
                    }
                } catch {}

                trackAnalyticsEvent("signup_completed", {
                    clubId: syncedClubId,
                    userId: data.user?.id,
                    onceKey: `signup_completed_${data.user?.id || "session"}`,
                    onceScope: "session",
                    properties: {
                        has_immediate_session: true,
                        step_duration_seconds: getOnboardingStepDurationSeconds("signup"),
                    },
                });
                window.location.href = provisionedNew ? "/onboarding" : "/dashboard";
            } else {
                alert("Success! Please check your email to confirm your account, then log in.");
                router.push("/login");
            }
        } catch (err: any) {
            setError(err.message || "Failed to create account");
        } finally {
            setIsLoading(false);
        }
    };

    return (
        <div className="min-h-screen bg-[#060911] relative overflow-hidden flex flex-col items-center justify-center p-4 sm:p-6">
            <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(225,29,72,0.14),transparent_58%)]" />
            <div className="relative z-10 w-full max-w-md space-y-6">
                <div className="flex flex-col items-center justify-center text-center">
                    <Link href="/" className="mb-3">
                        <div className="w-16 h-16 rounded-2xl overflow-hidden border border-white/15 shadow-xl bg-[#0B101D] flex items-center justify-center">
                            <Image
                                src="/clubflow-logo.png"
                                alt="ClubFlow"
                                width={64}
                                height={64}
                                priority
                                className="w-full h-full object-cover"
                            />
                        </div>
                    </Link>

                    {!isFounderInviteMode && (
                        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-red-500/15 border border-red-500/30 text-red-300 text-[11px] font-extrabold uppercase tracking-wider mb-2.5">
                            <Sparkles className="h-3 w-3 text-red-400" />
                            <span>Official Launch • January 2027</span>
                        </div>
                    )}

                    <h1 className="text-2xl sm:text-3xl font-black text-white tracking-tight">
                        {isFounderInviteMode
                            ? clubName.trim()
                                ? `Set up ${clubName.trim()}`
                                : "Set up your club on ClubFlow"
                            : clubName.trim()
                              ? `Reserve ${clubName.trim()} for January`
                              : "Join the January Launch Waitlist"}
                    </h1>
                    <p className="text-slate-400 mt-1.5 text-sm max-w-sm leading-relaxed">
                        {isFounderInviteMode
                            ? "Private Founding Club invite — create your manager workspace below."
                            : "Get priority early access for the second half of the season — plus a pre-built preview of your division & next opponent."}
                    </p>
                </div>

                {!isFounderInviteMode ? (
                    <Card className="border-white/10 bg-[#0D1322]/95 shadow-2xl rounded-2xl">
                        {waitlistSubmitted ? (
                            <CardContent className="p-6 sm:p-7 space-y-4">
                                <div className="text-center space-y-2">
                                    <div className="h-12 w-12 rounded-2xl bg-emerald-500/15 border border-emerald-500/35 flex items-center justify-center mx-auto">
                                        <CheckCircle2 className="h-6 w-6 text-emerald-400" />
                                    </div>
                                    <h2 className="text-xl font-black text-white">
                                        {clubName.trim()} is on the list!
                                    </h2>
                                    <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                                        {waitlistEmailSent ? (
                                            <>
                                                Confirmation sent to{" "}
                                                <strong className="text-white">{email.trim()}</strong>.
                                            </>
                                        ) : (
                                            <>
                                                Delivered directly to the{" "}
                                                <strong className="text-white">ClubFlow Inbox</strong> — we&apos;ll send your priority invite to{" "}
                                                <strong className="text-white">{email.trim()}</strong>.
                                            </>
                                        )}
                                    </p>
                                    {leagueUrl.trim() && (
                                        <p className="text-xs text-emerald-300 font-semibold">
                                            ✓ League link saved — we&apos;ll pre-load your standings &amp; next opponent ahead of January.
                                        </p>
                                    )}
                                </div>

                                {/* Direct 24-Hour Club Preview Hook */}
                                <div className="rounded-xl border border-white/15 bg-slate-900/90 p-4 space-y-3 text-left">
                                    <div className="text-[11px] font-extrabold uppercase tracking-wider text-amber-400">
                                        ⚡ Want Your Club Preview Built in 24 Hours?
                                    </div>
                                    {followUpSent ? (
                                        <div className="space-y-1.5">
                                            <p className="text-xs font-bold text-emerald-300">
                                                ✓ Priority preview request received for {clubName.trim()}!
                                            </p>
                                            <p className="text-xs text-slate-400 leading-relaxed">
                                                We&apos;ll send your custom preview and early access details directly to{" "}
                                                <strong className="text-slate-200">{email.trim()}</strong>.
                                            </p>
                                            <button
                                                type="button"
                                                onClick={() => setFollowUpSent(false)}
                                                className="text-[11px] font-bold text-red-400 hover:text-red-300 underline cursor-pointer"
                                            >
                                                Add another note
                                            </button>
                                        </div>
                                    ) : (
                                        <form onSubmit={handleSendFollowUpMessage} className="space-y-3">
                                            <p className="text-xs text-slate-300 leading-relaxed">
                                                We&apos;re hand-building the first 25 clubs ahead of January. Tap what matters most below (or drop your league &amp; division) to jump the queue and get{" "}
                                                <strong className="text-white">{clubName.trim()}&apos;s</strong> live table &amp; next opponent scouting card sent over early:
                                            </p>

                                            {error && (
                                                <div className="rounded-lg bg-rose-500/15 border border-rose-500/35 px-3 py-1.5 text-[11px] font-semibold text-rose-300">
                                                    {error}
                                                </div>
                                            )}

                                            <div className="flex flex-wrap gap-1.5">
                                                {WAITLIST_QUICK_TOPICS.map((topic) => {
                                                    const active = selectedTopics.includes(topic);
                                                    return (
                                                        <button
                                                            key={topic}
                                                            type="button"
                                                            onClick={() => {
                                                                setError("");
                                                                toggleTopic(topic);
                                                            }}
                                                            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition-all cursor-pointer text-left ${
                                                                active
                                                                    ? "bg-red-600/25 border-red-500 text-white shadow-sm"
                                                                    : "bg-slate-800/80 border-white/12 text-slate-300 hover:border-white/30 hover:text-white"
                                                            }`}
                                                        >
                                                            {active ? `✓ ${topic}` : topic}
                                                        </button>
                                                    );
                                                })}
                                            </div>

                                            <textarea
                                                rows={2}
                                                value={followUpNote}
                                                onChange={(e) => {
                                                    setError("");
                                                    setFollowUpNote(e.target.value);
                                                }}
                                                placeholder="Optional: Tell us your league & division (e.g. Middlesex Prem) or ask a quick question..."
                                                className="w-full p-2.5 rounded-lg bg-slate-800/90 border border-slate-700 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-red-500 resize-none"
                                            />
                                            <Button
                                                type="submit"
                                                disabled={followUpSending}
                                                className="w-full bg-red-600 hover:bg-red-500 text-white font-bold h-10 rounded-lg text-xs cursor-pointer"
                                            >
                                                {followUpSending ? "Requesting Early Preview..." : "Request Early Club Preview →"}
                                            </Button>
                                        </form>
                                    )}
                                </div>

                                <div className="text-center pt-1">
                                    <Link
                                        href="/"
                                        className="inline-flex items-center justify-center gap-1.5 px-5 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-bold transition-colors"
                                    >
                                        Back to ClubFlow Preview
                                    </Link>
                                </div>
                            </CardContent>
                        ) : (
                            <>
                                <CardHeader className="pb-3">
                                    <CardTitle className="!text-white text-lg font-bold">
                                        Early Access Waitlist
                                    </CardTitle>
                                    <CardDescription className="text-slate-400 text-xs sm:text-sm">
                                        Onboarding clubs in batches for the January–May run-in.
                                    </CardDescription>
                                </CardHeader>

                                <form onSubmit={handleWaitlistSubmit} onFocusCapture={handleFormEngagement}>
                                    <CardContent className="space-y-3.5">
                                        <input
                                            type="text"
                                            name="website"
                                            value={honeypotWebsite}
                                            onChange={(e) => setHoneypotWebsite(e.target.value)}
                                            tabIndex={-1}
                                            autoComplete="off"
                                            aria-hidden="true"
                                            className="absolute -left-[9999px] opacity-0 pointer-events-none h-0 w-0"
                                        />
                                        {claimBannerClub && (
                                            <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-300 font-semibold">
                                                ✓ Reserving pre-built workspace for{" "}
                                                <strong className="text-white">{claimBannerClub}</strong> for January launch.
                                            </div>
                                        )}

                                        {error && (
                                            <Alert
                                                variant="destructive"
                                                className="bg-red-950/50 border-red-900 text-red-400"
                                            >
                                                <AlertCircle className="h-4 w-4" />
                                                <AlertDescription>{error}</AlertDescription>
                                            </Alert>
                                        )}

                                        <div className="space-y-1.5">
                                            <Label htmlFor="wl-club" className="text-slate-300 text-xs">
                                                Club Name <span className="text-red-400">*</span>
                                            </Label>
                                            <Input
                                                id="wl-club"
                                                placeholder="e.g. Broadfields United FC"
                                                required
                                                value={clubName}
                                                onChange={(e) => setClubName(e.target.value)}
                                                className="bg-slate-800/90 border-slate-700 text-white placeholder:text-slate-500 focus-visible:ring-red-500"
                                            />
                                        </div>

                                        <div className="grid grid-cols-5 gap-2.5">
                                            <div className="col-span-3 space-y-1.5">
                                                <Label htmlFor="wl-name" className="text-slate-300 text-xs">
                                                    Your Name
                                                </Label>
                                                <Input
                                                    id="wl-name"
                                                    placeholder="e.g. Danny Smith"
                                                    value={managerName}
                                                    onChange={(e) => setManagerName(e.target.value)}
                                                    className="bg-slate-800/90 border-slate-700 text-white placeholder:text-slate-500 focus-visible:ring-red-500"
                                                />
                                            </div>
                                            <div className="col-span-2 space-y-1.5">
                                                <Label htmlFor="wl-role" className="text-slate-300 text-xs">
                                                    Role
                                                </Label>
                                                <select
                                                    id="wl-role"
                                                    value={role}
                                                    onChange={(e) => setRole(e.target.value)}
                                                    className="w-full h-10 px-2.5 rounded-md bg-slate-800/90 border border-slate-700 text-white text-xs focus:outline-none focus:ring-2 focus:ring-red-500"
                                                >
                                                    <option value="Manager">Manager</option>
                                                    <option value="Coach">Coach</option>
                                                    <option value="Secretary">Secretary</option>
                                                    <option value="Chairman">Chairman</option>
                                                </select>
                                            </div>
                                        </div>

                                        <div className="space-y-1.5">
                                            <Label htmlFor="wl-email" className="text-slate-300 text-xs">
                                                Email Address <span className="text-red-400">*</span>
                                            </Label>
                                            <Input
                                                id="wl-email"
                                                type="email"
                                                placeholder="manager@club.com"
                                                required
                                                value={email}
                                                onChange={(e) => setEmail(e.target.value)}
                                                className="bg-slate-800/90 border-slate-700 text-white placeholder:text-slate-500 focus-visible:ring-red-500"
                                            />
                                        </div>

                                        <div className="space-y-1.5">
                                            <Label htmlFor="wl-league" className="text-slate-300 text-xs">
                                                FA Full-Time / Mitoo / League Link{" "}
                                                <span className="text-slate-500 font-normal">(optional)</span>
                                            </Label>
                                            <Input
                                                id="wl-league"
                                                placeholder="https://fulltime.thefa.com/... (pre-loads your table)"
                                                value={leagueUrl}
                                                onChange={(e) => setLeagueUrl(e.target.value)}
                                                className="bg-slate-800/90 border-slate-700 text-white placeholder:text-slate-500 focus-visible:ring-red-500 text-xs"
                                            />
                                        </div>

                                        <div className="space-y-1.5">
                                            <Label htmlFor="wl-handle" className="text-slate-300 text-xs">
                                                X Handle or WhatsApp{" "}
                                                <span className="text-slate-500 font-normal">(optional — for early preview DM)</span>
                                            </Label>
                                            <Input
                                                id="wl-handle"
                                                placeholder="@yourclub or 07..."
                                                value={contactHandle}
                                                onChange={(e) => setContactHandle(e.target.value)}
                                                className="bg-slate-800/90 border-slate-700 text-white placeholder:text-slate-500 focus-visible:ring-red-500 text-xs"
                                            />
                                        </div>

                                        <div className="space-y-1.5">
                                            <Label htmlFor="wl-message" className="text-slate-300 text-xs">
                                                Message or Question{" "}
                                                <span className="text-slate-500 font-normal">(optional — goes straight to the ClubFlow Inbox)</span>
                                            </Label>
                                            <textarea
                                                id="wl-message"
                                                rows={2}
                                                placeholder="Ask a question, drop your division, or tell us what admin takes up most of your week..."
                                                value={founderMessage}
                                                onChange={(e) => setFounderMessage(e.target.value)}
                                                className="w-full p-2.5 rounded-md bg-slate-800/90 border border-slate-700 text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-red-500 text-xs resize-none"
                                            />
                                        </div>
                                    </CardContent>

                                    <CardFooter className="flex flex-col space-y-4 pt-2">
                                        <Button
                                            type="submit"
                                            className="w-full bg-[#e11d48] hover:bg-[#be123c] text-white font-bold h-12 rounded-xl text-sm shadow-lg shadow-rose-950/40 transition-all cursor-pointer"
                                            disabled={isLoading}
                                        >
                                            {isLoading ? (
                                                "Joining Waitlist..."
                                            ) : (
                                                <>
                                                    Join January Launch Waitlist{" "}
                                                    <ArrowRight className="ml-2 h-4 w-4" />
                                                </>
                                            )}
                                        </Button>

                                        <div className="text-xs sm:text-sm text-slate-400 text-center">
                                            Existing club login?{" "}
                                            <Link
                                                href="/login"
                                                className="text-red-400 hover:text-red-300 font-semibold transition-colors"
                                            >
                                                Sign In
                                            </Link>
                                        </div>

                                        <p className="text-[11px] text-slate-500 text-center leading-relaxed">
                                            By joining the waitlist, you agree to receive ClubFlow launch updates and accept our{" "}
                                            <Link href="/terms" className="text-slate-300 underline hover:text-white">
                                                Terms of Service
                                            </Link>{" "}
                                            and{" "}
                                            <Link href="/privacy" className="text-slate-300 underline hover:text-white">
                                                UK GDPR Privacy Policy
                                            </Link>
                                            . Unsubscribe anytime.
                                        </p>
                                    </CardFooter>
                                </form>
                            </>
                        )}
                    </Card>
                ) : (
                    <Card className="border-white/10 bg-[#0D1322]/95 shadow-2xl rounded-2xl">
                        <CardHeader className="pb-4">
                            <CardTitle className="!text-white text-lg font-bold">
                                Create your manager account
                            </CardTitle>
                            <CardDescription className="text-slate-400 text-xs sm:text-sm">
                                Your squad, tactics, training and matchday prep — private to your club.
                            </CardDescription>
                        </CardHeader>
                        <form onSubmit={handleFounderInviteSignup} onFocusCapture={handleFormEngagement}>
                            <CardContent className="space-y-4">
                                {error && (
                                    <Alert
                                        variant="destructive"
                                        className="bg-red-950/50 border-red-900 text-red-400"
                                    >
                                        <AlertCircle className="h-4 w-4" />
                                        <AlertDescription>{error}</AlertDescription>
                                    </Alert>
                                )}

                                <div className="space-y-2">
                                    <Label htmlFor="clubName" className="text-slate-300">
                                        Club Name
                                    </Label>
                                    <Input
                                        id="clubName"
                                        placeholder="e.g. Northbrook United FC"
                                        required
                                        readOnly
                                        value={clubName}
                                        className="bg-slate-800/70 border-slate-700 text-white cursor-not-allowed"
                                    />
                                </div>

                                <div className="space-y-2">
                                    <Label htmlFor="email" className="text-slate-300">
                                        Manager Email
                                    </Label>
                                    <Input
                                        id="email"
                                        type="email"
                                        placeholder="manager@club.com"
                                        required
                                        value={email}
                                        onChange={(e) => setEmail(e.target.value)}
                                        className="bg-slate-800 border-slate-700 text-white placeholder:text-slate-500 focus-visible:ring-red-500"
                                    />
                                </div>

                                <div className="space-y-2">
                                    <Label htmlFor="password" className="text-slate-300">
                                        Password
                                    </Label>
                                    <div className="relative">
                                        <Input
                                            id="password"
                                            type={showPassword ? "text" : "password"}
                                            placeholder="••••••••"
                                            required
                                            value={password}
                                            onChange={(e) => setPassword(e.target.value)}
                                            className="bg-slate-800 border-slate-700 text-white placeholder:text-slate-500 focus-visible:ring-red-500 pr-16"
                                        />
                                        <button
                                            type="button"
                                            onMouseDown={(e) => e.preventDefault()}
                                            onClick={() => setShowPassword(!showPassword)}
                                            className="absolute right-2 top-1/2 -translate-y-1/2 z-10 inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold text-slate-300 hover:text-white hover:bg-slate-700/70 focus:outline-none"
                                        >
                                            {showPassword ? (
                                                <>
                                                    <EyeOff className="h-3.5 w-3.5 text-red-400" />
                                                    <span>Hide</span>
                                                </>
                                            ) : (
                                                <>
                                                    <Eye className="h-3.5 w-3.5 text-slate-400" />
                                                    <span>Show</span>
                                                </>
                                            )}
                                        </button>
                                    </div>
                                </div>

                                <div className="space-y-2">
                                    <Label htmlFor="confirmPassword" className="text-slate-300">
                                        Confirm Password
                                    </Label>
                                    <Input
                                        id="confirmPassword"
                                        type={showPassword ? "text" : "password"}
                                        placeholder="••••••••"
                                        required
                                        value={confirmPassword}
                                        onChange={(e) => setConfirmPassword(e.target.value)}
                                        className="bg-slate-800 border-slate-700 text-white placeholder:text-slate-500 focus-visible:ring-red-500"
                                    />
                                </div>
                            </CardContent>

                            <CardFooter className="flex flex-col space-y-4">
                                <Button
                                    type="submit"
                                    className="w-full bg-[#e11d48] hover:bg-[#be123c] text-white font-bold h-12 rounded-xl text-sm shadow-lg shadow-rose-950/40 transition-all"
                                    disabled={isLoading}
                                >
                                    {isLoading ? (
                                        "Creating your club workspace..."
                                    ) : (
                                        <>
                                            Continue to Club Setup <ArrowRight className="ml-2 h-4 w-4" />
                                        </>
                                    )}
                                </Button>

                                <div className="text-sm text-slate-400 text-center">
                                    Already have an account?{" "}
                                    <Link
                                        href="/login"
                                        className="text-red-400 hover:text-red-300 font-medium transition-colors"
                                    >
                                        Sign In
                                    </Link>
                                </div>

                                <p className="text-[11px] text-slate-500 text-center leading-relaxed">
                                    By creating a workspace, you confirm you are 18+ and authorised by your club, and agree to our{" "}
                                    <Link href="/terms" className="text-slate-300 underline hover:text-white">
                                        Terms &amp; DPA
                                    </Link>{" "}
                                    and{" "}
                                    <Link href="/privacy" className="text-slate-300 underline hover:text-white">
                                        Privacy Policy
                                    </Link>
                                    .
                                </p>
                            </CardFooter>
                        </form>
                    </Card>
                )}
            </div>
        </div>
    );
}
