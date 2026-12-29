-- ============================================================
-- Zaggle: offer a custom avatar in the bell
-- ============================================================
-- Same rules and switch (avatar_pushes) as the push, but it also reaches
-- players on the web and those with pushes off. Once ever, and it goes away
-- when they ask for one.

ALTER TABLE public.notifications DROP CONSTRAINT notifications_kind_check;
ALTER TABLE public.notifications ADD CONSTRAINT notifications_kind_check
  CHECK (kind IN ('nudge', 'friend_request', 'friend_accepted', 'room_invite', 'avatar_ready', 'avatar_offer'));

CREATE OR REPLACE FUNCTION public.offer_avatars_in_bell()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  player uuid;
  offered integer := 0;
BEGIN
  IF (SELECT count(*) FROM public.feature_flags f
      WHERE f.key IN ('notification_center', 'avatar_requests', 'avatar_pushes') AND f.enabled) < 3 THEN
    RETURN 0;
  END IF;
  FOR player IN
    INSERT INTO public.notification_log (user_id, kind, day)
    SELECT p.id, 'avatar_offer_bell', public.challenge_day()
    FROM public.profiles p
    WHERE p.created_at <= now() - make_interval(days => (SELECT m.after_days FROM public.push_messages m WHERE m.kind = 'avatar_offer'))
      -- Asking counts whatever came of it.
      AND NOT EXISTS (SELECT 1 FROM public.avatar_requests r WHERE r.user_id = p.id)
      AND NOT EXISTS (SELECT 1 FROM public.notification_log l WHERE l.user_id = p.id AND l.kind = 'avatar_offer_bell')
      AND NOT EXISTS (SELECT 1 FROM public.banned_players b WHERE b.user_id = p.id)
      AND (SELECT count(DISTINCT (e.created_at AT TIME ZONE 'UTC')::date) FROM public.events e
           WHERE e.user_id = p.id AND e.type = 'app_open') >= 2
    ON CONFLICT DO NOTHING
    RETURNING notification_log.user_id
  LOOP
    PERFORM public._add_notification(player, 'avatar_offer', NULL, '');
    offered := offered + 1;
  END LOOP;
  RETURN offered;
END;
$$;

CREATE OR REPLACE FUNCTION public._avatar_offer_taken()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  DELETE FROM public.notifications WHERE user_id = NEW.user_id AND kind = 'avatar_offer';
  IF FOUND THEN PERFORM public._notifications_changed(NEW.user_id); END IF;
  RETURN NULL;
END;
$$;
CREATE TRIGGER avatar_requests_offer_taken AFTER INSERT ON public.avatar_requests
  FOR EACH ROW EXECUTE FUNCTION public._avatar_offer_taken();

REVOKE ALL ON FUNCTION public.offer_avatars_in_bell(), public._avatar_offer_taken() FROM PUBLIC, anon, authenticated;

UPDATE public.feature_flags
SET description = 'Tell players their custom avatar is ready (push), and offer one to players after two days (push and bell; needs avatar_requests).'
WHERE key = 'avatar_pushes';

SELECT cron.unschedule('avatar-offers') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'avatar-offers');
SELECT cron.schedule('avatar-offers', '10 * * * *', 'SELECT public.offer_avatars_in_bell()');
