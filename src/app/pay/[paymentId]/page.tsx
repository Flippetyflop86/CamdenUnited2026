"use client";

import React, { useEffect, useState, use } from "react";
import Link from "next/link";
import { calculateClubFlowFee, parsePaymentDescription } from "@/lib/clubflow-pay";
import { getAccessibleClubPalette } from "@/context/club-context";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
    ShieldCheck,
    Calendar,
    Info,
    Landmark,
    CheckCircle,
    AlertTriangle,
    Receipt,
    Clock,
    ArrowLeft,
    CreditCard,
    XCircle,
    RotateCcw,
} from "lucide-react";

interface PaymentPageProps {
    params: Promise<{ paymentId: string }>;
}

export default function PayPage({ params }: PaymentPageProps) {
    const { paymentId } = use(params);
    const [payment, setPayment] = useState<any>(null);
    const [player, setPlayer] = useState<any>(null);
    const [club, setClub] = useState<any>(null);
    const [loading, setLoading] = useState(true);
    const [submitting, setSubmitting] = useState(false);
    const [declining, setDeclining] = useState(false);
    const [status, setStatus] = useState<"idle" | "success" | "cancelled" | "unverified">("idle");

    useEffect(() => {
        const searchParams = new URLSearchParams(window.location.search);
        const paymentResult = searchParams.get("payment");
        if (paymentResult === "cancelled") {
            setStatus("cancelled");
        }

        async function loadPaymentDetails() {
            try {
                if (paymentResult === "success") {
                    const verifyRes = await fetch("/api/checkout/verify-payment", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ paymentId }),
                    })
                        .then(r => r.json())
                        .catch(() => null);

                    if (verifyRes?.status === "Paid") {
                        setStatus("success");
                    } else {
                        setStatus("unverified");
                    }
                }

                const res = await fetch(`/api/public/pay/${encodeURIComponent(paymentId)}`);
                if (!res.ok) throw new Error("Payment request not found.");
                const data = await res.json();

                setPayment(data.payment);
                setPlayer(data.player);
                setClub(data.club);
            } catch (err) {
                console.error("Error loading payment data:", err);
            } finally {
                setLoading(false);
            }
        }

        loadPaymentDetails();
    }, [paymentId]);

    const handlePay = async () => {
        setSubmitting(true);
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
                alert(data.error || "Failed to generate Stripe checkout session.");
            }
        } catch (err) {
            console.error("Payment error:", err);
            alert("An error occurred. Please try again.");
        } finally {
            setSubmitting(false);
        }
    };

    const handleOptionalResponse = async (action: "decline" | "reopen") => {
        setDeclining(true);
        try {
            const res = await fetch("/api/payments/respond", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ paymentId, action }),
            });
            const data = await res.json();
            if (data.payment) {
                setPayment(data.payment);
            } else {
                alert(data.error || "Could not update payment status.");
            }
        } catch (err) {
            console.error("Failed to respond to optional payment:", err);
            alert("An error occurred updating your response.");
        } finally {
            setDeclining(false);
        }
    };

    if (loading) {
        return (
            <div className="min-h-screen bg-background flex items-center justify-center p-4">
                <div className="flex flex-col items-center gap-3">
                    <div className="h-8 w-8 rounded-full border-4 border-brand border-t-transparent animate-spin" />
                    <p className="text-muted-foreground text-sm font-medium">Loading payment request...</p>
                </div>
            </div>
        );
    }

    if (!payment) {
        return (
            <div className="min-h-screen bg-background flex items-center justify-center p-4">
                <Card className="max-w-md w-full border-border bg-surface-1 shadow-md">
                    <CardHeader className="text-center">
                        <AlertTriangle className="h-12 w-12 text-rose-500 mx-auto mb-2" />
                        <CardTitle className="text-lg font-extrabold text-foreground">Invalid Payment Request</CardTitle>
                        <CardDescription className="text-muted-foreground text-xs">
                            This payment link is no longer active. Please contact your club manager if you need assistance.
                        </CardDescription>
                    </CardHeader>
                </Card>
            </div>
        );
    }

    const primaryColor = club?.primary_color || "#dc2626";
    const palette = getAccessibleClubPalette(primaryColor);
    const meta = parsePaymentDescription(payment.description);
    const breakdown = calculateClubFlowFee(Number(payment.amount), meta.feeCoverage);
    const todayStr = new Date().toISOString().split("T")[0];
    const isOverdue = Boolean(meta.dueDate && meta.dueDate < todayStr && payment.status === "Unpaid");
    const isDeclined = payment.status === "Void" && meta.declined;

    if (status === "success" || payment.status === "Paid") {
        return (
            <div className="min-h-screen bg-background flex items-center justify-center p-4">
                <Card className="max-w-md w-full border-border bg-surface-1 shadow-md overflow-hidden relative">
                    <div className="absolute top-0 left-0 right-0 h-1.5 bg-emerald-500" />
                    <CardHeader className="text-center pt-8">
                        <CheckCircle className="h-16 w-16 text-emerald-500 mx-auto mb-3" />
                        <CardTitle className="text-xl font-black text-foreground">Payment Complete</CardTitle>
                        <CardDescription className="text-emerald-600 dark:text-emerald-400 font-semibold text-xs mt-1">
                            Thank you! Your payment has been settled and recorded for {club?.name || "your club"}.
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-4 px-6 pb-8">
                        <div className="bg-surface-2/70 p-4 rounded-xl border border-border space-y-2 text-xs">
                            <div className="flex justify-between">
                                <span className="text-muted-foreground">Payment For:</span>
                                <span className="font-bold text-foreground">{meta.cleanDescription}</span>
                            </div>
                            <div className="flex justify-between">
                                <span className="text-muted-foreground">Player:</span>
                                <span className="font-semibold text-foreground">
                                    {player?.first_name} {player?.last_name}
                                </span>
                            </div>
                            <div className="flex justify-between border-t border-border pt-2">
                                <span className="text-muted-foreground">Amount:</span>
                                <span className="font-semibold text-foreground">£{breakdown.basePrice.toFixed(2)}</span>
                            </div>
                            {meta.feeCoverage === "player" && (
                                <div className="flex justify-between">
                                    <span className="text-muted-foreground">Processing Fee:</span>
                                    <span className="font-medium text-muted-foreground">
                                        £{breakdown.transactionFee.toFixed(2)}
                                    </span>
                                </div>
                            )}
                            <div className="flex justify-between border-t border-border pt-2 text-sm">
                                <span className="text-foreground font-bold">Total Paid:</span>
                                <span className="font-black text-emerald-600 dark:text-emerald-400">
                                    £{breakdown.playerTotalPayable.toFixed(2)}
                                </span>
                            </div>
                        </div>

                        {club?.id && (
                            <Button asChild variant="outline" className="w-full text-xs font-bold">
                                <Link href={`/pay/club/${club.id}?player=${player?.id || ""}`}>
                                    <ArrowLeft className="h-3.5 w-3.5 mr-1.5" /> View All My Club Payments
                                </Link>
                            </Button>
                        )}
                    </CardContent>
                </Card>
            </div>
        );
    }

    return (
        <div className="min-h-screen bg-background flex items-center justify-center p-4">
            <Card className="max-w-md w-full border-border bg-surface-1 shadow-md overflow-hidden relative">
                <div className="absolute top-0 left-0 right-0 h-1.5" style={{ backgroundColor: primaryColor }} />

                <CardHeader className="text-center pt-7 pb-3 space-y-2">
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

                    <div className="flex items-center justify-center gap-1.5">
                        {isDeclined ? (
                            <Badge variant="outline" className="text-[10px] font-bold">
                                Declined (Optional)
                            </Badge>
                        ) : isOverdue ? (
                            <Badge className="bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30 text-[10px] font-bold">
                                Overdue
                            </Badge>
                        ) : (
                            <Badge className="bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30 text-[10px] font-bold">
                                Payment Requested
                            </Badge>
                        )}
                        {meta.requirement === "optional" && (
                            <Badge
                                variant="outline"
                                className="bg-sky-500/10 text-sky-700 dark:text-sky-300 border-sky-500/30 text-[10px] font-bold"
                            >
                                Optional
                            </Badge>
                        )}
                    </div>

                    <CardTitle className="text-xl font-black text-foreground">{meta.cleanDescription}</CardTitle>
                    <CardDescription className="text-muted-foreground text-xs font-medium">
                        {club?.name || "Football Club"} • {player ? `${player.first_name} ${player.last_name}` : "Player"}
                    </CardDescription>
                </CardHeader>

                <CardContent className="space-y-5 px-6 pb-8">
                    {status === "cancelled" && (
                        <div className="bg-amber-500/10 border border-amber-500/30 text-amber-700 dark:text-amber-300 p-3 rounded-lg flex items-start gap-2 text-xs font-medium">
                            <Info className="h-4 w-4 shrink-0 mt-0.5" />
                            <p>Checkout cancelled. You can pay below whenever you&apos;re ready.</p>
                        </div>
                    )}

                    {status === "unverified" && (
                        <div className="bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300 p-3 rounded-lg flex items-start gap-2 text-xs font-medium">
                            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                            <p>Payment has not been confirmed by Stripe yet. Complete checkout below to settle this request.</p>
                        </div>
                    )}

                    <div className="bg-surface-2/70 p-4 rounded-xl border border-border space-y-2.5">
                        {meta.dueDate && (
                            <div className="flex justify-between text-xs">
                                <span
                                    className={`flex items-center gap-1 font-semibold ${
                                        isOverdue
                                            ? "text-rose-600 dark:text-rose-400"
                                            : "text-amber-600 dark:text-amber-400"
                                    }`}
                                >
                                    <Clock className="h-3.5 w-3.5" /> Due Date:
                                </span>
                                <span
                                    className={`font-bold ${
                                        isOverdue
                                            ? "text-rose-600 dark:text-rose-400"
                                            : "text-foreground"
                                    }`}
                                >
                                    {new Date(meta.dueDate + "T12:00:00Z").toLocaleDateString("en-GB", {
                                        weekday: "short",
                                        day: "numeric",
                                        month: "short",
                                        year: "numeric",
                                    })}
                                </span>
                            </div>
                        )}

                        <div className="flex justify-between text-xs">
                            <span className="text-muted-foreground flex items-center gap-1">
                                <Calendar className="h-3 w-3" /> Requested:
                            </span>
                            <span className="font-semibold text-foreground">
                                {new Date(payment.created_at).toLocaleDateString("en-GB")}
                            </span>
                        </div>

                        <div className="border-t border-border pt-2.5 space-y-1.5 text-xs">
                            <div className="flex justify-between text-muted-foreground">
                                <span>Amount:</span>
                                <span className="font-bold text-foreground">£{breakdown.basePrice.toFixed(2)}</span>
                            </div>
                            {meta.feeCoverage === "player" ? (
                                <div className="flex justify-between text-muted-foreground">
                                    <span className="flex items-center gap-1">
                                        <Receipt className="h-3 w-3" />
                                        Processing Fee:
                                    </span>
                                    <span>£{breakdown.transactionFee.toFixed(2)}</span>
                                </div>
                            ) : (
                                <div className="flex justify-between text-muted-foreground">
                                    <span>Processing Fee:</span>
                                    <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                                        Covered by Club
                                    </span>
                                </div>
                            )}
                        </div>

                        <div className="flex justify-between items-baseline border-t border-border pt-3">
                            <span className="text-foreground text-sm font-bold">Total to Pay:</span>
                            <span className="text-2xl font-black text-emerald-600 dark:text-emerald-400">
                                £{breakdown.playerTotalPayable.toFixed(2)}
                            </span>
                        </div>
                    </div>

                    {isDeclined ? (
                        <div className="space-y-2.5">
                            <div className="p-3 rounded-xl bg-surface-2 border border-border text-center text-xs text-muted-foreground">
                                You marked this optional payment as <strong className="text-foreground">Declined</strong>.
                            </div>
                            <Button
                                variant="outline"
                                onClick={() => handleOptionalResponse("reopen")}
                                disabled={declining}
                                className="w-full h-10 text-xs font-bold"
                            >
                                <RotateCcw className="h-3.5 w-3.5 mr-1.5" />
                                {declining ? "Updating..." : "Changed your mind? Re-open & Pay"}
                            </Button>
                        </div>
                    ) : (
                        <div className="space-y-2.5">
                            <Button
                                onClick={handlePay}
                                disabled={submitting}
                                className="w-full h-11 text-xs sm:text-sm font-bold shadow-sm"
                                style={{
                                    backgroundColor: palette.buttonBgHex,
                                    color: palette.buttonTextHex,
                                }}
                            >
                                <CreditCard className="h-4 w-4 mr-1.5" />
                                {submitting
                                    ? "Opening Checkout..."
                                    : `Pay £${breakdown.playerTotalPayable.toFixed(2)} Now`}
                            </Button>
                            <p className="text-[11px] text-center text-muted-foreground">
                                Pay in 1 tap with Apple Pay, Google Pay, Link, or Card.
                            </p>

                            {meta.requirement === "optional" && (
                                <Button
                                    type="button"
                                    variant="ghost"
                                    onClick={() => handleOptionalResponse("decline")}
                                    disabled={declining}
                                    className="w-full h-9 text-xs text-muted-foreground hover:text-foreground"
                                >
                                    <XCircle className="h-3.5 w-3.5 mr-1.5" />
                                    {declining ? "Updating..." : "Decline Optional Payment"}
                                </Button>
                            )}
                        </div>
                    )}

                    {club?.id && (
                        <div className="text-center pt-1">
                            <Link
                                href={`/pay/club/${club.id}?player=${player?.id || ""}`}
                                className="text-xs font-semibold text-muted-foreground hover:text-foreground underline"
                            >
                                View all my payments at {club.name}
                            </Link>
                        </div>
                    )}

                    <div className="flex items-center justify-center gap-2 text-[11px] text-muted-foreground border-t border-border pt-4">
                        <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                        <span>Powered by ClubFlow &amp; Stripe • Direct Club Bank Payout</span>
                    </div>
                </CardContent>
            </Card>
        </div>
    );
}
