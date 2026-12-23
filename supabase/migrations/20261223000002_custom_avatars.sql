-- ============================================================
-- Zaggle: custom avatars made on request
-- ============================================================
-- For a limited time (the avatar_requests flag) players can describe an avatar
-- and get it made for free, one per player. An admin uploads the finished
-- picture, which makes it that player's, and nobody else can use it.
--
--   request_avatar                 player asks
--   admin_avatar_requests          the queue, plus recently finished ones
--   admin_complete_avatar_request  hands over the uploaded picture
--   admin_decline_avatar_request   says no; the player may ask again
--   admin_undo_avatar              takes a picture back and reopens the request
--
-- A profile wears one as icon = 'custom/<file>', where <file> is the object's
-- name in the public `avatars` bucket, so every list that already returns
-- `icon` can show it.

CREATE TABLE IF NOT EXISTS public.avatar_requests (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  description text NOT NULL CHECK (char_length(btrim(description)) BETWEEN 3 AND 300),
  status      text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'ready', 'declined')),
  avatar_name text CHECK (char_length(btrim(avatar_name)) BETWEEN 1 AND 30),
  file        text UNIQUE CHECK (file ~ '^[0-9a-f-]+\.(gif|png|webp|jpg)$'),
  -- Shown to the player when declined.
  note        text CHECK (char_length(note) <= 200),
  created_at  timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz,
  resolved_by uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  CHECK ((status = 'ready') = (file IS NOT NULL AND avatar_name IS NOT NULL))
);
-- One free avatar each: a declined request doesn't count.
CREATE UNIQUE INDEX IF NOT EXISTS avatar_requests_one_each
  ON public.avatar_requests (user_id) WHERE status IN ('open', 'ready');
CREATE INDEX IF NOT EXISTS avatar_requests_user ON public.avatar_requests (user_id, created_at);
CREATE INDEX IF NOT EXISTS avatar_requests_status ON public.avatar_requests (status, created_at);

ALTER TABLE public.avatar_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.avatar_requests FROM anon, authenticated;
GRANT SELECT (id, user_id, description, status, avatar_name, file, note, created_at)
  ON public.avatar_requests TO authenticated;
GRANT ALL ON public.avatar_requests TO service_role;
DROP POLICY IF EXISTS "Players can see their own avatar requests" ON public.avatar_requests;
CREATE POLICY "Players can see their own avatar requests"
  ON public.avatar_requests FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

INSERT INTO public.feature_flags (key, enabled, description) VALUES
  ('avatar_requests', false, 'Free custom avatar offer. When off, nobody can send a new request; open ones stay in the queue.')
ON CONFLICT (key) DO NOTHING;

-- ------------------------------------------------------------
-- Pictures: anyone can view one, only admins add or remove them
-- ------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('avatars', 'avatars', true, 2097152, ARRAY['image/gif', 'image/png', 'image/webp', 'image/jpeg'])
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "Admins can list avatars" ON storage.objects;
CREATE POLICY "Admins can list avatars" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'avatars' AND (SELECT public.is_admin()));
DROP POLICY IF EXISTS "Admins can upload avatars" ON storage.objects;
CREATE POLICY "Admins can upload avatars" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'avatars' AND (SELECT public.is_admin()));
DROP POLICY IF EXISTS "Admins can delete avatars" ON storage.objects;
CREATE POLICY "Admins can delete avatars" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'avatars' AND (SELECT public.is_admin()));

-- ------------------------------------------------------------
-- Player
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.request_avatar(p_description text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  me uuid := auth.uid();
BEGIN
  IF me IS NULL OR public.is_banned(me) THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.feature_flags WHERE key = 'avatar_requests' AND enabled) THEN
    RAISE EXCEPTION 'requests_closed';
  END IF;
  IF (SELECT count(*) FROM public.avatar_requests
      WHERE user_id = me AND created_at > now() - interval '1 day') >= 3 THEN
    RAISE EXCEPTION 'too_many_requests';
  END IF;
  INSERT INTO public.avatar_requests (user_id, description) VALUES (me, btrim(p_description));
EXCEPTION WHEN unique_violation THEN
  RAISE EXCEPTION 'already_requested';
