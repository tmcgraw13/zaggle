-- A shared link identifies an inviter, never authorizes access to a run.
INSERT INTO public.feature_flags (key, enabled, description) VALUES
  ('daily_friends', true, 'Daily invitations, The Split, shared streaks and weekly friend rivalries.');

ALTER TABLE public.daily_runs
  ADD COLUMN invite_code uuid UNIQUE DEFAULT gen_random_uuid(),
  ADD COLUMN first_hand text[],
  ADD COLUMN next_hand text[];

-- Record the actual hands around the first accepted word, even after shuffles
-- or automatic swaps. Old rounds with no snapshots still have their words.
CREATE FUNCTION public._capture_split() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  NEW.first_hand := OLD.hand;
  NEW.next_hand := NEW.hand;
  RETURN NEW;
END;
$$;
CREATE TRIGGER capture_split BEFORE UPDATE OF words ON public.daily_runs
FOR EACH ROW WHEN (OLD.words = '[]'::jsonb AND NEW.words <> '[]'::jsonb)
EXECUTE FUNCTION public._capture_split();

CREATE FUNCTION public.daily_friends(p_invite uuid DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  me uuid := auth.uid();
  today date := public.challenge_day();
  -- Allow the daily-play Edge Function's 2500ms last-word grace period.
  cutoff timestamptz := now() - interval '3 seconds';
  mine public.daily_runs;
  invitation jsonb;
  rivals jsonb;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not signed in' USING ERRCODE = '42501'; END IF;
  IF NOT EXISTS (SELECT FROM public.feature_flags WHERE key = 'daily_friends' AND enabled)
    THEN RETURN NULL; END IF;

  SELECT * INTO mine FROM public.daily_runs
    WHERE user_id = me AND challenge_date = today AND deadline <= cutoff;

  SELECT jsonb_build_object('username', p.username, 'expired', r.challenge_date <> today)
    INTO invitation
    FROM public.daily_runs r JOIN public.profiles p ON p.id = r.user_id
    WHERE r.invite_code = p_invite AND r.user_id <> me AND r.deadline <= cutoff
      AND p.username IS NOT NULL AND NOT public._hidden_from(me, p.id)
      AND NOT public._blocked_either_way(me, p.id);

  WITH friends AS (
    SELECT p.id, p.username, p.display_name
    FROM public.friend_ids(me) f(id) JOIN public.profiles p ON p.id = f.id
    WHERE NOT public._hidden_from(me, p.id) AND NOT public._blocked_either_way(me, p.id)
  ), pairs AS (
    SELECT b.user_id, b.challenge_date AS day, a.score AS us, b.score AS them,
      row_number() OVER (PARTITION BY b.user_id ORDER BY b.challenge_date DESC) AS n
    FROM friends f JOIN public.daily_runs b ON b.user_id = f.id
    JOIN public.daily_runs a ON a.user_id = me AND a.challenge_date = b.challenge_date
    WHERE b.challenge_date <= today AND a.deadline <= cutoff AND b.deadline <= cutoff
  ), records AS (
    SELECT user_id,
      count(*) FILTER (WHERE us > them AND day >= public.challenge_week_start(today)) AS wins,
      count(*) FILTER (WHERE us < them AND day >= public.challenge_week_start(today)) AS losses,
      count(*) FILTER (WHERE us = them AND day >= public.challenge_week_start(today)) AS ties,
      -- Yesterday's streak survives until today's challenge closes.
      count(*) FILTER (WHERE day = latest - (n::int - 1) AND latest >= today - 1) AS streak
    FROM (SELECT *, max(day) OVER (PARTITION BY user_id) AS latest FROM pairs) s
    GROUP BY user_id
  )
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'name', f.display_name, 'username', f.username,
    'wins', coalesce(r.wins,0), 'losses', coalesce(r.losses,0),
    'ties', coalesce(r.ties,0), 'streak', coalesce(r.streak,0),
    'finished', d.id IS NOT NULL,
    'split', CASE WHEN mine.id IS NOT NULL AND d.id IS NOT NULL THEN
      jsonb_build_object('score', d.score, 'first', d.first_hand, 'next', d.next_hand,
        'words', (SELECT coalesce(jsonb_agg(
          CASE WHEN public.name_allowed(w->>'word') THEN upper(w->>'word') END ORDER BY i), '[]')
          FROM jsonb_array_elements(d.words) WITH ORDINALITY AS t(w,i))) END
  ) ORDER BY (d.id IS NOT NULL) DESC, r.streak DESC NULLS LAST, f.display_name, f.id), '[]')
  INTO rivals FROM friends f LEFT JOIN records r ON r.user_id = f.id
  LEFT JOIN public.daily_runs d ON d.user_id = f.id AND d.challenge_date = today AND d.deadline <= cutoff;

  RETURN jsonb_build_object('day', today, 'invitation', invitation, 'rivals', rivals,
    'code', mine.invite_code, 'first', mine.first_hand, 'next', mine.next_hand);
END;
$$;

-- First daily cohorts, including historical runs. Do not count a player as
-- missing a return until that entire challenge day has ended.
CREATE FUNCTION public.admin_daily_retention() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  today date := public.challenge_day();
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'admins only' USING ERRCODE = '42501'; END IF;
  RETURN (
    WITH first_runs AS (
      SELECT DISTINCT ON (user_id) user_id, challenge_date AS day, deadline
      FROM public.daily_runs ORDER BY user_id, challenge_date
    ), cohort AS (
      SELECT f.*,
        EXISTS (SELECT FROM public.events e WHERE e.user_id = f.user_id
          AND e.type = 'game_finished' AND e.meta->>'mode' = 'daily'
          AND e.created_at BETWEEN f.deadline - interval '5 seconds' AND f.deadline + interval '5 minutes') AS finished,
        EXISTS (SELECT FROM public.daily_runs d WHERE d.user_id = f.user_id AND d.challenge_date = f.day + 1) AS d1,
        EXISTS (SELECT FROM public.daily_runs d WHERE d.user_id = f.user_id AND d.challenge_date = f.day + 7) AS d7
      FROM first_runs f WHERE day BETWEEN today - 29 AND today
    )
    SELECT jsonb_build_object(
      'profiles', (SELECT count(*) FROM public.profiles p WHERE
        ((p.created_at AT TIME ZONE 'America/New_York') - interval '4 hours')::date BETWEEN today - 29 AND today),
      'activated', (SELECT count(*) FROM public.profiles p WHERE
        ((p.created_at AT TIME ZONE 'America/New_York') - interval '4 hours')::date BETWEEN today - 29 AND today
        AND EXISTS (SELECT FROM public.daily_runs r WHERE r.user_id = p.id)),
      'starts', count(*) FILTER (WHERE deadline + interval '5 minutes' <= now()),
      'finished', count(*) FILTER (WHERE deadline + interval '5 minutes' <= now() AND finished),
      'eligible1', count(*) FILTER (WHERE day + 1 < today),
      'returned1', count(*) FILTER (WHERE day + 1 < today AND d1),
      'eligible7', count(*) FILTER (WHERE day + 7 < today),
      'returned7', count(*) FILTER (WHERE day + 7 < today AND d7)
    ) FROM cohort
  );
END;
$$;
REVOKE ALL ON FUNCTION public.daily_friends(uuid), public.admin_daily_retention() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.daily_friends(uuid), public.admin_daily_retention() TO authenticated;
