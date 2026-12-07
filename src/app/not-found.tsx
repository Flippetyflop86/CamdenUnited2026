import Link from "next/link";
import { ArrowLeft, Compass } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function NotFound() {
    return (
        <div className="min-h-[75vh] flex items-center justify-center px-4 py-12">
            <div className="max-w-md w-full rounded-2xl border border-border bg-surface-1 p-6 sm:p-8 text-center space-y-5 shadow-sm">
                <div className="mx-auto h-12 w-12 rounded-2xl bg-brand/10 border border-brand/25 flex items-center justify-center text-brand">
                    <Compass className="h-6 w-6" />
                </div>
                <div className="space-y-1.5">
                    <p className="text-[11px] font-extrabold uppercase tracking-wider text-brand">
                        404 • Page Not Found
                    </p>
                    <h1 className="text-xl font-black tracking-tight text-foreground">
                        We couldn&apos;t find that page
                    </h1>
                    <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
                        The link may be out of date or the page may have moved. Head back to your ClubFlow dashboard to continue.
                    </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                    <Button asChild className="bg-brand hover:bg-brand/90 text-white font-bold text-xs gap-1.5">
                        <Link href="/dashboard">
                            <ArrowLeft className="h-3.5 w-3.5" />
                            Back to Dashboard
                        </Link>
                    </Button>
                    <Button asChild variant="outline" className="border-border text-foreground font-bold text-xs">
                        <Link href="/">ClubFlow Home</Link>
                    </Button>
                </div>
            </div>
        </div>
    );
}
