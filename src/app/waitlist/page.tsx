"use client";

import React, { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/context/auth-context";
import { isPlatformFounder } from "@/lib/feature-flags";
import { WaitlistAdminPanel } from "@/components/admin/waitlist-admin-panel";

export default function WaitlistInboxPage() {
    const { user, isLoading } = useAuth();
    const router = useRouter();
    const isFounder = isPlatformFounder(user?.email);

    useEffect(() => {
        if (!isLoading && user && !isFounder) {
            router.replace("/dashboard");
        }
    }, [isLoading, user, isFounder, router]);

    if (isLoading || !user || !isFounder) {
        return null;
    }

    return (
        <div className="space-y-5 max-w-5xl">
            <div>
                <h1 className="text-2xl font-black tracking-tight text-slate-900 dark:text-white">
                    Waitlist Inbox
                </h1>
                <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                    Direct waitlist signups and prospective club enquiries from clubflow.org.uk
                </p>
            </div>

            <WaitlistAdminPanel />
        </div>
    );
}
