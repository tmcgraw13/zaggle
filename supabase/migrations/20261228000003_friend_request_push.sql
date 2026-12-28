-- ============================================================
-- Zaggle: push a notification when someone sends a friend request
-- ============================================================
-- A trigger on friend_requests calls the notify Edge Function, so every way of
-- adding a friend is covered and the sender's app learns nothing new: a request
-- by phone number still can't be used to find out who has an account.
-- notify then calls claim_friend_request_push() for the name and devices.

INSERT INTO public.feature_flags (key, enabled, description) VALUES
  ('friend_request_push', true,
   'Push a notification when a player gets a friend request (at most one a day from the same player).')
ON CONFLICT (key) DO NOTHING;

-- Kept apart from friend_requests, because cancelling a request deletes its
-- row: cancelling and asking again must not send another push.
CREATE TABLE IF NOT EXISTS public.friend_request_pushes (
  from_user uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  to_user   uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  sent_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (from_user, to_user)
);
CREATE INDEX IF NOT EXISTS friend_request_pushes_to ON public.friend_request_pushes (to_user);
ALTER TABLE public.friend_request_pushes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.friend_request_pushes FROM anon, authenticated;

-- For notify: who asked, and the devices to tell. No row when nothing should be sent.
CREATE OR REPLACE FUNCTION public.claim_friend_request_push(p_id uuid)
RETURNS TABLE (from_name text, tokens jsonb)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  req public.friend_requests;
BEGIN
  IF NOT coalesce((SELECT f.enabled FROM public.feature_flags f WHERE f.key = 'friend_request_push'), false) THEN
    RETURN;
  END IF;
  SELECT * INTO req FROM public.friend_requests r WHERE r.id = p_id AND r.status = 'pending';
  IF req.id IS NULL OR public._blocked_either_way(req.from_user, req.to_user) THEN RETURN; END IF;

  INSERT INTO public.friend_request_pushes AS s (from_user, to_user) VALUES (req.from_user, req.to_user)
  ON CONFLICT (from_user, to_user) DO UPDATE SET sent_at = now()
    WHERE s.sent_at < now() - interval '1 day';
  IF NOT FOUND THEN RETURN; END IF;

  RETURN QUERY
  SELECT p.display_name,
         coalesce((SELECT jsonb_agg(jsonb_build_object('token', t.token, 'platform', t.platform, 'apns_env', t.apns_env))
                   FROM public.push_tokens t WHERE t.user_id = req.to_user), '[]'::jsonb)
  FROM public.profiles p WHERE p.id = req.from_user;
END;
$$;
REVOKE ALL ON FUNCTION public.claim_friend_request_push(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_friend_request_push(uuid) TO service_role;

-- Same call and Vault secrets as the hourly reminders. pg_net sends it after the
-- request is saved, in the background, and a failure here never blocks the request.
CREATE OR REPLACE FUNCTION public._push_friend_request()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  base text;
BEGIN
  IF NOT coalesce((SELECT f.enabled FROM public.feature_flags f WHERE f.key = 'friend_request_push'), false) THEN
    RETURN NULL;
  END IF;
  SELECT decrypted_secret INTO base FROM vault.decrypted_secrets WHERE name = 'zaggle_functions_url';
  IF base IS NULL THEN RETURN NULL; END IF;  -- not wired yet: make cron-setup / cron-setup-prod
  PERFORM net.http_post(
    url := base || '/notify',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'zaggle_cron_secret')
    ),
    body := jsonb_build_object('action', 'friend_request', 'request_id', NEW.id),
    timeout_milliseconds := 30000
  );
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'friend request push failed: %', SQLERRM;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public._push_friend_request() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS friend_requests_push_new ON public.friend_requests;
CREATE TRIGGER friend_requests_push_new AFTER INSERT ON public.friend_requests
  FOR EACH ROW WHEN (NEW.status = 'pending')
  EXECUTE FUNCTION public._push_friend_request();
-- Asking again after being declined re-opens the same row.
DROP TRIGGER IF EXISTS friend_requests_push_again ON public.friend_requests;
CREATE TRIGGER friend_requests_push_again AFTER UPDATE OF status ON public.friend_requests
  FOR EACH ROW WHEN (OLD.status <> 'pending' AND NEW.status = 'pending')
  EXECUTE FUNCTION public._push_friend_request();
