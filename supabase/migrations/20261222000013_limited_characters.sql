-- ============================================================
-- Zaggle: limited-edition characters (one of one)
-- ============================================================
-- Each limited character has a supply (1 by default) shared by every store:
-- Apple In-App Purchase, Google Play Billing and Stripe on the web.
--
--   reserve_limited_character   holds a copy while the player pays
--   complete_character_purchase records a payment the `store` Edge Function has
--                               already verified with Apple, Google or Stripe
--   void_character_purchase     refund: takes the character back, frees the copy
--
-- All three run only as the service role, and take a row lock on the
-- character, so two payments can never both win the last copy.
--
-- Test purchases (Apple sandbox, Play license testers, Stripe test mode) work
-- end to end but last 24 hours and never use up the real copy. Without that,
-- App Review buying a character would sell it.

CREATE TABLE IF NOT EXISTS public.limited_characters (
  id          text PRIMARY KEY CHECK (id ~ '^[a-z]+$'),
  name        text NOT NULL,
  collection  text NOT NULL,
  -- Web price. App prices are set in App Store Connect and the Play Console.
  price_cents integer NOT NULL DEFAULT 999 CHECK (price_cents >= 50),
  supply      integer NOT NULL DEFAULT 1 CHECK (supply >= 0),
  -- Product ID in both app stores.
  product_id  text NOT NULL UNIQUE,
  active      boolean NOT NULL DEFAULT true,
  sort        integer NOT NULL DEFAULT 0
);

