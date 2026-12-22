-- ============================================================
-- Zaggle: feature flags for game modes, push notifications (daily reminder
-- + friend nudges), and OpenAI as a second AI provider
-- ============================================================

-- ------------------------------------------------------------
-- Feature flags (players can read flags; only admins change them)
-- ------------------------------------------------------------
INSERT INTO public.feature_flags (key, enabled, description) VALUES
  ('live_games', true,
   'New Game / Join Game: live rooms on the game server. Turn off to launch with the daily challenge and friends only.'),
  ('daily_reminders', false,
   'Push a reminder at 9am (each player''s time zone) when today''s challenge is live and they haven''t played.'),
  ('nudges', false,
   'Let players nudge a friend who hasn''t played today (one push per friend per day).')
ON CONFLICT (key) DO NOTHING;

-- ------------------------------------------------------------
-- Push tokens: one row per device. iOS tokens are APNs device tokens,
-- Android tokens are FCM registration tokens.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.push_tokens (
  token       text PRIMARY KEY,
  user_id     uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  platform    text NOT NULL CHECK (platform IN ('ios', 'android')),
  apns_env    text CHECK (apns_env IN ('sandbox', 'production')),
  tz          text NOT NULL DEFAULT 'America/New_York',
  updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS push_tokens_user ON public.push_tokens (user_id);

-- One reminder per player per kind per challenge day.
CREATE TABLE IF NOT EXISTS public.notification_log (
  user_id  uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  kind     text NOT NULL,
  day      date NOT NULL,
  sent_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, kind, day)
);

-- One nudge per sender → friend per challenge day.
CREATE TABLE IF NOT EXISTS public.nudges (
  from_user  uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  to_user    uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  day        date NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (from_user, to_user, day)
);

ALTER TABLE public.push_tokens      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nudges           ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.push_tokens, public.notification_log, public.nudges FROM authenticated, anon;

