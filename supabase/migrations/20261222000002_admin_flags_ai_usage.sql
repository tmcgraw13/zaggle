-- ============================================================
-- Zaggle: admin, feature flags, activity, AI usage, daily challenges
-- ============================================================

-- ------------------------------------------------------------
-- Admins. Rows are added by hand (`make admin-grant PHONE=...`),
-- never from the app: there is no INSERT policy.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.admins (
  user_id    uuid PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.admins ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (SELECT 1 FROM public.admins WHERE user_id = (SELECT auth.uid()));
$$;
REVOKE ALL ON FUNCTION public.is_admin() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;

DROP POLICY IF EXISTS "Admins can see the admin list" ON public.admins;
CREATE POLICY "Admins can see the admin list"
  ON public.admins FOR SELECT TO authenticated
  USING ((SELECT public.is_admin()));
GRANT SELECT ON public.admins TO authenticated;

-- ------------------------------------------------------------
-- Feature flags. Everyone signed in can read them (the app needs
-- to know what's on); only admins can flip them.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.feature_flags (
  key         text PRIMARY KEY CHECK (key ~ '^[a-z][a-z0-9_]*$'),
  enabled     boolean NOT NULL DEFAULT false,
  description text NOT NULL DEFAULT '',
  updated_at  timestamptz NOT NULL DEFAULT now(),
  updated_by  uuid REFERENCES auth.users (id) ON DELETE SET NULL
);
ALTER TABLE public.feature_flags ENABLE ROW LEVEL SECURITY;

DROP TRIGGER IF EXISTS feature_flags_set_updated_at ON public.feature_flags;
CREATE TRIGGER feature_flags_set_updated_at
  BEFORE UPDATE ON public.feature_flags
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP POLICY IF EXISTS "Signed-in players can read flags" ON public.feature_flags;
CREATE POLICY "Signed-in players can read flags"
  ON public.feature_flags FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS "Admins can change flags" ON public.feature_flags;
CREATE POLICY "Admins can change flags"
  ON public.feature_flags FOR UPDATE TO authenticated
  USING ((SELECT public.is_admin()))
  WITH CHECK ((SELECT public.is_admin()));

GRANT SELECT, UPDATE (enabled, updated_by) ON public.feature_flags TO authenticated;

INSERT INTO public.feature_flags (key, enabled, description) VALUES
  ('ai_enabled', false,
   'Master switch for every Claude call. When off, daily challenges wait for you to approve them by hand.')
ON CONFLICT (key) DO NOTHING;

-- ------------------------------------------------------------
-- Activity events, for daily active players and games played.
-- Players can only write their own events and can't read any.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.events (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id    uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users (id) ON DELETE CASCADE,
  type       text NOT NULL CHECK (type IN ('app_open', 'game_finished')),
  meta       jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS events_created_at_idx ON public.events (created_at);
CREATE INDEX IF NOT EXISTS events_user_idx ON public.events (user_id, created_at);
ALTER TABLE public.events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Players log their own events" ON public.events;
CREATE POLICY "Players log their own events"
  ON public.events FOR INSERT TO authenticated
  WITH CHECK ((SELECT auth.uid()) = user_id);

GRANT INSERT (type, meta) ON public.events TO authenticated;

-- ------------------------------------------------------------
-- AI usage: one row per Claude call, written only by Edge
-- Functions (service role). Admins can read it.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.ai_usage (
  id                 bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  created_at         timestamptz NOT NULL DEFAULT now(),
  feature            text NOT NULL,           -- e.g. 'daily_challenge_review'
  model              text,                    -- model that actually served the call
  input_tokens       integer NOT NULL DEFAULT 0,
  output_tokens      integer NOT NULL DEFAULT 0,
  cache_read_tokens  integer NOT NULL DEFAULT 0,
  cost_usd           numeric(10, 6) NOT NULL DEFAULT 0,
  status             text NOT NULL CHECK (status IN ('ok', 'refused', 'error', 'skipped')),
  error              text,
  latency_ms         integer,
  triggered_by       uuid REFERENCES auth.users (id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS ai_usage_created_at_idx ON public.ai_usage (created_at);
ALTER TABLE public.ai_usage ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins can read AI usage" ON public.ai_usage;
CREATE POLICY "Admins can read AI usage"
  ON public.ai_usage FOR SELECT TO authenticated
  USING ((SELECT public.is_admin()));
GRANT SELECT ON public.ai_usage TO authenticated;

-- ------------------------------------------------------------
-- Daily challenges. Everyone gets the same letters for a date.
-- Players will only ever see 'approved' rows; drafts are admin-only.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.daily_challenges (
  challenge_date date PRIMARY KEY,
  letters        text NOT NULL CHECK (letters ~ '^[A-Z_]+$'),
  status         text NOT NULL DEFAULT 'pending'
                 CHECK (status IN ('pending', 'needs_attention', 'approved', 'rejected')),
  ai_review      jsonb,          -- Claude's verdict, issues and notes
  reviewed_by    text,           -- 'ai' or 'admin'
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.daily_challenges ENABLE ROW LEVEL SECURITY;

DROP TRIGGER IF EXISTS daily_challenges_set_updated_at ON public.daily_challenges;
CREATE TRIGGER daily_challenges_set_updated_at
  BEFORE UPDATE ON public.daily_challenges
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP POLICY IF EXISTS "Players see approved challenges" ON public.daily_challenges;
CREATE POLICY "Players see approved challenges"
  ON public.daily_challenges FOR SELECT TO authenticated
  USING (status = 'approved' OR (SELECT public.is_admin()));

DROP POLICY IF EXISTS "Admins review challenges" ON public.daily_challenges;
CREATE POLICY "Admins review challenges"
  ON public.daily_challenges FOR UPDATE TO authenticated
  USING ((SELECT public.is_admin()))
  WITH CHECK ((SELECT public.is_admin()));

GRANT SELECT, UPDATE (status, reviewed_by) ON public.daily_challenges TO authenticated;

-- ------------------------------------------------------------
-- One call for the admin dashboard. Raises for non-admins.
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_dashboard(days integer DEFAULT 30)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  since date := (now() AT TIME ZONE 'utc')::date - (days - 1);
  result jsonb;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'admin only' USING ERRCODE = '42501';
  END IF;

  WITH day_series AS (
    SELECT generate_series(since, (now() AT TIME ZONE 'utc')::date, interval '1 day')::date AS day
  ),
  signups AS (
    SELECT (created_at AT TIME ZONE 'utc')::date AS day, count(*) AS n
    FROM auth.users WHERE created_at >= since GROUP BY 1
  ),
  active AS (
    SELECT (created_at AT TIME ZONE 'utc')::date AS day, count(DISTINCT user_id) AS n
    FROM public.events WHERE created_at >= since GROUP BY 1
  ),
  games AS (
    SELECT (created_at AT TIME ZONE 'utc')::date AS day, count(*) AS n
    FROM public.events WHERE type = 'game_finished' AND created_at >= since GROUP BY 1
  ),
  ai AS (
    SELECT (created_at AT TIME ZONE 'utc')::date AS day, count(*) AS calls,
           sum(cost_usd) AS cost, sum(input_tokens) AS input_tokens, sum(output_tokens) AS output_tokens
    FROM public.ai_usage WHERE created_at >= since GROUP BY 1
  )
  SELECT jsonb_build_object(
    'totals', jsonb_build_object(
      'players',          (SELECT count(*) FROM auth.users),
      'with_profile',     (SELECT count(*) FROM public.profiles),
      'new_today',        (SELECT count(*) FROM auth.users WHERE created_at >= date_trunc('day', now())),
      'new_7d',           (SELECT count(*) FROM auth.users WHERE created_at >= now() - interval '7 days'),
      'active_today',     (SELECT count(DISTINCT user_id) FROM public.events WHERE created_at >= date_trunc('day', now())),
      'active_7d',        (SELECT count(DISTINCT user_id) FROM public.events WHERE created_at >= now() - interval '7 days'),
      'games_7d',         (SELECT count(*) FROM public.events WHERE type = 'game_finished' AND created_at >= now() - interval '7 days'),
      'ai_calls_month',   (SELECT count(*) FROM public.ai_usage WHERE created_at >= date_trunc('month', now())),
      'ai_cost_month',    (SELECT coalesce(sum(cost_usd), 0) FROM public.ai_usage WHERE created_at >= date_trunc('month', now()))
    ),
    'daily', (
      SELECT jsonb_agg(jsonb_build_object(
        'day', d.day,
        'signups', coalesce(s.n, 0),
        'active', coalesce(a.n, 0),
        'games', coalesce(g.n, 0),
        'ai_calls', coalesce(ai.calls, 0),
        'ai_cost', coalesce(ai.cost, 0)
      ) ORDER BY d.day)
      FROM day_series d
      LEFT JOIN signups s ON s.day = d.day
      LEFT JOIN active a ON a.day = d.day
      LEFT JOIN games g ON g.day = d.day
      LEFT JOIN ai ON ai.day = d.day
    ),
    'recent_players', (
      SELECT coalesce(jsonb_agg(r ORDER BY r.created_at DESC), '[]'::jsonb) FROM (
        SELECT p.display_name, p.icon, p.created_at
        FROM public.profiles p ORDER BY p.created_at DESC LIMIT 10
      ) r
    ),
    'recent_ai', (
      SELECT coalesce(jsonb_agg(r ORDER BY r.created_at DESC), '[]'::jsonb) FROM (
        SELECT created_at, feature, model, input_tokens, output_tokens, cost_usd, status, error, latency_ms
        FROM public.ai_usage ORDER BY created_at DESC LIMIT 15
      ) r
    )
  ) INTO result;

  RETURN result;
END;
$$;
REVOKE ALL ON FUNCTION public.admin_dashboard(integer) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.admin_dashboard(integer) TO authenticated;
