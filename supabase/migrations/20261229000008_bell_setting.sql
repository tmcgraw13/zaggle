-- ============================================================
-- Zaggle: each player can turn the bell off
-- ============================================================
-- For the whole account. Pushes are separate: they're turned on and off on each
-- phone, by registering or forgetting its token. No row means the bell is on.
CREATE TABLE IF NOT EXISTS public.notification_settings (
  user_id    uuid PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
  bell       boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.notification_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.notification_settings FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.bell_is_on(p_user uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT coalesce((SELECT f.enabled FROM public.feature_flags f WHERE f.key = 'notification_center'), false)
     AND coalesce((SELECT s.bell FROM public.notification_settings s WHERE s.user_id = p_user), true);
$$;
REVOKE ALL ON FUNCTION public.bell_is_on(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.bell_is_on(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.my_notification_settings()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT jsonb_build_object(
    'bell', public.bell_is_on(auth.uid()),
    'phones', (SELECT count(*) FROM public.push_tokens t WHERE t.user_id = auth.uid()));
$$;

CREATE OR REPLACE FUNCTION public.set_bell(p_on boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not signed in' USING ERRCODE = '42501'; END IF;
  INSERT INTO public.notification_settings (user_id, bell) VALUES (auth.uid(), p_on)
  ON CONFLICT (user_id) DO UPDATE SET bell = excluded.bell, updated_at = now();
  PERFORM public._notifications_changed(auth.uid());
END;
$$;
REVOKE ALL ON FUNCTION public.my_notification_settings(), public.set_bell(boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_notification_settings(), public.set_bell(boolean) TO authenticated;

-- Same as before, but nothing is added or shown while the player has the bell off.
CREATE OR REPLACE FUNCTION public._add_notification(p_user uuid, p_kind text, p_from uuid, p_ref text, p_detail text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT public.bell_is_on(p_user) OR (p_from IS NOT NULL AND public._hidden_from(p_user, p_from)) THEN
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
    AND public.bell_is_on(p_user)
  ORDER BY n.created_at DESC LIMIT 50;
$$;
