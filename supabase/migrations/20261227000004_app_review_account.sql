-- ============================================================
-- Zaggle: a sign-in for App Review that admins can switch off
-- ============================================================
-- Apple and Google reviewers sign in with a Supabase test phone number and a
-- fixed code. The app_review_account flag decides whether that account works:
--   on   it signs in and plays like any other player
--   off  its sessions end, it can't sign in, and other players can't see it
-- The number is kept in Vault (zaggle_review_phone, digits only), never in a
-- public table. Set it with `make review-account-prod`. Matching by number, not
-- user ID, keeps this working after a reviewer tries "Delete account".

INSERT INTO public.feature_flags (key, enabled, description) VALUES
  ('app_review_account', false,
   'Lets App Store and Google Play reviewers sign in with the test number. Turn it on before you submit, off once the app is approved.')
ON CONFLICT (key) DO NOTHING;

CREATE OR REPLACE FUNCTION public._review_phone()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT nullif(regexp_replace(decrypted_secret, '\D', '', 'g'), '')
  FROM vault.decrypted_secrets WHERE name = 'zaggle_review_phone';
$$;
REVOKE ALL ON FUNCTION public._review_phone() FROM PUBLIC, anon, authenticated;

-- Make the account match the flag. Safe to repeat.
CREATE OR REPLACE FUNCTION public._sync_review_account()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  reviewer uuid := (SELECT id FROM auth.users WHERE phone = public._review_phone());
  is_on boolean := coalesce((SELECT enabled FROM public.feature_flags WHERE key = 'app_review_account'), false);
BEGIN
  IF reviewer IS NULL THEN RETURN; END IF;
  IF is_on THEN
    UPDATE auth.users SET banned_until = NULL WHERE id = reviewer;
    DELETE FROM public.banned_players WHERE user_id = reviewer AND reason = 'app_review_account is off';
  ELSE
    UPDATE auth.users SET banned_until = now() + interval '100 years' WHERE id = reviewer;
    DELETE FROM auth.sessions WHERE user_id = reviewer;
    -- Also hides them from players and stops play on a token that hasn't expired yet.
    INSERT INTO public.banned_players (user_id, reason)
    VALUES (reviewer, 'app_review_account is off') ON CONFLICT DO NOTHING;
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public._sync_review_account() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public._review_flag_changed()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM public._sync_review_account();
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public._review_flag_changed() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS feature_flags_review_account ON public.feature_flags;
CREATE TRIGGER feature_flags_review_account
  AFTER UPDATE OF enabled ON public.feature_flags
  FOR EACH ROW WHEN (NEW.key = 'app_review_account')
  EXECUTE FUNCTION public._review_flag_changed();

-- The account is created by the first sign-in, and again after a deletion.
-- While the flag is off, it starts out blocked.
CREATE OR REPLACE FUNCTION public._block_new_review_account()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.phone = public._review_phone()
     AND NOT coalesce((SELECT enabled FROM public.feature_flags WHERE key = 'app_review_account'), false) THEN
    NEW.banned_until := now() + interval '100 years';
  END IF;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  -- Never let this get in the way of a real player signing up.
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public._block_new_review_account() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS block_new_review_account ON auth.users;
CREATE TRIGGER block_new_review_account
  BEFORE INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public._block_new_review_account();