END;
$$;
REVOKE ALL ON FUNCTION public.request_avatar(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_avatar(text) TO authenticated;

-- ------------------------------------------------------------
-- Admin
-- ------------------------------------------------------------
-- Every open request, oldest first, then the 20 most recently finished.
CREATE OR REPLACE FUNCTION public.admin_avatar_requests()
RETURNS TABLE (id uuid, user_id uuid, display_name text, username text, icon text, description text,
               status text, avatar_name text, file text, created_at timestamptz, resolved_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'admins only' USING ERRCODE = '42501'; END IF;
  RETURN QUERY
    SELECT r.id, r.user_id, p.display_name, p.username, p.icon, r.description,
           r.status, r.avatar_name, r.file, r.created_at, r.resolved_at
    FROM public.avatar_requests r JOIN public.profiles p ON p.id = r.user_id
    WHERE r.status = 'open'
       OR r.id IN (SELECT d.id FROM public.avatar_requests d WHERE d.status = 'ready'
                   ORDER BY d.resolved_at DESC LIMIT 20)
    ORDER BY (r.status = 'open') DESC, r.resolved_at DESC, r.created_at;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_complete_avatar_request(p_id uuid, p_name text, p_file text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'admins only' USING ERRCODE = '42501'; END IF;
  IF NOT EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id = 'avatars' AND name = p_file) THEN
    RAISE EXCEPTION 'The picture was not uploaded';
  END IF;
  UPDATE public.avatar_requests
  SET status = 'ready', avatar_name = btrim(p_name), file = p_file, resolved_at = now(), resolved_by = auth.uid()
  WHERE id = p_id AND status = 'open';
  IF NOT FOUND THEN RAISE EXCEPTION 'This request is no longer open'; END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_decline_avatar_request(p_id uuid, p_note text DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'admins only' USING ERRCODE = '42501'; END IF;
  UPDATE public.avatar_requests
  SET status = 'declined', note = nullif(btrim(p_note), ''), resolved_at = now(), resolved_by = auth.uid()
  WHERE id = p_id AND status = 'open';
  IF NOT FOUND THEN RAISE EXCEPTION 'This request is no longer open'; END IF;
END;
$$;

-- The caller deletes the picture from storage afterwards.
CREATE OR REPLACE FUNCTION public.admin_undo_avatar(p_id uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  r public.avatar_requests;
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'admins only' USING ERRCODE = '42501'; END IF;
  SELECT * INTO r FROM public.avatar_requests WHERE id = p_id AND status = 'ready' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'This avatar was already taken back'; END IF;
  UPDATE public.avatar_requests
  SET status = 'open', avatar_name = NULL, file = NULL, resolved_at = NULL, resolved_by = NULL
  WHERE id = p_id;
  UPDATE public.profiles SET icon = 'dog' WHERE id = r.user_id AND icon = 'custom/' || r.file;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_avatar_requests(), public.admin_complete_avatar_request(uuid, text, text),
  public.admin_decline_avatar_request(uuid, text), public.admin_undo_avatar(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_avatar_requests(), public.admin_complete_avatar_request(uuid, text, text),
  public.admin_decline_avatar_request(uuid, text), public.admin_undo_avatar(uuid) TO authenticated;

-- ------------------------------------------------------------
-- Profiles: built-in characters, or a custom avatar of your own
-- ------------------------------------------------------------
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_icon_check;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_icon_check
  CHECK (icon LIKE 'custom/%' OR
         icon IN ('dog', 'water', 'fire', 'penguin', 'christmas', 'computer',
                  'cat', 'frog', 'ghost', 'robot', 'octopus', 'ufo',
                  'panda', 'dino', 'shark', 'unicorn', 'bee', 'cactus', 'pizza', 'astronaut',
                  'owl', 'turtle', 'crab', 'chick', 'snowman',
                  'mushroom', 'donut', 'wizard', 'ninja', 'volcano',
                  -- limited editions
                  'starpilot', 'lizard', 'cargobot', 'nebula', 'smuggler',
                  'archer', 'blacksmith', 'treant', 'dragon', 'king',
                  'detective', 'dj', 'kite', 'lemonade', 'captain'));

CREATE OR REPLACE FUNCTION public.check_profile_icon()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.icon IS NOT DISTINCT FROM OLD.icon THEN RETURN NEW; END IF;
  IF (NEW.icon LIKE 'custom/%' AND NOT EXISTS (
        SELECT 1 FROM public.avatar_requests
        WHERE user_id = NEW.id AND status = 'ready' AND 'custom/' || file = NEW.icon))
     OR (EXISTS (SELECT 1 FROM public.limited_characters WHERE id = NEW.icon)
         AND NOT public.user_owns_character(NEW.id, NEW.icon)) THEN
    RAISE EXCEPTION 'You do not own this character' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;
