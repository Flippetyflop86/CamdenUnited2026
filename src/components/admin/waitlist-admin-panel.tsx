"use client";

import React, { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
    AlertTriangle,
    Check,
    CheckCircle2,
    Copy,
    Download,
    ExternalLink,
    Loader2,
    Mail,
    MessageSquareText,
    RefreshCw,
    Reply,
    Send,
    Settings2,
    Sparkles,
} from "lucide-react";

interface WaitlistMessageItem {
    text: string;
    sentAt?: string;
    channel?: string;
}

interface WaitlistEntry {
    id: string;
    email: string;
    name?: string | null;
    role?: string | null;
    clubName: string;
    contactHandle?: string | null;
    leagueUrl?: string | null;
    message?: string | null;
    messages?: WaitlistMessageItem[];
    hasMessage?: boolean;
    stage?: string | null;
    claimPreviewId?: string | null;
    channel?: string | null;
    refTag?: string | null;
    createdAt: string;
    inviteToken?: string;
    emailSent?: boolean;
    emailSentAt?: string | null;
}

interface EmailStatusInfo {
    configured: boolean;
    provider: "resend" | "smtp" | "none";
    mode?: "gmail" | "smtp" | "resend" | "none";
    source: "env" | "admin" | "none";
    senderLabel?: string;
    notifyRecipient: string;
}

