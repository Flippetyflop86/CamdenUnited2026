"use client";

import { Match } from "@/types";
import { ReactNode, useState } from "react";
import { Button } from "@/components/ui/button";

interface RecentResultsProps {
    matches: Match[];
    renderCard: (match: Match) => ReactNode;
}

export function RecentResults({ matches, renderCard }: RecentResultsProps) {
    const [isExpanded, setIsExpanded] = useState(false);

    if (matches.length === 0) return null;

    const displayCount = 10;
    const displayedMatches = isExpanded ? matches : matches.slice(0, displayCount);

    return (
        <div className="space-y-2 mb-8">
            {displayedMatches.map(match => (
                <div key={match.id}>{renderCard(match)}</div>
            ))}
            {matches.length > displayCount && (
                <div className="pt-3 flex justify-center">
                    <Button
                        variant="outline"
                        size="sm"
                        className="text-xs text-muted-foreground border-border hover:bg-surface-2 hover:text-foreground"
                        onClick={() => setIsExpanded(!isExpanded)}
                    >
                        {isExpanded ? "Show less" : `Show all ${matches.length} results`}
                    </Button>
                </div>
            )}
        </div>
    );
}
