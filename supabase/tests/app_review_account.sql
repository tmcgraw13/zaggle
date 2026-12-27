-- Run against local Postgres as postgres after make migrate. Fixtures roll back.
BEGIN;
DO $$
DECLARE
  boss uuid := gen_random_uuid();
  reviewer uuid := gen_random_uuid();
  again uuid := gen_random_uuid();
  other uuid := gen_random_uuid();
BEGIN
  DELETE FROM vault.secrets WHERE name = 'zaggle_review_phone';
  UPDATE public.feature_flags SET enabled = false WHERE key = 'app_review_account';
  -- No number set: nobody is affected.
  INSERT INTO auth.users (id, phone) VALUES (boss, '15555559990');
  ASSERT (SELECT banned_until IS NULL FROM auth.users WHERE id = boss);
  INSERT INTO public.admins (user_id) VALUES (boss);

  PERFORM vault.create_secret('+1 (555) 555-9991', 'zaggle_review_phone');
  INSERT INTO auth.users (id, phone) VALUES (reviewer, '15555559991'), (other, '15555559992');
  ASSERT (SELECT banned_until > now() FROM auth.users WHERE id = reviewer), 'starts blocked while off';
  ASSERT (SELECT banned_until IS NULL FROM auth.users WHERE id = other), 'others are not affected';

  -- A player can't flip the flag, an admin can.
  PERFORM set_config('request.jwt.claim.sub', other::text, true);
  SET LOCAL ROLE authenticated;
  UPDATE public.feature_flags SET enabled = true WHERE key = 'app_review_account';
  ASSERT (SELECT NOT enabled FROM public.feature_flags WHERE key = 'app_review_account');
  PERFORM set_config('request.jwt.claim.sub', boss::text, true);
  UPDATE public.feature_flags SET enabled = true WHERE key = 'app_review_account';
  RESET ROLE;
  ASSERT (SELECT banned_until IS NULL FROM auth.users WHERE id = reviewer), 'on lets them in';

  INSERT INTO auth.sessions (id, user_id) VALUES (gen_random_uuid(), reviewer), (gen_random_uuid(), other);
  UPDATE public.feature_flags SET enabled = false WHERE key = 'app_review_account';
  ASSERT (SELECT banned_until > now() FROM auth.users WHERE id = reviewer);
  ASSERT NOT EXISTS (SELECT FROM auth.sessions WHERE user_id = reviewer), 'signed out';
  ASSERT EXISTS (SELECT FROM auth.sessions WHERE user_id = other), 'others stay signed in';
  ASSERT public.is_banned(reviewer) AND public._hidden_from(other, reviewer);

  UPDATE public.feature_flags SET enabled = true WHERE key = 'app_review_account';
  ASSERT NOT public.is_banned(reviewer);
  -- The reviewer deletes the account, then signs in again.
  DELETE FROM auth.users WHERE id = reviewer;
  INSERT INTO auth.users (id, phone) VALUES (again, '15555559991');
  ASSERT (SELECT banned_until IS NULL FROM auth.users WHERE id = again);
  UPDATE public.feature_flags SET enabled = false WHERE key = 'app_review_account';
  ASSERT (SELECT banned_until > now() FROM auth.users WHERE id = again);
END;
$$;
ROLLBACK;
