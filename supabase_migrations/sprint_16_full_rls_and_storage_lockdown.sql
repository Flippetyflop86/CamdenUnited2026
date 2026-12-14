-- ==============================================================================
-- Sprint 16: Full Multi-Tenant Row Level Security (RLS) & Storage Lockdown
-- Run in Supabase Dashboard -> SQL Editor (idempotent; safe to re-run)
-- ==============================================================================

-- 1. Non-recursive SECURITY DEFINER helpers (locked search_path)
CREATE OR REPLACE FUNCTION public.user_is_club_member(target_club_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.club_members cm
    WHERE cm.club_id = target_club_id
      AND cm.user_id = auth.uid()
  );
$$;

CREATE OR REPLACE FUNCTION public.user_is_club_staff_or_manager(target_club_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.club_members cm
    WHERE cm.club_id = target_club_id
      AND cm.user_id = auth.uid()
      AND lower(coalesce(cm.role, '')) <> 'player'
  );
$$;

CREATE OR REPLACE FUNCTION public.user_is_club_manager(target_club_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.club_members cm
    WHERE cm.club_id = target_club_id
      AND cm.user_id = auth.uid()
      AND (
        lower(coalesce(cm.role, '')) IN ('manager', 'super admin')
        OR coalesce(cm.page_permissions, '[]'::jsonb) ? 'admin'
      )
  );
$$;