CREATE OR REPLACE FUNCTION public.register_push_token(p_token text, p_platform text, p_tz text, p_apns_env text DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  zone text := CASE WHEN EXISTS (SELECT 1 FROM pg_catalog.pg_timezone_names WHERE name = p_tz)
                    THEN p_tz ELSE 'America/New_York' END;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not signed in' USING ERRCODE = '42501'; END IF;
  IF p_token IS NULL OR length(p_token) < 20 OR length(p_token) > 4096 THEN
    RAISE EXCEPTION 'bad token' USING ERRCODE = '22023';
  END IF;
  -- A device that changes hands moves to the new account.
  INSERT INTO public.push_tokens (token, user_id, platform, apns_env, tz, updated_at)
  VALUES (p_token, auth.uid(), p_platform, CASE WHEN p_platform = 'ios' THEN coalesce(p_apns_env, 'production') END, zone, now())
  ON CONFLICT (token) DO UPDATE
    SET user_id = EXCLUDED.user_id, platform = EXCLUDED.platform, apns_env = EXCLUDED.apns_env,
        tz = EXCLUDED.tz, updated_at = now();
END;
$$;

CREATE OR REPLACE FUNCTION public.unregister_push_token(p_token text)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  DELETE FROM public.push_tokens WHERE token = p_token AND user_id = auth.uid();
$$;

REVOKE ALL ON FUNCTION public.register_push_token(text, text, text, text), public.unregister_push_token(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.register_push_token(text, text, text, text), public.unregister_push_token(text) TO authenticated;

-- ------------------------------------------------------------
-- For the notify Edge Function (service role only)
-- ------------------------------------------------------------

-- Claims this hour's daily reminders: players whose local time is 9am,
-- haven't played today's (approved) challenge and haven't been reminded.
-- Logging happens here, so running it twice in an hour sends nothing new.
CREATE OR REPLACE FUNCTION public.claim_daily_reminders(p_hour integer DEFAULT 9)
RETURNS TABLE (user_id uuid, token text, platform text, apns_env text, friends_played integer)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  today date := public.challenge_day();
BEGIN
  IF NOT coalesce((SELECT enabled FROM public.feature_flags WHERE key = 'daily_reminders'), false)
     OR NOT EXISTS (SELECT 1 FROM public.daily_challenges WHERE challenge_date = today AND status = 'approved') THEN
    RETURN;
  END IF;

  RETURN QUERY
  WITH due AS (
    SELECT DISTINCT t.user_id
    FROM public.push_tokens t
    WHERE extract(hour FROM (now() AT TIME ZONE t.tz)) = p_hour
      AND NOT EXISTS (SELECT 1 FROM public.daily_runs r WHERE r.user_id = t.user_id AND r.challenge_date = today)
  ), claimed AS (
    INSERT INTO public.notification_log (user_id, kind, day)
    SELECT d.user_id, 'daily_reminder', today FROM due d
    ON CONFLICT DO NOTHING
    RETURNING notification_log.user_id
  )
  SELECT t.user_id, t.token, t.platform, t.apns_env,
         (SELECT count(*)::int FROM public.friend_ids(t.user_id) AS f(id)
          JOIN public.daily_runs r ON r.user_id = f.id AND r.challenge_date = today)
  FROM claimed c
  JOIN public.push_tokens t ON t.user_id = c.user_id;
END;
$$;

-- Records a nudge if allowed and returns the friend's devices.
-- result: 'ok' | 'disabled' | 'not_friends' | 'already_played' | 'already_nudged'
CREATE OR REPLACE FUNCTION public.claim_nudge(p_from uuid, p_to uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  today date := public.challenge_day();
BEGIN
  IF NOT coalesce((SELECT enabled FROM public.feature_flags WHERE key = 'nudges'), false) THEN
    RETURN jsonb_build_object('result', 'disabled');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.friendships
                 WHERE user_a = least(p_from, p_to) AND user_b = greatest(p_from, p_to)) THEN
    RETURN jsonb_build_object('result', 'not_friends');
  END IF;
  IF EXISTS (SELECT 1 FROM public.daily_runs WHERE user_id = p_to AND challenge_date = today) THEN
    RETURN jsonb_build_object('result', 'already_played');
  END IF;
  INSERT INTO public.nudges (from_user, to_user, day) VALUES (p_from, p_to, today) ON CONFLICT DO NOTHING;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('result', 'already_nudged');
  END IF;
  RETURN jsonb_build_object(
    'result', 'ok',
    'from_name', (SELECT display_name FROM public.profiles WHERE id = p_from),
    'tokens', coalesce((SELECT jsonb_agg(jsonb_build_object('token', token, 'platform', platform, 'apns_env', apns_env))
                        FROM public.push_tokens WHERE user_id = p_to), '[]'::jsonb)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.forget_push_token(p_token text, p_apns_env text DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF p_apns_env IS NULL THEN
    DELETE FROM public.push_tokens WHERE token = p_token;
  ELSE
    UPDATE public.push_tokens SET apns_env = p_apns_env WHERE token = p_token;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.claim_daily_reminders(integer), public.claim_nudge(uuid, uuid),
                       public.forget_push_token(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_daily_reminders(integer), public.claim_nudge(uuid, uuid),
                          public.forget_push_token(text, text) TO service_role;

-- Friends list gains "I nudged them today".
DROP FUNCTION IF EXISTS public.my_friends();
CREATE FUNCTION public.my_friends()
RETURNS TABLE (user_id uuid, display_name text, username text, icon text,
               today_score integer, played_today boolean, week_score integer, streak integer,
               nudged_today boolean)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  WITH d AS (SELECT public.challenge_day() AS today)
  SELECT p.id, p.display_name, p.username, p.icon,
         coalesce(t.score, 0), t.id IS NOT NULL,
         coalesce((SELECT sum(w.score)::int FROM public.daily_runs w
                   WHERE w.user_id = p.id
                     AND w.challenge_date BETWEEN public.challenge_week_start(d.today) AND d.today), 0),
         public.daily_streak(p.id),
         EXISTS (SELECT 1 FROM public.nudges n WHERE n.from_user = auth.uid() AND n.to_user = p.id AND n.day = d.today)
  FROM d
  CROSS JOIN public.friend_ids(auth.uid()) AS f(id)
  JOIN public.profiles p ON p.id = f.id
  LEFT JOIN public.daily_runs t ON t.user_id = p.id AND t.challenge_date = d.today
  ORDER BY 7 DESC, p.display_name;
$$;
REVOKE ALL ON FUNCTION public.my_friends() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_friends() TO authenticated;

-- Hourly reminder run (same Vault secrets as the 4am drop).
SELECT cron.unschedule('daily-reminders')
WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'daily-reminders');
SELECT cron.schedule(
  'daily-reminders',
  '0 * * * *',
  $$
  SELECT net.http_post(
    url := (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'zaggle_functions_url') || '/notify',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'zaggle_cron_secret')
    ),
    body := '{"action":"daily_reminders"}'::jsonb,
    timeout_milliseconds := 60000
  );
  $$
);

-- ------------------------------------------------------------
-- OpenAI as a second provider
-- ------------------------------------------------------------
ALTER TABLE public.ai_keys DROP CONSTRAINT IF EXISTS ai_keys_provider_check;
ALTER TABLE public.ai_keys ADD CONSTRAINT ai_keys_provider_check CHECK (provider IN ('anthropic', 'openai'));

-- Models and their prices (USD per million tokens). Admins add OpenAI models
-- here with the prices on their account, so logged costs match the bill.
CREATE TABLE IF NOT EXISTS public.ai_models (
  model          text PRIMARY KEY CHECK (model ~ '^[A-Za-z0-9._:-]{2,80}$'),
  provider       text NOT NULL CHECK (provider IN ('anthropic', 'openai')),
  label          text NOT NULL CHECK (char_length(btrim(label)) BETWEEN 1 AND 40),
  input_usd      numeric NOT NULL DEFAULT 0 CHECK (input_usd >= 0),
  output_usd     numeric NOT NULL DEFAULT 0 CHECK (output_usd >= 0),
  cache_read_usd numeric NOT NULL DEFAULT 0 CHECK (cache_read_usd >= 0),
  selectable     boolean NOT NULL DEFAULT true,   -- false: priced for logging only (fallback models)
  created_at     timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.ai_models (model, provider, label, input_usd, output_usd, cache_read_usd, selectable) VALUES
  ('claude-opus-5-5',   'anthropic', 'Claude Opus 5.5',   4,   20,  0.2,  true),
  ('claude-sonnet-5-5', 'anthropic', 'Claude Sonnet 5.5', 2,   10,  0.1,  true),
  ('claude-haiku-5-5',  'anthropic', 'Claude Haiku 5.5',  0.1, 0.5, 0.01, true),
  ('claude-opus-5',     'anthropic', 'Claude Opus 5',     5,   25,  0.5,  false),
  ('claude-opus-4-8',   'anthropic', 'Claude Opus 4.8',   5,   25,  0.5,  false),
  ('claude-sonnet-5',   'anthropic', 'Claude Sonnet 5',   2,   10,  0.2,  false)
ON CONFLICT (model) DO NOTHING;

ALTER TABLE public.ai_models ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ai_models FROM anon, authenticated;
DROP POLICY IF EXISTS "Admins manage AI models" ON public.ai_models;
CREATE POLICY "Admins manage AI models" ON public.ai_models FOR ALL TO authenticated
  USING ((SELECT public.is_admin())) WITH CHECK ((SELECT public.is_admin()));
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ai_models TO authenticated;

-- Features pick any model in the table (was a fixed list of three).
ALTER TABLE public.ai_features DROP CONSTRAINT IF EXISTS ai_features_model_check;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ai_features_model_fkey') THEN
    ALTER TABLE public.ai_features
      ADD CONSTRAINT ai_features_model_fkey FOREIGN KEY (model) REFERENCES public.ai_models (model) ON UPDATE CASCADE;
  END IF;
END $$;

-- Keys now say which provider they're for.
DROP FUNCTION IF EXISTS public.admin_add_ai_key(text, text);
CREATE OR REPLACE FUNCTION public.admin_add_ai_key(p_label text, p_secret text, p_provider text DEFAULT 'anthropic')
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  secret_id uuid;
  new_id uuid;
  trimmed text := btrim(p_secret);
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'admin only' USING ERRCODE = '42501';
  END IF;
  IF p_provider = 'anthropic' AND trimmed !~ '^sk-ant-[A-Za-z0-9_-]{20,}$' THEN
    RAISE EXCEPTION 'That doesn''t look like an Anthropic API key (sk-ant-...)' USING ERRCODE = '22023';
  ELSIF p_provider = 'openai' AND (trimmed !~ '^sk-[A-Za-z0-9_-]{20,}$' OR trimmed ~ '^sk-ant-') THEN
    RAISE EXCEPTION 'That doesn''t look like an OpenAI API key (sk-...)' USING ERRCODE = '22023';
  ELSIF p_provider NOT IN ('anthropic', 'openai') THEN
    RAISE EXCEPTION 'Unknown provider %', p_provider USING ERRCODE = '22023';
  END IF;

  new_id := gen_random_uuid();
  secret_id := vault.create_secret(trimmed, 'zaggle_ai_key_' || new_id::text,
                                   initcap(p_provider) || ' key: ' || btrim(p_label));
  INSERT INTO public.ai_keys (id, label, provider, key_hint, vault_secret_id)
  VALUES (new_id, btrim(p_label), p_provider, '…' || right(trimmed, 4), secret_id);

  -- First key of a provider becomes the default for that provider's features with none.
  UPDATE public.ai_features f SET key_id = new_id
  FROM public.ai_models m
  WHERE f.key_id IS NULL AND m.model = f.model AND m.provider = p_provider;
  RETURN new_id;
END;
$$;
REVOKE ALL ON FUNCTION public.admin_add_ai_key(text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_add_ai_key(text, text, text) TO authenticated;

-- Config now carries the provider and the model's prices.
CREATE OR REPLACE FUNCTION public.get_ai_config(p_feature text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  f public.ai_features%ROWTYPE;
  k public.ai_keys%ROWTYPE;
  m public.ai_models%ROWTYPE;
  secret text;
BEGIN
  IF NOT coalesce((SELECT enabled FROM public.feature_flags WHERE key = 'ai_enabled'), false) THEN
    RETURN jsonb_build_object('ready', false, 'reason', 'AI is switched off');
  END IF;
  SELECT * INTO f FROM public.ai_features WHERE feature = p_feature;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ready', false, 'reason', 'Unknown AI feature ' || p_feature);
  END IF;
  IF NOT f.enabled THEN
    RETURN jsonb_build_object('ready', false, 'reason', f.label || ' is switched off');
  END IF;
  SELECT * INTO m FROM public.ai_models WHERE model = f.model;

  IF f.key_id IS NOT NULL THEN
    SELECT * INTO k FROM public.ai_keys WHERE id = f.key_id;
    IF NOT k.enabled THEN
      RETURN jsonb_build_object('ready', false, 'reason', 'Key "' || k.label || '" is disabled');
    END IF;
    IF k.provider <> m.provider THEN
      RETURN jsonb_build_object('ready', false, 'reason',
        m.label || ' is a ' || m.provider || ' model but key "' || k.label || '" is ' || k.provider);
    END IF;
    SELECT decrypted_secret INTO secret FROM vault.decrypted_secrets WHERE id = k.vault_secret_id;
  END IF;

  -- No key assigned: the function falls back to its own ANTHROPIC_API_KEY /
  -- OPENAI_API_KEY secret for the model's provider.
  RETURN jsonb_build_object(
    'ready', true, 'provider', m.provider, 'model', f.model, 'key_id', f.key_id, 'api_key', secret,
    'prices', jsonb_build_object('input', m.input_usd, 'output', m.output_usd, 'cache_read', m.cache_read_usd)
  );
END;
$$;
REVOKE ALL ON FUNCTION public.get_ai_config(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_ai_config(text) TO service_role;
