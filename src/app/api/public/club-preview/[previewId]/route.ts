import { NextResponse } from "next/server";
import fs from "fs";
import os from "os";
import path from "path";
import { getServerSupabase } from "@/lib/supabase";

export async function GET(
    _request: Request,
    context: { params: Promise<{ previewId: string }> }
) {
    try {
        const { previewId } = await context.params;
        const cleanId = String(previewId || "").trim().toLowerCase();
        if (!/^[a-z0-9\-]{4,80}$/.test(cleanId)) {
            return NextResponse.json({ error: "Invalid preview link." }, { status: 400 });
        }

        const supabase = getServerSupabase();
        const { data: doc } = await supabase
            .from("documents")
            .select("name, url, created_at")
            .eq("category", "CLAIMABLE_CLUB_PREVIEW")
            .eq("name", cleanId)
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle();

        if (doc?.url) {
            const parsed = JSON.parse(doc.url);
            return NextResponse.json({
                success: true,
                preview: parsed,
            });
        }

        // Fallback to local temp preview cache when running locally without SUPABASE_SERVICE_ROLE_KEY
        const localFile = path.join(os.tmpdir(), "clubflow-claim-previews", `${cleanId}.json`);
        if (fs.existsSync(localFile)) {
            const rawLocal = fs.readFileSync(localFile, "utf8");
            return NextResponse.json({
                success: true,
                preview: JSON.parse(rawLocal),
            });
        }

        return NextResponse.json(
            { error: "This club preview link could not be found or has been removed." },
            { status: 404 }
        );
    } catch (err: any) {
        return NextResponse.json(
            { error: err.message || "Failed to load club preview." },
            { status: 500 }
        );
    }
}
