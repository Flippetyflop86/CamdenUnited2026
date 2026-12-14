"use client";

import { useState, useEffect } from "react";
import Image from "next/image";
import { supabase, unproxiedSupabase, setGlobalClubId } from "@/lib/supabase";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { AlertCircle, ArrowRight, Eye, EyeOff } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import Link from "next/link";

export default function LoginPage() {
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [showPassword, setShowPassword] = useState(false);
    const [rememberMe, setRememberMe] = useState(true);
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(false);
    const router = useRouter();

    useEffect(() => {
        try {
            const savedRemember = localStorage.getItem("clubflow_remember_me");
            if (savedRemember === "false") {
                setRememberMe(false);
            } else {
                setRememberMe(true);
                const savedEmail = localStorage.getItem("clubflow_remembered_email");
                if (savedEmail) {
                    setEmail(savedEmail);
                }
            }
        } catch {}
    }, []);

    const handleLogin = async (e: React.FormEvent) => {
        e.preventDefault();
        setError("");
        setLoading(true);

        try {
            const { data, error } = await supabase.auth.signInWithPassword({
                email: email.trim(),
                password,
            });

            if (error) {
                throw error;
            }

            try {
                sessionStorage.setItem("clubflow_active_tab_session", "true");
                if (rememberMe) {
                    localStorage.setItem("clubflow_remember_me", "true");
                    localStorage.setItem("clubflow_remembered_email", email.trim());
                } else {
                    localStorage.setItem("clubflow_remember_me", "false");
                    localStorage.removeItem("clubflow_remembered_email");
                }
            } catch {}

            if (data.session) {
                const userId = data.session.user.id;
                const { data: members } = await unproxiedSupabase
                    .from("club_members")
                    .select("id, club_id, role, page_permissions, display_name, user_id")
                    .eq("user_id", userId);

                const member = members && members.length > 0 ? members[0] : null;

                if (member) {
                    setGlobalClubId(member.club_id);
                    try {
                        localStorage.removeItem("clubflow_cache_user");
                        localStorage.setItem(`clubflow_cache_${userId}_clubId`, JSON.stringify(member.club_id));
                        localStorage.setItem(`clubflow_cache_${userId}_role`, JSON.stringify(member.role));
                        localStorage.setItem(
                            `clubflow_cache_${userId}_pagePermissions`,
                            JSON.stringify(member.page_permissions || null)
                        );
                        localStorage.setItem(
                            `clubflow_cache_${userId}_displayName`,
                            JSON.stringify(member.display_name || null)
                        );
                        localStorage.setItem("clubflow_cache_clubId", JSON.stringify(member.club_id));
                        localStorage.setItem("clubflow_cache_role", JSON.stringify(member.role));
                        localStorage.setItem(
                            "clubflow_cache_pagePermissions",
                            JSON.stringify(member.page_permissions || null)
                        );
                        localStorage.setItem(
                            "clubflow_cache_displayName",
                            JSON.stringify(member.display_name || null)
                        );
                    } catch {}
                }

                // Honor safe internal ?next= redirect parameter (never external URLs)
                let safeNext: string | null = null;
                if (typeof window !== "undefined") {
                    const rawNext = new URLSearchParams(window.location.search).get("next") || "";
                    if (rawNext.startsWith("/") && !rawNext.startsWith("//")) {
                        safeNext = rawNext;
                    }
                }

                if ((member as any)?.role?.toLowerCase() === "player") {
                    router.push("/player");
                } else {
                    router.push(safeNext || "/dashboard");
                }
            }
        } catch (err: any) {
            setError(err.message || "Failed to sign in. Please check your credentials.");
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="min-h-screen bg-[#060911] relative overflow-hidden flex flex-col items-center justify-center p-4 sm:p-6 font-sans">
            {/* Unified ClubFlow Crimson Ambient Glow */}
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
                        Welcome back to ClubFlow
                    </h1>
                    <p className="text-slate-400 mt-1.5 text-sm">
                        Sign in to your club&apos;s private matchweek workspace.
                    </p>
                </div>

                <Card className="border-white/10 bg-[#0D1322]/95 shadow-2xl rounded-2xl">
                    <CardHeader className="pb-4">
                        <CardTitle className="!text-white text-lg font-bold">Manager &amp; Staff Sign In</CardTitle>
                        <CardDescription className="text-slate-400 text-xs sm:text-sm">
                            Enter your account credentials to open your club hub.
                        </CardDescription>
                    </CardHeader>
                    <form onSubmit={handleLogin}>
                        <CardContent className="space-y-4">
                            {error && (
                                <Alert variant="destructive" className="bg-red-950/50 border-red-900 text-red-400">
                                    <AlertCircle className="h-4 w-4 shrink-0" />
                                    <AlertDescription>{error}</AlertDescription>
                                </Alert>
                            )}

                            <div className="space-y-2">
                                <Label htmlFor="email" className="text-slate-300">
                                    Email address
                                </Label>
                                <Input
                                    id="email"
                                    type="email"
                                    placeholder="manager@club.com"
                                    value={email}
                                    onChange={(e) => setEmail(e.target.value)}
                                    required
                                    autoComplete="email"
                                    className="bg-slate-800 border-slate-700 text-white placeholder:text-slate-500 focus-visible:ring-[#e11d48] h-11 rounded-xl"
                                />
                            </div>

                            <div className="space-y-2">
                                <div className="flex items-center justify-between">
                                    <Label htmlFor="password" className="text-slate-300">
                                        Password
                                    </Label>
                                    <Link
                                        href="/reset-password"
                                        className="text-xs font-semibold text-slate-400 hover:text-[#fb7185] transition-colors"
                                    >
                                        Forgot password?
                                    </Link>
                                </div>
                                <div className="relative">
                                    <Input
                                        id="password"
                                        type={showPassword ? "text" : "password"}
                                        placeholder="••••••••"
                                        value={password}
                                        onChange={(e) => setPassword(e.target.value)}
                                        required
                                        autoComplete="current-password"
                                        style={
                                            !showPassword
                                                ? ({ WebkitTextSecurity: "disc" } as React.CSSProperties)
                                                : undefined
                                        }
                                        className="bg-slate-800 border-slate-700 text-white placeholder:text-slate-500 focus-visible:ring-[#e11d48] h-11 rounded-xl pr-16"
                                    />
                                    <button
                                        type="button"
                                        onMouseDown={(e) => e.preventDefault()}
                                        onClick={() => setShowPassword((prev) => !prev)}
                                        aria-label={showPassword ? "Hide password" : "Show password"}
                                        title={showPassword ? "Hide password" : "Show password"}
                                        className="absolute right-2 top-1/2 -translate-y-1/2 z-10 inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold text-slate-300 hover:text-white hover:bg-slate-700/70 transition-colors focus:outline-none"
                                    >
                                        {showPassword ? (
                                            <>
                                                <EyeOff className="h-3.5 w-3.5 text-[#fb7185]" />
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

                            <div className="flex items-center justify-between pt-0.5">
                                <label
                                    htmlFor="rememberMe"
                                    className="inline-flex items-center gap-2 cursor-pointer select-none"
                                >
                                    <input
                                        id="rememberMe"
                                        type="checkbox"
                                        checked={rememberMe}
                                        onChange={(e) => setRememberMe(e.target.checked)}
                                        className="h-4 w-4 rounded border-slate-700 bg-slate-800 text-[#e11d48] focus:ring-[#e11d48] accent-[#e11d48] cursor-pointer"
                                    />
                                    <span className="text-xs font-medium text-slate-300">Remember me</span>
                                </label>
                            </div>
                        </CardContent>

                        <CardFooter className="flex flex-col space-y-4">
                            <Button
                                type="submit"
                                className="w-full bg-[#e11d48] hover:bg-[#be123c] text-white font-bold h-12 rounded-xl text-sm shadow-lg shadow-rose-950/40 transition-all"
                                disabled={loading}
                            >
                                {loading ? (
                                    "Signing in..."
                                ) : (
                                    <>
                                        Sign In <ArrowRight className="ml-2 h-4 w-4" />
                                    </>
                                )}
                            </Button>

                            <div className="text-sm text-slate-400 text-center">
                                Setting up a new club?{" "}
                                <Link
                                    href="/signup"
                                    className="text-[#fb7185] hover:text-rose-300 font-semibold transition-colors"
                                >
                                    Build your club
                                </Link>
                            </div>
                        </CardFooter>
                    </form>
                </Card>
            </div>
        </div>
    );
}