INSERT INTO public.limited_characters (id, name, collection, product_id, sort)
SELECT v.id, v.name, v.collection, 'com.tek19.zaggle.character.' || v.id, v.sort
FROM (VALUES
  ('starpilot',  'Star Pilot',     'Deep Space',    1),
  ('lizard',     'Space Lizard',   'Deep Space',    2),
  ('cargobot',   'Cargo Bot',      'Deep Space',    3),
  ('nebula',     'Nebula Queen',   'Deep Space',    4),
  ('smuggler',   'Moon Smuggler',  'Deep Space',    5),
  ('archer',     'Elf Archer',     'High Fantasy',  6),
  ('blacksmith', 'Dwarf Smith',    'High Fantasy',  7),
  ('treant',     'Tree Giant',     'High Fantasy',  8),
  ('dragon',     'Baby Dragon',    'High Fantasy',  9),
  ('king',       'Cursed King',    'High Fantasy', 10),
  ('detective',  'Fox Detective',  'Funny Pages',  11),
  ('dj',         'DJ Mouse',       'Funny Pages',  12),
  ('kite',       'Kite Bear',      'Funny Pages',  13),
  ('lemonade',   'Lemonade Boss',  'Funny Pages',  14),
  ('captain',    'Captain Raccoon','Funny Pages',  15)
) AS v(id, name, collection, sort)
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.character_purchases (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  character_id   text NOT NULL REFERENCES public.limited_characters (id),
  -- Kept when the account is deleted: the copy stays sold, and an app store
  -- "Restore purchases" from a new account can claim it back.
  user_id        uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  -- reserved: on hold while paying     paid: owned
  -- released: hold cancelled/replaced  refunded: money returned, copy freed
  -- conflict: paid after the copy was gone; must be refunded
  status         text NOT NULL CHECK (status IN ('reserved', 'released', 'paid', 'refunded', 'conflict')),
  provider       text NOT NULL CHECK (provider IN ('apple', 'google', 'stripe')),
  -- Apple originalTransactionId, Google purchase token, Stripe PaymentIntent
  store_ref      text,
  checkout_ref   text,  -- Stripe Checkout session
  is_test        boolean NOT NULL DEFAULT false,
  reserved_until timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now(),
  paid_at        timestamptz,
  refunded_at    timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS character_purchases_store_ref ON public.character_purchases (provider, store_ref);
CREATE INDEX IF NOT EXISTS character_purchases_character ON public.character_purchases (character_id, status);
CREATE INDEX IF NOT EXISTS character_purchases_user ON public.character_purchases (user_id, created_at);

ALTER TABLE public.limited_characters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.character_purchases ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.limited_characters, public.character_purchases FROM anon, authenticated;
GRANT SELECT, UPDATE (price_cents, supply, active) ON public.limited_characters TO authenticated;
GRANT SELECT ON public.character_purchases TO authenticated;
GRANT ALL ON public.limited_characters, public.character_purchases TO service_role;

DROP POLICY IF EXISTS "Signed-in players can see limited characters" ON public.limited_characters;
CREATE POLICY "Signed-in players can see limited characters"
  ON public.limited_characters FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "Admins can change limited characters" ON public.limited_characters;
CREATE POLICY "Admins can change limited characters"
  ON public.limited_characters FOR UPDATE TO authenticated
  USING ((SELECT public.is_admin())) WITH CHECK ((SELECT public.is_admin()));
DROP POLICY IF EXISTS "Admins can see purchases" ON public.character_purchases;
CREATE POLICY "Admins can see purchases"
  ON public.character_purchases FOR SELECT TO authenticated
  USING ((SELECT public.is_admin()));

INSERT INTO public.feature_flags (key, enabled, description) VALUES
  ('character_store', false, 'Limited-edition character store. When off, nobody can start a new purchase.')
ON CONFLICT (key) DO NOTHING;

-- ------------------------------------------------------------
-- Ownership
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.user_owns_character(p_user uuid, p_character text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.character_purchases
    WHERE user_id = p_user AND character_id = p_character AND status = 'paid'
      AND (NOT is_test OR paid_at > now() - interval '24 hours'));
$$;
REVOKE ALL ON FUNCTION public.user_owns_character(uuid, text) FROM public, anon, authenticated;

-- The game server calls this with the player's own token.
CREATE OR REPLACE FUNCTION public.can_use_character(p_character text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT NOT EXISTS (SELECT 1 FROM public.limited_characters WHERE id = p_character)
      OR public.user_owns_character((SELECT auth.uid()), p_character);
$$;
REVOKE ALL ON FUNCTION public.can_use_character(text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.can_use_character(text) TO authenticated;

-- Copies sold or on hold. The caller holds the row lock when it matters.
CREATE OR REPLACE FUNCTION public.character_copies_taken(p_character text, p_except_user uuid DEFAULT NULL)
RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT count(*)::int FROM public.character_purchases
  WHERE character_id = p_character
    AND ((status = 'paid' AND NOT is_test)
      OR (status = 'reserved' AND reserved_until > now()
          AND (p_except_user IS NULL OR user_id IS DISTINCT FROM p_except_user)));
$$;
REVOKE ALL ON FUNCTION public.character_copies_taken(text, uuid) FROM public, anon, authenticated;

-- What the store page shows. Never says who owns a character.
CREATE OR REPLACE FUNCTION public.list_limited_characters()
RETURNS TABLE (id text, name text, collection text, price_cents integer, supply integer,
               product_id text, state text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT c.id, c.name, c.collection, c.price_cents, c.supply, c.product_id,
    CASE
      WHEN public.user_owns_character((SELECT auth.uid()), c.id) THEN 'owned'
      WHEN (SELECT count(*) FROM public.character_purchases p
            WHERE p.character_id = c.id AND p.status = 'paid' AND NOT p.is_test) >= c.supply THEN 'sold'
      WHEN public.character_copies_taken(c.id, (SELECT auth.uid())) >= c.supply THEN 'on_hold'
      ELSE 'available'
    END
  FROM public.limited_characters c
  WHERE c.active OR public.user_owns_character((SELECT auth.uid()), c.id)
  ORDER BY c.sort;
$$;
REVOKE ALL ON FUNCTION public.list_limited_characters() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.list_limited_characters() TO authenticated;

-- ------------------------------------------------------------
-- Buying (service role only)
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.reserve_limited_character(
  p_user uuid, p_character text, p_provider text, p_minutes integer)
RETURNS TABLE (result text, purchase_id uuid)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  c public.limited_characters;
  new_id uuid;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.feature_flags WHERE key = 'character_store' AND enabled) THEN
    RETURN QUERY SELECT 'store_closed', NULL::uuid; RETURN;
  END IF;
  -- One buyer's requests run one at a time, so the limits below hold.
  PERFORM pg_advisory_xact_lock(hashtextextended('character_store:' || p_user::text, 0));
  SELECT * INTO c FROM public.limited_characters WHERE id = p_character FOR UPDATE;
  IF NOT FOUND OR NOT c.active THEN RETURN QUERY SELECT 'not_found', NULL::uuid; RETURN; END IF;
  IF public.user_owns_character(p_user, p_character) THEN
    RETURN QUERY SELECT 'already_owned', NULL::uuid; RETURN;
  END IF;
  -- Stops one player from keeping characters on hold without buying.
  IF (SELECT count(*) FROM public.character_purchases
      WHERE user_id = p_user AND status IN ('reserved', 'released')
        AND created_at > now() - interval '1 hour') >= 6 THEN
    RETURN QUERY SELECT 'too_many_tries', NULL::uuid; RETURN;
  END IF;
  IF public.character_copies_taken(p_character, p_user) >= c.supply THEN
    RETURN QUERY SELECT 'unavailable', NULL::uuid; RETURN;
  END IF;
  -- One hold per player at a time.
  UPDATE public.character_purchases SET status = 'released'
  WHERE user_id = p_user AND status = 'reserved';
  INSERT INTO public.character_purchases (character_id, user_id, status, provider, reserved_until)
  VALUES (p_character, p_user, 'reserved', p_provider, now() + make_interval(mins => p_minutes))
  RETURNING id INTO new_id;
  RETURN QUERY SELECT 'reserved', new_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.complete_character_purchase(
  p_user uuid, p_character text, p_provider text, p_store_ref text, p_is_test boolean)
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  c public.limited_characters;
  prev public.character_purchases;
  hold uuid;
  outcome text;
BEGIN
  SELECT * INTO c FROM public.limited_characters WHERE id = p_character FOR UPDATE;
  IF NOT FOUND THEN RETURN 'not_found'; END IF;

  -- Same payment seen before (retry, webhook after the app, or a restore).
  SELECT * INTO prev FROM public.character_purchases
  WHERE provider = p_provider AND store_ref = p_store_ref;
  IF FOUND THEN
    IF prev.status <> 'paid' THEN RETURN prev.status; END IF;
    IF prev.user_id IS NULL AND p_user IS NOT NULL THEN
      UPDATE public.character_purchases SET user_id = p_user WHERE id = prev.id;
      RETURN 'paid';
    END IF;
    RETURN CASE WHEN prev.user_id IS NOT DISTINCT FROM p_user THEN 'paid' ELSE 'other_account' END;
  END IF;

  -- A finished payment beats someone else's hold. Only sold copies block it.
  outcome := 'paid';
  IF NOT p_is_test AND (
    public.user_owns_character(p_user, p_character) AND EXISTS (
      SELECT 1 FROM public.character_purchases
      WHERE user_id = p_user AND character_id = p_character AND status = 'paid' AND NOT is_test)
    OR (SELECT count(*) FROM public.character_purchases
        WHERE character_id = p_character AND status = 'paid' AND NOT is_test) >= c.supply) THEN
    outcome := 'conflict';
  END IF;

  SELECT id INTO hold FROM public.character_purchases
  WHERE user_id = p_user AND character_id = p_character AND provider = p_provider
    AND status IN ('reserved', 'released')
  ORDER BY (status = 'reserved') DESC, created_at DESC LIMIT 1;

  IF hold IS NOT NULL THEN
    UPDATE public.character_purchases
    SET status = outcome, store_ref = p_store_ref, is_test = p_is_test, reserved_until = NULL, paid_at = now()
    WHERE id = hold;
  ELSE
    INSERT INTO public.character_purchases (character_id, user_id, status, provider, store_ref, is_test, paid_at)
    VALUES (p_character, p_user, outcome, p_provider, p_store_ref, p_is_test, now());
  END IF;
  RETURN outcome;
END;
$$;

CREATE OR REPLACE FUNCTION public.void_character_purchase(p_provider text, p_store_ref text)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  p public.character_purchases;
BEGIN
  UPDATE public.character_purchases SET status = 'refunded', refunded_at = now()
  WHERE provider = p_provider AND store_ref = p_store_ref AND status IN ('paid', 'conflict')
  RETURNING * INTO p;
  IF NOT FOUND THEN RETURN false; END IF;
  IF p.user_id IS NOT NULL AND NOT public.user_owns_character(p.user_id, p.character_id) THEN
    UPDATE public.profiles SET icon = 'dog' WHERE id = p.user_id AND icon = p.character_id;
  END IF;
  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.reserve_limited_character(uuid, text, text, integer) FROM public, anon, authenticated;
REVOKE ALL ON FUNCTION public.complete_character_purchase(uuid, text, text, text, boolean) FROM public, anon, authenticated;
REVOKE ALL ON FUNCTION public.void_character_purchase(text, text) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_limited_character(uuid, text, text, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.complete_character_purchase(uuid, text, text, text, boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public.void_character_purchase(text, text) TO service_role;

-- ------------------------------------------------------------
-- Profiles: free characters for everyone, limited ones for owners only
-- ------------------------------------------------------------
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_icon_check;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_icon_check
  CHECK (icon IN ('dog', 'water', 'fire', 'penguin', 'christmas', 'computer',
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
  IF (TG_OP = 'INSERT' OR NEW.icon IS DISTINCT FROM OLD.icon)
     AND EXISTS (SELECT 1 FROM public.limited_characters WHERE id = NEW.icon)
     AND NOT public.user_owns_character(NEW.id, NEW.icon) THEN
    RAISE EXCEPTION 'You do not own this character' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.check_profile_icon() FROM public, anon, authenticated;
DROP TRIGGER IF EXISTS profiles_check_icon ON public.profiles;
CREATE TRIGGER profiles_check_icon
  BEFORE INSERT OR UPDATE OF icon ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.check_profile_icon();
