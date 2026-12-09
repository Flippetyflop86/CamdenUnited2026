"use client";

import { useState, useEffect } from "react";
import { Sidebar } from "@/components/layout/sidebar";
import { Menu, LayoutDashboard, Users, Activity, CreditCard, Search, Plus, UserPlus, Calendar, Target, ShieldHalf, MessageSquarePlus } from "lucide-react";
import Link from "next/link";
import { FeedbackDialog } from "@/components/feedback/feedback-dialog";
import { useClub } from "@/context/club-context";
import { cn } from "@/lib/utils";
import { usePathname, useRouter } from "next/navigation";
import { PageGuard } from "@/components/layout/page-guard";
import { useAuth } from "@/context/auth-context";
import { PageContainer } from "@/components/layout/page-container";

export default function AppShell({ children }: { children: React.ReactNode }) {
    const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
    const { settings, isLoaded } = useClub();
    const pathname = usePathname();
    const router = useRouter();
    const { user, role, isLoading: authLoading, isLoggingOut } = useAuth();
    const [isFabOpen, setIsFabOpen] = useState(false);
    const [feedbackOpen, setFeedbackOpen] = useState(false);
    const [theme, setTheme] = useState<"light" | "dark">("light");

    useEffect(() => {
        const currentTheme = (localStorage.getItem("theme") as "light" | "dark") || "light";
        setTheme(currentTheme);
        if (currentTheme === "dark") {
            document.documentElement.classList.add("dark");
        } else {
            document.documentElement.classList.remove("dark");
        }

        const handleThemeChange = (e: Event) => {
            const detail = (e as CustomEvent).detail;
            setTheme(detail);
        };
        window.addEventListener("theme-changed", handleThemeChange);
        return () => window.removeEventListener("theme-changed", handleThemeChange);
    }, []);

    const cleanPath = pathname?.endsWith("/") && pathname.length > 1 ? pathname.slice(0, -1) : pathname;
    const isPublicCheckin =
        cleanPath?.startsWith("/checkin") ||
        cleanPath?.startsWith("/match-checkin") ||
        cleanPath?.startsWith("/respond") ||
        cleanPath?.startsWith("/pay") ||
        cleanPath?.startsWith("/claim") ||
        cleanPath?.startsWith("/scout") ||
        cleanPath?.startsWith("/squad-onboarding");
    const isLegalPage = cleanPath === "/privacy" || cleanPath === "/terms";
    const isAuthPage = ["/login", "/signup", "/reset-password", "/update-password", "/join", "/signup/player"].includes(cleanPath);
    const isOnboardingPage = cleanPath === "/onboarding";
    const isNoShellPage = isAuthPage || isOnboardingPage || isPublicCheckin || isLegalPage || cleanPath === "/" || !cleanPath;

    const isPlayerPortalPage = cleanPath?.startsWith("/player") && cleanPath !== "/player-payments";

    useEffect(() => {
        if (authLoading || !isLoaded || isLoggingOut) return;

        const isPlayerUser = role?.toLowerCase() === "player";
        const needsOnboarding = !!user && !isPlayerUser && !isPlayerPortalPage && ((role && !settings.isOnboarded) || !role);
        if (needsOnboarding && !isNoShellPage) {
            router.push('/onboarding');
        }
    }, [isLoaded, settings.isOnboarded, isNoShellPage, isPlayerPortalPage, router, authLoading, role, user, isLoggingOut]);

    if (isNoShellPage) {
        return <main className="min-h-screen bg-background text-foreground">{children}</main>;
    }

    if (isLoaded && !settings.isOnboarded && role?.toLowerCase() !== "player" && !isPlayerPortalPage && !isAuthPage && !isOnboardingPage) {
        return (
            <div className="min-h-screen bg-[#060911] flex items-center justify-center">
                <div className="flex flex-col items-center gap-4">
                    <div className="h-8 w-8 rounded-full border-4 border-brand border-t-transparent animate-spin" />
                    <p className="text-slate-400 font-medium text-sm">Preparing your club workspace...</p>
                </div>
            </div>
        );
    }

    const hideMobileFab = cleanPath === "/opposition" || cleanPath === "/matchday-xi";

    return (
        <div className="flex h-[100dvh] w-full bg-background overflow-hidden text-foreground">
            {/* Mobile Header */}
            <header className="fixed top-0 left-0 right-0 h-16 bg-slate-900 flex items-center px-4 justify-between z-40 md:hidden">
                <div className="flex items-center gap-3 overflow-hidden">
                    {settings.logo ? (
                        <img src={settings.logo} alt={settings.name} className="h-8 w-8 object-contain" />
                    ) : (
                        <div className="h-8 w-8 rounded-full bg-slate-800 flex items-center justify-center shrink-0">
                            <span className="text-sm font-bold text-white">{settings.name.charAt(0).toUpperCase()}</span>
                        </div>
                    )}
                    <span className="font-bold text-white truncate">{settings.name}</span>
                </div>
                <div className="flex items-center gap-1">
                    <button
                        onClick={() => setFeedbackOpen(true)}
                        className="p-2 text-slate-400 hover:text-white"
                        aria-label="Send feedback"
                        title="Send Feedback / Report Bug"
                    >
                        <MessageSquarePlus className="h-5 w-5" />
                    </button>
                    <button
                        onClick={() => window.dispatchEvent(new CustomEvent("open-global-search"))}
                        className="p-2 text-slate-400 hover:text-white"
                        aria-label="Open search"
                        title="Search"
                    >
                        <Search className="h-5 w-5" />
                    </button>
                    <button
                        onClick={() => setIsMobileMenuOpen(true)}
                        className="p-2 text-slate-400 hover:text-white"
                        aria-label="Open menu"
                    >
                        <Menu className="h-6 w-6" />
                    </button>
                </div>
            </header>

            {/* Sidebar Desktop */}
            <aside className="hidden h-full w-64 flex-shrink-0 md:block">
                <Sidebar />
            </aside>

            {/* Mobile Sidebar Overlay */}
            <div
                className={cn(
                    "fixed inset-0 z-50 bg-slate-900/80 backdrop-blur-sm md:hidden transition-opacity duration-300",
                    isMobileMenuOpen ? "opacity-100" : "opacity-0 pointer-events-none"
                )}
                onClick={() => setIsMobileMenuOpen(false)}
            />

            {/* Mobile Sidebar Content */}
            <aside
                className={cn(
                    "fixed inset-y-0 left-0 z-50 w-64 bg-slate-900 transform transition-transform duration-300 ease-in-out md:hidden",
                    isMobileMenuOpen ? "translate-x-0" : "-translate-x-full"
                )}
            >
                <Sidebar onClose={() => setIsMobileMenuOpen(false)} />
            </aside>

            <main className="flex-1 overflow-y-auto p-3.5 sm:p-4 md:p-8 lg:p-10 mt-16 md:mt-0 pb-24 md:pb-8 relative scrollbar-thin">
                <PageGuard>
                    <PageContainer>
                        {children}
                    </PageContainer>
                </PageGuard>
            </main>

            {/* Universal Add Button (FAB) - Mobile Only (Hidden on Opposition & Matchday XI so it never covers Save/Pitch controls) */}
            {!hideMobileFab && (
                <div className="fixed bottom-20 right-5 z-40 flex md:hidden flex-col items-end gap-3">
                    {isFabOpen && (
                        <div className="flex flex-col items-end gap-2.5 mb-2 animate-in slide-in-from-bottom-5 duration-200">
                            {/* Add Match */}
                            <Link 
                                href="/matches?add=true" 
                                onClick={() => setIsFabOpen(false)}
                                className="flex items-center gap-2 bg-slate-900 text-white hover:bg-slate-800 px-4 py-2 rounded-xl shadow-lg border border-slate-700/50 text-xs font-bold transition-all"
                            >
                                <Calendar className="h-4 w-4 text-red-500" />
                                <span>Schedule Match</span>
                            </Link>
                            {/* Add Training */}
                            <Link 
                                href="/training?add=true" 
                                onClick={() => setIsFabOpen(false)}
                                className="flex items-center gap-2 bg-slate-900 text-white hover:bg-slate-800 px-4 py-2 rounded-xl shadow-lg border border-slate-700/50 text-xs font-bold transition-all"
                            >
                                <Activity className="h-4 w-4 text-red-500" />
                                <span>Schedule Training</span>
                            </Link>
                            {/* Add Player */}
                            <Link 
                                href="/squad?add=true" 
                                onClick={() => setIsFabOpen(false)}
                                className="flex items-center gap-2 bg-slate-900 text-white hover:bg-slate-800 px-4 py-2 rounded-xl shadow-lg border border-slate-700/50 text-xs font-bold transition-all"
                            >
                                <UserPlus className="h-4 w-4 text-red-500" />
                                <span>Add Player</span>
                            </Link>
                        </div>
                    )}
                    <button
                        onClick={() => setIsFabOpen(!isFabOpen)}
                        className="h-12 w-12 rounded-full bg-primary hover:bg-primary/90 text-primary-foreground flex items-center justify-center shadow-xl transition-transform duration-200 active:scale-95"
                        style={{ transform: isFabOpen ? "rotate(45deg)" : "none" }}
                        aria-label="Universal Add Actions"
                    >
                        <Plus className="h-5 w-5" />
                    </button>
                </div>
            )}

            {/* Mobile Bottom Navigation Bar */}
            <nav className="fixed bottom-0 left-0 right-0 h-16 bg-slate-900 border-t border-slate-800 grid grid-cols-5 items-center z-40 md:hidden pb-safe">
                <Link
                    href="/dashboard"
                    className={cn(
                        "flex flex-col items-center justify-center gap-1 text-[10px] font-medium h-full transition-colors",
                        pathname === "/dashboard" ? "text-red-500 font-semibold" : "text-slate-400 hover:text-white"
                    )}
                >
                    <LayoutDashboard className="h-4 w-4" />
                    <span>Home</span>
                </Link>
                <Link
                    href="/squad"
                    className={cn(
                        "flex flex-col items-center justify-center gap-1 text-[10px] font-medium h-full transition-colors",
                        pathname === "/squad" || pathname?.startsWith("/squad/") ? "text-red-500 font-semibold" : "text-slate-400 hover:text-white"
                    )}
                >
                    <Users className="h-4 w-4" />
                    <span>Squad</span>
                </Link>
                <Link
                    href="/matchday-xi"
                    className={cn(
                        "flex flex-col items-center justify-center gap-1 text-[10px] font-medium h-full transition-colors",
                        pathname === "/matchday-xi" ? "text-red-500 font-semibold" : "text-slate-400 hover:text-white"
                    )}
                >
                    <ShieldHalf className="h-4 w-4" />
                    <span>Match XI</span>
                </Link>
                <Link
                    href="/matches"
                    className={cn(
                        "flex flex-col items-center justify-center gap-1 text-[10px] font-medium h-full transition-colors",
                        pathname === "/matches" || pathname?.startsWith("/matches/") ? "text-red-500 font-semibold" : "text-slate-400 hover:text-white"
                    )}
                >
                    <Calendar className="h-4 w-4" />
                    <span>Fixtures</span>
                </Link>
                <Link
                    href="/opposition"
                    className={cn(
                        "flex flex-col items-center justify-center gap-1 text-[10px] font-medium h-full transition-colors",
                        pathname === "/opposition" ? "text-red-500 font-semibold" : "text-slate-400 hover:text-white"
                    )}
                >
                    <Target className="h-4 w-4" />
                    <span>Opposition</span>
                </Link>
            </nav>

            <FeedbackDialog open={feedbackOpen} onOpenChange={setFeedbackOpen} />
        </div>
    );
}
