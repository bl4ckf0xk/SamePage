-- ============================================================================
-- Proof-of-Read Chapter Checkpoints ("Wax-Sealed Story Gates")
-- Target-Only Checkpoint Enforcement + Zero-Leak Hashed Answers + Break-Seal Audit
-- ============================================================================

-- 1. Public checkpoint prompts (contains ZERO answer or hash columns)
CREATE TABLE public.chapter_checkpoints (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  club_id         UUID NOT NULL REFERENCES public.clubs(id) ON DELETE CASCADE,
  progress_unit   INT NOT NULL CHECK (progress_unit >= 1),
  created_by      TEXT NOT NULL DEFAULT auth.uid() REFERENCES auth."user"(id) ON DELETE CASCADE,
  created_by_name TEXT NOT NULL CHECK (char_length(created_by_name) BETWEEN 1 AND 60),
  question        TEXT NOT NULL CHECK (char_length(question) BETWEEN 4 AND 240),
  hint            TEXT CHECK (hint IS NULL OR char_length(hint) <= 140),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (club_id, progress_unit)
);

CREATE INDEX chapter_checkpoints_created_by_idx
  ON public.chapter_checkpoints (created_by);
CREATE INDEX chapter_checkpoints_club_unit_idx
  ON public.chapter_checkpoints (club_id, progress_unit);

-- 2. Private SHA-256 normalized answer hashes (NEVER exposed via PostgREST Data API)
CREATE TABLE private.checkpoint_secrets (
  checkpoint_id UUID PRIMARY KEY REFERENCES public.chapter_checkpoints(id) ON DELETE CASCADE,
  answer_hashes TEXT[] NOT NULL CHECK (cardinality(answer_hashes) BETWEEN 1 AND 8)
);

REVOKE ALL ON TABLE private.checkpoint_secrets FROM PUBLIC, anon, authenticated;

-- 3. Public checkpoint passes & "Break-Seal" social accountability ledger
-- Read-only to fellow club members; writable ONLY via SECURITY DEFINER RPCs.
CREATE TABLE public.checkpoint_passes (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  club_id       UUID NOT NULL REFERENCES public.clubs(id) ON DELETE CASCADE,
  user_id       TEXT NOT NULL DEFAULT auth.uid() REFERENCES auth."user"(id) ON DELETE CASCADE,
  progress_unit INT NOT NULL CHECK (progress_unit >= 1),
  pass_mode     VARCHAR(16) NOT NULL CHECK (pass_mode IN ('AUTHORED', 'VERIFIED', 'BROKEN_SEAL')),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (club_id, user_id, progress_unit)
);

CREATE INDEX checkpoint_passes_user_id_idx
  ON public.checkpoint_passes (user_id);
CREATE INDEX checkpoint_passes_club_user_idx
  ON public.checkpoint_passes (club_id, user_id, progress_unit);

-- 4. Forgiving short-answer normalizer & built-in PG17 SHA-256 hasher
-- Lowercases, strips punctuation/extra whitespace, and drops leading articles (a/an/the).
CREATE OR REPLACE FUNCTION private.normalize_checkpoint_answer(p_raw TEXT)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT pg_catalog.btrim(
    pg_catalog.regexp_replace(
      pg_catalog.btrim(
        pg_catalog.regexp_replace(
          pg_catalog.lower(COALESCE(p_raw, '')),
          '[^a-z0-9]+',
          ' ',
          'g'
        )
      ),
      '^(the|an|a) +',
      ''
    )
  );
$$;

CREATE OR REPLACE FUNCTION private.hash_checkpoint_answer(p_raw TEXT)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT pg_catalog.encode(
    pg_catalog.sha256(
      pg_catalog.convert_to(private.normalize_checkpoint_answer(p_raw), 'UTF8')
    ),
    'hex'
  );
$$;

