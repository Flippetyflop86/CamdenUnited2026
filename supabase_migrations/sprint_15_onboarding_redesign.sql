-- ============================================================================
-- Migration: ClubFlow Complete Onboarding Redesign (Sprint 15)
-- ============================================================================
-- Reuses existing `public.clubs` fields (`is_onboarded`, `name`, `logo`,
-- `squads`, `default_competition`, `home_ground`, `training_location`,
-- `default_home_kick_off`, `primary_color`) and existing `public.club_members`
-- & `public.players` tables without creating duplicate tables or breaking RLS.
-- ============================================================================

ALTER TABLE public.clubs
    ADD COLUMN IF NOT EXISTS onboarding_step INTEGER DEFAULT 1,
    ADD COLUMN IF NOT EXISTS onboarding_completed_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS onboarding_role TEXT,
    ADD COLUMN IF NOT EXISTS location TEXT,
    ADD COLUMN IF NOT EXISTS normal_training_day TEXT,
    ADD COLUMN IF NOT EXISTS normal_training_time TEXT,
    ADD COLUMN IF NOT EXISTS normal_matchday TEXT,
    ADD COLUMN IF NOT EXISTS selected_priorities TEXT[] DEFAULT '{}'::TEXT[],
    ADD COLUMN IF NOT EXISTS first_value_action_completed_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS default_competition TEXT,
    ADD COLUMN IF NOT EXISTS default_home_kick_off TEXT;

-- Backfill existing onboarded clubs so their step reflects completion (8 = Dashboard)
UPDATE public.clubs
SET onboarding_step = 8
WHERE is_onboarded = TRUE
  AND (onboarding_step IS NULL OR onboarding_step < 8);
