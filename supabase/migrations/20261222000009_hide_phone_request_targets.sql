-- ============================================================
-- Zaggle: don't reveal who a phone-number friend request reached
-- ============================================================
-- A request sent by phone number showed the recipient's name in the sender's
-- "waiting" list, which told the sender who owns that number. Requests now
-- remember whether they came from a phone lookup and are left out of the
-- sender's list until accepted (when the recipient chooses to reveal themselves).

ALTER TABLE public.friend_requests ADD COLUMN IF NOT EXISTS via_phone boolean NOT NULL DEFAULT false;

DROP FUNCTION IF EXISTS public._friend_request_to(uuid);

CREATE OR REPLACE FUNCTION public._friend_request_to(p_target uuid, p_via_phone boolean)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  me uuid := auth.uid();
  sent_today integer;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not signed in' USING ERRCODE = '42501'; END IF;
  IF p_target = me THEN RETURN 'self'; END IF;

  IF EXISTS (SELECT 1 FROM public.friendships
             WHERE user_a = least(me, p_target) AND user_b = greatest(me, p_target)) THEN
    RETURN 'already_friends';
  END IF;

  -- They already asked me: accept instead of creating a second request.
  IF EXISTS (SELECT 1 FROM public.friend_requests
             WHERE from_user = p_target AND to_user = me AND status = 'pending') THEN
    UPDATE public.friend_requests SET status = 'accepted', responded_at = now()
    WHERE from_user = p_target AND to_user = me;
    INSERT INTO public.friendships (user_a, user_b)
    VALUES (least(me, p_target), greatest(me, p_target)) ON CONFLICT DO NOTHING;
    RETURN 'accepted';
  END IF;

  SELECT count(*) INTO sent_today FROM public.friend_requests
  WHERE from_user = me AND created_at > now() - interval '1 day';
  IF sent_today >= 30 THEN
    RAISE EXCEPTION 'Too many friend requests today. Try again tomorrow.' USING ERRCODE = 'P0001';
  END IF;

  -- Re-sending after a decline re-opens the request. A username request for
  -- someone already asked by phone reveals them (the sender knows the handle).
  INSERT INTO public.friend_requests (from_user, to_user, via_phone)
  VALUES (me, p_target, p_via_phone)
  ON CONFLICT (from_user, to_user)
  DO UPDATE SET status = 'pending', created_at = now(), responded_at = NULL, via_phone = EXCLUDED.via_phone
  WHERE public.friend_requests.status = 'declined'
     OR (public.friend_requests.status = 'pending' AND NOT EXCLUDED.via_phone);
  RETURN 'sent';
END;
$$;
REVOKE ALL ON FUNCTION public._friend_request_to(uuid, boolean) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.friend_request_by_username(p_username text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  target uuid;
BEGIN
  SELECT id INTO target FROM public.profiles
  WHERE username = lower(btrim(ltrim(btrim(p_username), '@')));
  IF target IS NULL THEN RETURN 'not_found'; END IF;
  RETURN public._friend_request_to(target, false);
END;
$$;

CREATE OR REPLACE FUNCTION public.friend_request_by_phone(p_phone text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  me uuid := auth.uid();
  digits text := regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g');
  target uuid;
  result text;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not signed in' USING ERRCODE = '42501'; END IF;
  IF length(digits) = 10 THEN digits := '1' || digits; END IF;   -- US numbers without the 1
  IF length(digits) < 8 OR length(digits) > 15 THEN
    RAISE EXCEPTION 'That doesn''t look like a phone number.' USING ERRCODE = 'P0001';
  END IF;

  IF (SELECT count(*) FROM public.friend_lookups
      WHERE user_id = me AND created_at > now() - interval '1 day') >= 20 THEN
    RAISE EXCEPTION 'Too many lookups today. Try again tomorrow.' USING ERRCODE = 'P0001';
  END IF;
  INSERT INTO public.friend_lookups (user_id) VALUES (me);

  SELECT u.id INTO target FROM auth.users u
  JOIN public.profiles p ON p.id = u.id
  WHERE u.phone = digits;

  IF target IS NULL THEN RETURN 'sent'; END IF;
  result := public._friend_request_to(target, true);
  RETURN CASE WHEN result = 'self' THEN 'sent' ELSE result END;
END;
$$;

-- Outgoing phone requests aren't listed at all: even an anonymous row would
-- show that the number has an account (non-accounts create no request).
CREATE OR REPLACE FUNCTION public.my_friend_requests()
RETURNS TABLE (id uuid, direction text, user_id uuid, display_name text, username text, icon text, created_at timestamptz)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT r.id,
         CASE WHEN r.to_user = auth.uid() THEN 'incoming' ELSE 'outgoing' END,
         p.id, p.display_name, p.username, p.icon, r.created_at
  FROM public.friend_requests r
  JOIN public.profiles p
    ON p.id = CASE WHEN r.to_user = auth.uid() THEN r.from_user ELSE r.to_user END
  WHERE r.status = 'pending'
    AND (r.to_user = auth.uid() OR (r.from_user = auth.uid() AND NOT r.via_phone))
  ORDER BY r.created_at DESC;
$$;
REVOKE ALL ON FUNCTION public.my_friend_requests() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_friend_requests() TO authenticated;
