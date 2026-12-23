-- ============================================================================
-- SamePage Editorial Reader: Uploaded Book Chapters (S3 Archive + PG17 RLS)
-- + Highlight Quote Anchors on Reactions
-- ============================================================================

-- 1. Optional S3 book archive metadata on public.clubs
ALTER TABLE public.clubs
  ADD COLUMN IF NOT EXISTS book_s3_key TEXT,
  ADD COLUMN IF NOT EXISTS book_filename TEXT,
  ADD COLUMN IF NOT EXISTS book_source VARCHAR(24) NOT NULL DEFAULT 'COMPANION'
    CHECK (book_source IN ('COMPANION', 'S3_UPLOAD', 'POSTGRES_ONLY', 'SAMPLE'));

-- 2. Optional inline prose highlight anchor on public.reactions
ALTER TABLE public.reactions
  ADD COLUMN IF NOT EXISTS highlight_quote TEXT
    CHECK (highlight_quote IS NULL OR char_length(highlight_quote) <= 280);

-- Update verdict-only immutability trigger so highlight_quote cannot be tampered with on verdict updates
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
     OR NEW.highlight_quote IS DISTINCT FROM OLD.highlight_quote
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Only verdict and resolved_at_unit may be updated on reactions'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

-- 3. Per-chapter book manuscript rows (parsed from S3-archived EPUB/TXT/MD or host excerpts)
CREATE TABLE IF NOT EXISTS public.club_chapters (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  club_id       UUID NOT NULL REFERENCES public.clubs(id) ON DELETE CASCADE,
  progress_unit INT NOT NULL CHECK (progress_unit >= 1),
  chapter_title TEXT NOT NULL DEFAULT '' CHECK (char_length(chapter_title) <= 200),
  page_label    TEXT NOT NULL DEFAULT '' CHECK (char_length(page_label) <= 40),
  prose_body    TEXT NOT NULL CHECK (char_length(prose_body) BETWEEN 1 AND 60000),
  updated_by    TEXT NOT NULL DEFAULT auth.uid() REFERENCES auth."user"(id) ON DELETE CASCADE,
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (club_id, progress_unit)
);

CREATE INDEX IF NOT EXISTS club_chapters_club_unit_idx
  ON public.club_chapters (club_id, progress_unit);
CREATE INDEX IF NOT EXISTS club_chapters_updated_by_idx
  ON public.club_chapters (updated_by);

-- 4. Enable Row-Level Security & Explicit Grants (zero grants to 'anon')
ALTER TABLE public.club_chapters ENABLE ROW LEVEL SECURITY;

-- Spoiler-shielded chapter prose: club members see chapters up to their current_progress
-- (or chapters they uploaded themselves).
CREATE POLICY "club_chapters_select_spoiler_shield"
  ON public.club_chapters FOR SELECT TO authenticated
  USING (
    club_id IN (SELECT private.my_club_ids())
    AND (
      updated_by = (SELECT auth.uid())
      OR progress_unit <= COALESCE(private.my_club_progress(club_id), -1)
    )
  );

CREATE POLICY "club_chapters_insert_member"
  ON public.club_chapters FOR INSERT TO authenticated
  WITH CHECK (
    updated_by = (SELECT auth.uid())
    AND club_id IN (SELECT private.my_club_ids())
  );

CREATE POLICY "club_chapters_update_member"
  ON public.club_chapters FOR UPDATE TO authenticated
  USING (
    club_id IN (SELECT private.my_club_ids())
    AND (
      updated_by = (SELECT auth.uid())
      OR EXISTS (
        SELECT 1 FROM public.clubs c
        WHERE c.id = club_id
          AND c.created_by = (SELECT auth.uid())
      )
    )
  )
  WITH CHECK (
    updated_by = (SELECT auth.uid())
    AND club_id IN (SELECT private.my_club_ids())
  );

CREATE POLICY "club_chapters_delete_creator"
  ON public.club_chapters FOR DELETE TO authenticated
  USING (
    updated_by = (SELECT auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.clubs c
      WHERE c.id = club_id
        AND c.created_by = (SELECT auth.uid())
    )
  );

GRANT SELECT, INSERT, UPDATE, DELETE ON public.club_chapters TO authenticated;
