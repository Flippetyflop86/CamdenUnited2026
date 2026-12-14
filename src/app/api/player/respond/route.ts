import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { checkRateLimit, getClientIdentifier } from "@/lib/rate-limit";
import { isValidUuid } from "@/lib/server-security";

// Lazily initialize server-side supabase admin client to prevent build-time evaluation errors
function getAdminClient() {
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!key) {
        console.warn("SUPABASE_SERVICE_ROLE_KEY environment variable is missing on the server. Falling back to Anon Key.");
        return createClient(
            process.env.NEXT_PUBLIC_SUPABASE_URL!,
            process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
        );
    }
    return createClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        key
    );
}

// Position order helper
const positionOrder: Record<string, number> = {
    "GK": 1, "RB": 2, "LB": 2, "CB": 2, "RWB": 2, "LWB": 2, "DEF": 2,
    "CDM": 3, "CM": 3, "CAM": 3, "RM": 3, "LM": 3, "MID": 3,
    "RW": 4, "LW": 4, "CF": 4, "ST": 4, "FWD": 4
};

// GET handler: Fetch event details and safe squad player list
export async function GET(request: Request) {
    const supabaseAdmin = getAdminClient();
    try {
        const { searchParams } = new URL(request.url);
        const token = searchParams.get("token");

        if (!token) {
            return NextResponse.json({ success: false, error: "Missing token parameter" }, { status: 400 });
        }

        // 1. Query match by event_token or id
        let { data: match } = await supabaseAdmin
            .from("matches")
            .select("*")
            .eq("event_token", token)
            .single();

        if (!match && token.length === 36) {
            const { data: matchById } = await supabaseAdmin
                .from("matches")
                .select("*")
                .eq("id", token)
                .single();
            if (matchById) match = matchById;
        }

        let event = null;
        let eventType: "match" | "training" | null = null;

        if (match) {
            event = match;
            eventType = "match";
        } else {
            // Query training sessions by event_token or id
            let { data: session } = await supabaseAdmin
                .from("training_sessions")
                .select("*")
                .eq("event_token", token)
                .single();

            if (!session && token.length === 36) {
                const { data: sessionById } = await supabaseAdmin
                    .from("training_sessions")
                    .select("*")
                    .eq("id", token)
                    .single();
                if (sessionById) session = sessionById;
            }

            if (session) {
                event = session;
                eventType = "training";
            }
        }

        if (!event || !eventType) {
            return NextResponse.json({ success: false, error: "Invalid or expired availability link." }, { status: 404 });
        }

        // 2. Fetch squad players, trialists, and club branding for this club
        const [playersRes, recruitsRes, clubRes] = await Promise.all([
            supabaseAdmin
                .from("players")
                .select("id, first_name, last_name, position, squad, pin_hash, is_in_training_squad, notes")
                .eq("club_id", event.club_id),
            supabaseAdmin
                .from("recruits")
                .select("id, name, primary_position, on_trial, club_id")
                .eq("club_id", event.club_id)
                .eq("on_trial", true),
            supabaseAdmin
                .from("clubs")
                .select("name, primary_color, logo")
                .eq("id", event.club_id)
                .maybeSingle()
        ]);

        const squadData = playersRes.data || [];
        const recruitsData = recruitsRes.data || [];
        const clubName = clubRes.data?.name || "ClubFlow";

        // Filter out players who have left the club
        const activePlayers = squadData.filter((player: any) => {
            if (player.notes && /\[LEFT_STATUS:[^\]]+\]/.test(player.notes) && !player.notes.includes("[LEFT_STATUS:Active]")) {
                return false;
            }
            return true;
        });

        // Match the event's squad dynamically (e.g. First Team, Reserves, U23s, U18s)
        const targetSquadClean = (event.squad || "").toLowerCase().replace(/[\s-_]+/g, "");
        let eligible = activePlayers.filter((player: any) => {
            if (!targetSquadClean || targetSquadClean === "all" || targetSquadClean === "allsquads" || targetSquadClean === "squad") {
                return true;
            }
            const playerSquad = player.squad || "";
            const cleanSquad = playerSquad.toLowerCase().replace(/[\s-_]+/g, "");
            return cleanSquad.includes(targetSquadClean) || targetSquadClean.includes(cleanSquad) || playerSquad === "" || playerSquad === null;
        });

        // Fallback: if no players matched the specific squad string, include all active club players so the RSVP list is never empty
        if (eligible.length === 0) {
            eligible = activePlayers;
        }

        // Sort by position order
        eligible.sort((a, b) => (positionOrder[a.position] || 99) - (positionOrder[b.position] || 99));

        // Clean players array to be completely safe for public consumption (returns boolean for pin_hash presence)
        const cleanPlayers = eligible.map(p => ({
            id: p.id,
            first_name: p.first_name,
            last_name: p.last_name,
            position: p.position,
            has_pin: !!p.pin_hash
        }));

        const cleanRecruits = recruitsData.map((r: any) => {
            const nameParts = (r.name || "").trim().split(/\s+/);
            const first_name = nameParts[0] || "Trialist";
            const last_name = nameParts.slice(1).join(" ") || "";
            return {
                id: r.id,
                first_name,
                last_name,
                position: r.primary_position || "ST",
                has_pin: false
            };
        });

        const allCombinedPlayers = [...cleanPlayers, ...cleanRecruits];

        // Sanitize event.notes on the server so private manager metadata (unreleased starting XIs,
        // referee fee confirmations, etc.) is never exposed in the public RSVP payload or UI
        const rawNotes: string = event.notes || "";
        const locationMatch = rawNotes.match(/\[Location:\s*(.*?)\]/);
        const sanitizedNotes = rawNotes
            .replace(/\[Lineup:\s*\{[\s\S]*?\}\]/g, "")
            .replace(/\[ConfirmDetails:\s*\{[\s\S]*?\}\]/g, "")
            .replace(/\[Location:\s*.*?\]/g, "")
            .replace(/\[Surface:\s*.*?\]/g, "")
            .replace(/\[MeetTime:\s*.*?\]/g, "")
            .trim();

        const { event_token: _omitToken, ...publicEventFields } = event;
        const sanitizedEvent = {
            ...publicEventFields,
            location: locationMatch?.[1]?.trim() || event.location,
            notes: sanitizedNotes
        };

        return NextResponse.json({
            success: true,
            clubName,
            event: sanitizedEvent,
            eventType,
            players: allCombinedPlayers
        });

    } catch (err: any) {
        console.error("GET respond error:", err);
        return NextResponse.json({ success: false, error: err.message || "Internal server error" }, { status: 500 });
    }
}

