"use client";

import React, { useEffect, useState } from "react";
import { CheckCircle2, Loader2, MessageSquareText, Send, X } from "lucide-react";

interface FounderMessageWidgetProps {
    defaultClubName?: string;
    claimPreviewId?: string;
    sourceTag?: string;
}

export function FounderMessageWidget({
    defaultClubName = "",
    claimPreviewId = "",
    sourceTag = "founder-widget",
}: FounderMessageWidgetProps) {
    const [open, setOpen] = useState(false);
    const [clubName, setClubName] = useState(defaultClubName);
    const [name, setName] = useState("");
    const [email, setEmail] = useState("");
    const [leagueUrl, setLeagueUrl] = useState("");
    const [message, setMessage] = useState("");
    const [honeypot, setHoneypot] = useState("");
    const [sending, setSending] = useState(false);
    const [sent, setSent] = useState(false);
    const [error, setError] = useState("");

    useEffect(() => {
        if (defaultClubName && !clubName) {
            setClubName(defaultClubName);
        }
    }, [defaultClubName, clubName]);

    useEffect(() => {
        const handleOpenEvent = () => {
            setOpen(true);
            setSent(false);
            setError("");
        };
        window.addEventListener("open-founder-message", handleOpenEvent);
        return () => window.removeEventListener("open-founder-message", handleOpenEvent);
    }, []);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError("");
        if (!clubName.trim()) {
            setError("Please enter your club name.");
            return;
        }
        if (!email.trim() || !email.includes("@")) {
            setError("Please enter a valid email so Leon can reply.");
            return;
        }
        if (!message.trim()) {
            setError("Please write a short message or question.");
            return;
        }

        setSending(true);
        try {
            let refParam = sourceTag;
            if (typeof window !== "undefined") {
                const urlRef =
                    new URLSearchParams(window.location.search).get("ref") ||
                    new URLSearchParams(window.location.search).get("src");
                if (urlRef) refParam = `${urlRef}:${sourceTag}`;
            }

            const res = await fetch("/api/public/waitlist", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    clubName: clubName.trim(),
                    name: name.trim() || undefined,
                    email: email.trim(),
                    leagueUrl: leagueUrl.trim() || undefined,
                    message: message.trim(),
                    website: honeypot || undefined,
                    claimPreviewId: claimPreviewId || undefined,
                    ref: refParam,
                    referrer: typeof document !== "undefined" ? document.referrer : undefined,
                }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok || !data?.success) {
                throw new Error(data?.error || "Could not send message right now.");
            }
            setSent(true);
            setMessage("");
        } catch (err: any) {
            setError(err?.message || "Could not send message right now.");
        } finally {
            setSending(false);
        }
    };

    return (
        <>
            {/* Floating Bottom-Right Founder Message Trigger */}
            <button
                type="button"
                onClick={() => {
                    setOpen(true);
                    setSent(false);
                    setError("");
                }}
                aria-label="Message the founder"
                className="fixed bottom-4 right-4 sm:bottom-6 sm:right-6 z-40 inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-[#111827] hover:bg-[#1f2937] text-white border border-white/15 shadow-2xl text-xs sm:text-sm font-bold transition-all cursor-pointer"
            >
                <span className="relative flex h-2.5 w-2.5">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                    <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500" />
                </span>
                <MessageSquareText className="w-4 h-4 text-red-400" />
                <span>Questions? Message Leon</span>
            </button>

            {/* Modal Backdrop & Dialog */}
            {open && (
                <div
                    className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-end sm:items-center justify-center p-3 sm:p-4"
                    onClick={() => setOpen(false)}
                >
                    <div
                        className="w-full max-w-md rounded-2xl border border-white/15 bg-[#0D1322] text-white shadow-2xl overflow-hidden"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="h-1.5 bg-red-600" />
                        <div className="p-5 sm:p-6">
                            <div className="flex items-start justify-between gap-3 mb-3">
                                <div>
                                    <div className="text-[11px] font-extrabold uppercase tracking-wider text-red-400">
                                        Direct to Founder • January Waitlist
                                    </div>
                                    <h3 className="text-lg font-black text-white mt-0.5">
                                        Send Leon a quick message
                                    </h3>
                                    <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
                                        Ask anything about ClubFlow or drop your division to request an early preview for your club.
                                    </p>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => setOpen(false)}
                                    className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
                                >
                                    <X className="w-4 h-4" />
                                </button>
                            </div>

                            {sent ? (
                                <div className="py-6 text-center space-y-3">
                                    <div className="w-11 h-11 rounded-2xl bg-emerald-500/15 border border-emerald-500/35 flex items-center justify-center mx-auto">
                                        <CheckCircle2 className="w-6 h-6 text-emerald-400" />
                                    </div>
                                    <h4 className="text-base font-extrabold text-white">
                                        Message sent directly to Leon!
                                    </h4>
                                    <p className="text-xs text-slate-300 leading-relaxed">
                                        We&apos;ve also reserved <strong className="text-white">{clubName}</strong> on the January early access list and will reply directly to{" "}
                                        <strong className="text-white">{email}</strong>.
                                    </p>
                                    <button
                                        type="button"
                                        onClick={() => setOpen(false)}
                                        className="mt-2 px-5 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold text-white cursor-pointer"
                                    >
                                        Done
                                    </button>
                                </div>
                            ) : (
                                <form onSubmit={handleSubmit} className="space-y-3">
                                    <input
                                        type="text"
                                        name="website"
                                        value={honeypot}
                                        onChange={(e) => setHoneypot(e.target.value)}
                                        tabIndex={-1}
                                        autoComplete="off"
                                        aria-hidden="true"
                                        className="absolute -left-[9999px] opacity-0 pointer-events-none h-0 w-0"
                                    />

                                    {error && (
                                        <div className="rounded-xl border border-red-800 bg-red-950/60 px-3 py-2 text-xs text-red-300">
                                            {error}
                                        </div>
                                    )}

                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                        <div>
                                            <label className="block text-xs font-semibold text-slate-300 mb-1">
                                                Club Name <span className="text-red-400">*</span>
                                            </label>
                                            <input
                                                type="text"
                                                required
                                                value={clubName}
                                                onChange={(e) => setClubName(e.target.value)}
                                                placeholder="e.g. Broadfields Utd"
                                                className="w-full h-9 px-3 rounded-lg bg-slate-800/90 border border-slate-700 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-red-500"
                                            />
                                        </div>
                                        <div>
                                            <label className="block text-xs font-semibold text-slate-300 mb-1">
                                                Your Name
                                            </label>
                                            <input
                                                type="text"
                                                value={name}
                                                onChange={(e) => setName(e.target.value)}
                                                placeholder="e.g. Danny"
                                                className="w-full h-9 px-3 rounded-lg bg-slate-800/90 border border-slate-700 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-red-500"
                                            />
                                        </div>
                                    </div>

                                    <div>
                                        <label className="block text-xs font-semibold text-slate-300 mb-1">
                                            Your Email (so I can reply) <span className="text-red-400">*</span>
                                        </label>
                                        <input
                                            type="email"
                                            required
                                            value={email}
                                            onChange={(e) => setEmail(e.target.value)}
                                            placeholder="manager@club.com"
                                            className="w-full h-9 px-3 rounded-lg bg-slate-800/90 border border-slate-700 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-red-500"
                                        />
                                    </div>

                                    <div>
                                        <label className="block text-xs font-semibold text-slate-300 mb-1">
                                            League Link <span className="text-slate-500 font-normal">(optional — for a custom preview)</span>
                                        </label>
                                        <input
                                            type="text"
                                            value={leagueUrl}
                                            onChange={(e) => setLeagueUrl(e.target.value)}
                                            placeholder="https://fulltime.thefa.com/..."
                                            className="w-full h-9 px-3 rounded-lg bg-slate-800/90 border border-slate-700 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-red-500"
                                        />
                                    </div>

                                    <div>
                                        <label className="block text-xs font-semibold text-slate-300 mb-1">
                                            Your Message or Question <span className="text-red-400">*</span>
                                        </label>
                                        <textarea
                                            rows={3}
                                            required
                                            value={message}
                                            onChange={(e) => setMessage(e.target.value)}
                                            placeholder="Tell me about your club, ask a question, or request a custom preview..."
                                            className="w-full p-3 rounded-lg bg-slate-800/90 border border-slate-700 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-red-500 resize-none"
                                        />
                                    </div>

                                    <button
                                        type="submit"
                                        disabled={sending}
                                        className="w-full h-10 rounded-xl bg-red-600 hover:bg-red-500 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-lg cursor-pointer"
                                    >
                                        {sending ? (
                                            <>
                                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                                Sending...
                                            </>
                                        ) : (
                                            <>
                                                <Send className="w-3.5 h-3.5" />
                                                Send Message &amp; Join Waitlist
                                            </>
                                        )}
                                    </button>
                                </form>
                            )}
                        </div>
                    </div>
                </div>
            )}
        </>
    );
}
