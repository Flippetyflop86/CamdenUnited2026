"use client";

import { useState, useEffect, Suspense } from "react";
import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { AlertCircle, UserPlus, CheckCircle2, RefreshCw, Eye, EyeOff } from "lucide-react";

function PlayerSignupForm() {
    const searchParams = useSearchParams();
    const router = useRouter();
    const token = searchParams?.get("token") || "";
    const clubParam = searchParams?.get("club") || "";
    const keyParam = searchParams?.get("key") || "";

    const [firstName, setFirstName] = useState("");
    const [lastName, setLastName] = useState("");
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [showPassword, setShowPassword] = useState(false);
    const [loading, setLoading] = useState(false);
    const [verifying, setVerifying] = useState(Boolean(token || (clubParam && keyParam)));
    const [error, setError] = useState("");
    const [success, setSuccess] = useState(false);
    const [invitedPlayer, setInvitedPlayer] = useState<any | null>(null);
    const [clubInfo, setClubInfo] = useState<{ id: string; name: string; logo?: string | null } | null>(null);
    const [unclaimedPlayers, setUnclaimedPlayers] = useState<
        Array<{ id: string; first_name: string; last_name: string; position?: string | null }>
    >([]);
    const [selectedPlayerId, setSelectedPlayerId] = useState<string>("");

    useEffect(() => {
        if (!token && !(clubParam && keyParam)) return;

        async function verifyInvite() {
            try {
                const query = token
                    ? `token=${encodeURIComponent(token)}`
                    : `club=${encodeURIComponent(clubParam)}&key=${encodeURIComponent(keyParam)}`;
                const res = await fetch(`/api/player/activate?${query}`);
                const data = await res.json();

                if (!res.ok || !data?.success) {
                    throw new Error(data?.error || "Invalid or expired invite link.");
                }

                if (data.player) {
                    const player = data.player;
                    setInvitedPlayer(player);
                    setFirstName(player.first_name || "");
                    setLastName(player.last_name || "");
                    setEmail(player.email || "");
                } else if (data.club) {
                    setClubInfo(data.club);
                    const roster = Array.isArray(data.unclaimedPlayers) ? data.unclaimedPlayers : [];
                    setUnclaimedPlayers(roster);
                    if (roster.length === 0) {
                        setSelectedPlayerId("__new__");
                    }
                }
            } catch (err: any) {
                setError(err.message || "Invalid invitation link.");
            } finally {
                setVerifying(false);
            }
        }

        verifyInvite();
    }, [token, clubParam, keyParam]);

    const handleSelectSquadProfile = (pid: string) => {
        setSelectedPlayerId(pid);
        if (pid && pid !== "__new__") {
            const match = unclaimedPlayers.find(p => p.id === pid);
            if (match) {
                setFirstName(match.first_name || "");
                setLastName(match.last_name || "");
            }
        } else {
            setFirstName("");
            setLastName("");
        }
    };

    const handleSignup = async (e: React.FormEvent) => {
        e.preventDefault();
        setError("");

        if (clubInfo && !selectedPlayerId) {
            setError("Please select your name from the squad list first.");
            return;
        }

        setLoading(true);

        try {
            // 1. Sign up user via Supabase Auth
            const { data: authData, error: signupErr } = await supabase.auth.signUp({
                email,
                password,
                options: {
                    data: {
                        first_name: firstName,
                        last_name: lastName,
                    },
                },
            });

            if (signupErr) throw signupErr;
            if (!authData.user) throw new Error("Signup failed. Please try again.");

            const userId = authData.user.id;
            const clubId = invitedPlayer ? invitedPlayer.club_id : clubInfo?.id || null;

            // 2. Link invited squad player profile & club_members server-side
            if (clubId && token) {
                const linkRes = await fetch("/api/player/activate", {
                    method: "PUT",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        token,
                        userId,
                        email,
                    }),
                });
                const linkData = await linkRes.json();
                if (!linkRes.ok || !linkData?.success) {
                    throw new Error(linkData?.error || "Failed to link player profile.");
                }
            } else if (clubInfo && keyParam) {
                const linkRes = await fetch("/api/player/activate", {
                    method: "PUT",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        clubId: clubInfo.id,
                        key: keyParam,
                        playerId: selectedPlayerId,
                        firstName,
                        lastName,
                        userId,
                        email,
                    }),
                });
                const linkData = await linkRes.json();
                if (!linkRes.ok || !linkData?.success) {
                    throw new Error(linkData?.error || "Failed to link player profile.");
                }
            } else {
                await fetch("/api/auth/welcome", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        userId,
                        email,
                        recipientName: firstName,
                        role: "player",
                    }),
                }).catch(() => {});
            }

            setSuccess(true);
            setTimeout(() => {
                router.push(authData.session ? "/player" : "/login");
            }, 1800);
        } catch (err: any) {
            setError(err.message || "An error occurred during registration.");
        } finally {
            setLoading(false);
        }
    };

    if (verifying) {
        return (
            <div className="min-h-screen bg-background flex items-center justify-center p-4">
                <div className="flex flex-col items-center gap-3">
                    <RefreshCw className="h-8 w-8 text-brand animate-spin" />
                    <p className="text-muted-foreground text-xs font-semibold">Verifying invitation link...</p>
                </div>
            </div>
        );
    }

    return (
        <div className="min-h-screen bg-background text-foreground flex items-center justify-center p-4">
            <Card className="w-full max-w-md border-border bg-surface-1 shadow-md overflow-hidden">
                <CardHeader className="p-6 text-center border-b border-border bg-surface-2/40 space-y-2">
                    {clubInfo?.logo ? (
                        <img
                            src={clubInfo.logo}
                            alt={clubInfo.name}
                            className="h-16 w-16 mx-auto object-contain rounded-2xl border border-border p-1.5 bg-background shadow-2xs"
                        />
                    ) : (
                        <div className="mx-auto h-12 w-12 rounded-2xl bg-brand/10 border border-brand/25 flex items-center justify-center text-brand">
                            <UserPlus className="h-6 w-6" />
                        </div>
                    )}
                    <CardTitle className="text-xl font-black text-foreground">
                        {clubInfo ? `Join ${clubInfo.name}` : "Join ClubFlow"}
                    </CardTitle>
                    <CardDescription className="text-xs text-muted-foreground">
                        {invitedPlayer
                            ? `Create your login for ${invitedPlayer.first_name} ${invitedPlayer.last_name} — pay subs, RSVP & view fixtures.`
                            : clubInfo
                              ? "Pick your name from the squad list to create your player account for subs, fines & availability."
                              : "Create your ClubFlow Player Account."}
                    </CardDescription>
                </CardHeader>

                <CardContent className="p-6">
                    {success ? (
                        <div className="flex flex-col items-center justify-center py-6 text-center space-y-3">
                            <div className="h-12 w-12 rounded-full bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
                                <CheckCircle2 className="h-6 w-6 animate-bounce" />
                            </div>
                            <h3 className="font-extrabold text-lg text-foreground">Account Ready!</h3>
                            <p className="text-xs text-muted-foreground">Taking you to your Player Portal...</p>
                        </div>
                    ) : (
                        <form onSubmit={handleSignup} className="space-y-4">
                            {error && (
                                <div className="bg-rose-500/10 border border-rose-500/30 rounded-xl p-3 flex items-center gap-2.5 text-rose-700 dark:text-rose-300 text-xs font-medium">
                                    <AlertCircle className="h-4 w-4 shrink-0" />
                                    <span>{error}</span>
                                </div>
                            )}

                            {clubInfo && unclaimedPlayers.length > 0 && (
                                <div className="space-y-1">
                                    <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                                        Your Squad Profile
                                    </label>
                                    <select
                                        value={selectedPlayerId}
                                        onChange={(e) => handleSelectSquadProfile(e.target.value)}
                                        required
                                        className="w-full h-10 rounded-xl border border-border bg-background px-3 text-xs font-bold text-foreground"
                                    >
                                        <option value="">— Select your name —</option>
                                        {unclaimedPlayers.map((p) => (
                                            <option key={p.id} value={p.id}>
                                                {p.first_name} {p.last_name}
                                                {p.position ? ` (${p.position})` : ""}
                                            </option>
                                        ))}
                                        <option value="__new__">+ My name isn&apos;t listed yet</option>
                                    </select>
                                </div>
                            )}

                            {(!clubInfo || selectedPlayerId === "__new__" || !selectedPlayerId) && (

                            <div className="grid grid-cols-2 gap-3">
                                <div className="space-y-1">
                                    <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">First Name</label>
                                    <Input
                                        value={firstName}
                                        onChange={(e) => setFirstName(e.target.value)}
                                        required
                                        className="bg-background border-border text-foreground text-xs h-10"
                                        placeholder="First Name"
                                    />
                                </div>
                                <div className="space-y-1">
                                    <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Last Name</label>
                                    <Input
                                        value={lastName}
                                        onChange={(e) => setLastName(e.target.value)}
                                        required
                                        className="bg-background border-border text-foreground text-xs h-10"
                                        placeholder="Last Name"
                                    />
                                </div>
                            </div>
                            )}

                            <div className="space-y-1">
                                <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Email Address</label>
                                <Input
                                    type="email"
                                    value={email}
                                    onChange={(e) => setEmail(e.target.value)}
                                    required
                                    className="bg-background border-border text-foreground text-xs h-10"
                                    placeholder="you@example.com"
                                />
                            </div>

                            <div className="space-y-1">
                                <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Password</label>
                                <div className="relative">
                                    <Input
                                        type={showPassword ? "text" : "password"}
                                        value={password}
                                        onChange={(e) => setPassword(e.target.value)}
                                        required
                                        className="bg-background border-border text-foreground text-xs h-10 pr-10"
                                        placeholder="••••••••"
                                    />
                                    <button
                                        type="button"
                                        onClick={() => setShowPassword((prev) => !prev)}
                                        aria-label={showPassword ? "Hide password" : "Show password"}
                                        className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground focus:outline-none"
                                    >
                                        {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                                    </button>
                                </div>
                            </div>

                            <Button
                                type="submit"
                                disabled={loading}
                                className="w-full bg-brand hover:bg-brand/90 text-white font-bold h-10 transition-all mt-2"
                            >
                                {loading ? "Creating account..." : "Join ClubFlow"}
                            </Button>

                            <p className="text-[11px] text-muted-foreground text-center leading-relaxed pt-1">
                                For players aged <strong>16+</strong> (or a parent/legal guardian for players under 16). By creating an account, you agree to ClubFlow&apos;s{" "}
                                <Link href="/terms" className="underline hover:text-foreground">
                                    Terms
                                </Link>{" "}
                                and{" "}
                                <Link href="/privacy" className="underline hover:text-foreground">
                                    Privacy Policy
                                </Link>
                                .
                            </p>
                        </form>
                    )}
                </CardContent>
            </Card>
        </div>
    );
}

export default function PlayerSignupPage() {
    return (
        <Suspense fallback={
            <div className="min-h-screen bg-background flex items-center justify-center p-4">
                <div className="flex flex-col items-center gap-3">
                    <RefreshCw className="h-8 w-8 text-brand animate-spin" />
                    <p className="text-muted-foreground text-xs font-semibold">Loading signup form...</p>
                </div>
            </div>
        }>
            <PlayerSignupForm />
        </Suspense>
    );
}
