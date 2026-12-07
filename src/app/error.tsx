"use client";

import { useEffect } from "react";
import Link from "next/link";
import { AlertTriangle, ArrowLeft, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { reportClientCrash } from "@/components/telemetry/app-telemetry";

export default function GlobalError({
    error,
    reset,
}: {
    error: Error & { digest?: string };
    reset: () => void;
}) {
    useEffect(() => {
        reportClientCrash("next_error_boundary", error);
    }, [error]);

    return (
        <div className="min-h-[75vh] flex items-center justify-center px-4 py-12">
            <div className="max-w-md w-full rounded-2xl border border-border bg-surface-1 p-6 sm:p-8 text-center space-y-5 shadow-sm">
                <div className="mx-auto h-12 w-12 rounded-2xl bg-rose-500/10 border border-rose-500/25 flex items-center justify-center text-rose-500">
                    <AlertTriangle className="h-6 w-6" />
                </div>
                <div className="space-y-1.5">
                    <h1 className="text-xl font-black tracking-tight text-foreground">
                        Something went wrong
                    </h1>
                    <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
                        We hit an unexpected error loading this page. Your club data is safe — try refreshing below or head back to the dashboard.
                    </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                    <Button
                        type="button"
                        onClick={() => reset()}
                        className="bg-brand hover:bg-brand/90 text-white font-bold text-xs gap-1.5"
                    >
                        <RefreshCw className="h-3.5 w-3.5" />
                        Try Again
                    </Button>
                    <Button asChild variant="outline" className="border-border text-foreground font-bold text-xs gap-1.5">
                        <Link href="/dashboard">
                            <ArrowLeft className="h-3.5 w-3.5" />
                            Back to Dashboard
                        </Link>
                    </Button>
                </div>
            </div>
        </div>
    );
}
