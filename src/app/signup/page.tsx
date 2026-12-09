"use client";

import { useState, useEffect } from "react";
import Image from "next/image";
import { supabase } from "@/lib/supabase";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { AlertCircle, ArrowRight, Eye, EyeOff, ShieldCheck } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import Link from "next/link";
import { trackAnalyticsEvent, startOnboardingStepTimer, getOnboardingStepDurationSeconds } from "@/lib/analytics";

export default function SignupPage() {
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [confirmPassword, setConfirmPassword] = useState("");
    const [showPassword, setShowPassword] = useState(false);
    const [clubName, setClubName] = useState("");
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState("");
    const [hasTrackedStart, setHasTrackedStart] = useState(false);
    const [claimBannerClub, setClaimBannerClub] = useState<string | null>(null);
    const [selectedFoundingPlan, setSelectedFoundingPlan] = useState(false);
    const router = useRouter();

    useEffect(() => {
        if (typeof window === "undefined") return;
        try {
            const params = new URLSearchParams(window.location.search);
            const prefillClub = params.get("club")?.trim();
            const claimId = params.get("claim")?.trim();
            const planParam = params.get("plan")?.trim().toLowerCase();

            if (prefillClub) {
                setClubName(prefillClub);
            }
            if (planParam === "founding50" || planParam === "lifetime") {
                setSelectedFoundingPlan(true);
                localStorage.setItem("clubflow_selected_plan", "Lifetime");
            }
            if (claimId) {
                setClaimBannerClub(prefillClub || "your club");
                const cachedRaw = localStorage.getItem("clubflow_claimed_preview");
                const cachedParsed = cachedRaw ? JSON.parse(cachedRaw) : null;
                if (!cachedParsed || cachedParsed.id !== claimId) {
                    fetch(`/api/public/club-preview/${encodeURIComponent(claimId)}`)
                        .then((r) => r.json())
                        .then((d) => {
                            if (d?.success && d?.preview) {
                                localStorage.setItem("clubflow_claimed_preview", JSON.stringify(d.preview));
                                if (d.preview.clubName) {
                                    setClubName(d.preview.clubName);
                                    setClaimBannerClub(d.preview.clubName);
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

    /**
     * If an email still exists in Supabase `auth.users` after its club/membership row was deleted,
     * sign in and re-provision a brand new club workspace for that account.
     */
    const tryReprovisionDeletedAccount = async (): Promise<boolean> => {
        const { data: signInData, error: signInErr } = await supabase.auth.signInWithPassword({
            email: email.trim(),
            password,
        });

        if (signInErr || !signInData.session) {
            return false;
        }

        // Update user metadata with the new club name
        await supabase.auth.updateUser({
            data: { club_name: clubName.trim() },
        });

        // Call /api/auth/sync to check or provision the club workspace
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
                trackAnalyticsEvent("signup_completed", {
                    clubId: syncData.membership.club_id,
                    userId: signInData.user?.id,
                    onceKey: `signup_completed_${signInData.user?.id || "reprovision"}`,
                    onceScope: "session",
                    properties: {
                        has_immediate_session: true,
                        reprovisioned_workspace: Boolean(syncData.provisionedNewClub),
                        step_duration_seconds: getOnboardingStepDurationSeconds("signup"),
                    },
                });
                // Clear any stale cached clubId and redirect directly to onboarding for new workspaces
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

    const handleSignup = async (e: React.FormEvent) => {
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
            // 1. Sign up the user and pass the club_name in the raw_user_meta_data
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

            // Check if the user already exists in auth.users (identities array is empty when email already exists)
            if (data.user && data.user.identities && data.user.identities.length === 0) {
                const recovered = await tryReprovisionDeletedAccount();
                if (recovered) return;

                setError(
                    "An account with this email already exists. Please sign in with your existing password, or use Forgot Password on the login page."
                );
                setIsLoading(false);
                return;
            }

            if (data.session) {
                // Ensure club membership is synced/provisioned before redirecting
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
                            localStorage.setItem("clubflow_cache_clubId", JSON.stringify(syncedClubId));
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
                        reprovisioned_workspace: false,
                        step_duration_seconds: getOnboardingStepDurationSeconds("signup"),
                    },
                });
                window.location.href = provisionedNew ? "/onboarding" : "/dashboard";
            } else {
                if (data.user?.id) {
                    await fetch("/api/auth/welcome", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                            userId: data.user.id,
                            email: email.trim(),
                            clubName: clubName.trim(),
                            role: "manager",
                        }),
                    }).catch(() => {});
                }
                trackAnalyticsEvent("signup_completed", {
                    userId: data.user?.id,
                    onceKey: `signup_completed_${data.user?.id || "email_confirm"}`,
                    onceScope: "session",
                    properties: {
                        has_immediate_session: false,
                        email_confirmation_required: true,
                        step_duration_seconds: getOnboardingStepDurationSeconds("signup"),
                    },
                });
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
                    <h1 className="text-2xl sm:text-3xl font-black text-white tracking-tight">
                        {clubName.trim() ? `Set up ${clubName.trim()}` : "Set up your club on ClubFlow"}
                    </h1>
                    <p className="text-slate-400 mt-1.5 text-sm max-w-sm leading-relaxed">
                        Spend less time on football admin and more time coaching your team.
                    </p>
                </div>

                <Card className="border-white/10 bg-[#0D1322]/95 shadow-2xl rounded-2xl">
                    <CardHeader className="pb-4">
                        <CardTitle className="!text-white text-lg font-bold">Create your manager account</CardTitle>
                        <CardDescription className="text-slate-400 text-xs sm:text-sm">
                            Your squad, tactics, training and matchday prep — private to your club.
                        </CardDescription>
                    </CardHeader>
                    <form onSubmit={handleSignup} onFocusCapture={handleFormEngagement}>
                        <CardContent className="space-y-4">
                            {claimBannerClub && (
                                <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-300 font-semibold">
                                    ✓ Claiming pre-built workspace for <strong className="text-white">{claimBannerClub}</strong> — your standings, kit colours &amp; fixtures will load automatically.
                                </div>
                            )}
                            {selectedFoundingPlan && (
                                <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200 font-semibold">
                                    🏆 <strong className="text-white">Founding 50 Clubs Lifetime Pass (£149 once)</strong> selected — create your club hub first, then activate your Founding Pass anytime in Billing.
                                </div>
                            )}
                            {error && (
                                <Alert variant="destructive" className="bg-red-950/50 border-red-900 text-red-400">
                                    <AlertCircle className="h-4 w-4" />
                                    <AlertDescription>{error}</AlertDescription>
                                </Alert>
                            )}

                            <div className="space-y-2">
                                <Label htmlFor="clubName" className="text-slate-300">Club Name</Label>
                                <Input
                                    id="clubName"
                                    placeholder="e.g. Northbrook United FC"
                                    required
                                    value={clubName}
                                    onChange={(e) => setClubName(e.target.value)}
                                    className="bg-slate-800 border-slate-700 text-white placeholder:text-slate-500 focus-visible:ring-red-500"
                                />
                            </div>

                            <div className="space-y-2">
                                <Label htmlFor="email" className="text-slate-300">Manager Email</Label>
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
                                <Label htmlFor="password" className="text-slate-300">Password</Label>
                                <div className="relative">
                                    <Input
                                        id="password"
                                        type={showPassword ? "text" : "password"}
                                        placeholder="••••••••"
                                        required
                                        value={password}
                                        onChange={(e) => setPassword(e.target.value)}
                                        style={!showPassword ? ({ WebkitTextSecurity: "disc" } as React.CSSProperties) : undefined}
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
                                <Label htmlFor="confirmPassword" className="text-slate-300">Confirm Password</Label>
                                <div className="relative">
                                    <Input
                                        id="confirmPassword"
                                        type={showPassword ? "text" : "password"}
                                        placeholder="••••••••"
                                        required
                                        value={confirmPassword}
                                        onChange={(e) => setConfirmPassword(e.target.value)}
                                        style={!showPassword ? ({ WebkitTextSecurity: "disc" } as React.CSSProperties) : undefined}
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

                            <div className="flex items-center justify-center gap-1.5 text-[11px] text-slate-400">
                                <ShieldCheck className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                                <span>30-day free access • Takes under 2 minutes</span>
                            </div>

                            <div className="text-sm text-slate-400 text-center">
                                Already have an account?{" "}
                                <Link href="/login" className="text-red-400 hover:text-red-300 font-medium transition-colors">
                                    Sign In
                                </Link>
                            </div>

                            <p className="text-[11px] text-slate-500 text-center leading-relaxed">
                                By signing up, you agree to our{" "}
                                <Link href="/terms" className="text-slate-300 underline hover:text-white">
                                    Terms of Service
                                </Link>{" "}
                                and{" "}
                                <Link href="/privacy" className="text-slate-300 underline hover:text-white">
                                    UK GDPR Privacy Policy
                                </Link>
                                .
                            </p>
                        </CardFooter>
                    </form>
                </Card>
            </div>
        </div>
    );
}
