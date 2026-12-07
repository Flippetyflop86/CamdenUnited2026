"use client";

import { useState } from "react";
import { Bug, Lightbulb, MessageSquarePlus, Send, CheckCircle2 } from "lucide-react";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/context/auth-context";
import { useClub } from "@/context/club-context";
import { useToast } from "@/components/ui/feedback-provider";
import { trackTelemetryEvent } from "@/components/telemetry/app-telemetry";

export function FeedbackDialog({
    open,
    onOpenChange,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
}) {
    const { user, session, clubId } = useAuth();
    const { settings } = useClub();
    const toast = useToast();

    const [category, setCategory] = useState<"Bug" | "Idea" | "Question">("Bug");
    const [message, setMessage] = useState("");
    const [contactEmail, setContactEmail] = useState("");
    const [submitting, setSubmitting] = useState(false);
    const [submitted, setSubmitted] = useState(false);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!message.trim() || submitting) return;

        setSubmitting(true);
        try {
            const headers: Record<string, string> = { "Content-Type": "application/json" };
            if (session?.access_token) {
                headers["Authorization"] = `Bearer ${session.access_token}`;
            }

            const res = await fetch("/api/feedback", {
                method: "POST",
                headers,
                body: JSON.stringify({
                    category,
                    message: message.trim(),
                    pageUrl: typeof window !== "undefined" ? window.location.pathname + window.location.search : "",
                    contactEmail: contactEmail.trim() || user?.email || "",
                    clubName: settings.name,
                    clubId,
                }),
            });

            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                throw new Error(data.error || "Could not send feedback.");
            }

            trackTelemetryEvent("feedback_submitted", { clubId, userId: user?.id, message: category });
            setSubmitted(true);
            toast.success("Thanks! Your feedback has been sent.");
            setTimeout(() => {
                onOpenChange(false);
                setSubmitted(false);
                setMessage("");
            }, 900);
        } catch (err: any) {
            toast.error(err?.message || "Failed to send feedback.");
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <Dialog
            open={open}
            onOpenChange={(next) => {
                if (!submitting) {
                    onOpenChange(next);
                    if (!next) setSubmitted(false);
                }
            }}
        >
            <DialogContent className="sm:max-w-[460px] bg-background border-border text-foreground">
                <DialogHeader>
                    <DialogTitle className="text-lg font-bold flex items-center gap-2">
                        <MessageSquarePlus className="h-5 w-5 text-brand" />
                        Send Feedback or Report a Bug
                    </DialogTitle>
                    <DialogDescription className="text-xs text-muted-foreground">
                        Spot something broken or have an idea while testing ClubFlow? Let us know directly from this page.
                    </DialogDescription>
                </DialogHeader>

                {submitted ? (
                    <div className="py-8 text-center space-y-2">
                        <CheckCircle2 className="h-10 w-10 text-emerald-500 mx-auto" />
                        <p className="text-sm font-bold text-foreground">Feedback received — thank you!</p>
                    </div>
                ) : (
                    <form onSubmit={handleSubmit} className="space-y-4">
                        <div className="grid grid-cols-3 gap-2">
                            {(
                                [
                                    { id: "Bug", icon: Bug, label: "Bug" },
                                    { id: "Idea", icon: Lightbulb, label: "Idea" },
                                    { id: "Question", icon: MessageSquarePlus, label: "Question" },
                                ] as const
                            ).map((item) => {
                                const Icon = item.icon;
                                const active = category === item.id;
                                return (
                                    <button
                                        key={item.id}
                                        type="button"
                                        onClick={() => setCategory(item.id)}
                                        className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition-all cursor-pointer ${
                                            active
                                                ? "border-brand bg-brand/10 text-brand"
                                                : "border-border bg-surface-1 text-muted-foreground hover:text-foreground"
                                        }`}
                                    >
                                        <Icon className="h-3.5 w-3.5" />
                                        {item.label}
                                    </button>
                                );
                            })}
                        </div>

                        <div className="space-y-1.5">
                            <label className="text-xs font-semibold text-foreground">
                                What happened or what would you improve?
                            </label>
                            <Textarea
                                required
                                rows={4}
                                value={message}
                                onChange={(e) => setMessage(e.target.value)}
                                placeholder="e.g. On the Matchday XI page on iPhone, saving the lineup..."
                                className="bg-surface-1 border-border text-sm"
                            />
                        </div>

                        {!user?.email && (
                            <div className="space-y-1.5">
                                <label className="text-xs font-semibold text-foreground">
                                    Your email (optional, for a reply)
                                </label>
                                <Input
                                    type="email"
                                    value={contactEmail}
                                    onChange={(e) => setContactEmail(e.target.value)}
                                    placeholder="you@club.co.uk"
                                    className="bg-surface-1 border-border text-sm"
                                />
                            </div>
                        )}

                        <DialogFooter className="gap-2 sm:gap-0 pt-2">
                            <Button
                                type="button"
                                variant="outline"
                                disabled={submitting}
                                onClick={() => onOpenChange(false)}
                                className="border-border text-foreground"
                            >
                                Cancel
                            </Button>
                            <Button
                                type="submit"
                                disabled={submitting || !message.trim()}
                                className="bg-brand hover:bg-brand/90 text-white font-bold gap-1.5"
                            >
                                <Send className="h-3.5 w-3.5" />
                                {submitting ? "Sending..." : "Send Feedback"}
                            </Button>
                        </DialogFooter>
                    </form>
                )}
            </DialogContent>
        </Dialog>
    );
}
