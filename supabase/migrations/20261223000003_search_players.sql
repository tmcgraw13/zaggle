-- ============================================================
-- Zaggle: player lookup while adding a friend
-- ============================================================
-- search_players suggests players whose username or display name starts with
-- what's been typed. It returns only what other lists already show, never
-- anything about phone numbers, and skips banned and blocked players.

INSERT INTO public.feature_flags (key, enabled, description) VALUES
  ('friend_search', true, 'Suggest players while someone types a name on the Friends page. When off, they need the exact username.')
ON CONFLICT (key) DO NOTHING;

CREATE INDEX IF NOT EXISTS profiles_username_prefix ON public.profiles (username text_pattern_ops);
CREATE INDEX IF NOT EXISTS profiles_display_name_prefix ON public.profiles (lower(display_name) text_pattern_ops);

-- relation: none, friend, incoming (they asked me) or outgoing (I asked them).
-- A request sent by phone number reads as 'none': showing it as 'outgoing'
-- would reveal whose number it was (see my_friend_requests).
CREATE OR REPLACE FUNCTION public.search_players(p_query text)
RETURNS TABLE (user_id uuid, display_name text, username text, icon text, relation text)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  me uuid := auth.uid();
  q text := lower(btrim(ltrim(btrim(coalesce(p_query, '')), '@')));
  prefix text;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not signed in' USING ERRCODE = '42501'; END IF;
  IF char_length(q) NOT BETWEEN 2 AND 15 THEN RETURN; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.feature_flags f WHERE f.key = 'friend_search' AND f.enabled) THEN RETURN; END IF;
  -- _ is allowed in usernames but is a LIKE wildcard, so escape it.
  prefix := regexp_replace(q, '([\\%_])', '\\\1', 'g') || '%';

  RETURN QUERY
    SELECT p.id, p.display_name, p.username, p.icon,
           CASE
             WHEN EXISTS (SELECT 1 FROM public.friendships f
                          WHERE f.user_a = least(me, p.id) AND f.user_b = greatest(me, p.id)) THEN 'friend'
             WHEN EXISTS (SELECT 1 FROM public.friend_requests r
                          WHERE r.from_user = p.id AND r.to_user = me AND r.status = 'pending') THEN 'incoming'
             WHEN EXISTS (SELECT 1 FROM public.friend_requests r
                          WHERE r.from_user = me AND r.to_user = p.id AND r.status = 'pending'
                            AND NOT r.via_phone) THEN 'outgoing'
             ELSE 'none'
           END
    FROM public.profiles p
    WHERE p.username IS NOT NULL
      AND p.id <> me
      AND (p.username LIKE prefix OR lower(p.display_name) LIKE prefix)
      AND NOT public._hidden_from(me, p.id)
    ORDER BY (p.username = q) DESC, (p.username LIKE prefix) DESC, p.username
    LIMIT 6;
END;
$$;
REVOKE ALL ON FUNCTION public.search_players(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.search_players(text) TO authenticated;
