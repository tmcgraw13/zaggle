-- Older app versions can't take the number off their icon, so it would only
-- ever grow. A device is counted once its app has called clear_push_badge();
-- until then unseen is NULL and its pushes carry no number.
ALTER TABLE public.push_tokens ALTER COLUMN unseen DROP DEFAULT, ALTER COLUMN unseen DROP NOT NULL;
UPDATE public.push_tokens SET unseen = NULL;

CREATE OR REPLACE FUNCTION public.bump_push_badges(p_tokens text[])
RETURNS TABLE (token text, unseen integer)
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  UPDATE public.push_tokens t SET unseen = t.unseen + 1
  WHERE t.token = ANY (p_tokens) AND t.unseen IS NOT NULL
  RETURNING t.token, t.unseen;
$$;

CREATE OR REPLACE FUNCTION public.clear_push_badge(p_token text)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  UPDATE public.push_tokens SET unseen = 0
  WHERE token = p_token AND user_id = auth.uid() AND unseen IS DISTINCT FROM 0;
$$;