REVOKE ALL ON FUNCTION private.normalize_checkpoint_answer(TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.hash_checkpoint_answer(TEXT) FROM PUBLIC, anon, authenticated;

-- 5. Target-Only Checkpoint Gate Trigger on public.memberships
-- Blocks direct PostgREST INSERT/UPDATE jumps past the highest unpassed checkpoint
-- in (old_progress, new_progress]. Passing that highest target checkpoint unlocks
-- all intermediate units up to new_progress in a single step.
CREATE OR REPLACE FUNCTION private.enforce_checkpoint_gate_on_progress()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_old_progress     INT := CASE WHEN TG_OP = 'UPDATE' THEN COALESCE(OLD.current_progress, 0) ELSE 0 END;
  v_target_gate_unit INT;
BEGIN
  IF NEW.current_progress <= v_old_progress THEN
    RETURN NEW;
  END IF;

  SELECT cp.progress_unit
  INTO v_target_gate_unit
  FROM public.chapter_checkpoints cp
  WHERE cp.club_id = NEW.club_id
    AND cp.progress_unit > v_old_progress
    AND cp.progress_unit <= NEW.current_progress
    AND cp.created_by <> NEW.user_id
  ORDER BY cp.progress_unit DESC
  LIMIT 1;

  IF v_target_gate_unit IS NULL THEN
    RETURN NEW;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.checkpoint_passes p
    WHERE p.club_id = NEW.club_id
      AND p.user_id = NEW.user_id
      AND p.progress_unit >= v_target_gate_unit
  ) THEN
    RAISE EXCEPTION 'CHECKPOINT_REQUIRED:%', v_target_gate_unit
      USING ERRCODE = '42501',
            DETAIL = 'Answer or break the chapter proof-of-read seal before advancing.';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.enforce_checkpoint_gate_on_progress() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER memberships_checkpoint_gate_trg
  BEFORE INSERT OR UPDATE ON public.memberships
  FOR EACH ROW
  EXECUTE FUNCTION private.enforce_checkpoint_gate_on_progress();

-- 6. Row-Level Security & Explicit Grants (zero grants to 'anon')
ALTER TABLE public.chapter_checkpoints ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.checkpoint_passes ENABLE ROW LEVEL SECURITY;

CREATE POLICY "checkpoints_select_club_members"
  ON public.chapter_checkpoints FOR SELECT TO authenticated
  USING (
    created_by = (SELECT auth.uid())
    OR club_id IN (SELECT private.my_club_ids())
  );

CREATE POLICY "checkpoints_delete_author_or_host"
  ON public.chapter_checkpoints FOR DELETE TO authenticated
  USING (
    created_by = (SELECT auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.clubs c
      WHERE c.id = club_id
        AND c.created_by = (SELECT auth.uid())
    )
  );

CREATE POLICY "checkpoint_passes_select_club_members"
  ON public.checkpoint_passes FOR SELECT TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    OR club_id IN (SELECT private.my_club_ids())
  );

GRANT SELECT, DELETE ON public.chapter_checkpoints TO authenticated;
GRANT SELECT ON public.checkpoint_passes TO authenticated;

