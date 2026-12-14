-- ==============================================================================
-- Sprint 16: Full Multi-Tenant Row Level Security (RLS) & Storage Lockdown
-- Standard SQL string syntax (no dollar-quoted blocks)
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.get_my_club_id()
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS 'SELECT club_id FROM public.club_members WHERE user_id = auth.uid() LIMIT 1;';

CREATE OR REPLACE FUNCTION public.user_is_club_member(target_club_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS 'SELECT EXISTS (SELECT 1 FROM public.club_members cm WHERE cm.club_id = target_club_id AND cm.user_id = auth.uid());';

CREATE OR REPLACE FUNCTION public.user_is_club_staff_or_manager(target_club_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS 'SELECT EXISTS (SELECT 1 FROM public.club_members cm WHERE cm.club_id = target_club_id AND cm.user_id = auth.uid() AND lower(coalesce(cm.role, '''')) <> ''player'');';

CREATE OR REPLACE FUNCTION public.user_is_club_manager(target_club_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS 'SELECT EXISTS (SELECT 1 FROM public.club_members cm WHERE cm.club_id = target_club_id AND cm.user_id = auth.uid() AND (lower(coalesce(cm.role, '''')) IN (''manager'', ''super admin'') OR position(''admin'' in lower(coalesce(cm.page_permissions::text, ''''))) > 0));';

REVOKE ALL ON FUNCTION public.get_my_club_id() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.user_is_club_member(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.user_is_club_staff_or_manager(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.user_is_club_manager(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_my_club_id() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.user_is_club_member(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.user_is_club_staff_or_manager(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.user_is_club_manager(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public._apply_clubflow_rls_v16()
RETURNS text LANGUAGE plpgsql
AS '
DECLARE
  tbl text;
  pol record;
  all_tables text[] := ARRAY[
    ''clubs'',''club_members'',''documents'',''fixtures'',''league_teams'',''squad_depths'',
    ''finance_transactions'',''sponsors'',''subscriptions'',''inventory_items'',''watcher_stats'',
    ''opposition_teams'',''matchday_xis'',''recruits'',''staff'',''club_invitations'',''club_payments'',
    ''activity_logs'',''email_history'',''email_templates'',''players'',''matches'',''training_sessions'',
    ''player_payment_requests'',''match_player_stats'',''app_users''
  ];
  staff_tables text[] := ARRAY[
    ''fixtures'',''league_teams'',''squad_depths'',''finance_transactions'',''sponsors'',''subscriptions'',
    ''inventory_items'',''watcher_stats'',''opposition_teams'',''matchday_xis'',''recruits'',''staff'',
    ''club_invitations'',''club_payments'',''activity_logs'',''email_history'',''email_templates''
  ];
  member_read_tables text[] := ARRAY[''players'',''matches'',''training_sessions'',''player_payment_requests''];
BEGIN
  FOREACH tbl IN ARRAY all_tables LOOP
    IF to_regclass(''public.'' || tbl) IS NOT NULL THEN
      EXECUTE format(''ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY'', tbl);
      EXECUTE format(''REVOKE ALL ON TABLE public.%I FROM anon'', tbl);
      FOR pol IN SELECT policyname FROM pg_policies WHERE schemaname = ''public'' AND tablename = tbl LOOP
        EXECUTE format(''DROP POLICY IF EXISTS %I ON public.%I'', pol.policyname, tbl);
      END LOOP;
    END IF;
  END LOOP;

  IF to_regclass(''public.clubs'') IS NOT NULL THEN
    EXECUTE ''CREATE POLICY "clubs_select_own" ON public.clubs FOR SELECT TO authenticated USING (public.user_is_club_member(id))'';
    EXECUTE ''CREATE POLICY "clubs_insert_auth" ON public.clubs FOR INSERT TO authenticated WITH CHECK (auth.uid() IS NOT NULL)'';
    EXECUTE ''CREATE POLICY "clubs_update_staff" ON public.clubs FOR UPDATE TO authenticated USING (public.user_is_club_staff_or_manager(id)) WITH CHECK (public.user_is_club_staff_or_manager(id))'';
    EXECUTE ''CREATE POLICY "clubs_delete_mgr" ON public.clubs FOR DELETE TO authenticated USING (public.user_is_club_manager(id))'';
  END IF;

  IF to_regclass(''public.club_members'') IS NOT NULL THEN
    EXECUTE ''CREATE POLICY "cm_select" ON public.club_members FOR SELECT TO authenticated USING (user_id = auth.uid() OR public.user_is_club_member(club_id))'';
    EXECUTE ''CREATE POLICY "cm_insert" ON public.club_members FOR INSERT TO authenticated WITH CHECK (public.user_is_club_manager(club_id) OR (user_id = auth.uid() AND NOT EXISTS (SELECT 1 FROM public.club_members ex WHERE ex.club_id = club_members.club_id)))'';
    EXECUTE ''CREATE POLICY "cm_update" ON public.club_members FOR UPDATE TO authenticated USING (public.user_is_club_manager(club_id)) WITH CHECK (public.user_is_club_manager(club_id))'';
    EXECUTE ''CREATE POLICY "cm_delete" ON public.club_members FOR DELETE TO authenticated USING (public.user_is_club_manager(club_id))'';
  END IF;

  IF to_regclass(''public.documents'') IS NOT NULL THEN
    EXECUTE ''CREATE POLICY "docs_staff_only" ON public.documents FOR ALL TO authenticated USING (public.user_is_club_staff_or_manager(club_id) AND coalesce(category, '''''''') NOT IN (''''CLUBFLOW_EMAIL_CONFIG_V1'''', ''''CLUBFLOW_WAITLIST'''', ''''CLAIMABLE_CLUB_PREVIEW'''')) WITH CHECK (public.user_is_club_staff_or_manager(club_id) AND coalesce(category, '''''''') NOT IN (''''CLUBFLOW_EMAIL_CONFIG_V1'''', ''''CLUBFLOW_WAITLIST'''', ''''CLAIMABLE_CLUB_PREVIEW''''))'';
  END IF;

  FOREACH tbl IN ARRAY staff_tables LOOP
    IF to_regclass(''public.'' || tbl) IS NOT NULL THEN
      EXECUTE format(''CREATE POLICY %I ON public.%I FOR ALL TO authenticated USING (public.user_is_club_staff_or_manager(club_id)) WITH CHECK (public.user_is_club_staff_or_manager(club_id))'', tbl || ''_staff_only'', tbl);
    END IF;
  END LOOP;

  FOREACH tbl IN ARRAY member_read_tables LOOP
    IF to_regclass(''public.'' || tbl) IS NOT NULL THEN
      EXECUTE format(''CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (public.user_is_club_member(club_id))'', tbl || ''_read'', tbl);
      EXECUTE format(''CREATE POLICY %I ON public.%I FOR ALL TO authenticated USING (public.user_is_club_staff_or_manager(club_id)) WITH CHECK (public.user_is_club_staff_or_manager(club_id))'', tbl || ''_write'', tbl);
    END IF;
  END LOOP;

  IF to_regclass(''public.match_player_stats'') IS NOT NULL THEN
    EXECUTE ''CREATE POLICY "mps_read" ON public.match_player_stats FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.players p WHERE p.id = match_player_stats.player_id AND public.user_is_club_member(p.club_id)))'';
    EXECUTE ''CREATE POLICY "mps_write" ON public.match_player_stats FOR ALL TO authenticated USING (EXISTS (SELECT 1 FROM public.players p WHERE p.id = match_player_stats.player_id AND public.user_is_club_staff_or_manager(p.club_id))) WITH CHECK (EXISTS (SELECT 1 FROM public.players p WHERE p.id = match_player_stats.player_id AND public.user_is_club_staff_or_manager(p.club_id)))'';
  END IF;

  IF to_regclass(''public.app_users'') IS NOT NULL THEN
    EXECUTE ''REVOKE ALL ON TABLE public.app_users FROM anon, authenticated'';
  END IF;

  BEGIN
    IF to_regclass(''storage.buckets'') IS NOT NULL THEN
      INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
      VALUES (''club_logos'', ''club_logos'', true, 2097152, ARRAY[''image/jpeg'', ''image/png'', ''image/webp''])
      ON CONFLICT (id) DO UPDATE SET file_size_limit = EXCLUDED.file_size_limit, allowed_mime_types = EXCLUDED.allowed_mime_types;
    END IF;
  EXCEPTION WHEN OTHERS THEN
    NULL;
  END;

  RETURN ''ClubFlow RLS & Storage security lockdown applied successfully!'';
END;
';

SELECT public._apply_clubflow_rls_v16() AS status;
DROP FUNCTION public._apply_clubflow_rls_v16();
NOTIFY pgrst, 'reload schema';
