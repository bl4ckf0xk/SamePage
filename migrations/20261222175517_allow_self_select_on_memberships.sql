-- ============================================================================
-- Allow direct owner read on public.memberships alongside fellow-member check
-- Fixes PostgREST `INSERT INTO public.memberships ... RETURNING *` CTE snapshot
-- evaluation where `private.my_club_ids()` sees the pre-statement snapshot.
-- ============================================================================

ALTER POLICY "memberships_select_fellow_members"
  ON public.memberships
  USING (
    user_id = (SELECT auth.uid())
    OR club_id IN (SELECT private.my_club_ids())
  );
