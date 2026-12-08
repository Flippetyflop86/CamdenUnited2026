import { NextResponse } from "next/server";
import { getServerSupabase } from "@/lib/supabase";

const WEEKDAY_MAP: Record<string, number> = {
    Sunday: 0,
    Monday: 1,
    Tuesday: 2,
    Wednesday: 3,
    Thursday: 4,
    Friday: 5,
    Saturday: 6,
};

function computeUpcomingDateForWeekday(dayName: string): string | null {
    const target = WEEKDAY_MAP[dayName];
    if (target === undefined) return null;
    const now = new Date();
    const cur = now.getUTCDay();
    const delta = (target - cur + 7) % 7;
    const d = new Date(now);
    d.setUTCDate(now.getUTCDate() + delta);
    return d.toISOString().split("T")[0];
}

export async function GET(request: Request) {
    return handleAutoWeeklyTraining(request);
}

export async function POST(request: Request) {
    return handleAutoWeeklyTraining(request);
}

async function handleAutoWeeklyTraining(request: Request) {
    const authHeader = request.headers.get("authorization");
    const isVercelCron = request.headers.get("x-vercel-cron") === "1";

    if (process.env.CRON_SECRET) {
        if (authHeader !== `Bearer ${process.env.CRON_SECRET}` && !isVercelCron) {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }
    } else if (process.env.NODE_ENV === "production" && !isVercelCron) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const supabase = getServerSupabase();
    try {
        const { data: clubs, error: clubsErr } = await supabase
            .from("clubs")
            .select("id, name, squads, home_ground, training_location, normal_training_day, normal_training_time, whatsapp_poll_message")
            .limit(1000);

        if (clubsErr) throw clubsErr;
        if (!clubs || clubs.length === 0) {
            return NextResponse.json({ checkedClubs: 0, sessionsCreated: 0 });
        }

        const todayIso = new Date().toISOString().split("T")[0];
        let sessionsCreated = 0;
        let eligibleClubs = 0;

        for (const club of clubs) {
            let onboardingState: Record<string, any> = {};
            if (club.whatsapp_poll_message) {
                try {
                    const parsed = JSON.parse(club.whatsapp_poll_message);
                    if (parsed?._onboardingState && typeof parsed._onboardingState === "object") {
                        onboardingState = parsed._onboardingState;
                    }
                } catch {}
            }

            if (!onboardingState.autoCreateWeeklyTraining) continue;

            const rawDaysList: string[] = Array.isArray(onboardingState.normalTrainingDays) &&
                onboardingState.normalTrainingDays.length > 0
                    ? onboardingState.normalTrainingDays
                    : String(club.normal_training_day || onboardingState.normalTrainingDay || "")
                          .split(",")
                          .map((s) => s.trim())
                          .filter(Boolean);

            const validDays = rawDaysList.filter((d) => d && d !== "Flexible" && WEEKDAY_MAP[d] !== undefined);
            if (validDays.length === 0) continue;

            eligibleClubs += 1;

            const timeStr =
                club.normal_training_time || onboardingState.normalTrainingTime || "19:30";
            const squadName =
                Array.isArray(club.squads) && club.squads.length > 0
                    ? club.squads[0]
                    : "First Team";
            const location =
                club.training_location || club.home_ground || "Training Ground";

            for (const dayName of validDays) {
                const targetDate = computeUpcomingDateForWeekday(dayName);
                if (!targetDate || targetDate < todayIso) continue;

                const { data: existing } = await supabase
                    .from("training_sessions")
                    .select("id")
                    .eq("club_id", club.id)
                    .eq("date", targetDate)
                    .limit(1);

                if (existing && existing.length > 0) continue;

                const { error: insErr } = await supabase.from("training_sessions").insert([
                    {
                        club_id: club.id,
                        date: targetDate,
                        time: timeStr,
                        location,
                        squad: squadName,
                        topic: "Team Training Session",
                        attendance: [],
                        notes: "",
                    },
                ]);

                if (!insErr) {
                    sessionsCreated += 1;
                }
            }
        }

        return NextResponse.json({
            checkedClubs: clubs.length,
            eligibleClubs,
            sessionsCreated,
        });
    } catch (err: any) {
        console.error("Auto weekly training cron failed:", err);
        return NextResponse.json(
            { error: err.message || "Weekly training cron failed" },
            { status: 500 }
        );
    }
}
