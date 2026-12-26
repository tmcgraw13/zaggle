-- ============================================================
-- Zaggle: draw custom avatars with AI from the admin dashboard
-- ============================================================
-- An admin describes an avatar (or starts from a player's request) and the
-- avatar-generate function draws it in the style of the built-in characters.
-- Drafts are private to admins. A player only gets one when an admin assigns
-- it through admin_complete_avatar_request, as with an uploaded picture.

-- Prices from OpenAI's GPT-6 Luna page. Rows still at 0 were never priced.
INSERT INTO public.ai_models (model, provider, label, input_usd, output_usd, cache_read_usd)
VALUES ('gpt-6-luna', 'openai', 'GPT-6 Luna', 0.1, 0.5, 0.01)
ON CONFLICT (model) DO UPDATE
  SET input_usd = EXCLUDED.input_usd, output_usd = EXCLUDED.output_usd, cache_read_usd = EXCLUDED.cache_read_usd
  WHERE ai_models.input_usd = 0 AND ai_models.output_usd = 0;

INSERT INTO public.ai_features (feature, label, description, enabled, key_id, model)
VALUES ('avatar_generation', 'Custom avatar drawing',
        'Draws an animated avatar when an admin asks for one. Sends only the description, never who asked for it. Needs an OpenAI model.',
        false,
        (SELECT k.id FROM public.ai_keys k WHERE k.provider = 'openai' AND k.enabled ORDER BY k.created_at LIMIT 1),
        'gpt-6-luna')
ON CONFLICT (feature) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.avatar_drafts (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- The player's request it's for; null when an admin is trying an idea.
  request_id uuid REFERENCES public.avatar_requests (id) ON DELETE CASCADE,
  idea       text NOT NULL CHECK (char_length(btrim(idea)) BETWEEN 3 AND 300),
  change     text CHECK (char_length(change) <= 300), -- what was asked for when it revises another draft
  name       text NOT NULL,
  story      text NOT NULL,
  drawing    jsonb NOT NULL, -- instructions for _shared/pixelart.ts
  gif        text NOT NULL,  -- base64
  checked    boolean NOT NULL DEFAULT false, -- the AI has looked at the result
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES auth.users (id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS avatar_drafts_request ON public.avatar_drafts (request_id, created_at);

ALTER TABLE public.avatar_drafts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.avatar_drafts FROM anon, authenticated;
GRANT SELECT, DELETE ON public.avatar_drafts TO authenticated;
GRANT ALL ON public.avatar_drafts TO service_role;
DROP POLICY IF EXISTS "Admins can see avatar drafts" ON public.avatar_drafts;
CREATE POLICY "Admins can see avatar drafts"
  ON public.avatar_drafts FOR SELECT TO authenticated USING ((SELECT public.is_admin()));
DROP POLICY IF EXISTS "Admins can delete avatar drafts" ON public.avatar_drafts;
CREATE POLICY "Admins can delete avatar drafts"
  ON public.avatar_drafts FOR DELETE TO authenticated USING ((SELECT public.is_admin()));
