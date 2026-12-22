-- ============================================================================
-- SamePage Core Schema, Private RLS Helpers, Policies, Grants & Safe Vault RPCs
-- Target Engine: AWS Amplify Gen 3 Managed PostgreSQL 17
-- ============================================================================

-- 1. Private helper schema (NEVER exposed by Amplify Gen 3 PostgREST Data API)
-- Prevents 42P17 infinite recursion when memberships/clubs/reactions policies
-- inspect the caller's own club memberships and current progress.
CREATE SCHEMA IF NOT EXISTS private;

-- 2. Tables in public (exposed via Data API ONLY after explicit GRANTs + RLS)
CREATE TABLE public.clubs (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invite_code       VARCHAR(8) UNIQUE NOT NULL,
  title             TEXT NOT NULL CHECK (char_length(title) BETWEEN 1 AND 140),
  author_or_creator TEXT NOT NULL DEFAULT '',
  media_type        VARCHAR(16) NOT NULL CHECK (media_type IN ('BOOK', 'SHOW', 'ANIME', 'GAME')),
  unit_label        VARCHAR(16) NOT NULL DEFAULT 'Chapter' CHECK (unit_label IN ('Chapter', 'Episode', 'Part', 'Act')),
  total_units       INT NOT NULL CHECK (total_units BETWEEN 1 AND 500),
  cover_accent      VARCHAR(16) NOT NULL DEFAULT '#D97706',
  created_by        TEXT NOT NULL DEFAULT auth.uid() REFERENCES auth."user"(id) ON DELETE CASCADE,
  is_sandbox        BOOLEAN NOT NULL DEFAULT FALSE,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX clubs_created_by_idx ON public.clubs (created_by);
CREATE INDEX clubs_is_sandbox_created_idx ON public.clubs (is_sandbox, created_at);

CREATE TABLE public.memberships (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  club_id          UUID NOT NULL REFERENCES public.clubs(id) ON DELETE CASCADE,
  user_id          TEXT NOT NULL DEFAULT auth.uid() REFERENCES auth."user"(id) ON DELETE CASCADE,
  display_name     TEXT NOT NULL CHECK (char_length(display_name) BETWEEN 1 AND 60),
  avatar_color     VARCHAR(16) NOT NULL DEFAULT '#2563EB',
  current_progress INT NOT NULL DEFAULT 1 CHECK (current_progress >= 0),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (club_id, user_id)
);

CREATE INDEX memberships_user_id_idx ON public.memberships (user_id);

CREATE TABLE public.reactions (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  club_id          UUID NOT NULL REFERENCES public.clubs(id) ON DELETE CASCADE,
  author_id        TEXT NOT NULL DEFAULT auth.uid() REFERENCES auth."user"(id) ON DELETE CASCADE,
  author_name      TEXT NOT NULL CHECK (char_length(author_name) BETWEEN 1 AND 60),
  progress_unit    INT NOT NULL CHECK (progress_unit >= 1),
  kind             VARCHAR(16) NOT NULL CHECK (kind IN ('REACTION', 'THEORY', 'QUOTE')),
  body             TEXT NOT NULL CHECK (char_length(body) BETWEEN 1 AND 600),
  verdict          VARCHAR(16) NOT NULL DEFAULT 'PENDING'
                     CHECK (verdict IN ('PENDING', 'NAILED_IT', 'AGED_POORLY')),
  resolved_at_unit INT CHECK (resolved_at_unit IS NULL OR resolved_at_unit >= progress_unit),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX reactions_club_unit_idx ON public.reactions (club_id, progress_unit, created_at);
CREATE INDEX reactions_author_id_idx ON public.reactions (author_id);

-- 3. Column-immutability guard for reaction verdict updates
-- Ensures fellow members who unlocked a theory can only update verdict / resolved_at_unit,
-- never altering body, author_id, club_id, progress_unit, or kind.
CREATE OR REPLACE FUNCTION private.enforce_reaction_verdict_only_update()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.club_id IS DISTINCT FROM OLD.club_id
     OR NEW.author_id IS DISTINCT FROM OLD.author_id
     OR NEW.author_name IS DISTINCT FROM OLD.author_name
     OR NEW.progress_unit IS DISTINCT FROM OLD.progress_unit
     OR NEW.kind IS DISTINCT FROM OLD.kind
     OR NEW.body IS DISTINCT FROM OLD.body
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Only verdict and resolved_at_unit may be updated on reactions'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER reactions_verdict_only_update_trg
  BEFORE UPDATE ON public.reactions
  FOR EACH ROW
  EXECUTE FUNCTION private.enforce_reaction_verdict_only_update();

-- 4. Private SECURITY DEFINER helpers (locked search_path = '' for db lint compliance)
CREATE OR REPLACE FUNCTION private.my_club_ids()
RETURNS SETOF UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT m.club_id
  FROM public.memberships m
  WHERE m.user_id = (SELECT auth.uid());
$$;

CREATE OR REPLACE FUNCTION private.my_club_progress(p_club_id UUID)
RETURNS INT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT m.current_progress
  FROM public.memberships m
  WHERE m.club_id = p_club_id
    AND m.user_id = (SELECT auth.uid())
  LIMIT 1;
$$;

REVOKE ALL ON SCHEMA private FROM PUBLIC, anon;
GRANT USAGE ON SCHEMA private TO authenticated;
REVOKE ALL ON FUNCTION private.my_club_ids() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.my_club_progress(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.my_club_ids() TO authenticated;
GRANT EXECUTE ON FUNCTION private.my_club_progress(UUID) TO authenticated;

-- 5. Enable Row-Level Security on EVERY public table
ALTER TABLE public.clubs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reactions ENABLE ROW LEVEL SECURITY;

-- 6. RLS Policies for public.clubs
CREATE POLICY "clubs_select_member_or_creator"
  ON public.clubs FOR SELECT TO authenticated
  USING (
    created_by = (SELECT auth.uid())
    OR id IN (SELECT private.my_club_ids())
  );

CREATE POLICY "clubs_insert_authenticated"
  ON public.clubs FOR INSERT TO authenticated
  WITH CHECK (created_by = (SELECT auth.uid()));

CREATE POLICY "clubs_update_creator"
  ON public.clubs FOR UPDATE TO authenticated
  USING (created_by = (SELECT auth.uid()))
  WITH CHECK (created_by = (SELECT auth.uid()));

CREATE POLICY "clubs_delete_creator"
  ON public.clubs FOR DELETE TO authenticated
  USING (created_by = (SELECT auth.uid()));

-- 7. RLS Policies for public.memberships
-- Fellow club members can see everyone's current chapter badge in their shared club
CREATE POLICY "memberships_select_fellow_members"
  ON public.memberships FOR SELECT TO authenticated
  USING (club_id IN (SELECT private.my_club_ids()));

CREATE POLICY "memberships_insert_self"
  ON public.memberships FOR INSERT TO authenticated
  WITH CHECK (user_id = (SELECT auth.uid()));

CREATE POLICY "memberships_update_self"
  ON public.memberships FOR UPDATE TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));

CREATE POLICY "memberships_delete_self"
  ON public.memberships FOR DELETE TO authenticated
  USING (user_id = (SELECT auth.uid()));

-- 8. THE SPOILER SHIELD: RLS Policies for public.reactions
-- SELECT: You MUST be a member of the club, AND either you wrote the reaction
-- OR your current_progress in that club >= the reaction's progress_unit.
CREATE POLICY "spoiler_shield_select"
  ON public.reactions FOR SELECT TO authenticated
  USING (
    club_id IN (SELECT private.my_club_ids())
    AND (
      author_id = (SELECT auth.uid())
      OR progress_unit <= COALESCE(private.my_club_progress(club_id), -1)
    )
  );

-- INSERT: You can only drop reactions/theories for chapters/episodes you have reached!
CREATE POLICY "spoiler_shield_insert"
  ON public.reactions FOR INSERT TO authenticated
  WITH CHECK (
    author_id = (SELECT auth.uid())
    AND club_id IN (SELECT private.my_club_ids())
    AND progress_unit <= COALESCE(private.my_club_progress(club_id), -1)
  );

-- UPDATE: Club members who have unlocked a theory (or its author) can mark its verdict
-- ('PENDING', 'NAILED_IT', 'AGED_POORLY'); immutable columns are guarded by trigger.
CREATE POLICY "spoiler_shield_update_verdict"
  ON public.reactions FOR UPDATE TO authenticated
  USING (
    club_id IN (SELECT private.my_club_ids())
    AND (
      author_id = (SELECT auth.uid())
      OR progress_unit <= COALESCE(private.my_club_progress(club_id), -1)
    )
  )
  WITH CHECK (
    club_id IN (SELECT private.my_club_ids())
    AND (
      author_id = (SELECT auth.uid())
      OR progress_unit <= COALESCE(private.my_club_progress(club_id), -1)
    )
  );

-- DELETE: Authors can delete their own reactions
CREATE POLICY "spoiler_shield_delete_own"
  ON public.reactions FOR DELETE TO authenticated
  USING (author_id = (SELECT auth.uid()));

-- 9. Explicit Data API Table Grants (zero grants to 'anon')
GRANT SELECT, INSERT, UPDATE, DELETE ON public.clubs TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.memberships TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.reactions TO authenticated;

-- 10. Safe RPC #1: get_locked_vault_counts(p_club_id)
-- Uses (SELECT auth.uid()) internally so a caller can NEVER spoof another user's ID.
-- Returns ONLY { progress_unit, locked_count } for future chapters—ZERO text leakage!
CREATE OR REPLACE FUNCTION public.get_locked_vault_counts(p_club_id UUID)
RETURNS TABLE(progress_unit INT, locked_count BIGINT)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT r.progress_unit, COUNT(*)::BIGINT AS locked_count
  FROM public.reactions r
  WHERE r.club_id = p_club_id
    AND EXISTS (
      SELECT 1 FROM public.memberships m_check
      WHERE m_check.club_id = p_club_id
        AND m_check.user_id = (SELECT auth.uid())
    )
    AND r.author_id <> (SELECT auth.uid())
    AND r.progress_unit > COALESCE((
      SELECT m.current_progress
      FROM public.memberships m
      WHERE m.club_id = p_club_id
        AND m.user_id = (SELECT auth.uid())
      LIMIT 1
    ), 0)
  GROUP BY r.progress_unit
  ORDER BY r.progress_unit ASC;
$$;

REVOKE EXECUTE ON FUNCTION public.get_locked_vault_counts(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_locked_vault_counts(UUID) TO authenticated;

-- 11. Safe RPC #2: join_club_by_code(...)
-- Lets an authenticated user join a club using its 6-to-8 char invite code without
-- exposing public.clubs SELECT access to non-members.
CREATE OR REPLACE FUNCTION public.join_club_by_code(
  p_invite_code TEXT,
  p_display_name TEXT,
  p_avatar_color TEXT DEFAULT '#2563EB'
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id TEXT := (SELECT auth.uid());
  v_club_id UUID;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
  END IF;

  SELECT c.id INTO v_club_id
  FROM public.clubs c
  WHERE upper(c.invite_code) = upper(btrim(p_invite_code))
    AND c.is_sandbox = FALSE
  LIMIT 1;

  IF v_club_id IS NULL THEN
    RAISE EXCEPTION 'Invalid invite code' USING ERRCODE = 'P0002';
  END IF;

  INSERT INTO public.memberships (club_id, user_id, display_name, avatar_color, current_progress)
  VALUES (
    v_club_id,
    v_user_id,
    btrim(p_display_name),
    COALESCE(NULLIF(btrim(p_avatar_color), ''), '#2563EB'),
    1
  )
  ON CONFLICT (club_id, user_id) DO UPDATE
    SET display_name = EXCLUDED.display_name,
        updated_at = now();

  RETURN v_club_id;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.join_club_by_code(TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.join_club_by_code(TEXT, TEXT, TEXT) TO authenticated;
