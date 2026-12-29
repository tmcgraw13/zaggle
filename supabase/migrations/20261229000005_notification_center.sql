-- ============================================================
-- Zaggle: the bell (notifications kept in the app, on web and phones)
-- ============================================================
-- Triggers write a row when something happens to a player, whether or not they
-- have a phone that gets pushes. The number on the iPhone icon is the same
-- count of unread rows. Rows are kept for two weeks.

INSERT INTO public.feature_flags (key, enabled, description) VALUES
  ('notification_center', false,
   'The bell: nudges, friend requests, invitations and avatar news, kept for two weeks, with the unread count on the iPhone app icon.')
ON CONFLICT (key) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.notifications (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  kind       text NOT NULL CHECK (kind IN ('nudge', 'friend_request', 'friend_accepted', 'room_invite', 'avatar_ready')),
  from_user  uuid REFERENCES auth.users (id) ON DELETE CASCADE,
  ref        text NOT NULL DEFAULT '',  -- what it's about: the day, the room code, the avatar's file
  detail     text,                      -- shown to the player: the avatar's name
  created_at timestamptz NOT NULL DEFAULT now(),
  read_at    timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS notifications_once
  ON public.notifications (user_id, kind, (coalesce(from_user, user_id)), ref);
CREATE INDEX IF NOT EXISTS notifications_user ON public.notifications (user_id, created_at DESC);
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.notifications FROM anon, authenticated;

CREATE POLICY "Players hear about their notifications" ON realtime.messages FOR SELECT TO authenticated
  USING (extension = 'broadcast' AND (SELECT realtime.topic()) = 'notifications:' || (SELECT auth.uid())::text);

CREATE OR REPLACE FUNCTION public._notifications_changed(p_user uuid)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  SELECT realtime.send(jsonb_build_object('at', now()), 'changed', 'notifications:' || p_user::text, true);
$$;

-- Adds one, or makes an old one about the same thing new again.
CREATE OR REPLACE FUNCTION public._add_notification(p_user uuid, p_kind text, p_from uuid, p_ref text, p_detail text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT coalesce((SELECT f.enabled FROM public.feature_flags f WHERE f.key = 'notification_center'), false)
     OR (p_from IS NOT NULL AND public._hidden_from(p_user, p_from)) THEN
    RETURN;
  END IF;
  DELETE FROM public.notifications n WHERE n.user_id = p_user AND n.created_at < now() - interval '14 days';
  INSERT INTO public.notifications (user_id, kind, from_user, ref, detail) VALUES (p_user, p_kind, p_from, p_ref, p_detail)
  ON CONFLICT (user_id, kind, (coalesce(from_user, user_id)), ref)
    DO UPDATE SET created_at = now(), read_at = NULL, detail = excluded.detail;
  PERFORM public._notifications_changed(p_user);
END;
$$;

-- One trigger function for every source. A failure here never blocks what the player did.
CREATE OR REPLACE FUNCTION public._notify_in_app()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF TG_TABLE_NAME = 'nudges' THEN
    IF TG_OP = 'INSERT' THEN
      PERFORM public._add_notification(NEW.to_user, 'nudge', NEW.from_user, NEW.day::text);
    ELSE
      DELETE FROM public.notifications WHERE user_id = OLD.to_user AND kind = 'nudge' AND from_user = OLD.from_user AND ref = OLD.day::text;
    END IF;

  ELSIF TG_TABLE_NAME = 'friend_requests' THEN
    IF TG_OP <> 'DELETE' AND NEW.status = 'pending' THEN
      IF TG_OP = 'INSERT' OR OLD.status <> 'pending' THEN
        PERFORM public._add_notification(NEW.to_user, 'friend_request', NEW.from_user, '');
      END IF;
    ELSE  -- answered or cancelled
      DELETE FROM public.notifications WHERE user_id = OLD.to_user AND kind = 'friend_request' AND from_user = OLD.from_user;
      PERFORM public._notifications_changed(OLD.to_user);
      IF TG_OP = 'UPDATE' AND NEW.status = 'accepted' AND OLD.status = 'pending' THEN
        PERFORM public._add_notification(NEW.from_user, 'friend_accepted', NEW.to_user, '');
      END IF;
    END IF;

  ELSIF TG_TABLE_NAME = 'room_invites' THEN
    IF NEW.dismissed THEN
      UPDATE public.notifications SET read_at = now()
      WHERE user_id = NEW.to_user AND kind = 'room_invite' AND from_user = NEW.from_user AND ref = NEW.room_code AND read_at IS NULL;
      PERFORM public._notifications_changed(NEW.to_user);
    ELSE
      PERFORM public._add_notification(NEW.to_user, 'room_invite', NEW.from_user, NEW.room_code);
    END IF;

  ELSIF TG_TABLE_NAME = 'room_players' THEN
    UPDATE public.notifications SET read_at = now()
    WHERE user_id = NEW.user_id AND kind = 'room_invite' AND ref = NEW.room_code AND read_at IS NULL;
    IF FOUND THEN PERFORM public._notifications_changed(NEW.user_id); END IF;

  ELSIF TG_TABLE_NAME = 'avatar_requests' THEN
    IF NEW.status = 'ready' AND NEW.worn_file IS DISTINCT FROM NEW.file THEN
      IF OLD.file IS DISTINCT FROM NEW.file THEN
        PERFORM public._add_notification(NEW.user_id, 'avatar_ready', NULL, NEW.file, NEW.avatar_name);
      END IF;
    ELSIF NEW.status = 'ready' THEN  -- they're wearing it
      UPDATE public.notifications SET read_at = now()
      WHERE user_id = NEW.user_id AND kind = 'avatar_ready' AND ref = NEW.file AND read_at IS NULL;
      IF FOUND THEN PERFORM public._notifications_changed(NEW.user_id); END IF;
    ELSIF OLD.file IS NOT NULL THEN  -- taken back
      DELETE FROM public.notifications WHERE user_id = NEW.user_id AND kind = 'avatar_ready' AND ref = OLD.file;
      PERFORM public._notifications_changed(NEW.user_id);
    END IF;
  END IF;
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'in-app notification failed: %', SQLERRM;
  RETURN NULL;
END;
$$;

CREATE TRIGGER nudges_notify_in_app AFTER INSERT OR DELETE ON public.nudges
  FOR EACH ROW EXECUTE FUNCTION public._notify_in_app();
CREATE TRIGGER friend_requests_notify_in_app AFTER INSERT OR UPDATE OF status OR DELETE ON public.friend_requests
  FOR EACH ROW EXECUTE FUNCTION public._notify_in_app();
CREATE TRIGGER room_invites_notify_in_app AFTER INSERT OR UPDATE ON public.room_invites
  FOR EACH ROW EXECUTE FUNCTION public._notify_in_app();
CREATE TRIGGER room_players_notify_in_app AFTER INSERT ON public.room_players
  FOR EACH ROW EXECUTE FUNCTION public._notify_in_app();
CREATE TRIGGER avatar_requests_notify_in_app AFTER UPDATE OF status, file, worn_file ON public.avatar_requests
  FOR EACH ROW EXECUTE FUNCTION public._notify_in_app();

-- What's already waiting.
INSERT INTO public.notifications (user_id, kind, from_user, created_at)
SELECT r.to_user, 'friend_request', r.from_user, r.created_at FROM public.friend_requests r WHERE r.status = 'pending'
ON CONFLICT DO NOTHING;
INSERT INTO public.notifications (user_id, kind, ref, detail, created_at)
SELECT r.user_id, 'avatar_ready', r.file, r.avatar_name, r.resolved_at FROM public.avatar_requests r
WHERE r.status = 'ready' AND r.worn_file IS DISTINCT FROM r.file
ON CONFLICT DO NOTHING;

-- The list and the count use the same rows, so the bell and the app icon always agree.
CREATE OR REPLACE FUNCTION public._visible_notifications(p_user uuid)
RETURNS SETOF public.notifications LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT n.* FROM public.notifications n
  WHERE n.user_id = p_user
    AND n.created_at > now() - interval '14 days'
    AND (n.from_user IS NULL OR NOT public._hidden_from(p_user, n.from_user))
    AND EXISTS (SELECT 1 FROM public.feature_flags f WHERE f.key = 'notification_center' AND f.enabled)
  ORDER BY n.created_at DESC LIMIT 50;
$$;

CREATE OR REPLACE FUNCTION public.my_notifications()
RETURNS TABLE (id uuid, kind text, display_name text, icon text, detail text, created_at timestamptz, read boolean,
               request_id uuid,   -- a friend request to answer
               room_code text)    -- an invitation that's still open
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT n.id, n.kind, p.display_name, p.icon, n.detail, n.created_at, n.read_at IS NOT NULL,
         CASE WHEN n.kind = 'friend_request' THEN
           (SELECT r.id FROM public.friend_requests r WHERE r.from_user = n.from_user AND r.to_user = n.user_id AND r.status = 'pending') END,
         CASE WHEN n.kind = 'room_invite' THEN
           (SELECT i.room_code FROM public.my_room_invites() i WHERE i.user_id = n.from_user AND i.room_code = n.ref) END
  FROM public._visible_notifications(auth.uid()) n
  LEFT JOIN public.profiles p ON p.id = n.from_user
  ORDER BY n.created_at DESC;
$$;

-- All of them, or one kind when its push was tapped.
CREATE OR REPLACE FUNCTION public.read_notifications(p_kind text DEFAULT NULL)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  UPDATE public.notifications SET read_at = now()
  WHERE user_id = auth.uid() AND read_at IS NULL AND (p_kind IS NULL OR kind = p_kind);
$$;

-- ---------------------------------------------- the number on the app icon
-- Replaces the per-device count: only apps that can change their icon's number
-- say so when they register, and only those get one.
DROP FUNCTION IF EXISTS public.bump_push_badges(text[]);
DROP FUNCTION IF EXISTS public.clear_push_badge(text);
ALTER TABLE public.push_tokens DROP COLUMN IF EXISTS unseen,
  ADD COLUMN IF NOT EXISTS shows_count boolean NOT NULL DEFAULT false;

DROP FUNCTION public.register_push_token(text, text, text, text);
CREATE FUNCTION public.register_push_token(p_token text, p_platform text, p_tz text, p_apns_env text DEFAULT NULL, p_shows_count boolean DEFAULT false)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  zone text := CASE WHEN EXISTS (SELECT 1 FROM pg_catalog.pg_timezone_names WHERE name = p_tz)
                    THEN p_tz ELSE 'America/New_York' END;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not signed in' USING ERRCODE = '42501'; END IF;
  IF p_token IS NULL OR length(p_token) < 20 OR length(p_token) > 4096 THEN
    RAISE EXCEPTION 'bad token' USING ERRCODE = '22023';
  END IF;
  -- A device that changes hands moves to the new account.
  INSERT INTO public.push_tokens (token, user_id, platform, apns_env, tz, shows_count, updated_at)
  VALUES (p_token, auth.uid(), p_platform, CASE WHEN p_platform = 'ios' THEN coalesce(p_apns_env, 'production') END, zone,
          coalesce(p_shows_count, false), now())
  ON CONFLICT (token) DO UPDATE
    SET user_id = EXCLUDED.user_id, platform = EXCLUDED.platform, apns_env = EXCLUDED.apns_env,
        tz = EXCLUDED.tz, shows_count = EXCLUDED.shows_count, updated_at = now();
END;
$$;
REVOKE ALL ON FUNCTION public.register_push_token(text, text, text, text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.register_push_token(text, text, text, text, boolean) TO authenticated;

-- For notify. No rows while the bell is off: its number could never be cleared.
CREATE OR REPLACE FUNCTION public.push_badges(p_tokens text[])
RETURNS TABLE (token text, unread integer) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT t.token, (SELECT count(*)::int FROM public._visible_notifications(t.user_id) n WHERE n.read_at IS NULL)
  FROM public.push_tokens t
  WHERE t.token = ANY (p_tokens) AND t.shows_count
    AND EXISTS (SELECT 1 FROM public.feature_flags f WHERE f.key = 'notification_center' AND f.enabled);
$$;

REVOKE ALL ON FUNCTION public._notifications_changed(uuid), public._add_notification(uuid, text, uuid, text, text),
  public._notify_in_app(), public._visible_notifications(uuid), public.push_badges(text[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.push_badges(text[]) TO service_role;
REVOKE ALL ON FUNCTION public.my_notifications(), public.read_notifications(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_notifications(), public.read_notifications(text) TO authenticated;
