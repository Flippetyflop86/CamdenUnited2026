"use client";

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";

type ToastTone = "success" | "error" | "info";

interface ToastItem {
    id: string;
    message: string;
    tone: ToastTone;
}

export interface ConfirmOptions {
    title?: string;
    description: string;
    confirmLabel?: string;
    cancelLabel?: string;
    destructive?: boolean;
}

interface FeedbackContextValue {
    toast: {
        success: (message: string) => void;
        error: (message: string) => void;
        info: (message: string) => void;
    };
    confirm: (options: ConfirmOptions | string) => Promise<boolean>;
}

const FeedbackContext = createContext<FeedbackContextValue | undefined>(undefined);

function inferToastTone(message: string): ToastTone {
    const lower = message.toLowerCase();
    if (
        lower.includes("error") ||
        lower.includes("failed") ||
        lower.includes("could not") ||
        lower.includes("unable") ||
        lower.includes("invalid") ||
        lower.includes("forbidden") ||
        lower.includes("warning") ||
        lower.includes("please enter") ||
        lower.includes("please select") ||
        lower.includes("cannot ") ||
        lower.includes("must ") ||
        lower.includes("missing") ||
        lower.includes("not found")
    ) {
        return "error";
    }
    if (
        lower.includes("success") ||
        lower.includes("saved") ||
        lower.includes("copied") ||
        lower.includes("sent") ||
        lower.includes("updated") ||
        lower.includes("added") ||
        lower.includes("deleted") ||
        lower.includes("completed") ||
        lower.includes("created") ||
        lower.includes("promoted")
    ) {
        return "success";
    }
    return "info";
}

export function FeedbackProvider({ children }: { children: React.ReactNode }) {
    const [toasts, setToasts] = useState<ToastItem[]>([]);
    const [confirmState, setConfirmState] = useState<{
        open: boolean;
        options: ConfirmOptions;
    }>({
        open: false,
        options: { description: "" },
    });

    const confirmResolverRef = useRef<((value: boolean) => void) | null>(null);

    const dismissToast = useCallback((id: string) => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
    }, []);

    const pushToast = useCallback(
        (message: string, tone?: ToastTone) => {
            const clean = String(message ?? "").trim();
            if (!clean) return;
            const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
            const resolvedTone = tone ?? inferToastTone(clean);
            setToasts((prev) => [...prev.slice(-3), { id, message: clean, tone: resolvedTone }]);
            setTimeout(() => {
                dismissToast(id);
            }, 4500);
        },
        [dismissToast]
    );

    // Upgrade native window.alert() calls across the app into non-blocking in-app toasts
    useEffect(() => {
        if (typeof window === "undefined") return;
        const originalAlert = window.alert;
        window.alert = (msg?: any) => {
            pushToast(String(msg ?? ""));
        };
        return () => {
            window.alert = originalAlert;
        };
    }, [pushToast]);

    const confirm = useCallback((input: ConfirmOptions | string): Promise<boolean> => {
        // Resolve any stale pending confirm as cancelled
        if (confirmResolverRef.current) {
            confirmResolverRef.current(false);
            confirmResolverRef.current = null;
        }

        const options: ConfirmOptions =
            typeof input === "string"
                ? {
                      title: "Please Confirm",
                      description: input,
                      confirmLabel: "Confirm",
                      cancelLabel: "Cancel",
                      destructive: /delete|remove|clear|reset|wipe|revoke|unlink|cancel/i.test(input),
                  }
                : {
                      title: input.title || "Please Confirm",
                      description: input.description,
                      confirmLabel: input.confirmLabel || "Confirm",
                      cancelLabel: input.cancelLabel || "Cancel",
                      destructive: input.destructive ?? false,
                  };

        setConfirmState({ open: true, options });

        return new Promise<boolean>((resolve) => {
            confirmResolverRef.current = resolve;
        });
    }, []);

    const handleConfirmClose = (accepted: boolean) => {
        setConfirmState((prev) => ({ ...prev, open: false }));
        const resolver = confirmResolverRef.current;
        confirmResolverRef.current = null;
        if (resolver) resolver(accepted);
    };

    const toastApi = {
        success: (msg: string) => pushToast(msg, "success"),
        error: (msg: string) => pushToast(msg, "error"),
        info: (msg: string) => pushToast(msg, "info"),
    };

    return (
        <FeedbackContext.Provider value={{ toast: toastApi, confirm }}>
            {children}

            {/* Non-blocking Toast Stack */}
            {toasts.length > 0 && (
                <div
                    aria-live="polite"
                    className="fixed bottom-20 md:bottom-5 right-4 left-4 sm:left-auto z-[120] flex flex-col gap-2 sm:max-w-sm pointer-events-none"
                >
                    {toasts.map((t) => (
                        <div
                            key={t.id}
                            className={`pointer-events-auto flex items-start gap-2.5 rounded-xl border px-3.5 py-3 shadow-lg backdrop-blur-md text-xs font-medium animate-in fade-in slide-in-from-bottom-2 duration-200 ${
                                t.tone === "error"
                                    ? "bg-rose-950/95 border-rose-500/40 text-rose-100"
                                    : t.tone === "success"
                                      ? "bg-emerald-950/95 border-emerald-500/40 text-emerald-100"
                                      : "bg-slate-900/95 border-slate-700 text-slate-100"
                            }`}
                        >
                            {t.tone === "error" ? (
                                <AlertCircle className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />
                            ) : t.tone === "success" ? (
                                <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
                            ) : (
                                <Info className="h-4 w-4 text-sky-400 shrink-0 mt-0.5" />
                            )}
                            <span className="flex-1 leading-relaxed">{t.message}</span>
                            <button
                                type="button"
                                onClick={() => dismissToast(t.id)}
                                className="p-0.5 rounded opacity-70 hover:opacity-100 transition-opacity shrink-0"
                                aria-label="Dismiss notification"
                            >
                                <X className="h-3.5 w-3.5" />
                            </button>
                        </div>
                    ))}
                </div>
            )}

            {/* Shared Confirmation Modal */}
            <Dialog
                open={confirmState.open}
                onOpenChange={(open) => {
                    if (!open) handleConfirmClose(false);
                }}
            >
                <DialogContent className="sm:max-w-[420px] bg-background border-border text-foreground">
                    <DialogHeader>
                        <DialogTitle className="text-base font-bold">
                            {confirmState.options.title}
                        </DialogTitle>
                        <DialogDescription className="text-xs text-muted-foreground leading-relaxed pt-1">
                            {confirmState.options.description}
                        </DialogDescription>
                    </DialogHeader>
                    <DialogFooter className="gap-2 sm:gap-0 pt-2">
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => handleConfirmClose(false)}
                            className="border-border text-foreground"
                        >
                            {confirmState.options.cancelLabel || "Cancel"}
                        </Button>
                        <Button
                            type="button"
                            variant={confirmState.options.destructive ? "destructive" : "default"}
                            onClick={() => handleConfirmClose(true)}
                            className={
                                confirmState.options.destructive
                                    ? "font-bold"
                                    : "bg-brand hover:bg-brand/90 text-white font-bold"
                            }
                        >
                            {confirmState.options.confirmLabel || "Confirm"}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </FeedbackContext.Provider>
    );
}

export function useToast() {
    const ctx = useContext(FeedbackContext);
    if (!ctx) {
        throw new Error("useToast must be used within a FeedbackProvider");
    }
    return ctx.toast;
}

export function useConfirm() {
    const ctx = useContext(FeedbackContext);
    if (!ctx) {
        throw new Error("useConfirm must be used within a FeedbackProvider");
    }
    return ctx.confirm;
}
