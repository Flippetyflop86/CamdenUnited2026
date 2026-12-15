"use client";

import React, { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
    Check,
    CheckCheck,
    CheckCircle2,
    Copy,
    Download,
    ExternalLink,
    FileText,
    Inbox,
    Loader2,
    Mail,
    MessageSquareText,
    RefreshCw,
    Reply,
    Send,
    Settings2,
} from "lucide-react";

interface WaitlistMessageItem {
    text: string;
    sentAt?: string;
    channel?: string;
    from?: "club" | "founder";
    delivered?: boolean;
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
    unread?: boolean;
    readAt?: string | null;
    stage?: string | null;
    claimPreviewId?: string | null;
    channel?: string | null;
    refTag?: string | null;
    createdAt: string;
    updatedAt?: string;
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

function notifySidebarBadgeRefresh() {
    if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("clubflow-waitlist-updated"));
    }
}

const DEFAULT_OPENING_REPLY_TEMPLATE = `Hi {{firstName}},

Thanks for putting {{clubName}} on the ClubFlow January early-access waitlist!

We're pre-building custom club previews ahead of launch — including your live league table, fixtures, and next opponent's scouting card.

If you haven't sent your FA Full-Time or Mitoo division link yet, reply with it here (along with your biggest weekly club admin headache) and we'll get {{clubName}}'s preview built and sent over first.`;

const PREVIEW_READY_REPLY_TEMPLATE = `Hi {{firstName}},

We've built {{clubName}}'s custom ClubFlow preview from your public division data — including your standings, upcoming fixtures, and next opponent's scouting card:
[Paste preview link here]

Take a look and let us know if you'd like priority early access unlocked for {{clubName}} ahead of our January launch!`;

const EARLY_INVITE_REPLY_TEMPLATE = `Hi {{firstName}},

Your priority early-access spot for {{clubName}} on ClubFlow is ready for the second half of the season!

Use your private invite link below to set up {{clubName}}'s workspace:
{{inviteLink}}

If you have any questions connecting your league link or squad, just hit reply to this email.`;

