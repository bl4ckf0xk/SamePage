-- ============================================================================
-- Harden Direct Membership Inserts & Add Server-Side Checkpoint Rate Limiting
-- 1. Restrict direct INSERT on public.memberships strictly to the club creator
--    (all other members MUST join via public.join_club_by_code RPC).
-- 2. Add private.checkpoint_attempts to rate-limit wrong Proof-of-Read guesses
--    inside public.resolve_chapter_checkpoint (max 8 wrong attempts per 5 min).
-- ============================================================================

-- 1. Private helper to check if caller created the club (no RLS recursion)
CREATE OR REPLACE FUNCTION private.is_club_creator(p_club_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.clubs c
    WHERE c.id = p_club_id
      AND c.created_by = (SELECT auth.uid())
  );
$$;

REVOKE ALL ON FUNCTION private.is_club_creator(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.is_club_creator(UUID) TO authenticated;

-- Tighten memberships_insert_self so non-creators cannot bypass invite codes
-- by inserting directly into public.memberships with a known club UUID.
ALTER POLICY "memberships_insert_self"
  ON public.memberships
  WITH CHECK (
    user_id = (SELECT auth.uid())
    AND private.is_club_creator(club_id)
  );

-- 2. Private wrong-attempt ledger for Proof-of-Read brute-force rate limiting
CREATE TABLE IF NOT EXISTS private.checkpoint_attempts (
  id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  club_id       UUID NOT NULL REFERENCES public.clubs(id) ON DELETE CASCADE,
  user_id       TEXT NOT NULL REFERENCES auth."user"(id) ON DELETE CASCADE,
  progress_unit INT NOT NULL CHECK (progress_unit >= 1),
  attempted_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS checkpoint_attempts_lookup_idx
  ON private.checkpoint_attempts (club_id, user_id, progress_unit, attempted_at DESC);

REVOKE ALL ON TABLE private.checkpoint_attempts FROM PUBLIC, anon, authenticated;

-- 3. Update resolve_chapter_checkpoint with server-side rate limiting
CREATE OR REPLACE FUNCTION public.resolve_chapter_checkpoint(
  p_club_id UUID,
  p_checkpoint_unit INT,
  p_target_progress INT,
  p_answer TEXT DEFAULT '',
  p_break_seal BOOLEAN DEFAULT FALSE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id          TEXT := (SELECT auth.uid());
  v_current_progress INT;
  v_total_units      INT;
  v_checkpoint_id    UUID;
  v_answer_hashes    TEXT[];
  v_candidate_norm   TEXT;
  v_candidate_hash   TEXT;
  v_recent_attempts  INT;
  v_pass_mode        VARCHAR(16);
  v_stored_mode      VARCHAR(16);
  v_next_progress    INT;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
  END IF;

  SELECT m.current_progress, c.total_units
  INTO v_current_progress, v_total_units
  FROM public.memberships m
  JOIN public.clubs c ON c.id = m.club_id
  WHERE m.club_id = p_club_id
    AND m.user_id = v_user_id
  LIMIT 1;

  IF v_current_progress IS NULL THEN
    RAISE EXCEPTION 'Not a member of this club' USING ERRCODE = '42501';
  END IF;

  IF p_target_progress < 1 OR p_target_progress > v_total_units THEN
    RAISE EXCEPTION 'Target progress out of bounds' USING ERRCODE = '22023';
  END IF;

  IF p_checkpoint_unit < 1 OR p_checkpoint_unit > p_target_progress THEN
    RAISE EXCEPTION 'Invalid checkpoint unit for target progress' USING ERRCODE = '22023';
  END IF;

  SELECT cp.id, cs.answer_hashes
  INTO v_checkpoint_id, v_answer_hashes
  FROM public.chapter_checkpoints cp
  JOIN private.checkpoint_secrets cs ON cs.checkpoint_id = cp.id
  WHERE cp.club_id = p_club_id
    AND cp.progress_unit = p_checkpoint_unit
  LIMIT 1;

  IF v_checkpoint_id IS NULL THEN
    RAISE EXCEPTION 'Checkpoint not found for unit %', p_checkpoint_unit
      USING ERRCODE = 'P0002';
  END IF;

  IF p_break_seal THEN
    v_pass_mode := 'BROKEN_SEAL';
  ELSE
    SELECT COUNT(*)::INT
    INTO v_recent_attempts
    FROM private.checkpoint_attempts ca
    WHERE ca.club_id = p_club_id
      AND ca.user_id = v_user_id
      AND ca.progress_unit = p_checkpoint_unit
      AND ca.attempted_at > (pg_catalog.now() - INTERVAL '5 minutes');

    IF v_recent_attempts >= 8 THEN
      RETURN pg_catalog.jsonb_build_object(
        'passed', false,
        'reason', 'RATE_LIMITED',
        'checkpointUnit', p_checkpoint_unit
      );
    END IF;

    v_candidate_norm := private.normalize_checkpoint_answer(p_answer);
    IF v_candidate_norm = '' THEN
      RETURN pg_catalog.jsonb_build_object(
        'passed', false,
        'reason', 'EMPTY_ANSWER',
        'checkpointUnit', p_checkpoint_unit
      );
    END IF;

    v_candidate_hash := private.hash_checkpoint_answer(p_answer);
    IF NOT (v_candidate_hash = ANY(v_answer_hashes)) THEN
      INSERT INTO private.checkpoint_attempts (club_id, user_id, progress_unit)
      VALUES (p_club_id, v_user_id, p_checkpoint_unit);

      RETURN pg_catalog.jsonb_build_object(
        'passed', false,
        'reason', 'WRONG_ANSWER',
        'checkpointUnit', p_checkpoint_unit
      );
    END IF;

    DELETE FROM private.checkpoint_attempts
    WHERE club_id = p_club_id
      AND user_id = v_user_id
      AND progress_unit = p_checkpoint_unit;

    v_pass_mode := 'VERIFIED';
  END IF;

  INSERT INTO public.checkpoint_passes (club_id, user_id, progress_unit, pass_mode)
  VALUES (p_club_id, v_user_id, p_checkpoint_unit, v_pass_mode)
  ON CONFLICT (club_id, user_id, progress_unit) DO NOTHING;

  SELECT p.pass_mode
  INTO v_stored_mode
  FROM public.checkpoint_passes p
  WHERE p.club_id = p_club_id
    AND p.user_id = v_user_id
    AND p.progress_unit = p_checkpoint_unit
  LIMIT 1;

  v_next_progress := GREATEST(v_current_progress, p_target_progress);

  IF v_next_progress > v_current_progress THEN
    UPDATE public.memberships
    SET current_progress = v_next_progress,
        updated_at = pg_catalog.now()
    WHERE club_id = p_club_id
      AND user_id = v_user_id;
  END IF;

  RETURN pg_catalog.jsonb_build_object(
    'passed', true,
    'passMode', COALESCE(v_stored_mode, v_pass_mode),
    'checkpointUnit', p_checkpoint_unit,
    'currentProgress', v_next_progress
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.resolve_chapter_checkpoint(UUID, INT, INT, TEXT, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.resolve_chapter_checkpoint(UUID, INT, INT, TEXT, BOOLEAN) TO authenticated;
