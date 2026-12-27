-- ============================================================
-- Zaggle: AI avatars get several looks before they're finished
-- ============================================================
-- avatar-generate now looks at a draft up to a few times and fixes what's wrong.
-- Each look is kept: how many there were, and what was already fixed so the next
-- one doesn't undo it. `checked` still means the AI is finished with the draft.

ALTER TABLE public.avatar_drafts
  ADD COLUMN IF NOT EXISTS reviews jsonb NOT NULL DEFAULT '[]'::jsonb; -- [{ "faults": ["..."] }], oldest first
COMMENT ON COLUMN public.avatar_drafts.checked IS 'The AI has looked at it and is finished with it';
COMMENT ON COLUMN public.avatar_drafts.reviews IS 'What each look found and fixed, oldest first';
