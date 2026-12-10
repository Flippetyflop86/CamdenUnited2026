"use client";

import { Match } from "@/types";
import { ReactNode } from "react";

interface UpcomingFixturesProps {
    matches: Match[];
    renderCard: (match: Match) => ReactNode;
    title?: string;
}

export function UpcomingFixtures({ matches, renderCard, title = "Upcoming Fixtures" }: UpcomingFixturesProps) {
    if (matches.length === 0) {
        return (
            <div className="text-center py-12 text-sm text-muted-foreground border-2 border-dashed border-border rounded-xl bg-surface-1/50">
                No upcoming fixtures match your filters.
            </div>
        );
    }

    return (
        <div className="space-y-2.5 mb-8">
            <h2 className="text-xs font-extrabold tracking-wider text-muted-foreground uppercase">{title}</h2>
            <div className="space-y-2">
                {matches.map(match => (
                    <div key={match.id}>{renderCard(match)}</div>
                ))}
            </div>
        </div>
    );
}
