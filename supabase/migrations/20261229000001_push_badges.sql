-- The number on the iPhone app icon. iOS shows whatever number the last push
-- carried, so the server counts what each device hasn't seen yet: notify adds
-- one per push, and the app sets it back to zero when it's opened.
-- (Android counts the notifications in the tray itself.)
ALTER TABLE public.push_tokens ADD COLUMN IF NOT EXISTS unseen integer NOT NULL DEFAULT 0;

CREATE OR REPLACE FUNCTION public.bump_push_badges(p_tokens text[])
RETURNS TABLE (token text, unseen integer)
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  UPDATE public.push_tokens t SET unseen = t.unseen + 1
  WHERE t.token = ANY (p_tokens)
  RETURNING t.token, t.unseen;
$$;
REVOKE ALL ON FUNCTION public.bump_push_badges(text[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.bump_push_badges(text[]) TO service_role;

CREATE OR REPLACE FUNCTION public.clear_push_badge(p_token text)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  UPDATE public.push_tokens SET unseen = 0
  WHERE token = p_token AND user_id = auth.uid() AND unseen > 0;
$$;
REVOKE ALL ON FUNCTION public.clear_push_badge(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.clear_push_badge(text) TO authenticated;
