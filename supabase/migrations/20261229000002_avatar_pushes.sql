-- ============================================================
-- Zaggle: push notifications about custom avatars
-- ============================================================
-- Sent by the hourly reminders job, between 10am and 8pm the player's time:
--   ready: your avatar is made and you haven't worn it yet (once per avatar)
--   offer: you've used Zaggle for two days and never asked for one (once ever)

-- Off until the app version that opens the avatar section from a tap is out.
INSERT INTO public.feature_flags (key, enabled, description) VALUES
  ('avatar_pushes', false,
   'Push when a custom avatar is ready but not worn yet, and offer one to players after two days (needs avatar_requests).')
ON CONFLICT (key) DO NOTHING;

-- Kept by file, so an avatar that was taken back and redrawn counts as new.
ALTER TABLE public.avatar_requests
  ADD COLUMN IF NOT EXISTS worn_file text,    -- the player has worn this one
  ADD COLUMN IF NOT EXISTS pushed_file text;  -- the player has been told about this one

UPDATE public.avatar_requests r SET worn_file = r.file
FROM public.profiles p
WHERE p.id = r.user_id AND r.status = 'ready' AND p.icon = 'custom/' || r.file AND r.worn_file IS NULL;

CREATE OR REPLACE FUNCTION public._note_worn_avatar()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  UPDATE public.avatar_requests SET worn_file = file
  WHERE user_id = NEW.id AND 'custom/' || file = NEW.icon AND worn_file IS DISTINCT FROM file;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public._note_worn_avatar() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS profiles_note_worn_avatar ON public.profiles;
CREATE TRIGGER profiles_note_worn_avatar AFTER UPDATE OF icon ON public.profiles
  FOR EACH ROW WHEN (NEW.icon LIKE 'custom/%')
  EXECUTE FUNCTION public._note_worn_avatar();

-- For notify: everyone due now, one row per device. Claimed here, so nobody is told twice.
CREATE OR REPLACE FUNCTION public.claim_avatar_pushes()
RETURNS TABLE (user_id uuid, token text, platform text, apns_env text, kind text, avatar_name text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_column
BEGIN
  IF NOT coalesce((SELECT f.enabled FROM public.feature_flags f WHERE f.key = 'avatar_pushes'), false) THEN
    RETURN;
  END IF;

  RETURN QUERY
  WITH awake AS (
    SELECT DISTINCT t.user_id FROM public.push_tokens t
    WHERE extract(hour FROM (now() AT TIME ZONE t.tz)) BETWEEN 10 AND 19
      AND NOT EXISTS (SELECT 1 FROM public.banned_players b WHERE b.user_id = t.user_id)
  ), ready AS (
    UPDATE public.avatar_requests r SET pushed_file = r.file
    FROM awake a
    WHERE r.user_id = a.user_id AND r.status = 'ready'
      AND r.worn_file IS DISTINCT FROM r.file
      AND r.pushed_file IS DISTINCT FROM r.file
    RETURNING r.user_id, r.avatar_name
  ), offered AS (
    INSERT INTO public.notification_log (user_id, kind, day)
    SELECT a.user_id, 'avatar_offer', public.challenge_day()
    FROM awake a
    JOIN public.profiles p ON p.id = a.user_id
    WHERE p.created_at <= now() - interval '2 days'
      AND EXISTS (SELECT 1 FROM public.feature_flags f WHERE f.key = 'avatar_requests' AND f.enabled)
      AND (SELECT count(DISTINCT (e.created_at AT TIME ZONE 'UTC')::date) FROM public.events e
           WHERE e.user_id = a.user_id AND e.type = 'app_open') >= 2
      -- Asking counts whatever came of it.
      AND NOT EXISTS (SELECT 1 FROM public.avatar_requests r WHERE r.user_id = a.user_id)
      AND NOT EXISTS (SELECT 1 FROM public.notification_log l WHERE l.user_id = a.user_id AND l.kind = 'avatar_offer')
    ON CONFLICT DO NOTHING
    RETURNING notification_log.user_id
  ), due AS (
    SELECT r.user_id, 'ready'::text AS kind, r.avatar_name FROM ready r
    UNION ALL
    SELECT o.user_id, 'offer'::text, NULL::text FROM offered o
  )
  SELECT t.user_id, t.token, t.platform, t.apns_env, d.kind, d.avatar_name
  FROM due d JOIN public.push_tokens t ON t.user_id = d.user_id;
END;
$$;
REVOKE ALL ON FUNCTION public.claim_avatar_pushes() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_avatar_pushes() TO service_role;
