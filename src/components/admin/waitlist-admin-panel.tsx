"use client";

import React, { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Check, Copy, Download, ExternalLink, Loader2, RefreshCw, Sparkles } from "lucide-react";

interface WaitlistEntry {
    id: string;
    email: string;
    name?: string | null;
    role?: string | null;
    clubName: string;
    contactHandle?: string | null;
    leagueUrl?: string | null;
    claimPreviewId?: string | null;
    channel?: string | null;
    refTag?: string | null;
    createdAt: string;
    inviteToken?: string;
}

export function WaitlistAdminPanel() {
    const [entries, setEntries] = useState<WaitlistEntry[]>([]);
    const [loading, setLoading] = useState(true);
    const [copiedId, setCopiedId] = useState<string | null>(null);

    const loadEntries = async () => {
        setLoading(true);
        try {
            const {
                data: { session },
            } = await supabase.auth.getSession();
            const token = session?.access_token;
            if (!token) return;

            const res = await fetch("/api/public/waitlist", {
                headers: { Authorization: `Bearer ${token}` },
            });
            const data = await res.json().catch(() => null);
            if (res.ok && Array.isArray(data?.entries)) {
                setEntries(data.entries);
            }
        } catch {
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        loadEntries();
    }, []);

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

    const exportCsv = () => {
        const rows = [
            ["Date", "Club Name", "Name", "Role", "Email", "X / WhatsApp", "League URL", "Channel", "Ref Tag"],
            ...entries.map((e) => [
                e.createdAt ? new Date(e.createdAt).toLocaleString("en-GB") : "",
                e.clubName || "",
                e.name || "",
                e.role || "",
                e.email || "",
                e.contactHandle || "",
                e.leagueUrl || "",
                e.channel || "",
                e.refTag || "",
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
                        Every club that signs up on the waitlist appears here and emails flippetyflopuk@gmail.com. Use &ldquo;Copy Private Invite&rdquo; whenever you&apos;re ready to let a club create their live workspace.
                    </CardDescription>
                </div>

                <div className="flex items-center gap-2 shrink-0">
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

            <CardContent>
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
                    <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden bg-white">
                        {entries.map((entry) => (
                            <div
                                key={entry.id || entry.email}
                                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50"
                            >
                                <div className="space-y-1 min-w-0">
                                    <div className="flex items-center gap-2 flex-wrap">
                                        <span className="font-bold text-sm text-slate-900">
                                            {entry.clubName}
                                        </span>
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
                                </div>

                                <div className="flex items-center gap-2 shrink-0">
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        onClick={() => copyFounderInviteLink(entry)}
                                        className="text-xs font-bold"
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
                        ))}
                    </div>
                )}
            </CardContent>
        </Card>
    );
}