-- 7. Safe RPC #3: upsert_chapter_checkpoint(...)
-- Allows a reader who has reached >= p_progress_unit to create or update a chapter's
-- proof-of-read question while storing ONLY SHA-256 normalized hashes in private.checkpoint_secrets.
CREATE OR REPLACE FUNCTION public.upsert_chapter_checkpoint(
  p_club_id UUID,
  p_progress_unit INT,
  p_question TEXT,
  p_answers TEXT[],
  p_hint TEXT DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id         TEXT := (SELECT auth.uid());
  v_member_name     TEXT;
  v_member_progress INT;
  v_total_units     INT;
  v_club_creator    TEXT;
  v_existing_author TEXT;
  v_question        TEXT := pg_catalog.btrim(COALESCE(p_question, ''));
  v_hint            TEXT := NULLIF(pg_catalog.btrim(COALESCE(p_hint, '')), '');
  v_hashes          TEXT[];
  v_checkpoint_id   UUID;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
  END IF;

  SELECT m.display_name, m.current_progress, c.total_units, c.created_by
  INTO v_member_name, v_member_progress, v_total_units, v_club_creator
  FROM public.memberships m
  JOIN public.clubs c ON c.id = m.club_id
  WHERE m.club_id = p_club_id
    AND m.user_id = v_user_id
  LIMIT 1;

  IF v_member_name IS NULL THEN
    RAISE EXCEPTION 'Not a member of this club' USING ERRCODE = '42501';
  END IF;

  IF p_progress_unit < 1 OR p_progress_unit > v_total_units THEN
    RAISE EXCEPTION 'Invalid progress unit' USING ERRCODE = '22023';
  END IF;

  IF v_member_progress < p_progress_unit THEN
    RAISE EXCEPTION 'You must reach unit % before sealing it', p_progress_unit
      USING ERRCODE = '42501';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.checkpoint_passes bp
    WHERE bp.club_id = p_club_id
      AND bp.user_id = v_user_id
      AND bp.progress_unit = p_progress_unit
      AND bp.pass_mode = 'BROKEN_SEAL'
  ) THEN
    RAISE EXCEPTION 'Readers who broke the seal on this unit cannot overwrite its checkpoint'
      USING ERRCODE = '42501';
  END IF;

  SELECT cp.created_by
  INTO v_existing_author
  FROM public.chapter_checkpoints cp
  WHERE cp.club_id = p_club_id
    AND cp.progress_unit = p_progress_unit
  LIMIT 1;

  IF v_existing_author IS NOT NULL
     AND v_existing_author <> v_user_id
     AND v_club_creator <> v_user_id THEN
    RAISE EXCEPTION 'Only the seal author or club creator can edit this checkpoint'
      USING ERRCODE = '42501';
  END IF;

  IF pg_catalog.char_length(v_question) < 4 OR pg_catalog.char_length(v_question) > 240 THEN
    RAISE EXCEPTION 'Checkpoint question must be between 4 and 240 characters'
      USING ERRCODE = '22023';
  END IF;

  IF v_hint IS NOT NULL AND pg_catalog.char_length(v_hint) > 140 THEN
    RAISE EXCEPTION 'Hint must be 140 characters or fewer'
      USING ERRCODE = '22023';
  END IF;

  SELECT pg_catalog.array_agg(DISTINCT private.hash_checkpoint_answer(ans))
  INTO v_hashes
  FROM pg_catalog.unnest(COALESCE(p_answers, ARRAY[]::TEXT[])) AS ans
  WHERE private.normalize_checkpoint_answer(ans) <> '';

  IF COALESCE(pg_catalog.cardinality(v_hashes), 0) < 1
     OR pg_catalog.cardinality(v_hashes) > 8 THEN
    RAISE EXCEPTION 'Provide between 1 and 8 valid short answers'
      USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.chapter_checkpoints (
    club_id,
    progress_unit,
    created_by,
    created_by_name,
    question,
    hint,
    updated_at
  )
  VALUES (
    p_club_id,
    p_progress_unit,
    v_user_id,
    v_member_name,
    v_question,
    v_hint,
    pg_catalog.now()
  )
  ON CONFLICT (club_id, progress_unit) DO UPDATE
    SET question = EXCLUDED.question,
        hint = EXCLUDED.hint,
        updated_at = pg_catalog.now()
  RETURNING id INTO v_checkpoint_id;

  INSERT INTO private.checkpoint_secrets (checkpoint_id, answer_hashes)
  VALUES (v_checkpoint_id, v_hashes)
  ON CONFLICT (checkpoint_id) DO UPDATE
    SET answer_hashes = EXCLUDED.answer_hashes;

  INSERT INTO public.checkpoint_passes (club_id, user_id, progress_unit, pass_mode)
  VALUES (p_club_id, v_user_id, p_progress_unit, 'AUTHORED')
  ON CONFLICT (club_id, user_id, progress_unit) DO NOTHING;

  RETURN v_checkpoint_id;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.upsert_chapter_checkpoint(UUID, INT, TEXT, TEXT[], TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.upsert_chapter_checkpoint(UUID, INT, TEXT, TEXT[], TEXT) TO authenticated;

-- 8. Safe RPC #4: resolve_chapter_checkpoint(...)
-- Verifies a reader's typed short answer against private.checkpoint_secrets (or records
-- an explicit 'BROKEN_SEAL' override) and atomically advances memberships.current_progress.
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
      RETURN pg_catalog.jsonb_build_object(
        'passed', false,
        'reason', 'WRONG_ANSWER',
        'checkpointUnit', p_checkpoint_unit
      );
    END IF;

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