export function WaitlistAdminPanel() {
    const [entries, setEntries] = useState<WaitlistEntry[]>([]);
    const [emailStatus, setEmailStatus] = useState<EmailStatusInfo | null>(null);
    const [loading, setLoading] = useState(true);
    const [copiedId, setCopiedId] = useState<string | null>(null);
    const [filterMode, setFilterMode] = useState<"all" | "unread" | "messaged">("all");

    // Inline reply composer state
    const [activeReplyEmail, setActiveReplyEmail] = useState<string | null>(null);
    const [replyDraft, setReplyDraft] = useState("");
    const [quickMailboxPass, setQuickMailboxPass] = useState("");
    const [sendingReply, setSendingReply] = useState(false);

    // Saved Default Opening Reply Template state
    const [showTemplateEditor, setShowTemplateEditor] = useState(false);
    const [openingTemplate, setOpeningTemplate] = useState(DEFAULT_OPENING_REPLY_TEMPLATE);
    const [templateDraft, setTemplateDraft] = useState(DEFAULT_OPENING_REPLY_TEMPLATE);
    const [savingTemplate, setSavingTemplate] = useState(false);

    // Optional email forwarding / outbound SMTP setup state (pre-filled for info@clubflow.org.uk)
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

    const isEntryUnread = (entry: WaitlistEntry): boolean => {
        return entry.unread !== false && !entry.readAt;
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
                }
                if (typeof data?.replyTemplate === "string" && data.replyTemplate.trim()) {
                    setOpeningTemplate(data.replyTemplate);
                    setTemplateDraft(data.replyTemplate);
                }
                notifySidebarBadgeRefresh();
            }
        } catch {
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        loadEntries();
    }, []);

    const handleMarkRead = async (entry: WaitlistEntry, unread = false) => {
        const nowIso = new Date().toISOString();
        setEntries((prev) =>
            prev.map((x) =>
                x.email === entry.email
                    ? { ...x, unread, readAt: unread ? null : nowIso }
                    : x
            )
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
                    action: "mark_read",
                    email: entry.email,
                    unread,
                }),
            });
            notifySidebarBadgeRefresh();
        } catch {}
    };

    const handleMarkAllRead = async () => {
        const nowIso = new Date().toISOString();
        setEntries((prev) => prev.map((x) => ({ ...x, unread: false, readAt: nowIso })));
        try {
            const token = await getAuthToken();
            if (!token) return;
            await fetch("/api/public/waitlist", {
                method: "PUT",
                headers: {
                    Authorization: `Bearer ${token}`,
                    "Content-Type": "application/json",
                },
                body: JSON.stringify({ action: "mark_all_read" }),
            });
            notifySidebarBadgeRefresh();
        } catch {}
    };

    const buildPrivateInviteUrl = (entry: WaitlistEntry): string => {
        const origin =
            typeof window !== "undefined" ? window.location.origin : "https://www.clubflow.org.uk";
        return `${origin}/signup?club=${encodeURIComponent(
            entry.clubName
        )}&founder_invite=${encodeURIComponent(entry.inviteToken || "")}`;
    };

    const renderReplyTemplate = (tpl: string, entry: WaitlistEntry): string => {
        const firstName = (entry.name || "").trim().split(" ")[0] || "there";
        const inviteUrl = buildPrivateInviteUrl(entry);
        return tpl
            .replace(/\{\{\s*firstName\s*\}\}/gi, firstName)
            .replace(/\{\{\s*name\s*\}\}/gi, (entry.name || "").trim() || firstName)
            .replace(/\{\{\s*clubName\s*\}\}/gi, entry.clubName || "your club")
            .replace(/\{\{\s*leagueUrl\s*\}\}/gi, entry.leagueUrl || "")
            .replace(/\{\{\s*inviteLink\s*\}\}/gi, inviteUrl);
    };

    const handleSaveReplyTemplate = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!templateDraft.trim()) return;
        setSavingTemplate(true);
        setFeedbackMsg(null);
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
                    action: "save_reply_template",
                    openingTemplate: templateDraft.trim(),
                }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                setFeedbackMsg({
                    type: "err",
                    text: data?.error || "Could not save reply template.",
                });
                return;
            }
            const saved = String(data?.replyTemplate || templateDraft.trim());
            setOpeningTemplate(saved);
            setTemplateDraft(saved);
            setShowTemplateEditor(false);
            setFeedbackMsg({
                type: "ok",
                text: "Default opening reply template saved! Clicking Reply on any club will now auto-fill it.",
            });
        } catch (err: any) {
            setFeedbackMsg({
                type: "err",
                text: err?.message || "Failed to save reply template.",
            });
        } finally {
            setSavingTemplate(false);
        }
    };

    const handleOpenReply = (entry: WaitlistEntry) => {
        if (activeReplyEmail === entry.email) {
            setActiveReplyEmail(null);
            return;
        }
        setActiveReplyEmail(entry.email);
        setReplyDraft(renderReplyTemplate(openingTemplate, entry));
        if (isEntryUnread(entry)) {
            handleMarkRead(entry, false);
        }
    };

    const handleSendInAppReply = async (entry: WaitlistEntry) => {
        if (!replyDraft.trim()) return;
        setSendingReply(true);
        setFeedbackMsg(null);
        try {
            const token = await getAuthToken();
            if (!token) return;

            // If info@clubflow.org.uk isn't connected yet and founder typed the mailbox password inline, connect it first in 1 step!
            if (!emailStatus?.configured) {
                if (!quickMailboxPass.trim()) {
                    setFeedbackMsg({
                        type: "err",
                        text: "Enter your info@clubflow.org.uk mailbox password once in the yellow box below so ClubFlow has permission to send from info@clubflow.org.uk (or click Email Sync to use Resend/Gmail).",
                    });
                    return;
                }
                const cfgRes = await fetch("/api/public/waitlist", {
                    method: "PUT",
                    headers: {
                        Authorization: `Bearer ${token}`,
                        "Content-Type": "application/json",
                    },
                    body: JSON.stringify({
                        action: "save_email_config",
                        provider: "smtp",
                        smtpHost: smtpHost.trim() || "smtp.hosts.co.uk",
                        smtpPort: Number(smtpPort) || 465,
                        smtpUser: smtpUser.trim() || "info@clubflow.org.uk",
                        smtpPass: quickMailboxPass.trim(),
                        smtpFrom: smtpFrom.trim() || "ClubFlow <info@clubflow.org.uk>",
                    }),
                });
                const cfgData = await cfgRes.json().catch(() => ({}));
                if (!cfgRes.ok) {
                    setShowConfigForm(true);
                    setFeedbackMsg({
                        type: "err",
                        text:
                            cfgData?.error ||
                            "Names.co.uk rejected that password (note: Names.co.uk requires Authenticated SMTP enabled on the mailbox, or you can connect Resend/Gmail under Email Sync).",
                    });
                    return;
                }
                if (cfgData?.emailStatus) {
                    setEmailStatus(cfgData.emailStatus);
                }
                setQuickMailboxPass("");
            }

            const res = await fetch("/api/public/waitlist", {
                method: "PUT",
                headers: {
                    Authorization: `Bearer ${token}`,
                    "Content-Type": "application/json",
                },
                body: JSON.stringify({
                    action: "send_reply",
                    email: entry.email,
                    replyText: replyDraft.trim(),
                    entry,
                }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok || !data?.emailDelivered) {
                setFeedbackMsg({
                    type: "err",
                    text:
                        data?.error ||
                        "Could not send email from info@clubflow.org.uk. Check Email Sync settings.",
                });
                return;
            }

            setEntries((prev) =>
                prev.map((x) =>
                    x.email === entry.email
                        ? {
                              ...x,
                              messages: Array.isArray(data?.messages) ? data.messages : x.messages,
                              unread: false,
                              readAt: new Date().toISOString(),
                              stage: "Replied",
                          }
                        : x
                )
            );
            notifySidebarBadgeRefresh();
            setFeedbackMsg({
                type: "ok",
                text: `Reply sent directly from info@clubflow.org.uk to ${entry.email}!`,
            });
            setActiveReplyEmail(null);
            setReplyDraft("");
        } catch (err: any) {
            setFeedbackMsg({ type: "err", text: err?.message || "Reply failed." });
        } finally {
            setSendingReply(false);
        }
    };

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
                          smtpPort: Number(smtpPort) || 465,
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
                text: "Outbound email connected! New enquiries will both appear in this ClubFlow Inbox and send email copies to info@clubflow.org.uk.",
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
                text: `Test confirmation sent to ${testRecipient.trim()} (and alert sent to ${emailStatus?.notifyRecipient || "info@clubflow.org.uk"}).`,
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
        const url = buildPrivateInviteUrl(entry);
        try {
            await navigator.clipboard.writeText(url);
            setCopiedId(entry.id);
            setTimeout(() => setCopiedId(null), 2200);
        } catch {}
    };

    const handleStageChange = async (entry: WaitlistEntry, nextStage: string) => {
        setEntries((prev) =>
            prev.map((x) =>
                x.email === entry.email
                    ? { ...x, stage: nextStage, unread: false, readAt: new Date().toISOString() }
                    : x
            )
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
            notifySidebarBadgeRefresh();
        } catch {}
    };

    const getThreadItems = (entry: WaitlistEntry): WaitlistMessageItem[] => {
        if (Array.isArray(entry.messages) && entry.messages.length > 0) {
            return entry.messages.filter((m) => String(m?.text || "").trim().length > 0);
        }
        if (entry.message && String(entry.message).trim()) {
            return [{ text: String(entry.message).trim(), sentAt: entry.createdAt, from: "club" }];
        }
        return [];
    };

    const unreadCount = entries.filter(isEntryUnread).length;
    const messagedCount = entries.filter((e) =>
        getThreadItems(e).some((m) => m.from !== "founder")
    ).length;

    const visibleEntries =
        filterMode === "unread"
            ? entries.filter(isEntryUnread)
            : filterMode === "messaged"
            ? entries.filter((e) => getThreadItems(e).some((m) => m.from !== "founder"))
            : entries;

    const exportCsv = () => {
        const rows = [
            [
                "Date",
                "Club Name",
                "Unread",
                "Stage",
                "Name",
                "Role",
                "Email",
                "X / WhatsApp",
                "League URL",
                "Channel",
                "Ref Tag",
                "Message Thread",
            ],
            ...entries.map((e) => [
                e.createdAt ? new Date(e.createdAt).toLocaleString("en-GB") : "",
                e.clubName || "",
                isEntryUnread(e) ? "Unread" : "Read",
                e.stage || (getThreadItems(e).length > 0 ? "Messaged" : "New"),
                e.name || "",
                e.role || "",
                e.email || "",
                e.contactHandle || "",
                e.leagueUrl || "",
                e.channel || "",
                e.refTag || "",
                getThreadItems(e)
                    .map((m) => `${m.from === "founder" ? "[ClubFlow]" : "[Club]"} ${m.text}`)
                    .join(" | "),
            ]),
        ];
        const csv = rows
            .map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(","))
            .join("\n");
        const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = "clubflow-waitlist-inbox.csv";
        a.click();
        URL.revokeObjectURL(url);
    };

    return (
        <Card className="max-w-5xl">
            <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                    <CardTitle className="flex items-center gap-2 flex-wrap">
                        <Inbox className="h-5 w-5 text-red-600" />
                        <span>ClubFlow Waitlist &amp; Enquiries Inbox ({entries.length})</span>
                        {unreadCount > 0 && (
                            <span className="px-2.5 py-0.5 rounded-full bg-red-600 text-white text-xs font-extrabold">
                                {unreadCount} new
                            </span>
                        )}
                    </CardTitle>
                    <CardDescription>
                        Every waitlist signup and direct enquiry from clubflow.org.uk lands in this inbox in real time.
                    </CardDescription>
                </div>

                <div className="flex items-center gap-2 shrink-0 flex-wrap">
                    {unreadCount > 0 && (
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={handleMarkAllRead}
                            className="text-xs font-bold"
                        >
                            <CheckCheck className="h-3.5 w-3.5 mr-1.5 text-emerald-600" />
                            Mark All Read
                        </Button>
                    )}
                    <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                            setShowTemplateEditor((v) => !v);
                            setShowConfigForm(false);
                        }}
                    >
                        <FileText className="h-3.5 w-3.5 mr-1.5 text-red-600" />
                        Reply Template
                    </Button>
                    <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                            setShowConfigForm((v) => !v);
                            setShowTemplateEditor(false);
                        }}
                    >
                        <Settings2 className="h-3.5 w-3.5 mr-1.5" />
                        Email Sync {emailStatus?.configured ? "• Active" : "(Optional)"}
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
                {/* Quiet Single-Line Inbox Status Strip */}
                <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 text-slate-700">
                        <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                        <span>
                            <strong>ClubFlow Direct Inbox Active</strong> — all waitlist signups &amp; enquiries arrive here automatically.
                            {emailStatus?.configured ? (
                                <span className="text-emerald-700 font-semibold">
                                    {" "}• Email copies active ({emailStatus.notifyRecipient})
                                </span>
                            ) : (
                                <span className="text-slate-500">
                                    {" "}• Click{" "}
                                    <button
                                        type="button"
                                        onClick={() => setShowConfigForm(true)}
                                        className="text-red-600 font-bold underline cursor-pointer"
                                    >
                                        Email Sync
                                    </button>{" "}
                                    if you also want email copies sent to info@clubflow.org.uk.
                                </span>
                            )}
                        </span>
                    </div>

                    {emailStatus?.configured && (
                        <div className="flex items-center gap-1.5 shrink-0">
                            <Input
                                type="email"
                                value={testRecipient}
                                onChange={(e) => setTestRecipient(e.target.value)}
                                placeholder="Test email..."
                                className="h-7 text-xs w-48 bg-white"
                            />
                            <Button
                                type="button"
                                size="sm"
                                onClick={handleSendTestEmail}
                                disabled={sendingTest}
                                className="h-7 text-xs font-bold bg-slate-900 hover:bg-slate-800 text-white shrink-0"
                            >
                                {sendingTest ? <Loader2 className="h-3 w-3 animate-spin" /> : "Send Test"}
                            </Button>
                        </div>
                    )}
                </div>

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

                {/* Editable Default Opening Reply Template Drawer */}
                {showTemplateEditor && (
                    <form
                        onSubmit={handleSaveReplyTemplate}
                        className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3"
                    >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <div>
                                <h4 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                                    <FileText className="h-4 w-4 text-red-600" />
                                    Default Opening Reply Template
                                </h4>
                                <p className="text-xs text-slate-500">
                                    Pre-fills automatically whenever you click <strong>Reply</strong> on any waitlist club. Placeholders replace with each club&apos;s real details.
                                </p>
                            </div>
                            <div className="flex items-center gap-1.5 flex-wrap">
                                {[
                                    { label: "+ {{firstName}}", token: "{{firstName}}" },
                                    { label: "+ {{clubName}}", token: "{{clubName}}" },
                                    { label: "+ {{inviteLink}}", token: "{{inviteLink}}" },
                                ].map((ph) => (
                                    <button
                                        key={ph.token}
                                        type="button"
                                        onClick={() =>
                                            setTemplateDraft((prev) => `${prev}${prev.endsWith(" ") || !prev ? "" : " "}${ph.token}`)
                                        }
                                        className="px-2 py-1 rounded-md bg-white border border-slate-200 hover:border-red-400 text-[11px] font-mono font-bold text-slate-700 cursor-pointer"
                                    >
                                        {ph.label}
                                    </button>
                                ))}
                            </div>
                        </div>

                        <textarea
                            rows={6}
                            value={templateDraft}
                            onChange={(e) => setTemplateDraft(e.target.value)}
                            className="w-full p-3 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-500 leading-relaxed"
                            placeholder="Write your default opening reply..."
                        />

                        <div className="flex items-center justify-between gap-2 flex-wrap">
                            <button
                                type="button"
                                onClick={() => setTemplateDraft(DEFAULT_OPENING_REPLY_TEMPLATE)}
                                className="text-xs font-semibold text-slate-500 hover:text-slate-800 underline cursor-pointer"
                            >
                                Reset to recommended template
                            </button>
                            <div className="flex items-center gap-2">
                                <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => {
                                        setTemplateDraft(openingTemplate);
                                        setShowTemplateEditor(false);
                                    }}
                                >
                                    Cancel
                                </Button>
                                <Button
                                    type="submit"
                                    size="sm"
                                    disabled={savingTemplate}
                                    className="bg-red-600 hover:bg-red-700 text-white font-bold text-xs"
                                >
                                    {savingTemplate ? (
                                        <>
                                            <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                                            Saving...
                                        </>
                                    ) : (
                                        "Save Default Template"
                                    )}
                                </Button>
                            </div>
                        </div>
                    </form>
                )}

                {/* Optional Outbound Email Forwarding Drawer */}
                {showConfigForm && (
                    <form
                        onSubmit={handleSaveEmailConfig}
                        className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3.5"
                    >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <div>
                                <h4 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                                    <Mail className="h-4 w-4 text-red-600" />
                                    Optional Outbound Email Sync (info@clubflow.org.uk)
                                </h4>
                                <p className="text-xs text-slate-500">
                                    Sends automatic confirmation emails to clubs and copies new enquiries to info@clubflow.org.uk.
                                </p>
                            </div>
                            <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-xs font-bold self-start">
                                <button
                                    type="button"
                                    onClick={() => setProviderTab("smtp")}
                                    className={`px-2.5 py-1 rounded-md ${
                                        providerTab === "smtp"
                                            ? "bg-red-600 text-white"
                                            : "text-slate-600 hover:text-slate-900"
                                    }`}
                                >
                                    Names.co.uk / SMTP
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
                                    onClick={() => setProviderTab("gmail")}
                                    className={`px-2.5 py-1 rounded-md ${
                                        providerTab === "gmail"
                                            ? "bg-red-600 text-white"
                                            : "text-slate-600 hover:text-slate-900"
                                    }`}
                                >
                                    Gmail
                                </button>
                            </div>
                        </div>

                        {providerTab === "smtp" && (
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div>
                                    <label className="block text-xs font-bold text-slate-700 mb-1">SMTP Host</label>
                                    <Input
                                        type="text"
                                        value={smtpHost}
                                        onChange={(e) => setSmtpHost(e.target.value)}
                                        placeholder="smtp.hosts.co.uk"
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
                                        placeholder="465"
                                        className="bg-white text-sm"
                                        required
                                    />
                                </div>
                                <div>
                                    <label className="block text-xs font-bold text-slate-700 mb-1">Email Address</label>
                                    <Input
                                        type="text"
                                        value={smtpUser}
                                        onChange={(e) => setSmtpUser(e.target.value)}
                                        placeholder="info@clubflow.org.uk"
                                        className="bg-white text-sm"
                                        required
                                    />
                                </div>
                                <div>
                                    <label className="block text-xs font-bold text-slate-700 mb-1">Mailbox Password</label>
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
                                    <label className="block text-xs font-bold text-slate-700 mb-1">From Header</label>
                                    <Input
                                        type="text"
                                        value={smtpFrom}
                                        onChange={(e) => setSmtpFrom(e.target.value)}
                                        placeholder="ClubFlow <info@clubflow.org.uk>"
                                        className="bg-white text-sm"
                                    />
                                </div>
                            </div>
                        )}

                        {providerTab === "resend" && (
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div>
                                    <label className="block text-xs font-bold text-slate-700 mb-1">Resend API Key</label>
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
                                    <label className="block text-xs font-bold text-slate-700 mb-1">From Address</label>
                                    <Input
                                        type="text"
                                        value={resendFrom}
                                        onChange={(e) => setResendFrom(e.target.value)}
                                        placeholder="ClubFlow <info@clubflow.org.uk>"
                                        className="bg-white text-sm"
                                        required
                                    />
                                </div>
                            </div>
                        )}

                        {providerTab === "gmail" && (
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div>
                                    <label className="block text-xs font-bold text-slate-700 mb-1">Gmail Address</label>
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
                        )}

                        <div className="flex items-center justify-end gap-2 pt-1">
                            <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => setShowConfigForm(false)}
                            >
                                Close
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
                                        Verifying...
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
                        Loading ClubFlow inbox...
                    </div>
                ) : entries.length === 0 ? (
                    <div className="py-10 text-center space-y-1.5 text-sm text-slate-500">
                        <p className="font-semibold text-slate-700">No waitlist enquiries yet.</p>
                        <p className="text-xs">
                            Share <code className="bg-slate-100 px-1.5 py-0.5 rounded">clubflow.org.uk/?ref=x-launch</code> — every signup and direct enquiry lands right here.
                        </p>
                    </div>
                ) : (
                    <div className="space-y-3">
                        <div className="flex items-center gap-1.5 flex-wrap">
                            <button
                                type="button"
                                onClick={() => setFilterMode("all")}
                                className={`px-3 py-1.5 rounded-full text-xs font-bold transition-colors cursor-pointer ${
                                    filterMode === "all"
                                        ? "bg-slate-900 text-white"
                                        : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                                }`}
                            >
                                All ({entries.length})
                            </button>
                            <button
                                type="button"
                                onClick={() => setFilterMode("unread")}
                                className={`px-3 py-1.5 rounded-full text-xs font-bold transition-colors cursor-pointer ${
                                    filterMode === "unread"
                                        ? "bg-red-600 text-white"
                                        : "bg-red-50 text-red-700 border border-red-200 hover:bg-red-100"
                                }`}
                            >
                                Unread ({unreadCount})
                            </button>
                            <button
                                type="button"
                                onClick={() => setFilterMode("messaged")}
                                className={`px-3 py-1.5 rounded-full text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                                    filterMode === "messaged"
                                        ? "bg-slate-900 text-white"
                                        : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                                }`}
                            >
                                <MessageSquareText className="h-3.5 w-3.5" />
                                With Message ({messagedCount})
                            </button>
                        </div>

                        <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden bg-white">
                            {visibleEntries.map((entry) => {
                                const thread = getThreadItems(entry);
                                const unread = isEntryUnread(entry);
                                const currentStage =
                                    entry.stage || (thread.length > 0 ? "Messaged" : "New");
                                const isReplyingHere = activeReplyEmail === entry.email;

                                return (
                                    <div
                                        key={entry.id || entry.email}
                                        className={`p-4 transition-colors ${
                                            unread
                                                ? "bg-red-50/35 border-l-4 border-l-red-600"
                                                : "hover:bg-slate-50"
                                        }`}
                                    >
                                        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                                            <div className="space-y-1.5 min-w-0 flex-1">
                                                <div className="flex items-center gap-2 flex-wrap">
                                                    {unread && (
                                                        <span className="px-2 py-0.5 rounded-full bg-red-600 text-white text-[10px] font-black uppercase tracking-wide">
                                                            New
                                                        </span>
                                                    )}
                                                    <span className="font-bold text-sm text-slate-900">
                                                        {entry.clubName}
                                                    </span>
                                                    {thread.length > 0 && (
                                                        <span className="px-2 py-0.5 rounded-full bg-red-50 border border-red-200 text-[10px] font-extrabold text-red-700">
                                                            💬 {thread.length} {thread.length === 1 ? "message" : "messages"}
                                                        </span>
                                                    )}
                                                    {entry.channel && (
                                                        <span className="px-2 py-0.5 rounded-full bg-slate-100 border border-slate-200 text-[10px] font-bold text-slate-700">
                                                            {entry.channel}
                                                            {entry.refTag ? ` • ${entry.refTag}` : ""}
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
                                                    <span className="font-medium text-slate-800">{entry.email}</span>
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

                                                {/* Full Enquiry & Reply Thread */}
                                                {thread.length > 0 && (
                                                    <div className="mt-2 space-y-1.5">
                                                        {thread.map((msg, idx) => {
                                                            const isFounderReply = msg.from === "founder";
                                                            return (
                                                                <div
                                                                    key={idx}
                                                                    className={`rounded-xl px-3 py-2 text-xs leading-relaxed whitespace-pre-wrap ${
                                                                        isFounderReply
                                                                            ? "bg-slate-900 text-slate-100 ml-4"
                                                                            : "bg-white border border-red-200 text-slate-800 shadow-2xs"
                                                                    }`}
                                                                >
                                                                    <div className="text-[10px] font-extrabold uppercase tracking-wider mb-0.5 opacity-75">
                                                                        {isFounderReply
                                                                            ? "You replied"
                                                                            : `${entry.name || entry.clubName} wrote:`}
                                                                    </div>
                                                                    {msg.text}
                                                                </div>
                                                            );
                                                        })}
                                                    </div>
                                                )}
                                            </div>

                                            <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                                                {unread && (
                                                    <Button
                                                        type="button"
                                                        variant="ghost"
                                                        size="sm"
                                                        onClick={() => handleMarkRead(entry, false)}
                                                        className="text-xs font-semibold h-8 text-slate-600"
                                                    >
                                                        Mark Read
                                                    </Button>
                                                )}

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

                                                <Button
                                                    type="button"
                                                    variant={isReplyingHere ? "default" : "outline"}
                                                    size="sm"
                                                    onClick={() => handleOpenReply(entry)}
                                                    className="text-xs font-bold h-8"
                                                >
                                                    <Reply className="h-3.5 w-3.5 mr-1 text-red-600" />
                                                    Reply
                                                </Button>

                                                {emailStatus?.configured && (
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
                                                                {entry.emailSent ? "Resend" : "Send Confirm"}
                                                            </>
                                                        )}
                                                    </Button>
                                                )}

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
                                                            Copy Invite
                                                        </>
                                                    )}
                                                </Button>
                                            </div>
                                        </div>

                                        {/* Inline Reply Composer */}
                                        {isReplyingHere && (
                                            <div className="mt-3 pt-3 border-t border-slate-200 space-y-2.5">
                                                <div className="flex items-center justify-between text-xs flex-wrap gap-1">
                                                    <div className="space-x-1.5">
                                                        <span className="font-bold text-slate-700">
                                                            To: {entry.name || entry.clubName} ({entry.email})
                                                        </span>
                                                        <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-600 font-semibold text-[11px]">
                                                            From: info@clubflow.org.uk
                                                        </span>
                                                    </div>
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            setReplyDraft(
                                                                (prev) =>
                                                                    `${prev.trim()}\n\nHere is your private early-access link to set up ${entry.clubName}:\n${buildPrivateInviteUrl(
                                                                        entry
                                                                    )}`
                                                            )
                                                        }
                                                        className="text-red-600 hover:underline font-bold cursor-pointer"
                                                    >
                                                        + Insert Private Invite Link
                                                    </button>
                                                </div>

                                                {/* 1-Click Reply Preset Pills */}
                                                <div className="flex items-center justify-between gap-2 flex-wrap">
                                                    <div className="flex items-center gap-1.5 flex-wrap">
                                                        <span className="text-[11px] font-bold text-slate-500 mr-0.5">
                                                            Template:
                                                        </span>
                                                        <button
                                                            type="button"
                                                            onClick={() =>
                                                                setReplyDraft(
                                                                    renderReplyTemplate(openingTemplate, entry)
                                                                )
                                                            }
                                                            className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-[11px] font-bold text-slate-800 cursor-pointer"
                                                        >
                                                            👋 Opening Reply
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={() =>
                                                                setReplyDraft(
                                                                    renderReplyTemplate(
                                                                        PREVIEW_READY_REPLY_TEMPLATE,
                                                                        entry
                                                                    )
                                                                )
                                                            }
                                                            className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-[11px] font-bold text-slate-800 cursor-pointer"
                                                        >
                                                            🔍 Preview Ready
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={() =>
                                                                setReplyDraft(
                                                                    renderReplyTemplate(
                                                                        EARLY_INVITE_REPLY_TEMPLATE,
                                                                        entry
                                                                    )
                                                                )
                                                            }
                                                            className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-[11px] font-bold text-slate-800 cursor-pointer"
                                                        >
                                                            🎟️ Early-Access Invite
                                                        </button>
                                                    </div>
                                                    <button
                                                        type="button"
                                                        onClick={() => setShowTemplateEditor(true)}
                                                        className="text-[11px] font-semibold text-slate-500 hover:text-red-600 underline cursor-pointer"
                                                    >
                                                        Edit default template
                                                    </button>
                                                </div>

                                                <textarea
                                                    rows={6}
                                                    value={replyDraft}
                                                    onChange={(e) => setReplyDraft(e.target.value)}
                                                    placeholder="Write your reply..."
                                                    className="w-full p-3 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-500 leading-relaxed"
                                                />

                                                {!emailStatus?.configured && (
                                                    <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 space-y-2">
                                                        <div className="text-xs font-bold text-amber-900">
                                                            One-time setup to send from{" "}
                                                            <span className="underline">info@clubflow.org.uk</span>:
                                                        </div>
                                                        <p className="text-[11px] text-amber-800 leading-relaxed">
                                                            ClubFlow needs your Names.co.uk{" "}
                                                            <strong>info@clubflow.org.uk</strong> mailbox password once so our server is authorised to send replies directly (no Outlook popup).
                                                        </p>
                                                        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                                                            <Input
                                                                type="password"
                                                                value={quickMailboxPass}
                                                                onChange={(e) => setQuickMailboxPass(e.target.value)}
                                                                placeholder="Enter info@clubflow.org.uk mailbox password..."
                                                                className="bg-white text-xs h-9 flex-1"
                                                            />
                                                            <button
                                                                type="button"
                                                                onClick={() => setShowConfigForm(true)}
                                                                className="text-[11px] font-bold text-amber-900 underline shrink-0 cursor-pointer"
                                                            >
                                                                Advanced SMTP / Resend settings
                                                            </button>
                                                        </div>
                                                    </div>
                                                )}

                                                <div className="flex items-center justify-end gap-2">
                                                    <Button
                                                        type="button"
                                                        variant="ghost"
                                                        size="sm"
                                                        onClick={() => setActiveReplyEmail(null)}
                                                    >
                                                        Cancel
                                                    </Button>
                                                    <Button
                                                        type="button"
                                                        size="sm"
                                                        disabled={sendingReply}
                                                        onClick={() => handleSendInAppReply(entry)}
                                                        className="bg-red-600 hover:bg-red-700 text-white font-bold text-xs"
                                                    >
                                                        {sendingReply ? (
                                                            <>
                                                                <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                                                                Sending from info@clubflow.org.uk...
                                                            </>
                                                        ) : (
                                                            <>
                                                                <Send className="h-3.5 w-3.5 mr-1.5" />
                                                                {emailStatus?.configured
                                                                    ? "Send from info@clubflow.org.uk"
                                                                    : "Connect & Send from info@clubflow.org.uk"}
                                                            </>
                                                        )}
                                                    </Button>
                                                </div>
                                            </div>
                                        )}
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