export function WaitlistAdminPanel() {
    const [entries, setEntries] = useState<WaitlistEntry[]>([]);
    const [emailStatus, setEmailStatus] = useState<EmailStatusInfo | null>(null);
    const [loading, setLoading] = useState(true);
    const [copiedId, setCopiedId] = useState<string | null>(null);
    const [filterMode, setFilterMode] = useState<"all" | "messaged">("all");

    // Email setup & testing state
    const [showConfigForm, setShowConfigForm] = useState(false);
    const [providerTab, setProviderTab] = useState<"gmail" | "resend" | "smtp">("smtp");
    const [gmailUser, setGmailUser] = useState("flippetyflopuk@gmail.com");
    const [gmailAppPass, setGmailAppPass] = useState("");
    const [resendKey, setResendKey] = useState("");
    const [resendFrom, setResendFrom] = useState("ClubFlow <info@clubflow.org.uk>");
    const [smtpHost, setSmtpHost] = useState("smtp.hosts.co.uk");
    const [smtpPort, setSmtpPort] = useState("465");
    const [smtpUser, setSmtpUser] = useState("info@clubflow.org.uk");
    const [smtpPass, setSmtpPass] = useState("");
    const [smtpFrom, setSmtpFrom] = useState("ClubFlow <info@clubflow.org.uk>");

    const [savingConfig, setSavingConfig] = useState(false);
    const [testRecipient, setTestRecipient] = useState("leon_louis@hotmail.co.uk");
    const [sendingTest, setSendingTest] = useState(false);
    const [resendingEmail, setResendingEmail] = useState<string | null>(null);
    const [feedbackMsg, setFeedbackMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

    const getAuthToken = async (): Promise<string | null> => {
        const {
            data: { session },
        } = await supabase.auth.getSession();
        return session?.access_token || null;
    };

    const loadEntries = async () => {
        setLoading(true);
        try {
            const token = await getAuthToken();
            if (!token) return;

            const res = await fetch("/api/public/waitlist", {
                headers: { Authorization: `Bearer ${token}` },
            });
            const data = await res.json().catch(() => null);
            if (res.ok) {
                if (Array.isArray(data?.entries)) {
                    setEntries(data.entries);
                }
                if (data?.emailStatus) {
                    setEmailStatus(data.emailStatus);
                    if (!data.emailStatus.configured) {
                        setShowConfigForm(true);
                    }
                }
            }
        } catch {
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        loadEntries();
    }, []);

    const handleSaveEmailConfig = async (e: React.FormEvent) => {
        e.preventDefault();
        setFeedbackMsg(null);
        setSavingConfig(true);
        try {
            const token = await getAuthToken();
            if (!token) return;

            const payload =
                providerTab === "gmail"
                    ? {
                          action: "save_email_config",
                          provider: "gmail",
                          smtpUser: gmailUser.trim(),
                          smtpPass: gmailAppPass.trim(),
                      }
                    : providerTab === "resend"
                    ? {
                          action: "save_email_config",
                          provider: "resend",
                          resendApiKey: resendKey.trim(),
                          resendFrom: resendFrom.trim(),
                      }
                    : {
                          action: "save_email_config",
                          provider: "smtp",
                          smtpHost: smtpHost.trim(),
                          smtpPort: Number(smtpPort) || 587,
                          smtpUser: smtpUser.trim(),
                          smtpPass: smtpPass.trim(),
                          smtpFrom: smtpFrom.trim() || undefined,
                      };

            const res = await fetch("/api/public/waitlist", {
                method: "PUT",
                headers: {
                    Authorization: `Bearer ${token}`,
                    "Content-Type": "application/json",
                },
                body: JSON.stringify(payload),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                setFeedbackMsg({
                    type: "err",
                    text: data?.error || "Could not verify email settings.",
                });
                return;
            }
            if (data?.emailStatus) {
                setEmailStatus(data.emailStatus);
            }
            setGmailAppPass("");
            setResendKey("");
            setSmtpPass("");
            setShowConfigForm(false);
            setFeedbackMsg({
                type: "ok",
                text: "Email delivery verified and connected! Try sending a test email or clicking Resend on a waitlist signup below.",
            });
        } catch (err: any) {
            setFeedbackMsg({ type: "err", text: err?.message || "Failed to save email settings." });
        } finally {
            setSavingConfig(false);
        }
    };

    const handleSendTestEmail = async () => {
        setFeedbackMsg(null);
        setSendingTest(true);
        try {
            const token = await getAuthToken();
            if (!token) return;

            const res = await fetch("/api/public/waitlist", {
                method: "PUT",
                headers: {
                    Authorization: `Bearer ${token}`,
                    "Content-Type": "application/json",
                },
                body: JSON.stringify({
                    action: "test_email",
                    targetEmail: testRecipient.trim(),
                }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                setFeedbackMsg({
                    type: "err",
                    text: data?.error || "Test email failed to send.",
                });
                return;
            }
            setFeedbackMsg({
                type: "ok",
                text: `Test waitlist confirmation sent to ${testRecipient.trim()} (and lead notification sent to ${emailStatus?.notifyRecipient || "info@clubflow.org.uk"}). Check Inbox & Junk!`,
            });
        } catch (err: any) {
            setFeedbackMsg({ type: "err", text: err?.message || "Test email failed." });
        } finally {
            setSendingTest(false);
        }
    };

    const handleResendEntry = async (entry: WaitlistEntry) => {
        setFeedbackMsg(null);
        setResendingEmail(entry.email);
        try {
            const token = await getAuthToken();
            if (!token) return;

            const res = await fetch("/api/public/waitlist", {
                method: "PUT",
                headers: {
                    Authorization: `Bearer ${token}`,
                    "Content-Type": "application/json",
                },
                body: JSON.stringify({
                    action: "resend_entry",
                    email: entry.email,
                    entry,
                }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                setFeedbackMsg({
                    type: "err",
                    text: data?.error || `Could not send confirmation email to ${entry.email}.`,
                });
                return;
            }
            setEntries((prev) =>
                prev.map((x) =>
                    x.email === entry.email
                        ? { ...x, emailSent: true, emailSentAt: new Date().toISOString() }
                        : x
                )
            );
            setFeedbackMsg({
                type: "ok",
                text: `Confirmation email delivered to ${entry.email} (${entry.clubName})!`,
            });
        } catch (err: any) {
            setFeedbackMsg({ type: "err", text: err?.message || "Failed to resend email." });
        } finally {
            setResendingEmail(null);
        }
    };

    const copyFounderInviteLink = async (entry: WaitlistEntry) => {
        if (!entry.inviteToken) return;
        const origin =
            typeof window !== "undefined" ? window.location.origin : "https://www.clubflow.org.uk";
        const url = `${origin}/signup?club=${encodeURIComponent(
            entry.clubName
        )}&founder_invite=${encodeURIComponent(entry.inviteToken)}`;
        try {
            await navigator.clipboard.writeText(url);
            setCopiedId(entry.id);
            setTimeout(() => setCopiedId(null), 2200);
        } catch {}
    };

    const handleStageChange = async (entry: WaitlistEntry, nextStage: string) => {
        setEntries((prev) =>
            prev.map((x) => (x.email === entry.email ? { ...x, stage: nextStage } : x))
        );
        try {
            const token = await getAuthToken();
            if (!token) return;
            await fetch("/api/public/waitlist", {
                method: "PUT",
                headers: {
                    Authorization: `Bearer ${token}`,
                    "Content-Type": "application/json",
                },
                body: JSON.stringify({
                    action: "update_stage",
                    email: entry.email,
                    stage: nextStage,
                }),
            });
        } catch {}
    };

    const getEntryMessages = (entry: WaitlistEntry): string[] => {
        if (Array.isArray(entry.messages) && entry.messages.length > 0) {
            return entry.messages.map((m) => String(m.text || "").trim()).filter(Boolean);
        }
        return entry.message ? [String(entry.message).trim()] : [];
    };

    const messagedCount = entries.filter((e) => getEntryMessages(e).length > 0).length;
    const visibleEntries =
        filterMode === "messaged"
            ? entries.filter((e) => getEntryMessages(e).length > 0)
            : entries;

    const exportCsv = () => {
        const rows = [
            [
                "Date",
                "Club Name",
                "Stage",
                "Name",
                "Role",
                "Email",
                "X / WhatsApp",
                "League URL",
                "Channel",
                "Ref Tag",
                "Email Sent",
                "Message / Question",
            ],
            ...entries.map((e) => [
                e.createdAt ? new Date(e.createdAt).toLocaleString("en-GB") : "",
                e.clubName || "",
                e.stage || (getEntryMessages(e).length > 0 ? "Messaged" : "New"),
                e.name || "",
                e.role || "",
                e.email || "",
                e.contactHandle || "",
                e.leagueUrl || "",
                e.channel || "",
                e.refTag || "",
                e.emailSent ? "Yes" : "Pending",
                getEntryMessages(e).join(" | "),
            ]),
        ];
        const csv = rows
            .map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(","))
            .join("\n");
        const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = "clubflow-january-waitlist.csv";
        a.click();
        URL.revokeObjectURL(url);
    };

    return (
        <Card className="max-w-5xl">
            <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                    <CardTitle className="flex items-center gap-2">
                        <Sparkles className="h-5 w-5 text-red-600" />
                        January 2027 Launch Waitlist ({entries.length})
                    </CardTitle>
                    <CardDescription>
                        Every club that signs up on the waitlist appears here and emails{" "}
                        {emailStatus?.notifyRecipient || "info@clubflow.org.uk"}. Use &ldquo;Copy Private Invite&rdquo; whenever you&apos;re ready to let a club create their live workspace.
                    </CardDescription>
                </div>

                <div className="flex items-center gap-2 shrink-0 flex-wrap">
                    <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setShowConfigForm((v) => !v)}
                    >
                        <Settings2 className="h-3.5 w-3.5 mr-1.5" />
                        Email Settings
                    </Button>
                    <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={loadEntries}
                        disabled={loading}
                    >
                        <RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${loading ? "animate-spin" : ""}`} />
                        Refresh
                    </Button>
                    {entries.length > 0 && (
                        <Button type="button" variant="outline" size="sm" onClick={exportCsv}>
                            <Download className="h-3.5 w-3.5 mr-1.5" />
                            Export CSV
                        </Button>
                    )}
                </div>
            </CardHeader>

            <CardContent className="space-y-4">
                {/* Live Email Delivery Status Bar */}
                {emailStatus && (
                    <div
                        className={`rounded-xl border p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                            emailStatus.configured
                                ? "bg-emerald-50/70 border-emerald-200 text-emerald-950"
                                : "bg-amber-50 border-amber-300 text-amber-950"
                        }`}
                    >
                        <div className="flex items-start gap-2.5 text-xs">
                            {emailStatus.configured ? (
                                <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                            ) : (
                                <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                            )}
                            <div className="space-y-0.5">
                                {emailStatus.configured ? (
                                    <>
                                        <p className="font-bold">
                                            Email Delivery Active ({emailStatus.provider.toUpperCase()} via{" "}
                                            {emailStatus.source === "env" ? "Vercel Env" : "Admin Settings"})
                                        </p>
                                        <p className="text-emerald-800">
                                            Sending from <code className="font-semibold">{emailStatus.senderLabel}</code> • Lead alerts go to{" "}
                                            <strong>{emailStatus.notifyRecipient}</strong>
                                        </p>
                                    </>
                                ) : (
                                    <>
                                        <p className="font-bold">
                                            Outbound Email Not Connected Yet — Waitlist signups save below, but emails won&apos;t send until connected
                                        </p>
                                        <p className="text-amber-900">
                                            Connect your Gmail 16-character App Password (takes 60 seconds) or Resend API key below — no redeploy needed.
                                        </p>
                                    </>
                                )}
                            </div>
                        </div>

                        {emailStatus.configured && (
                            <div className="flex items-center gap-1.5 shrink-0">
                                <Input
                                    type="email"
                                    value={testRecipient}
                                    onChange={(e) => setTestRecipient(e.target.value)}
                                    placeholder="Test recipient email..."
                                    className="h-8 text-xs w-52 bg-white"
                                />
                                <Button
                                    type="button"
                                    size="sm"
                                    onClick={handleSendTestEmail}
                                    disabled={sendingTest}
                                    className="h-8 text-xs font-bold bg-slate-900 hover:bg-slate-800 text-white shrink-0"
                                >
                                    {sendingTest ? (
                                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                    ) : (
                                        <>
                                            <Send className="h-3 w-3 mr-1" />
                                            Send Test
                                        </>
                                    )}
                                </Button>
                            </div>
                        )}
                    </div>
                )}

                {feedbackMsg && (
                    <div
                        className={`rounded-xl border px-3.5 py-2.5 text-xs font-semibold ${
                            feedbackMsg.type === "ok"
                                ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                                : "bg-red-50 border-red-200 text-red-700"
                        }`}
                    >
                        {feedbackMsg.text}
                    </div>
                )}

                {/* 1-Minute Founder Email Connection Panel */}
                {showConfigForm && (
                    <form
                        onSubmit={handleSaveEmailConfig}
                        className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3.5"
                    >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <div>
                                <h4 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                                    <Mail className="h-4 w-4 text-red-600" />
                                    Connect Outbound Email (Encrypted at Rest)
                                </h4>
                                <p className="text-xs text-slate-500">
                                    Powers waitlist confirmations, founder lead notifications, welcome emails, and player signup alerts.
                                </p>
                            </div>
                            <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-xs font-bold self-start">
                                <button
                                    type="button"
                                    onClick={() => setProviderTab("gmail")}
                                    className={`px-2.5 py-1 rounded-md ${
                                        providerTab === "gmail"
                                            ? "bg-red-600 text-white"
                                            : "text-slate-600 hover:text-slate-900"
                                    }`}
                                >
                                    Gmail (60s)
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setProviderTab("resend")}
                                    className={`px-2.5 py-1 rounded-md ${
                                        providerTab === "resend"
                                            ? "bg-red-600 text-white"
                                            : "text-slate-600 hover:text-slate-900"
                                    }`}
                                >
                                    Resend
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setProviderTab("smtp")}
                                    className={`px-2.5 py-1 rounded-md ${
                                        providerTab === "smtp"
                                            ? "bg-red-600 text-white"
                                            : "text-slate-600 hover:text-slate-900"
                                    }`}
                                >
                                    Custom SMTP
                                </button>
                            </div>
                        </div>

                        {providerTab === "gmail" && (
                            <div className="space-y-3">
                                <div className="text-xs text-slate-600 bg-white border border-slate-200 rounded-lg p-2.5 leading-relaxed">
                                    <strong>Quick steps:</strong> Open{" "}
                                    <a
                                        href="https://myaccount.google.com/apppasswords"
                                        target="_blank"
                                        rel="noreferrer"
                                        className="text-red-600 font-bold underline"
                                    >
                                        myaccount.google.com/apppasswords
                                    </a>{" "}
                                    while signed into <strong>flippetyflopuk@gmail.com</strong> (2-Step Verification must be on), type{" "}
                                    <code>ClubFlow</code>, and paste the 16-character password below. Delivers cleanly to Hotmail, Outlook &amp; Gmail.
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                    <div>
                                        <label className="block text-xs font-bold text-slate-700 mb-1">
                                            Gmail Address
                                        </label>
                                        <Input
                                            type="email"
                                            value={gmailUser}
                                            onChange={(e) => setGmailUser(e.target.value)}
                                            placeholder="flippetyflopuk@gmail.com"
                                            className="bg-white text-sm"
                                            required
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-xs font-bold text-slate-700 mb-1">
                                            16-Character Google App Password
                                        </label>
                                        <Input
                                            type="password"
                                            value={gmailAppPass}
                                            onChange={(e) => setGmailAppPass(e.target.value)}
                                            placeholder="abcd efgh ijkl mnop"
                                            className="bg-white text-sm"
                                            required
                                        />
                                    </div>
                                </div>
                            </div>
                        )}

                        {providerTab === "resend" && (
                            <div className="space-y-3">
                                <div className="text-xs text-slate-600 bg-white border border-slate-200 rounded-lg p-2.5 leading-relaxed">
                                    Verify <code>clubflow.org.uk</code> in{" "}
                                    <a
                                        href="https://resend.com/domains"
                                        target="_blank"
                                        rel="noreferrer"
                                        className="text-red-600 font-bold underline"
                                    >
                                        resend.com/domains
                                    </a>{" "}
                                    so external emails (like <code>@hotmail.co.uk</code>) are permitted, then paste your API key.
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                    <div>
                                        <label className="block text-xs font-bold text-slate-700 mb-1">
                                            Resend API Key
                                        </label>
                                        <Input
                                            type="password"
                                            value={resendKey}
                                            onChange={(e) => setResendKey(e.target.value)}
                                            placeholder="re_123456789..."
                                            className="bg-white text-sm"
                                            required
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-xs font-bold text-slate-700 mb-1">
                                            From Address (Verified Domain)
                                        </label>
                                        <Input
                                            type="text"
                                            value={resendFrom}
                                            onChange={(e) => setResendFrom(e.target.value)}
                                            placeholder="ClubFlow <noreply@clubflow.org.uk>"
                                            className="bg-white text-sm"
                                            required
                                        />
                                    </div>
                                </div>
                            </div>
                        )}

                        {providerTab === "smtp" && (
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div>
                                    <label className="block text-xs font-bold text-slate-700 mb-1">SMTP Host</label>
                                    <Input
                                        type="text"
                                        value={smtpHost}
                                        onChange={(e) => setSmtpHost(e.target.value)}
                                        placeholder="smtp.yourdomain.com"
                                        className="bg-white text-sm"
                                        required
                                    />
                                </div>
                                <div>
                                    <label className="block text-xs font-bold text-slate-700 mb-1">SMTP Port</label>
                                    <Input
                                        type="number"
                                        value={smtpPort}
                                        onChange={(e) => setSmtpPort(e.target.value)}
                                        placeholder="465 or 587"
                                        className="bg-white text-sm"
                                        required
                                    />
                                </div>
                                <div>
                                    <label className="block text-xs font-bold text-slate-700 mb-1">SMTP Username</label>
                                    <Input
                                        type="text"
                                        value={smtpUser}
                                        onChange={(e) => setSmtpUser(e.target.value)}
                                        placeholder="noreply@clubflow.org.uk"
                                        className="bg-white text-sm"
                                        required
                                    />
                                </div>
                                <div>
                                    <label className="block text-xs font-bold text-slate-700 mb-1">SMTP Password</label>
                                    <Input
                                        type="password"
                                        value={smtpPass}
                                        onChange={(e) => setSmtpPass(e.target.value)}
                                        placeholder="••••••••••••"
                                        className="bg-white text-sm"
                                        required
                                    />
                                </div>
                                <div className="sm:col-span-2">
                                    <label className="block text-xs font-bold text-slate-700 mb-1">
                                        From Header (optional)
                                    </label>
                                    <Input
                                        type="text"
                                        value={smtpFrom}
                                        onChange={(e) => setSmtpFrom(e.target.value)}
                                        placeholder='ClubFlow <noreply@clubflow.org.uk>'
                                        className="bg-white text-sm"
                                    />
                                </div>
                            </div>
                        )}

                        <div className="flex items-center justify-end gap-2 pt-1">
                            <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => setShowConfigForm(false)}
                            >
                                Cancel
                            </Button>
                            <Button
                                type="submit"
                                size="sm"
                                disabled={savingConfig}
                                className="bg-red-600 hover:bg-red-700 text-white font-bold"
                            >
                                {savingConfig ? (
                                    <>
                                        <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                                        Verifying &amp; Saving...
                                    </>
                                ) : (
                                    "Verify & Connect Email"
                                )}
                            </Button>
                        </div>
                    </form>
                )}

                {loading ? (
                    <div className="py-10 flex items-center justify-center gap-2 text-sm text-slate-500">
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Loading waitlist...
                    </div>
                ) : entries.length === 0 ? (
                    <div className="py-10 text-center space-y-1.5 text-sm text-slate-500">
                        <p className="font-semibold text-slate-700">No waitlist signups yet.</p>
                        <p className="text-xs">
                            Share <code className="bg-slate-100 px-1.5 py-0.5 rounded">clubflow.org.uk/?ref=x-launch</code> on X — signups will land right here with their source tag.
                        </p>
                    </div>
                ) : (
                    <div className="space-y-3">
                        <div className="flex items-center gap-1.5">
                            <button
                                type="button"
                                onClick={() => setFilterMode("all")}
                                className={`px-3 py-1.5 rounded-full text-xs font-bold transition-colors cursor-pointer ${
                                    filterMode === "all"
                                        ? "bg-slate-900 text-white"
                                        : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                                }`}
                            >
                                All Signups ({entries.length})
                            </button>
                            <button
                                type="button"
                                onClick={() => setFilterMode("messaged")}
                                className={`px-3 py-1.5 rounded-full text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                                    filterMode === "messaged"
                                        ? "bg-red-600 text-white"
                                        : "bg-red-50 text-red-700 border border-red-200 hover:bg-red-100"
                                }`}
                            >
                                <MessageSquareText className="h-3.5 w-3.5" />
                                Sent a Message ({messagedCount})
                            </button>
                        </div>

                        <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden bg-white">
                            {visibleEntries.map((entry) => {
                                const entryMsgs = getEntryMessages(entry);
                                const currentStage =
                                    entry.stage || (entryMsgs.length > 0 ? "Messaged" : "New");
                                const replyHref = `mailto:${encodeURIComponent(
                                    entry.email
                                )}?subject=${encodeURIComponent(
                                    `Re: ClubFlow January Early Access — ${entry.clubName}`
                                )}`;

                                return (
                                    <div
                                        key={entry.id || entry.email}
                                        className="p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3 hover:bg-slate-50"
                                    >
                                        <div className="space-y-1.5 min-w-0 flex-1">
                                            <div className="flex items-center gap-2 flex-wrap">
                                                <span className="font-bold text-sm text-slate-900">
                                                    {entry.clubName}
                                                </span>
                                                {entryMsgs.length > 0 && (
                                                    <span className="px-2 py-0.5 rounded-full bg-red-50 border border-red-200 text-[10px] font-extrabold text-red-700">
                                                        💬 Message ({entryMsgs.length})
                                                    </span>
                                                )}
                                                {entry.channel && (
                                                    <span className="px-2 py-0.5 rounded-full bg-slate-100 border border-slate-200 text-[10px] font-bold text-slate-700">
                                                        {entry.channel}
                                                        {entry.refTag ? ` • ${entry.refTag}` : ""}
                                                    </span>
                                                )}
                                                {entry.emailSent ? (
                                                    <span className="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-[10px] font-bold text-emerald-700">
                                                        ✓ Email Sent
                                                    </span>
                                                ) : (
                                                    <span className="px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-[10px] font-bold text-amber-700">
                                                        Email Not Sent
                                                    </span>
                                                )}
                                                <span className="text-[11px] text-slate-400">
                                                    {entry.createdAt
                                                        ? new Date(entry.createdAt).toLocaleDateString("en-GB", {
                                                              day: "numeric",
                                                              month: "short",
                                                              hour: "2-digit",
                                                              minute: "2-digit",
                                                          })
                                                        : ""}
                                                </span>
                                            </div>

                                            <div className="text-xs text-slate-600 flex flex-wrap items-center gap-x-3 gap-y-1">
                                                {entry.name && (
                                                    <span>
                                                        <strong>{entry.name}</strong>
                                                        {entry.role ? ` (${entry.role})` : ""}
                                                    </span>
                                                )}
                                                <span>{entry.email}</span>
                                                {entry.contactHandle && (
                                                    <span className="font-semibold text-slate-800">
                                                        DM: {entry.contactHandle}
                                                    </span>
                                                )}
                                            </div>

                                            {entry.leagueUrl && (
                                                <div className="pt-0.5">
                                                    <a
                                                        href={entry.leagueUrl}
                                                        target="_blank"
                                                        rel="noreferrer"
                                                        className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline break-all"
                                                    >
                                                        <ExternalLink className="h-3 w-3 shrink-0" />
                                                        {entry.leagueUrl}
                                                    </a>
                                                </div>
                                            )}

                                            {entryMsgs.length > 0 && (
                                                <div className="mt-1.5 rounded-lg border border-red-200 bg-red-50/60 px-3 py-2 space-y-1">
                                                    {entryMsgs.map((msg, idx) => (
                                                        <p
                                                            key={idx}
                                                            className="text-xs text-slate-800 leading-relaxed whitespace-pre-wrap"
                                                        >
                                                            &ldquo;{msg}&rdquo;
                                                        </p>
                                                    ))}
                                                </div>
                                            )}
                                        </div>

                                        <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                                            <select
                                                aria-label="Outreach stage"
                                                value={currentStage}
                                                onChange={(e) => handleStageChange(entry, e.target.value)}
                                                className="h-8 px-2 rounded-md border border-slate-200 bg-slate-50 text-xs font-bold text-slate-700 focus:outline-none focus:ring-1 focus:ring-red-500"
                                            >
                                                <option value="New">New</option>
                                                <option value="Messaged">Messaged</option>
                                                <option value="Preview Sent">Preview Sent</option>
                                                <option value="Replied">Replied</option>
                                                <option value="Invited">Invited</option>
                                            </select>

                                            <a
                                                href={replyHref}
                                                className="inline-flex items-center justify-center h-8 px-2.5 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-800"
                                            >
                                                <Reply className="h-3.5 w-3.5 mr-1 text-red-600" />
                                                Reply
                                            </a>

                                            <Button
                                                type="button"
                                                variant="outline"
                                                size="sm"
                                                disabled={resendingEmail === entry.email}
                                                onClick={() => handleResendEntry(entry)}
                                                className="text-xs font-semibold h-8"
                                            >
                                                {resendingEmail === entry.email ? (
                                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                                ) : (
                                                    <>
                                                        <Send className="h-3 w-3 mr-1" />
                                                        {entry.emailSent ? "Resend" : "Send Email"}
                                                    </>
                                                )}
                                            </Button>

                                            <Button
                                                type="button"
                                                variant="outline"
                                                size="sm"
                                                onClick={() => copyFounderInviteLink(entry)}
                                                className="text-xs font-bold h-8"
                                            >
                                                {copiedId === entry.id ? (
                                                    <>
                                                        <Check className="h-3.5 w-3.5 mr-1 text-emerald-600" />
                                                        Invite Copied
                                                    </>
                                                ) : (
                                                    <>
                                                        <Copy className="h-3.5 w-3.5 mr-1" />
                                                        Copy Private Invite
                                                    </>
                                                )}
                                            </Button>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                )}
            </CardContent>
        </Card>
    );
}
