"use client";

import React, { useEffect, useState, use, useMemo } from "react";
import { calculateClubFlowFee, parsePaymentDescription } from "@/lib/clubflow-pay";
import { getAccessibleClubPalette } from "@/context/club-context";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
    ShieldCheck,
    Landmark,
    CheckCircle2,
    Clock,
    Receipt,
    CreditCard,
    User,
    Calendar,
    Coins,
    Sparkles,
    XCircle,
} from "lucide-react";

interface ClubPayPortalProps {
    params: Promise<{ clubId: string }>;
}

const QUICK_PAY_PRESETS = [
    { label: "⚽ Matchday Sub", amount: 5 },
    { label: "🏃 Training Sub", amount: 4 },
    { label: "📅 Monthly Subs", amount: 25 },
    { label: "👕 Kit / Signing-On Fee", amount: 30 },
];

export default function ClubPlayerPayPortalPage({ params }: ClubPayPortalProps) {
    const { clubId } = use(params);
    const [club, setClub] = useState<any>(null);
    const [players, setPlayers] = useState<any[]>([]);
    const [payments, setPayments] = useState<any[]>([]);
    const [selectedPlayerId, setSelectedPlayerId] = useState<string>("");
    const [loading, setLoading] = useState(true);
    const [payingId, setPayingId] = useState<string | null>(null);
    const [decliningId, setDecliningId] = useState<string | null>(null);
    const [payingAll, setPayingAll] = useState(false);
    const [portalTab, setPortalTab] = useState<"fines" | "quickpay">("fines");
    const [paymentBanner, setPaymentBanner] = useState<"success" | "cancelled" | null>(null);

    // Quick-Pay into club state (supports pre-filled custom payment links via ?amount=...&for=...&locked=1)
    const [quickAmount, setQuickAmount] = useState<string>("5");
    const [quickReason, setQuickReason] = useState<string>("⚽ Matchday Sub");
    const [lockedLinkConfig, setLockedLinkConfig] = useState<{ amount: string; reason: string } | null>(null);
    const [submittingQuickPay, setSubmittingQuickPay] = useState(false);

    const rememberKey = `clubflow_remembered_player_${clubId}`;

    const handleSelectPlayer = (pid: string) => {
        setSelectedPlayerId(pid);
        try {
            if (pid) localStorage.setItem(rememberKey, pid);
            else localStorage.removeItem(rememberKey);
        } catch {}
    };

    useEffect(() => {
        const searchParams = new URLSearchParams(window.location.search);
        const preselectedPlayer = searchParams.get("player");
        const paymentResult = searchParams.get("payment");
        const paidIdsParam = searchParams.get("ids");
        const tabParam = searchParams.get("tab");
        const amountParam = searchParams.get("amount");
        const forParam = searchParams.get("for");
        const lockedParam = searchParams.get("locked");

        if (amountParam && Number(amountParam) > 0) {
            setQuickAmount(String(Number(amountParam)));
            setPortalTab("quickpay");
        }
        if (forParam && forParam.trim()) {
            setQuickReason(forParam.trim());
            setPortalTab("quickpay");
        }
        if (tabParam === "quickpay") {
            setPortalTab("quickpay");
        }
        if (lockedParam === "1" && amountParam && Number(amountParam) > 0 && forParam?.trim()) {
            setLockedLinkConfig({
                amount: String(Number(amountParam)),
                reason: forParam.trim(),
            });
            setPortalTab("quickpay");
        }

        if (preselectedPlayer) {
            setSelectedPlayerId(preselectedPlayer);
            try {
                localStorage.setItem(rememberKey, preselectedPlayer);
            } catch {}
        } else {
            try {
                const remembered = localStorage.getItem(rememberKey);
                if (remembered) setSelectedPlayerId(remembered);
            } catch {}
        }

        async function loadClubPortal() {
            try {
                if (paymentResult === "success" && paidIdsParam) {
                    const ids = paidIdsParam.split(",").map(s => s.trim()).filter(Boolean);
                    if (ids.length > 0) {
                        const verifyRes = await fetch("/api/checkout/verify-payment", {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ paymentIds: ids }),
                        })
                            .then(r => r.json())
                            .catch(() => null);

                        if (verifyRes?.status === "Paid") {
                            setPaymentBanner("success");
                        }
                    }
                } else if (paymentResult === "cancelled") {
                    setPaymentBanner("cancelled");
                }

                const res = await fetch(`/api/public/club-pay/${encodeURIComponent(clubId)}`);
                if (res.ok) {
                    const data = await res.json();
                    setClub(data.club || null);
                    setPlayers(data.players || []);
                    setPayments(data.payments || []);
                }
            } catch (err) {
                console.error("Failed to load ClubFlow Pay portal:", err);
            } finally {
                setLoading(false);
            }
        }

        loadClubPortal();
    }, [clubId, rememberKey]);

    const playerPayments = useMemo(() => {
        if (!selectedPlayerId) return [];
        return payments.filter(p => p.player_id === selectedPlayerId);
    }, [payments, selectedPlayerId]);

    const unpaidPayments = useMemo(() => {
        return playerPayments.filter(p => p.status === "Unpaid");
    }, [playerPayments]);

    const paidPayments = useMemo(() => {
        return playerPayments.filter(p => p.status === "Paid");
    }, [playerPayments]);

    const payAllSummary = useMemo(() => {
        let baseTotal = 0;
        let payableTotal = 0;
        let feeTotal = 0;
        for (const p of unpaidPayments) {
            const meta = parsePaymentDescription(p.description);
            const fb = calculateClubFlowFee(Number(p.amount || 0), meta.feeCoverage);
            baseTotal += fb.basePrice;
            payableTotal += fb.playerTotalPayable;
            if (meta.feeCoverage === "player") {
                feeTotal += fb.transactionFee;
            }
        }
        return { baseTotal, payableTotal, feeTotal };
    }, [unpaidPayments]);

    const quickPayBreakdown = useMemo(() => {
        return calculateClubFlowFee(Number(quickAmount || 0), "player");
    }, [quickAmount]);

    const handlePayNow = async (paymentId: string) => {
        setPayingId(paymentId);
        try {
            const res = await fetch("/api/checkout/connect-session", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ paymentId }),
            });
            const data = await res.json();
            if (data.url) {
                window.location.href = data.url;
            } else {
                alert(
                    data.error ||
                        "Unable to open Stripe checkout. Please ask your club manager to verify their Stripe payout account."
                );
            }
        } catch (err) {
            console.error("Error launching Stripe checkout:", err);
            alert("An error occurred starting checkout.");
        } finally {
            setPayingId(null);
        }
    };

    const handleDeclineOptional = async (paymentId: string) => {
        setDecliningId(paymentId);
        try {
            const res = await fetch("/api/payments/respond", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ paymentId, action: "decline" }),
            });
            const data = await res.json();
            if (data.payment) {
                setPayments(prev => prev.map(p => (p.id === paymentId ? data.payment : p)));
            } else {
                alert(data.error || "Could not decline payment.");
            }
        } catch {
            alert("An error occurred updating this payment.");
        } finally {
            setDecliningId(null);
        }
    };

    const handlePayAllPayments = async () => {
        if (unpaidPayments.length === 0) return;
        if (unpaidPayments.length === 1) {
            await handlePayNow(unpaidPayments[0].id);
            return;
        }
        setPayingAll(true);
        try {
            const res = await fetch("/api/checkout/connect-session", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ paymentIds: unpaidPayments.map(p => p.id) }),
            });
            const data = await res.json();
            if (data.url) {
                window.location.href = data.url;
            } else {
                alert(
                    data.error ||
                        "Unable to open Stripe checkout. Please ask your club manager to verify their Stripe payout account."
                );
            }
        } catch (err) {
            console.error("Error launching bundled Stripe checkout:", err);
            alert("An error occurred starting checkout.");
        } finally {
            setPayingAll(false);
        }
    };

    const handleQuickPaySubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!selectedPlayerId) {
            alert("Please select your name first.");
            return;
        }
        if (!quickAmount || Number(quickAmount) <= 0 || !quickReason.trim()) {
            alert("Please enter an amount and what the payment is for.");
            return;
        }
        setSubmittingQuickPay(true);
        try {
            const res = await fetch("/api/checkout/connect-session", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    quickPay: {
                        clubId,
                        playerId: selectedPlayerId,
                        amount: parseFloat(quickAmount),
                        description: quickReason.trim(),
                        feeCoverage: "player",
                    },
                }),
            });
            const data = await res.json();
            if (data.url) {
                window.location.href = data.url;
            } else {
                alert(
                    data.error ||
                        "Unable to open Stripe checkout. Please ask your club manager to verify their Stripe payout account."
                );
            }
        } catch (err) {
            console.error("Error launching quick pay:", err);
            alert("An error occurred starting checkout.");
        } finally {
            setSubmittingQuickPay(false);
        }
    };

    const primaryColor = club?.primary_color || "#dc2626";
    const palette = getAccessibleClubPalette(primaryColor);
    const selectedPlayer = players.find(p => p.id === selectedPlayerId);
    const todayStr = new Date().toISOString().split("T")[0];

    if (loading) {
        return (
            <div className="min-h-screen bg-background flex items-center justify-center p-4">
                <div className="flex flex-col items-center gap-3">
                    <div className="h-8 w-8 rounded-full border-4 border-brand border-t-transparent animate-spin" />
                    <p className="text-muted-foreground text-sm font-medium">Loading Club Payments...</p>
                </div>
            </div>
        );
    }

    return (
        <div className="min-h-screen bg-background text-foreground py-6 sm:py-10 px-4">
            <div className="max-w-lg mx-auto space-y-4">
                {/* Payment Confirmation Banner */}
                {paymentBanner === "success" && (
                    <div className="rounded-2xl bg-emerald-500/15 border border-emerald-500/40 p-4 flex items-start gap-3">
                        <CheckCircle2 className="h-5 w-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                        <div>
                            <h4 className="text-sm font-bold text-foreground">Payment Complete!</h4>
                            <p className="text-xs text-muted-foreground mt-0.5">
                                Thank you — your payment has been settled and marked as Paid.
                            </p>
                        </div>
                    </div>
                )}

                {/* Club Header */}
                <Card className="border-border bg-surface-1 shadow-md overflow-hidden relative">
                    <div className="absolute top-0 left-0 right-0 h-1.5" style={{ backgroundColor: primaryColor }} />
                    <CardHeader className="text-center pt-6 pb-4 space-y-2">
                        {club?.logo ? (
                            <img
                                src={club.logo}
                                alt={club.name}
                                className="h-16 w-16 mx-auto object-contain rounded-2xl border border-border p-1.5 bg-background shadow-2xs"
                            />
                        ) : (
                            <div className="h-14 w-14 mx-auto rounded-2xl border border-border bg-surface-2 flex items-center justify-center">
                                <Landmark className="h-7 w-7 text-muted-foreground" />
                            </div>
                        )}

                        <div className="space-y-1">
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 text-[11px] font-bold">
                                1-Tap Checkout • Apple Pay, Google Pay &amp; Card
                            </span>
                            <CardTitle className="text-xl font-black text-foreground pt-0.5">
                                {club?.name || "Football Club"}
                            </CardTitle>
                            <CardDescription className="text-muted-foreground text-xs">
                                Select your name once — your phone remembers you next time you open this link.
                            </CardDescription>
                        </div>
                    </CardHeader>

                    <CardContent className="px-5 pb-5 space-y-3">
                        <div className="space-y-1.5">
                            <div className="flex items-center justify-between">
                                <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                                    <User className="h-3.5 w-3.5" /> Your Player Profile
                                </label>
                                {selectedPlayer && (
                                    <span className="text-[11px] text-emerald-600 dark:text-emerald-400 font-bold">
                                        ✓ Remembered on this device
                                    </span>
                                )}
                            </div>
                            <select
                                value={selectedPlayerId}
                                onChange={e => handleSelectPlayer(e.target.value)}
                                className="w-full h-11 rounded-xl border border-border bg-background px-3.5 text-sm font-bold text-foreground focus:outline-none focus:ring-2 focus:ring-brand/40"
                            >
                                <option value="">— Tap to choose your name —</option>
                                {players.map(p => {
                                    const unpaidCount = payments.filter(
                                        x => x.player_id === p.id && x.status === "Unpaid"
                                    ).length;
                                    return (
                                        <option key={p.id} value={p.id}>
                                            {p.first_name} {p.last_name}
                                            {unpaidCount > 0 ? ` (${unpaidCount} unpaid)` : ""}
                                        </option>
                                    );
                                })}
                            </select>
                        </div>

                        {/* Mode Switcher Tabs once Player is Selected */}
                        {selectedPlayer && !lockedLinkConfig && (
                            <div className="grid grid-cols-2 gap-1.5 bg-surface-2 p-1 rounded-xl border border-border">
                                <button
                                    type="button"
                                    onClick={() => setPortalTab("fines")}
                                    className={`py-2 px-3 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
                                        portalTab === "fines"
                                            ? "bg-emerald-600 text-white shadow-2xs"
                                            : "text-muted-foreground hover:text-foreground"
                                    }`}
                                >
                                    <Receipt className="h-3.5 w-3.5" />
                                    My Payments ({unpaidPayments.length})
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setPortalTab("quickpay")}
                                    className={`py-2 px-3 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
                                        portalTab === "quickpay"
                                            ? "bg-emerald-600 text-white shadow-2xs"
                                            : "text-muted-foreground hover:text-foreground"
                                    }`}
                                >
                                    <Coins className="h-3.5 w-3.5" />
                                    Pay Custom Amount
                                </button>
                            </div>
                        )}
                    </CardContent>
                </Card>

                {/* TAB 1: SELECTED PLAYER'S UNPAID PAYMENTS */}
                {selectedPlayer && portalTab === "fines" && (
                    <div className="space-y-4">
                        <Card className="border-border bg-surface-1 shadow-xs">
                            <CardHeader className="pb-3 border-b border-border">
                                <div className="flex items-center justify-between gap-2">
                                    <CardTitle className="text-base font-extrabold text-foreground">
                                        Outstanding Payments ({unpaidPayments.length})
                                    </CardTitle>
                                    {unpaidPayments.length > 0 && (
                                        <Badge className="bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30 text-xs font-bold">
                                            £{payAllSummary.baseTotal.toFixed(2)} Total
                                        </Badge>
                                    )}
                                </div>
                            </CardHeader>
                            <CardContent className="pt-4 space-y-3">
                                {unpaidPayments.length > 1 && (
                                    <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 space-y-2.5">
                                        <div className="flex items-center justify-between text-xs">
                                            <span className="font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                                                <Sparkles className="h-3.5 w-3.5" /> Settle All {unpaidPayments.length} Payments Together
                                            </span>
                                            <span className="font-black text-foreground text-sm">
                                                £{payAllSummary.payableTotal.toFixed(2)}
                                            </span>
                                        </div>
                                        <Button
                                            onClick={handlePayAllPayments}
                                            disabled={payingAll}
                                            className="w-full h-10 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs shadow-xs"
                                        >
                                            <CreditCard className="h-4 w-4 mr-1.5" />
                                            {payingAll
                                                ? "Opening Checkout..."
                                                : `Pay All ${unpaidPayments.length} (£${payAllSummary.payableTotal.toFixed(2)})`}
                                        </Button>
                                    </div>
                                )}

                                {unpaidPayments.length === 0 ? (
                                    <div className="text-center py-8 space-y-2">
                                        <CheckCircle2 className="h-10 w-10 text-emerald-500 mx-auto" />
                                        <p className="text-sm font-extrabold text-foreground">All up to date!</p>
                                        <p className="text-xs text-muted-foreground">
                                            You have no unpaid subs or fines, {selectedPlayer.first_name}.
                                        </p>
                                        <Button
                                            variant="outline"
                                            size="sm"
                                            onClick={() => setPortalTab("quickpay")}
                                            className="mt-1 text-xs font-bold"
                                        >
                                            <Coins className="h-3.5 w-3.5 mr-1.5 text-emerald-600" /> Pay Custom Amount →
                                        </Button>
                                    </div>
                                ) : (
                                    unpaidPayments.map(pay => {
                                        const meta = parsePaymentDescription(pay.description);
                                        const breakdown = calculateClubFlowFee(Number(pay.amount), meta.feeCoverage);
                                        const isOverdue = Boolean(meta.dueDate && meta.dueDate < todayStr);

                                        return (
                                            <div
                                                key={pay.id}
                                                className="p-4 rounded-xl border border-border bg-background space-y-3"
                                            >
                                                <div className="flex items-start justify-between gap-2">
                                                    <div>
                                                        <h4 className="font-extrabold text-sm text-foreground">
                                                            {meta.cleanDescription}
                                                        </h4>
                                                        <p className="text-[11px] text-muted-foreground mt-0.5">
                                                            {meta.payoutAccountLabel || `${club?.name} Account`}
                                                        </p>
                                                    </div>
                                                    <div className="flex items-center gap-1.5 shrink-0">
                                                        {meta.requirement === "optional" && (
                                                            <Badge
                                                                variant="outline"
                                                                className="bg-sky-500/10 text-sky-700 dark:text-sky-300 border-sky-500/30 text-[10px] font-bold"
                                                            >
                                                                Optional
                                                            </Badge>
                                                        )}
                                                        <Badge
                                                            className={
                                                                isOverdue
                                                                    ? "bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30 text-[10px] font-bold"
                                                                    : "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30 text-[10px] font-bold"
                                                            }
                                                        >
                                                            {isOverdue ? "Overdue" : "Unpaid"}
                                                        </Badge>
                                                    </div>
                                                </div>

                                                <div className="flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground">
                                                    <span className="flex items-center gap-1">
                                                        <Calendar className="h-3 w-3" /> Requested{" "}
                                                        {new Date(pay.created_at).toLocaleDateString("en-GB")}
                                                    </span>
                                                    {meta.dueDate && (
                                                        <span
                                                            className={`flex items-center gap-1 font-bold ${
                                                                isOverdue
                                                                    ? "text-rose-600 dark:text-rose-400"
                                                                    : "text-amber-600 dark:text-amber-400"
                                                            }`}
                                                        >
                                                            <Clock className="h-3 w-3" /> Due{" "}
                                                            {new Date(meta.dueDate + "T12:00:00Z").toLocaleDateString("en-GB")}
                                                        </span>
                                                    )}
                                                </div>

                                                <div className="border-t border-border pt-2.5 space-y-1 text-xs">
                                                    <div className="flex justify-between text-muted-foreground">
                                                        <span>Amount:</span>
                                                        <span className="font-bold text-foreground">
                                                            £{breakdown.basePrice.toFixed(2)}
                                                        </span>
                                                    </div>
                                                    {meta.feeCoverage === "player" && (
                                                        <div className="flex justify-between text-muted-foreground">
                                                            <span>Processing Fee:</span>
                                                            <span>£{breakdown.transactionFee.toFixed(2)}</span>
                                                        </div>
                                                    )}
                                                    <div className="flex justify-between text-sm font-black pt-1 border-t border-border">
                                                        <span className="text-foreground">Total Payable:</span>
                                                        <span className="text-emerald-600 dark:text-emerald-400">
                                                            £{breakdown.playerTotalPayable.toFixed(2)}
                                                        </span>
                                                    </div>
                                                </div>

                                                <div className="space-y-1.5">
                                                    <Button
                                                        onClick={() => handlePayNow(pay.id)}
                                                        disabled={payingId === pay.id}
                                                        className="w-full h-10 text-xs font-bold"
                                                        style={{
                                                            backgroundColor: palette.buttonBgHex,
                                                            color: palette.buttonTextHex,
                                                        }}
                                                    >
                                                        <CreditCard className="h-3.5 w-3.5 mr-1.5" />
                                                        {payingId === pay.id
                                                            ? "Opening Checkout..."
                                                            : `Pay £${breakdown.playerTotalPayable.toFixed(2)} Now`}
                                                    </Button>
                                                    {meta.requirement === "optional" && (
                                                        <Button
                                                            type="button"
                                                            variant="ghost"
                                                            onClick={() => handleDeclineOptional(pay.id)}
                                                            disabled={decliningId === pay.id}
                                                            className="w-full h-8 text-[11px] text-muted-foreground hover:text-foreground"
                                                        >
                                                            <XCircle className="h-3 w-3 mr-1" />
                                                            {decliningId === pay.id
                                                                ? "Declining..."
                                                                : "Decline Optional Payment"}
                                                        </Button>
                                                    )}
                                                </div>
                                            </div>
                                        );
                                    })
                                )}
                            </CardContent>
                        </Card>

                        {/* Paid History */}
                        {paidPayments.length > 0 && (
                            <Card className="border-border bg-surface-1 shadow-2xs">
                                <CardHeader className="pb-2 border-b border-border">
                                    <CardTitle className="text-sm font-extrabold text-foreground">
                                        Settled Payments ({paidPayments.length})
                                    </CardTitle>
                                </CardHeader>
                                <CardContent className="pt-3 space-y-2">
                                    {paidPayments.map(pay => {
                                        const meta = parsePaymentDescription(pay.description);
                                        return (
                                            <div
                                                key={pay.id}
                                                className="flex items-center justify-between p-2.5 rounded-lg bg-background border border-border text-xs"
                                            >
                                                <div>
                                                    <p className="font-bold text-foreground">
                                                        {meta.cleanDescription}
                                                    </p>
                                                    <p className="text-[10px] text-muted-foreground">
                                                        Paid{" "}
                                                        {pay.paid_at
                                                            ? new Date(pay.paid_at).toLocaleDateString("en-GB")
                                                            : new Date(pay.created_at).toLocaleDateString("en-GB")}
                                                    </p>
                                                </div>
                                                <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30 text-[10px] font-bold">
                                                    ✓ £{Number(pay.amount).toFixed(2)} Paid
                                                </Badge>
                                            </div>
                                        );
                                    })}
                                </CardContent>
                            </Card>
                        )}
                    </div>
                )}

                {/* TAB 2: QUICK PAY / CUSTOM AMOUNT PAYMENT LINK */}
                {(selectedPlayer || lockedLinkConfig || portalTab === "quickpay") && portalTab === "quickpay" && (
                    <Card className="border-border bg-surface-1 shadow-xs">
                        <CardHeader className="pb-3 border-b border-border">
                            <CardTitle className="text-base font-extrabold text-foreground flex items-center gap-2">
                                <Coins className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />{" "}
                                {lockedLinkConfig ? lockedLinkConfig.reason : `Pay ${club?.name || "Club"}`}
                            </CardTitle>
                            <CardDescription className="text-muted-foreground text-xs">
                                {lockedLinkConfig
                                    ? `Select your name above and pay £${Number(lockedLinkConfig.amount).toFixed(2)} via Apple Pay, Google Pay, or Card.`
                                    : "Pick a preset or enter any amount to pay via Apple Pay, Google Pay, or Card."}
                            </CardDescription>
                        </CardHeader>
                        <CardContent className="pt-4">
                            <form onSubmit={handleQuickPaySubmit} className="space-y-4">
                                {!lockedLinkConfig && (
                                    <>
                                        <div className="space-y-1.5">
                                            <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                                                Quick Presets
                                            </label>
                                            <div className="grid grid-cols-2 gap-2">
                                                {QUICK_PAY_PRESETS.map(preset => {
                                                    const active =
                                                        quickReason === preset.label &&
                                                        Number(quickAmount) === preset.amount;
                                                    return (
                                                        <button
                                                            key={preset.label}
                                                            type="button"
                                                            onClick={() => {
                                                                setQuickReason(preset.label);
                                                                setQuickAmount(String(preset.amount));
                                                            }}
                                                            className={`p-2.5 rounded-xl border text-left text-xs transition-all cursor-pointer flex items-center justify-between ${
                                                                active
                                                                    ? "bg-emerald-500/15 border-emerald-500 text-foreground font-bold"
                                                                    : "bg-background border-border text-foreground hover:border-brand/40"
                                                            }`}
                                                        >
                                                            <span className="truncate">{preset.label}</span>
                                                            <span className="font-black text-emerald-600 dark:text-emerald-400 ml-1">
                                                                £{preset.amount}
                                                            </span>
                                                        </button>
                                                    );
                                                })}
                                            </div>
                                        </div>

                                        <div className="grid grid-cols-3 gap-3">
                                            <div className="col-span-1 space-y-1.5">
                                                <label className="text-xs font-bold text-foreground">Amount (£)</label>
                                                <Input
                                                    type="number"
                                                    step="0.50"
                                                    min="0.50"
                                                    value={quickAmount}
                                                    onChange={e => setQuickAmount(e.target.value)}
                                                    className="h-10 bg-background border-border text-foreground font-black text-sm"
                                                    required
                                                />
                                            </div>
                                            <div className="col-span-2 space-y-1.5">
                                                <label className="text-xs font-bold text-foreground">What is this for?</label>
                                                <Input
                                                    type="text"
                                                    value={quickReason}
                                                    onChange={e => setQuickReason(e.target.value)}
                                                    placeholder="e.g. Match Sub / Fine"
                                                    className="h-10 bg-background border-border text-foreground text-xs font-medium"
                                                    required
                                                />
                                            </div>
                                        </div>
                                    </>
                                )}

                                <div className="rounded-xl bg-surface-2/70 border border-border p-3 space-y-1.5 text-xs">
                                    <div className="flex justify-between text-muted-foreground">
                                        <span>Amount:</span>
                                        <span className="font-bold text-foreground">
                                            £{quickPayBreakdown.basePrice.toFixed(2)}
                                        </span>
                                    </div>
                                    <div className="flex justify-between text-muted-foreground">
                                        <span>Processing Fee:</span>
                                        <span>£{quickPayBreakdown.transactionFee.toFixed(2)}</span>
                                    </div>
                                    <div className="flex justify-between text-sm font-black pt-1.5 border-t border-border">
                                        <span className="text-foreground">Total Payable:</span>
                                        <span className="text-emerald-600 dark:text-emerald-400">
                                            £{quickPayBreakdown.playerTotalPayable.toFixed(2)}
                                        </span>
                                    </div>
                                </div>

                                <Button
                                    type="submit"
                                    disabled={submittingQuickPay || !selectedPlayerId || Number(quickAmount) <= 0}
                                    className="w-full h-11 text-xs font-bold shadow-sm"
                                    style={{
                                        backgroundColor: palette.buttonBgHex,
                                        color: palette.buttonTextHex,
                                    }}
                                >
                                    <CreditCard className="h-4 w-4 mr-1.5" />
                                    {submittingQuickPay
                                        ? "Opening Checkout..."
                                        : !selectedPlayerId
                                          ? "Choose Your Name Above to Pay"
                                          : `Pay £${quickPayBreakdown.playerTotalPayable.toFixed(2)} Now`}
                                </Button>
                            </form>
                        </CardContent>
                    </Card>
                )}

                <div className="flex items-center justify-center gap-2 text-[11px] text-muted-foreground pt-2">
                    <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                    <span>Powered by ClubFlow &amp; Stripe • Direct Club Bank Payouts</span>
                </div>
            </div>
        </div>
    );
}
