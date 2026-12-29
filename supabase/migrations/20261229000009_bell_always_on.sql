-- ============================================================
-- Zaggle: the bell is for everyone, with no setting to turn it off
-- ============================================================
-- Replaces the per-player setting from 20261229000008. The invitation popup is
-- gone from the app, so the bell has to be on from the start.
UPDATE public.feature_flags SET enabled = true WHERE key = 'notification_center';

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

CREATE OR REPLACE FUNCTION public._visible_notifications(p_user uuid)
RETURNS SETOF public.notifications LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT n.* FROM public.notifications n
  WHERE n.user_id = p_user
    AND n.created_at > now() - interval '14 days'
    AND (n.from_user IS NULL OR NOT public._hidden_from(p_user, n.from_user))
    AND EXISTS (SELECT 1 FROM public.feature_flags f WHERE f.key = 'notification_center' AND f.enabled)
  ORDER BY n.created_at DESC LIMIT 50;
$$;

-- For the website, which says whether pushes are on but can't change them.
CREATE OR REPLACE FUNCTION public.my_push_phones()
RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT count(*)::int FROM public.push_tokens t WHERE t.user_id = auth.uid();
$$;
REVOKE ALL ON FUNCTION public.my_push_phones() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_push_phones() TO authenticated;

DROP FUNCTION IF EXISTS public.set_bell(boolean);
DROP FUNCTION IF EXISTS public.my_notification_settings();
DROP FUNCTION IF EXISTS public.bell_is_on(uuid);
DROP TABLE IF EXISTS public.notification_settings;
