-- ==============================================================================
-- Sprint 16: Full Multi-Tenant Row Level Security (RLS) & Storage Lockdown
-- Copy and paste this entire SQL script into Supabase Dashboard -> SQL Editor
-- ==============================================================================

-- 1. Non-recursive SECURITY DEFINER helpers with locked search_path
CREATE OR REPLACE FUNCTION public.get_my_club_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT club_id
  FROM public.club_members
  WHERE user_id = auth.uid()
  LIMIT 1;
$$;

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
        OR coalesce(cm.page_permissions::text, '') ~ '(^|[,{"])admin([,}"]|$)'
      )
  );
$$;

REVOKE ALL ON FUNCTION public.get_my_club_id() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.user_is_club_member(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.user_is_club_staff_or_manager(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.user_is_club_manager(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_my_club_id() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.user_is_club_member(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.user_is_club_staff_or_manager(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.user_is_club_manager(uuid) TO authenticated, service_role;

-- 2. Lock down `clubs` (drop any old permissive policies first)
DO $$
DECLARE
  pol record;
BEGIN
  IF to_regclass('public.clubs') IS NOT NULL THEN
    EXECUTE 'ALTER TABLE public.clubs ENABLE ROW LEVEL SECURITY';
    EXECUTE 'REVOKE ALL ON TABLE public.clubs FROM anon';

    FOR pol IN SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = 'clubs' LOOP
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.clubs', pol.policyname);
    END LOOP;

    EXECUTE 'CREATE POLICY "clubs_select_own" ON public.clubs FOR SELECT TO authenticated USING (public.user_is_club_member(id))';
    EXECUTE 'CREATE POLICY "clubs_insert_authenticated" ON public.clubs FOR INSERT TO authenticated WITH CHECK (auth.uid() IS NOT NULL)';
    EXECUTE 'CREATE POLICY "clubs_update_staff_or_manager" ON public.clubs FOR UPDATE TO authenticated USING (public.user_is_club_staff_or_manager(id)) WITH CHECK (public.user_is_club_staff_or_manager(id))';
    EXECUTE 'CREATE POLICY "clubs_delete_managers" ON public.clubs FOR DELETE TO authenticated USING (public.user_is_club_manager(id))';
  END IF;
END $$;

-- 3. Lock down `club_members` (prevent self-privilege escalation)
DO $$
DECLARE
  pol record;
BEGIN
  IF to_regclass('public.club_members') IS NOT NULL THEN
    EXECUTE 'ALTER TABLE public.club_members ENABLE ROW LEVEL SECURITY';
    EXECUTE 'REVOKE ALL ON TABLE public.club_members FROM anon';

    FOR pol IN SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = 'club_members' LOOP
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.club_members', pol.policyname);
    END LOOP;

    EXECUTE 'CREATE POLICY "club_members_select_same_club" ON public.club_members FOR SELECT TO authenticated USING (user_id = auth.uid() OR public.user_is_club_member(club_id))';
    EXECUTE 'CREATE POLICY "club_members_insert_manager_or_self_first" ON public.club_members FOR INSERT TO authenticated WITH CHECK (
      public.user_is_club_manager(club_id)
      OR (
        user_id = auth.uid()
        AND NOT EXISTS (SELECT 1 FROM public.club_members existing WHERE existing.club_id = club_members.club_id)
      )
    )';
    EXECUTE 'CREATE POLICY "club_members_update_manager_only" ON public.club_members FOR UPDATE TO authenticated USING (public.user_is_club_manager(club_id)) WITH CHECK (public.user_is_club_manager(club_id))';
    EXECUTE 'CREATE POLICY "club_members_delete_manager_only" ON public.club_members FOR DELETE TO authenticated USING (public.user_is_club_manager(club_id))';
  END IF;
END $$;

-- 4. Lock down `documents` AND hide internal platform system categories from browser clients
DO $$
DECLARE
  pol record;
BEGIN
  IF to_regclass('public.documents') IS NOT NULL THEN
    EXECUTE 'ALTER TABLE public.documents ENABLE ROW LEVEL SECURITY';
    EXECUTE 'REVOKE ALL ON TABLE public.documents FROM anon';

    FOR pol IN SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = 'documents' LOOP
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.documents', pol.policyname);
    END LOOP;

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

-- 5. Lock down staff/manager-scoped tables (drop any old permissive policies first)
DO $$
DECLARE
  tbl text;
  pol record;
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

      FOR pol IN SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = tbl LOOP
        EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', pol.policyname, tbl);
      END LOOP;

      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR ALL TO authenticated USING (public.user_is_club_staff_or_manager(club_id)) WITH CHECK (public.user_is_club_staff_or_manager(club_id))',
        tbl || '_tenant_isolation',
        tbl
      );
    END IF;
  END LOOP;
END $$;

-- 6. Tables where registered Players get scoped SELECT access while only Staff/Managers can mutate
DO $$
DECLARE
  tbl text;
  pol record;
  member_read_tables text[] := ARRAY[
    'players',
    'matches',
    'training_sessions',
    'player_payment_requests'
  ];
BEGIN
  FOREACH tbl IN ARRAY member_read_tables LOOP
    IF to_regclass('public.' || tbl) IS NOT NULL THEN
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
      EXECUTE format('REVOKE ALL ON TABLE public.%I FROM anon', tbl);

      FOR pol IN SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = tbl LOOP
        EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', pol.policyname, tbl);
      END LOOP;

      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (public.user_is_club_member(club_id))',
        tbl || '_select_club',
        tbl
      );
      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR ALL TO authenticated USING (public.user_is_club_staff_or_manager(club_id)) WITH CHECK (public.user_is_club_staff_or_manager(club_id))',
        tbl || '_mutate_staff',
        tbl
      );
    END IF;
  END LOOP;

  IF to_regclass('public.match_player_stats') IS NOT NULL THEN
    EXECUTE 'ALTER TABLE public.match_player_stats ENABLE ROW LEVEL SECURITY';
    EXECUTE 'REVOKE ALL ON TABLE public.match_player_stats FROM anon';

    FOR pol IN SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = 'match_player_stats' LOOP
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.match_player_stats', pol.policyname);
    END LOOP;

    EXECUTE 'CREATE POLICY "mps_select_club" ON public.match_player_stats FOR SELECT TO authenticated
      USING (EXISTS (SELECT 1 FROM public.players p WHERE p.id = match_player_stats.player_id AND public.user_is_club_member(p.club_id)))';
    EXECUTE 'CREATE POLICY "mps_mutate_staff" ON public.match_player_stats FOR ALL TO authenticated
      USING (EXISTS (SELECT 1 FROM public.players p WHERE p.id = match_player_stats.player_id AND public.user_is_club_staff_or_manager(p.club_id)))
      WITH CHECK (EXISTS (SELECT 1 FROM public.players p WHERE p.id = match_player_stats.player_id AND public.user_is_club_staff_or_manager(p.club_id)))';
  END IF;
END $$;

-- 7. Permanently lock down legacy `app_users` table (drop all policies & wipe any plaintext passwords)
DO $$
DECLARE
  pol record;
BEGIN
  IF to_regclass('public.app_users') IS NOT NULL THEN
    EXECUTE 'ALTER TABLE public.app_users ENABLE ROW LEVEL SECURITY';
    FOR pol IN SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = 'app_users' LOOP
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.app_users', pol.policyname);
    END LOOP;
    EXECUTE 'REVOKE ALL ON TABLE public.app_users FROM anon, authenticated';
    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'app_users' AND column_name = 'password'
    ) THEN
      EXECUTE 'UPDATE public.app_users SET password = NULL WHERE password IS NOT NULL';
    END IF;
  END IF;
END $$;

-- 8. Lock down Supabase Storage buckets (remove image/svg+xml & cap size at 2MB for logos / 5MB max)
DO $$
BEGIN
  IF to_regclass('storage.buckets') IS NOT NULL THEN
    INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    VALUES (
      'club_logos',
      'club_logos',
      true,
      2097152,
      ARRAY['image/jpeg', 'image/png', 'image/webp']
    )
    ON CONFLICT (id) DO UPDATE SET
      file_size_limit = EXCLUDED.file_size_limit,
      allowed_mime_types = EXCLUDED.allowed_mime_types;
  END IF;
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'Skipped storage.buckets update due to role privilege.';
END $$;

NOTIFY pgrst, 'reload schema';
SELECT 'ClubFlow RLS & Storage security lockdown applied successfully!' AS status;