REVOKE ALL ON FUNCTION public.user_is_club_member(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.user_is_club_staff_or_manager(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.user_is_club_manager(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.user_is_club_member(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.user_is_club_staff_or_manager(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.user_is_club_manager(uuid) TO authenticated, service_role;

-- 2. Lock down `clubs` table (members can view their own club; only managers/admins can update; authenticated users can insert during onboarding)
DO $$
BEGIN
  IF to_regclass('public.clubs') IS NOT NULL THEN
    EXECUTE 'ALTER TABLE public.clubs ENABLE ROW LEVEL SECURITY';
    EXECUTE 'REVOKE ALL ON TABLE public.clubs FROM anon';

    EXECUTE 'DROP POLICY IF EXISTS "clubs_select_own" ON public.clubs';
    EXECUTE 'CREATE POLICY "clubs_select_own" ON public.clubs FOR SELECT TO authenticated USING (public.user_is_club_member(id))';

    EXECUTE 'DROP POLICY IF EXISTS "clubs_insert_authenticated" ON public.clubs';
    EXECUTE 'CREATE POLICY "clubs_insert_authenticated" ON public.clubs FOR INSERT TO authenticated WITH CHECK (auth.uid() IS NOT NULL)';

    EXECUTE 'DROP POLICY IF EXISTS "clubs_update_managers" ON public.clubs';
    EXECUTE 'CREATE POLICY "clubs_update_managers" ON public.clubs FOR UPDATE TO authenticated USING (public.user_is_club_staff_or_manager(id)) WITH CHECK (public.user_is_club_staff_or_manager(id))';

    EXECUTE 'DROP POLICY IF EXISTS "clubs_delete_managers" ON public.clubs';
    EXECUTE 'CREATE POLICY "clubs_delete_managers" ON public.clubs FOR DELETE TO authenticated USING (public.user_is_club_manager(id))';
  END IF;
END $$;

-- 3. Lock down `club_members` (prevent self-privilege-escalation: only club managers can update roles/permissions of members)
DO $$
BEGIN
  IF to_regclass('public.club_members') IS NOT NULL THEN
    EXECUTE 'ALTER TABLE public.club_members ENABLE ROW LEVEL SECURITY';
    EXECUTE 'REVOKE ALL ON TABLE public.club_members FROM anon';

    EXECUTE 'DROP POLICY IF EXISTS "club_members_select_same_club" ON public.club_members';
    EXECUTE 'CREATE POLICY "club_members_select_same_club" ON public.club_members FOR SELECT TO authenticated USING (user_id = auth.uid() OR public.user_is_club_member(club_id))';

    EXECUTE 'DROP POLICY IF EXISTS "club_members_insert_manager_or_self_first" ON public.club_members';
    EXECUTE 'CREATE POLICY "club_members_insert_manager_or_self_first" ON public.club_members FOR INSERT TO authenticated WITH CHECK (
      public.user_is_club_manager(club_id)
      OR (
        user_id = auth.uid()
        AND NOT EXISTS (SELECT 1 FROM public.club_members existing WHERE existing.club_id = club_members.club_id)
      )
    )';

    EXECUTE 'DROP POLICY IF EXISTS "club_members_update_manager_only" ON public.club_members';
    EXECUTE 'CREATE POLICY "club_members_update_manager_only" ON public.club_members FOR UPDATE TO authenticated USING (public.user_is_club_manager(club_id)) WITH CHECK (public.user_is_club_manager(club_id))';

    EXECUTE 'DROP POLICY IF EXISTS "club_members_delete_manager_only" ON public.club_members';
    EXECUTE 'CREATE POLICY "club_members_delete_manager_only" ON public.club_members FOR DELETE TO authenticated USING (public.user_is_club_manager(club_id))';
  END IF;
END $$;

-- 4. Lock down `documents` AND hide internal platform system categories from browser clients
DO $$
BEGIN
  IF to_regclass('public.documents') IS NOT NULL THEN
    EXECUTE 'ALTER TABLE public.documents ENABLE ROW LEVEL SECURITY';
    EXECUTE 'REVOKE ALL ON TABLE public.documents FROM anon';

    EXECUTE 'DROP POLICY IF EXISTS "documents_club_staff_only" ON public.documents';
    EXECUTE 'CREATE POLICY "documents_club_staff_only" ON public.documents FOR ALL TO authenticated
      USING (
        public.user_is_club_staff_or_manager(club_id)
        AND coalesce(category, '''') NOT IN (''CLUBFLOW_EMAIL_CONFIG_V1'', ''CLUBFLOW_WAITLIST'', ''CLAIMABLE_CLUB_PREVIEW'')
      )
      WITH CHECK (
        public.user_is_club_staff_or_manager(club_id)
        AND coalesce(category, '''') NOT IN (''CLUBFLOW_EMAIL_CONFIG_V1'', ''CLUBFLOW_WAITLIST'', ''CLAIMABLE_CLUB_PREVIEW'')
      )';
  END IF;
END $$;

-- 5. Lock down standard club-scoped tables to members of the same `club_id`
--    (Players get read access to fixtures/training/own player record; only club staff/managers can mutate club records)
DO $$
DECLARE
  tbl text;
  staff_tables text[] := ARRAY[
    'fixtures',
    'league_teams',
    'squad_depths',
    'finance_transactions',
    'sponsors',
    'subscriptions',
    'inventory_items',
    'watcher_stats',
    'opposition_teams',
    'matchday_xis',
    'recruits',
    'staff',
    'club_invitations',
    'club_payments',
    'activity_logs',
    'email_history',
    'email_templates'
  ];
BEGIN
  FOREACH tbl IN ARRAY staff_tables LOOP
    IF to_regclass('public.' || tbl) IS NOT NULL THEN
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
      EXECUTE format('REVOKE ALL ON TABLE public.%I FROM anon', tbl);
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', tbl || '_tenant_isolation', tbl);
      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR ALL TO authenticated USING (public.user_is_club_staff_or_manager(club_id)) WITH CHECK (public.user_is_club_staff_or_manager(club_id))',
        tbl || '_tenant_isolation',
        tbl
      );
    END IF;
  END LOOP;
END $$;

-- 6. Tables where registered Players also need scoped SELECT access (`players`, `matches`, `training_sessions`, `player_payment_requests`, `match_player_stats`)
DO $$
BEGIN
  IF to_regclass('public.players') IS NOT NULL THEN
    EXECUTE 'ALTER TABLE public.players ENABLE ROW LEVEL SECURITY';
    EXECUTE 'REVOKE ALL ON TABLE public.players FROM anon';
    EXECUTE 'DROP POLICY IF EXISTS "players_select_club" ON public.players';
    EXECUTE 'CREATE POLICY "players_select_club" ON public.players FOR SELECT TO authenticated USING (public.user_is_club_member(club_id))';
    EXECUTE 'DROP POLICY IF EXISTS "players_mutate_staff" ON public.players';
    EXECUTE 'CREATE POLICY "players_mutate_staff" ON public.players FOR ALL TO authenticated USING (public.user_is_club_staff_or_manager(club_id)) WITH CHECK (public.user_is_club_staff_or_manager(club_id))';
  END IF;

  IF to_regclass('public.matches') IS NOT NULL THEN
    EXECUTE 'ALTER TABLE public.matches ENABLE ROW LEVEL SECURITY';
    EXECUTE 'REVOKE ALL ON TABLE public.matches FROM anon';
    EXECUTE 'DROP POLICY IF EXISTS "matches_select_club" ON public.matches';
    EXECUTE 'CREATE POLICY "matches_select_club" ON public.matches FOR SELECT TO authenticated USING (public.user_is_club_member(club_id))';
    EXECUTE 'DROP POLICY IF EXISTS "matches_mutate_staff" ON public.matches';
    EXECUTE 'CREATE POLICY "matches_mutate_staff" ON public.matches FOR ALL TO authenticated USING (public.user_is_club_staff_or_manager(club_id)) WITH CHECK (public.user_is_club_staff_or_manager(club_id))';
  END IF;

  IF to_regclass('public.training_sessions') IS NOT NULL THEN
    EXECUTE 'ALTER TABLE public.training_sessions ENABLE ROW LEVEL SECURITY';
    EXECUTE 'REVOKE ALL ON TABLE public.training_sessions FROM anon';
    EXECUTE 'DROP POLICY IF EXISTS "training_select_club" ON public.training_sessions';
    EXECUTE 'CREATE POLICY "training_select_club" ON public.training_sessions FOR SELECT TO authenticated USING (public.user_is_club_member(club_id))';
    EXECUTE 'DROP POLICY IF EXISTS "training_mutate_staff" ON public.training_sessions';
    EXECUTE 'CREATE POLICY "training_mutate_staff" ON public.training_sessions FOR ALL TO authenticated USING (public.user_is_club_staff_or_manager(club_id)) WITH CHECK (public.user_is_club_staff_or_manager(club_id))';
  END IF;

  IF to_regclass('public.player_payment_requests') IS NOT NULL THEN
    EXECUTE 'ALTER TABLE public.player_payment_requests ENABLE ROW LEVEL SECURITY';
    EXECUTE 'REVOKE ALL ON TABLE public.player_payment_requests FROM anon';
    EXECUTE 'DROP POLICY IF EXISTS "ppr_select_club" ON public.player_payment_requests';
    EXECUTE 'CREATE POLICY "ppr_select_club" ON public.player_payment_requests FOR SELECT TO authenticated USING (public.user_is_club_member(club_id))';
    EXECUTE 'DROP POLICY IF EXISTS "ppr_mutate_staff" ON public.player_payment_requests';
    EXECUTE 'CREATE POLICY "ppr_mutate_staff" ON public.player_payment_requests FOR ALL TO authenticated USING (public.user_is_club_staff_or_manager(club_id)) WITH CHECK (public.user_is_club_staff_or_manager(club_id))';
  END IF;

  IF to_regclass('public.match_player_stats') IS NOT NULL THEN
    EXECUTE 'ALTER TABLE public.match_player_stats ENABLE ROW LEVEL SECURITY';
    EXECUTE 'REVOKE ALL ON TABLE public.match_player_stats FROM anon';
    EXECUTE 'DROP POLICY IF EXISTS "mps_tenant_isolation" ON public.match_player_stats';
    EXECUTE 'CREATE POLICY "mps_tenant_isolation" ON public.match_player_stats FOR ALL TO authenticated
      USING (EXISTS (SELECT 1 FROM public.matches m WHERE m.id = match_player_stats.match_id AND public.user_is_club_member(m.club_id)))
      WITH CHECK (EXISTS (SELECT 1 FROM public.matches m WHERE m.id = match_player_stats.match_id AND public.user_is_club_staff_or_manager(m.club_id)))';
  END IF;
END $$;

-- 7. Permanently lock down legacy `app_users` table (prevent any plaintext credential access)
DO $$
BEGIN
  IF to_regclass('public.app_users') IS NOT NULL THEN
    EXECUTE 'ALTER TABLE public.app_users ENABLE ROW LEVEL SECURITY';
    EXECUTE 'REVOKE ALL ON TABLE public.app_users FROM anon, authenticated';
    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'app_users' AND column_name = 'password'
    ) THEN
      EXECUTE 'UPDATE public.app_users SET password = NULL WHERE password IS NOT NULL';
    END IF;
  END IF;
END $$;

-- 8. Lock down Supabase Storage (`storage.objects`) — block anonymous uploads & executable/SVG MIME types
DO $$
BEGIN
  IF to_regclass('storage.objects') IS NOT NULL THEN
    EXECUTE 'DROP POLICY IF EXISTS "clubflow_authenticated_safe_uploads" ON storage.objects';
    EXECUTE 'CREATE POLICY "clubflow_authenticated_safe_uploads" ON storage.objects
      FOR INSERT TO authenticated
      WITH CHECK (
        auth.uid() IS NOT NULL
        AND coalesce((metadata->>''size'')::bigint, 0) <= 5242880
        AND coalesce(metadata->>''mimetype'', '''') IN (
          ''image/png'',
          ''image/jpeg'',
          ''image/webp'',
          ''application/pdf'',
          ''application/msword'',
          ''application/vnd.openxmlformats-officedocument.wordprocessingml.document'',
          ''text/csv'',
          ''application/vnd.openxmlformats-officedocument.spreadsheetml.sheet''
        )
      )';

    EXECUTE 'DROP POLICY IF EXISTS "clubflow_owner_update_delete" ON storage.objects';
    EXECUTE 'CREATE POLICY "clubflow_owner_update_delete" ON storage.objects
      FOR DELETE TO authenticated
      USING (owner = auth.uid())';
  END IF;
END $$;
