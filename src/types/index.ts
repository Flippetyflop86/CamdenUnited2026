export type Position = "GK" | "DEF" | "MID" | "FWD" | "CB" | "LCB" | "RCB" | "RB" | "LB" | "CM" | "CDM" | "CAM" | "RW" | "LW" | "CF" | "RWB" | "LWB" | "RM" | "LM" | "ST";

export type SquadType = string;

export type MedicalStatus = "Available" | "Unavailable" | "Holiday" | "Injured" | "Doubtful" | "Suspended" | "At Parent Club";

export type PlayerDepartureStatus =
    | "Active"
    | "Returned to parent club"
    | "Transferred to another club"
    | "Released"
    | "Left club"
    | "Retired"
    | "Other";

export interface Player {
    id: string;
    firstName: string;
    lastName: string;
    position: Position;
    squadNumber: number;

    age: number;
    dateOfBirth?: string; // YYYY-MM-DD
    nationality: string;
    squad: SquadType;
    medicalStatus: MedicalStatus;
    /** ISO date (YYYY-MM-DD) when a holiday starts */
    holidayStart?: string;
    /** ISO date (YYYY-MM-DD) when a holiday ends */
    holidayEnd?: string;
    medicalNotes?: string;
    contractExpiry: string; // YYYY-MM-DD
    availability: boolean; // General availability flag
    // Stats summary for cards
    appearances: number;
    starts?: number;
    subApps?: number;
    goals: number;
    assists: number;
    yellow_cards?: number;
    red_cards?: number;
    imageUrl?: string;
    notes?: string;
    noteDate?: string; // ISO date/timestamp when player note was entered
    isInTrainingSquad?: boolean;
    isInMatchdayTracker?: boolean;
    secondaryPositions?: Position[];
    nickname?: string;
    useNickname?: boolean;

    // Contract Info
    isContracted?: boolean;
    contractAmount?: number;
    contractFrequency?: "Weekly" | "Monthly";
    contractStartDate?: string;
    contractEndDate?: string;

    // Subs Billing Info
    subsBillingModel?: "Monthly" | "Pay-As-You-Go" | "Matchday-PAYG" | "Both-PAYG" | "Exempt";
    subsCustomAmount?: number;
    status?: string;
    email?: string;
    weight?: number;
    height?: number;
    preferredFoot?: "Left" | "Right" | "Both";
    registrationType?: "Standard" | "Dual" | "Loan";
    isParentClub?: boolean;
    loanClub?: string;
    loanEndDate?: string; // YYYY-MM-DD
    injuryType?: string;
    injuryDuration?: string;
    injuryReturnDate?: string; // YYYY-MM-DD (auto-clears back to Available on/after this date)
    suspensionReason?: string;
    suspensionDuration?: string;

    // Departure / Historical Retention Info
    departureStatus?: PlayerDepartureStatus;
    departureReason?: string;
    departureDate?: string; // YYYY-MM-DD
    departureNotes?: string;

    // Under-18 / FA Safeguarding & Parent/Guardian Contact
    isUnder18?: boolean;
    guardianName?: string;
    guardianEmail?: string;
    guardianPhone?: string;
}

export interface Staff {
    id: string;
    name: string;
    role: "Coach" | "Physio" | "Admin";
    email: string;

    // Contract Info
    isContracted?: boolean;
    contractAmount?: number;
    contractFrequency?: "Weekly" | "Monthly";
    contractStartDate?: string;
    contractEndDate?: string;
}

export type AttendanceStatus = "Present" | "Late" | "Absent" | "Injured" | "Excuse";

export interface AttendanceRecord {
    playerId: string;
    status: AttendanceStatus;
    notes?: string;
}

export interface TrainingSession {
    id: string;
    date: string; // ISO Date string
    time: string;
    location: string;
    topic?: string;
    squad: string;
    attendance: AttendanceRecord[];
    notes?: string;
    event_token?: string;
    lock_type?: string;
    lock_time?: string;
}

export interface Match {
    id: string;
    date: string;
    time: string;
    opponent: string;
    isHome: boolean;
    competition: string;
    scoreline?: string;
    goalscorers?: string;
    assists?: string;
    yellow_cards?: string;
    red_cards?: string;
    result?: "Win" | "Loss" | "Draw" | "Pending";
    notes?: string;
    surface?: "4G" | "Grass";
    location?: string;
    event_token?: string;
    lock_type?: string;
    lock_time?: string;
    is_squad_confirmed?: boolean;
    lineup?: {
        formation: string;
        starters: Record<string, string>;
        substitutes: string[];
        usedSubstitutes?: string[];
    } | null;
}

export interface OppositionTeam {
    id: string;
    name: string;
    formation: string;
    notes: string;
    lineup?: string[];
    playerProfiles?: {
        positionIndex: number;
        role: string;
        foot: string;
        traits: string;
    }[];
    exploitZones?: string[];
    createdAt: string;
    updatedAt: string;
}

export interface MatchdayPlayerEventStats {
    goals: number;
    assists: number;
    yellowCards: number;
    redCards: number;
}

export type MatchFormat = "5v5" | "7v7" | "9v9" | "11v11";

