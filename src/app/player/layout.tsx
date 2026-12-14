"use client";

import { useState, useEffect } from "react";
import { useRouter, usePathname } from "next/navigation";
import { supabase, unproxiedSupabase } from "@/lib/supabase";
import { canAccessSubsPayments } from "@/lib/feature-flags";
import { Calendar, User, ShieldCheck, LogOut, CheckSquare, RefreshCw, CreditCard } from "lucide-react";
import Link from "next/link";

export default function PlayerLayout({ children }: { children: React.ReactNode }) {
    const router = useRouter();
    const pathname = usePathname();
    
    const [loading, setLoading] = useState(true);
    const [playerName, setPlayerName] = useState("");
    const [paymentsHref, setPaymentsHref] = useState<string | null>(null);

    useEffect(() => {
        async function checkSession() {
            try {
                const { data: { session } } = await supabase.auth.getSession();
                if (!session?.user) {
                    router.push("/login");
                    return;
                }

                const { data: player, error } = await unproxiedSupabase
                    .from("players")
                    .select("id, club_id, first_name, last_name")
                    .eq("user_id", session.user.id)
                    .single();

                if (error || !player) {
                    setPlayerName(session.user.user_metadata?.first_name || "Player");
                } else {
                    setPlayerName(`${player.first_name} ${player.last_name}`);
                    if (player.club_id) {
                        const [{ count: payCount }, { data: clubRow }] = await Promise.all([
                            unproxiedSupabase
                                .from("player_payment_requests")
                                .select("id", { count: "exact", head: true })
                                .eq("player_id", player.id),
                            unproxiedSupabase
                                .from("clubs")
                                .select("stripe_connect_onboarding_completed")
                                .eq("id", player.club_id)
                                .maybeSingle(),
                        ]);
                        if (
                            (payCount || 0) > 0 ||
                            clubRow?.stripe_connect_onboarding_completed ||
                            canAccessSubsPayments(session.user.email)
                        ) {
                            setPaymentsHref(`/pay/club/${player.club_id}?player=${player.id}`);
                        }
                    }
                }
                setLoading(false);
            } catch (err) {
                console.error("Layout verification failed:", err);
                router.push("/login");
            }
        }

        checkSession();
    }, [router]);

    const handleLogout = async () => {
        await supabase.auth.signOut();
        router.push("/login");
    };

    if (loading) {
        return (
            <div className="min-h-screen bg-slate-950 flex items-center justify-center p-4">
                <div className="flex flex-col items-center gap-3">
                    <RefreshCw className="h-10 w-10 text-red-600 animate-spin" />
                    <p className="text-slate-400 text-sm font-medium">Authenticating profile session...</p>
                </div>
            </div>
        );
    }

    const navigation = [
        { name: "Home", href: "/player", icon: ShieldCheck },
        { name: "Availability", href: "/player/availability", icon: CheckSquare },
        { name: "Fixtures", href: "/player/fixtures", icon: Calendar },
        ...(paymentsHref ? [{ name: "Payments", href: paymentsHref, icon: CreditCard }] : []),
        { name: "Profile", href: "/player/profile", icon: User },
    ];

    return (
        <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
            {/* Header Navigation */}
            <header className="bg-slate-900 border-b border-slate-800 sticky top-0 z-40">
                <div className="max-w-4xl mx-auto px-4 h-16 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                        <div className="h-8 w-8 rounded-lg bg-red-600 flex items-center justify-center font-bold text-white text-sm">
                            CF
                        </div>
                        <span className="font-bold text-base tracking-tight text-white">Player Portal</span>
                    </div>

                    <div className="flex items-center gap-4">
                        <span className="text-xs font-semibold text-slate-400 hidden sm:inline">
                            👤 {playerName}
                        </span>
                        <button 
                            onClick={handleLogout}
                            className="text-xs font-semibold text-slate-400 hover:text-red-400 flex items-center gap-1.5 transition-colors p-1"
                        >
                            <LogOut className="h-4 w-4" /> <span className="hidden sm:inline">Logout</span>
                        </button>
                    </div>
                </div>
            </header>

            {/* Main content grid */}
            <main className="flex-1 max-w-4xl w-full mx-auto px-4 py-6 pb-20">
                {children}
            </main>

            {/* Bottom Mobile Tab Bar */}
            <nav className="fixed bottom-0 left-0 right-0 bg-slate-900 border-t border-slate-800 z-40 sm:hidden">
                <div className={`grid ${navigation.length === 5 ? "grid-cols-5" : "grid-cols-4"} h-14`}>
                    {navigation.map((item) => {
                        const Icon = item.icon;
                        const active = pathname === item.href;
                        return (
                            <Link 
                                key={item.name} 
                                href={item.href}
                                className={`flex flex-col items-center justify-center text-[10px] font-bold ${
                                    active ? "text-red-500" : "text-slate-400 hover:text-slate-200"
                                }`}
                            >
                                <Icon className="h-5 w-5 mb-0.5" />
                                {item.name}
                            </Link>
                        );
                    })}
                </div>
            </nav>

            {/* Sidebar navigation for desktop */}
            <nav className="hidden sm:block fixed left-4 top-24 w-40 space-y-1">
                {navigation.map((item) => {
                    const Icon = item.icon;
                    const active = pathname === item.href;
                    return (
                        <Link 
                            key={item.name} 
                            href={item.href}
                            className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-bold transition-all ${
                                active 
                                    ? "bg-red-600 text-white shadow-lg shadow-red-600/10" 
                                    : "text-slate-400 hover:bg-slate-900 hover:text-slate-200"
                            }`}
                        >
                            <Icon className="h-4.5 w-4.5" />
                            {item.name}
                        </Link>
                    );
                })}
            </nav>
        </div>
    );
}
