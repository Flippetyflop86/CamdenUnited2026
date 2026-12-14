"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Download, Copy, Check } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/context/auth-context";

const SAFE_USER_DOC_CATEGORIES = [
    "General",
    "League",
    "Insurance",
    "Training",
    "Matchday",
    "Registration Form",
];

export function DataExport() {
    const { clubId, isManager } = useAuth();
    const [exportData, setExportData] = useState<string>("");
    const [copied, setCopied] = useState(false);

    if (!clubId || !isManager) {
        return null;
    }

    const handleExport = async () => {
        const tables = [
            "players",
            "matches",
            "training_sessions",
            "finance_transactions",
            "sponsors",
            "subscriptions",
            "inventory_items",
            "watcher_stats",
            "matchday_xis",
            "recruits",
            "opposition_teams",
        ];

        const data: Record<string, any> = {};

        await Promise.all(
            tables.map(async (table) => {
                const { data: rows } = await supabase
                    .from(table)
                    .select("*")
                    .eq("club_id", clubId);
                if (rows) {
                    data[table] = rows;
                }
            })
        );

        const { data: safeDocs } = await supabase
            .from("documents")
            .select("id, club_id, name, type, url, category, created_at")
            .eq("club_id", clubId)
            .in("category", SAFE_USER_DOC_CATEGORIES);

        if (safeDocs) {
            data["documents"] = safeDocs;
        }

        data["_exportTimestamp"] = new Date().toISOString();
        data["_source"] = "ClubFlow Backup";

        setExportData(JSON.stringify(data, null, 2));
    };

    const handleCopy = () => {
        navigator.clipboard.writeText(exportData);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
    };

    return (
        <Card className="max-w-2xl border-amber-200 bg-amber-50/50">
            <CardHeader>
                <CardTitle className="text-amber-900">Backup &amp; Export Club Data</CardTitle>
                <CardDescription className="text-amber-700">
                    Generate a JSON backup of your club&apos;s workspace records for safekeeping.
                </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
                {!exportData ? (
                    <Button onClick={handleExport} className="w-full bg-amber-600 hover:bg-amber-700 text-white">
                        <Download className="mr-2 h-4 w-4" />
                        Generate Club Backup JSON
                    </Button>
                ) : (
                    <div className="space-y-4 animate-in fade-in slide-in-from-top-2">
                        <div className="relative">
                            <pre className="bg-slate-900 text-slate-50 p-4 rounded-lg text-xs overflow-auto max-h-[300px] whitespace-pre-wrap border border-slate-700">
                                {exportData}
                            </pre>
                            <Button
                                size="sm"
                                variant="secondary"
                                className="absolute top-2 right-2 h-8"
                                onClick={handleCopy}
                            >
                                {copied ? <Check className="h-3 w-3 mr-1 text-green-600" /> : <Copy className="h-3 w-3 mr-1" />}
                                {copied ? "Copied!" : "Copy Backup"}
                            </Button>
                        </div>
                    </div>
                )}
            </CardContent>
        </Card>
    );
}