export interface MatchdayXI {
    id: string;
    formation: string;
    matchFormat?: MatchFormat;
    matchDurationMinutes?: number;
    equalPlayTimeEnabled?: boolean;
    activePeriod?: "full" | "Full" | "Q1" | "Q2" | "Q3" | "Q4" | "H1" | "H2";
    periodStarters?: Record<string, Record<string, string>>;
    parentFriendlyExport?: boolean;
    footwearNotes?: string;
    starters: {
        [key: string]: string; // position index -> playerId
    };
    substitutes: string[]; // array of playerIds
    usedSubstitutes?: string[]; // array of used substitutes
    substitutions?: { subId: string; replacedId: string; minute: number; customMinutesPlayed?: number }[]; // substitution details
    captainId?: string;
    viceCaptainId?: string;
    penaltyTakerId?: string;
    cornerTakerId?: string;
    freeKickTakerId?: string;
    tacticalNotes?: string;
    customNames?: { [playerId: string]: string };
    customNumbers?: { [key: string]: number };
    kitOverride?: "auto" | "home" | "away" | "custom";
    customKitColor?: string;
    gkKitColor?: string;
    meetOffsetMinutes?: number;
    meetTime?: string;
    venueNotes?: string;
    motmPlayerId?: string;
    matchEvents?: { [playerId: string]: MatchdayPlayerEventStats };
    inPossessionPositions?: { [slotIndex: string]: { x: number; y: number } };
    restDefenceSlots?: number[];
    showInPossessionArrows?: boolean;
    inPossessionPreset?: string;
    squad?: string;
    createdAt: string;
    updatedAt: string;
}

export interface SquadDepth {
    id: string;
    squad: string;
    formation: string;
    depth_chart: Record<string, string[]>; // Position label -> Array of player IDs (Primary only)
    created_at?: string;
    updated_at?: string;
}

export type RecruitPipelineStage =
    | 'Scouted'
    | 'Contacted'
    | 'Invited to Training'
    | 'On Trial'
    | 'Approach In (7-Day)'
    | 'Keep Warm'
    | 'Signed';

export type CommutePracticality = 'Easy / Local' | 'Moderate' | 'Long Commute';

export interface Recruit {
    id: string;
    name: string;
    primaryPosition: string;
    secondaryPosition: string;
    age: number;
    location: string;
    status: 'Attached' | 'Unattached';
    currentClub?: string;
    onTrial: boolean;
    scoutedRole: 'Star Player' | '1st Team Player' | 'Rotation Player' | 'Back-up' | 'Prospect';
    notes: string;
    clubConnection?: string;
    preferredFoot?: 'Right' | 'Left' | 'Both';
    phone?: string;
    email?: string;
    instagram?: string;
    highestLevel?: string;
    previousClubs?: string;
    starRating?: number; // 1 to 5
    pipelineStage?: RecruitPipelineStage;
    commutePracticality?: CommutePracticality;
    createdAt: string;
    updatedAt: string;
}

export interface BrandingSettings {
    name: string;
    logo: string | null;
    primaryColor: string;
}

export interface WatcherHalfStats {
    deliveries: number;
    halfChances: number;
    chances: number;
    massiveChancesNoShot: number;
    massiveChancesShot: number;
    goals: number;
}

export interface WatcherTeamStats {
    firstHalf: WatcherHalfStats;
    secondHalf: WatcherHalfStats;
}

export interface WatcherMatchStats {
    id: string;
    matchId: string; // Links to Match.id
    us: WatcherTeamStats;
    opposition: WatcherTeamStats;
    notes?: string;
    createdAt: string;
    updatedAt: string;
}

export interface Sponsor {
    id: string;
    name: string;
    amount: number;
    frequency: 'One-off' | 'Monthly' | 'Yearly';
    description?: string;
    website?: string;
    startDate?: string;
    endDate?: string;
    responsibilities?: string; // Stored as a newline-separated string or JSON string
    status?: 'Secured' | 'Lead' | 'Contacted' | 'Proposal' | 'Review';
    contractUrl?: string;
    contractName?: string;
    exposureStats?: { impressions: number; matches: number; clicks: number };
}

export interface Subscription {
    id: string;
    name: string;
    cost: number;
    frequency: 'Monthly' | 'Yearly';
    nextPaymentDate?: string;
    category: 'Software' | 'League' | 'Insurance' | 'Other';
}

export interface Transaction {
    id: string;
    date: string;
    description: string;
    amount: number;
    type: 'Income' | 'Expense';
    category: string;
    isRecurring: boolean;
    frequency?: 'Weekly' | 'Monthly' | 'Yearly';
    receiptUrl?: string;
    receiptName?: string;
}

export interface ClubDocument {
    id: string;
    name: string;
    type: 'Link' | 'File' | 'PDF' | 'Word';
    url: string; // URL or File path (simulated)
    category: 'General' | 'League' | 'Insurance' | 'Training' | 'Matchday' | 'Registration Form';
    createdAt: string;
}

export interface InventoryItem {
    id: string;
    name: string;
    quantity: number;
    category: 'Kit' | 'Equipment' | 'Medical' | 'Technology' | 'Other';
    status: 'Good' | 'Damaged' | 'Lost' | 'In Use';
    assignedTo?: string; // Name of person holding the item
    notes?: string;
    lastUpdated: string;
}