// POST handler: Save player RSVP
export async function POST(request: Request) {
    const supabaseAdmin = getAdminClient();
    try {
        const rl = checkRateLimit("player-respond", getClientIdentifier(request, "player-respond"), 30);
        if (!rl.allowed) {
            return NextResponse.json({ success: false, error: rl.errorMessage }, { status: 429 });
        }

        const body = await request.json();
        const { token, playerId, eventId, eventType, status, notes } = body;

        if (!token || !isValidUuid(playerId) || !isValidUuid(eventId) || !eventType || !status) {
            return NextResponse.json({ success: false, error: "Missing or invalid required parameters." }, { status: 400 });
        }

        let eventDetails: any = null;
        let player: any = null;

        // 1. Fetch player (or fallback to recruits table if they are a trialist)
        const { data: playerData } = await supabaseAdmin
            .from("players")
            .select("*")
            .eq("id", playerId)
            .maybeSingle();

        if (playerData) {
            player = playerData;
        } else {
            const { data: recruitData } = await supabaseAdmin
                .from("recruits")
                .select("*")
                .eq("id", playerId)
                .maybeSingle();

            if (recruitData) {
                const nameParts = (recruitData.name || "").trim().split(/\s+/);
                player = {
                    id: recruitData.id,
                    first_name: nameParts[0] || "Trialist",
                    last_name: nameParts.slice(1).join(" ") || "",
                    email: "trialist-portal",
                    club_id: recruitData.club_id
                };
            }
        }

        if (!player) {
            return NextResponse.json({ success: false, error: "Player not found." }, { status: 404 });
        }

        // Sanitize optional note so brackets cannot corrupt the [AVAILABILITY: [...]] tag
        const safeNote = String(notes || "").replace(/\[/g, "(").replace(/\]/g, ")").trim();

        // 2. Update attendance
        if (eventType === "match") {
            const { data: match, error: fetchMatchErr } = await supabaseAdmin
                .from("matches")
                .select("*")
                .eq("id", eventId)
                .single();
            eventDetails = match;

            if (fetchMatchErr || !match) {
                return NextResponse.json({ success: false, error: "Match event not found." }, { status: 404 });
            }

            if (match.event_token !== token && match.id !== token) {
                return NextResponse.json({ success: false, error: "Invalid or unauthorized RSVP token." }, { status: 403 });
            }

            if (match.lock_type && match.lock_type !== "Never" && match.lock_time && new Date() > new Date(match.lock_time)) {
                return NextResponse.json({ success: false, error: "Availability responses for this match are now locked." }, { status: 403 });
            }

            if (match.club_id && player.club_id && match.club_id !== player.club_id) {
                return NextResponse.json({ success: false, error: "Forbidden: Player does not belong to this club's event." }, { status: 403 });
            }

            const currentNotes = match.notes || "";
            let currentList: any[] = [];
            const matchRaw = currentNotes.match(/\[AVAILABILITY:\s*(\[[\s\S]*?\])\s*\]/);
            if (matchRaw && matchRaw[1]) {
                try {
                    currentList = JSON.parse(matchRaw[1]);
                } catch (e) {
                    currentList = [];
                }
            }

            const updatedList = [...currentList];
            const playerIndex = updatedList.findIndex(a => a.playerId === playerId);

            if (playerIndex >= 0) {
                updatedList[playerIndex] = { playerId, status, notes: safeNote };
            } else {
                updatedList.push({ playerId, status, notes: safeNote });
            }

            const cleanBaseNotes = currentNotes.replace(/\[AVAILABILITY:\s*\[[\s\S]*?\]\s*\]\n?/g, "").trim();
            const finalNotes = `${cleanBaseNotes}\n[AVAILABILITY: ${JSON.stringify(updatedList)} ]`.trim();

            const { error: updateMatchErr } = await supabaseAdmin
                .from("matches")
                .update({ notes: finalNotes })
                .eq("id", eventId);

            if (updateMatchErr) throw updateMatchErr;

        } else if (eventType === "training") {
            const { data: session, error: fetchSessionErr } = await supabaseAdmin
                .from("training_sessions")
                .select("*")
                .eq("id", eventId)
                .single();
            eventDetails = session;

            if (fetchSessionErr || !session) {
                return NextResponse.json({ success: false, error: "Training session not found." }, { status: 404 });
            }

            if (session.event_token !== token && session.id !== token) {
                return NextResponse.json({ success: false, error: "Invalid or unauthorized RSVP token." }, { status: 403 });
            }

            if (session.lock_type && session.lock_type !== "Never" && session.lock_time && new Date() > new Date(session.lock_time)) {
                return NextResponse.json({ success: false, error: "Attendance responses for this session are now locked." }, { status: 403 });
            }

            if (session.club_id && player.club_id && session.club_id !== player.club_id) {
                return NextResponse.json({ success: false, error: "Forbidden: Player does not belong to this club's session." }, { status: 403 });
            }

            const existingAttendance = session.attendance || [];
            const updatedAttendance = [...existingAttendance];
            const playerIndex = updatedAttendance.findIndex(a => a.playerId === playerId);

            // Map UI status to DB status
            let mappedStatus = "Absent";
            if (status === "Available") mappedStatus = "Present";
            else if (status === "Maybe") mappedStatus = "Late";

            if (playerIndex >= 0) {
                updatedAttendance[playerIndex] = { 
                    ...updatedAttendance[playerIndex], 
                    status: mappedStatus,
                    notes: safeNote || "RSVP"
                };
            } else {
                updatedAttendance.push({ 
                    playerId, 
                    status: mappedStatus, 
                    notes: safeNote || "RSVP" 
                });
            }

            const { error: updateSessionErr } = await supabaseAdmin
                .from("training_sessions")
                .update({ attendance: updatedAttendance })
                .eq("id", eventId);

            if (updateSessionErr) throw updateSessionErr;
        }

        // 4. Log RSVP activity in the database for the manager's Dashboard Feed
        try {
            if (eventDetails) {
                const playerName = `${player.first_name} ${player.last_name}`;
                const eventName = eventType === "match" ? `Match vs ${eventDetails.opponent || "Opposition"}` : `Training: ${eventDetails.topic || "Squad Practice"}`;
                
                await supabaseAdmin.from("activity_logs").insert([{
                    club_id: player.club_id,
                    user_name: playerName,
                    user_email: player.email || "player-portal",
                    action: "Player RSVP Check-in",
                    details: `${playerName} marked ${status === "Available" ? "Available" : "Unavailable"} for ${eventName} (${eventDetails.date})`
                }]);
            }
        } catch (logErr) {
            console.error("Failed to write check-in to activity_logs:", logErr);
        }

        return NextResponse.json({ success: true, message: "Response saved successfully." });

    } catch (err: any) {
        console.error("POST respond error:", err);
        return NextResponse.json({ success: false, error: "Internal server error." }, { status: 500 });
    }
}
