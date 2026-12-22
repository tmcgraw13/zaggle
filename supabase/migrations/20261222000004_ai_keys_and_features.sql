-- ============================================================
-- Zaggle: AI keys (stored in Vault) and per-feature AI settings
-- ============================================================
-- Admins add Anthropic API keys from the admin panel. The key itself goes into
-- Supabase Vault (encrypted at rest); public.ai_keys only keeps a label and
-- the last 4 characters. Nothing the app can call ever returns a full key:
-- only Edge Functions (service role) can read one, through get_ai_config().
--
-- Each AI feature (daily challenge review, 1v1 battles, ...) picks its own key
-- and model and can be switched off on its own. The global `ai_enabled` flag
-- still overrides everything.

CREATE TABLE IF NOT EXISTS public.ai_keys (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  label           text NOT NULL CHECK (char_length(btrim(label)) BETWEEN 1 AND 40),
  provider        text NOT NULL DEFAULT 'anthropic' CHECK (provider IN ('anthropic')),
  key_hint        text NOT NULL,                 -- "…AbCd"
  vault_secret_id uuid NOT NULL,
  enabled         boolean NOT NULL DEFAULT true,
  last_checked_at timestamptz,
  last_check_ok   boolean,
  last_check_note text,
  created_at      timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.ai_keys ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins can see AI keys" ON public.ai_keys;
CREATE POLICY "Admins can see AI keys"
  ON public.ai_keys FOR SELECT TO authenticated USING ((SELECT public.is_admin()));
DROP POLICY IF EXISTS "Admins can edit AI keys" ON public.ai_keys;
CREATE POLICY "Admins can edit AI keys"
  ON public.ai_keys FOR UPDATE TO authenticated
  USING ((SELECT public.is_admin())) WITH CHECK ((SELECT public.is_admin()));

-- vault_secret_id is deliberately not readable from the app.
GRANT SELECT (id, label, provider, key_hint, enabled, last_checked_at, last_check_ok, last_check_note, created_at)
  ON public.ai_keys TO authenticated;
GRANT UPDATE (label, enabled) ON public.ai_keys TO authenticated;

-- ------------------------------------------------------------
-- Per-feature settings
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.ai_features (
  feature     text PRIMARY KEY,
  label       text NOT NULL,
  description text NOT NULL DEFAULT '',
  enabled     boolean NOT NULL DEFAULT true,
  key_id      uuid REFERENCES public.ai_keys (id) ON DELETE SET NULL,
  model       text NOT NULL DEFAULT 'claude-opus-5-5'
              CHECK (model IN ('claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5')),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.ai_features ENABLE ROW LEVEL SECURITY;

DROP TRIGGER IF EXISTS ai_features_set_updated_at ON public.ai_features;
CREATE TRIGGER ai_features_set_updated_at
  BEFORE UPDATE ON public.ai_features
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP POLICY IF EXISTS "Admins can see AI features" ON public.ai_features;
CREATE POLICY "Admins can see AI features"
  ON public.ai_features FOR SELECT TO authenticated USING ((SELECT public.is_admin()));
DROP POLICY IF EXISTS "Admins can edit AI features" ON public.ai_features;
CREATE POLICY "Admins can edit AI features"
  ON public.ai_features FOR UPDATE TO authenticated
  USING ((SELECT public.is_admin())) WITH CHECK ((SELECT public.is_admin()));

GRANT SELECT ON public.ai_features TO authenticated;
GRANT UPDATE (enabled, key_id, model) ON public.ai_features TO authenticated;

INSERT INTO public.ai_features (feature, label, description, enabled) VALUES
  ('daily_challenge_review', 'Daily challenge review',
   'One call at midnight: Claude checks 3 letter sets and picks the best clean one.', true),
  ('battle', '1v1 battles',
   'Reserved for word battles (not built yet).', false)
ON CONFLICT (feature) DO NOTHING;

-- Track which key each call used
ALTER TABLE public.ai_usage ADD COLUMN IF NOT EXISTS key_id uuid REFERENCES public.ai_keys (id) ON DELETE SET NULL;

-- ------------------------------------------------------------
-- Admin RPCs: add / delete keys (they touch Vault, so they run as definer)
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_add_ai_key(p_label text, p_secret text)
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
  IF trimmed !~ '^sk-ant-[A-Za-z0-9_-]{20,}$' THEN
    RAISE EXCEPTION 'That doesn''t look like an Anthropic API key (sk-ant-...)' USING ERRCODE = '22023';
  END IF;

  new_id := gen_random_uuid();
  secret_id := vault.create_secret(trimmed, 'zaggle_ai_key_' || new_id::text, 'Anthropic key: ' || btrim(p_label));
  INSERT INTO public.ai_keys (id, label, key_hint, vault_secret_id)
  VALUES (new_id, btrim(p_label), '…' || right(trimmed, 4), secret_id);

  -- First key added becomes the default for features that have none.
  UPDATE public.ai_features SET key_id = new_id WHERE key_id IS NULL;
  RETURN new_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_delete_ai_key(p_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  secret_id uuid;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'admin only' USING ERRCODE = '42501';
  END IF;
  SELECT vault_secret_id INTO secret_id FROM public.ai_keys WHERE id = p_id;
  DELETE FROM public.ai_keys WHERE id = p_id;          -- features fall back to "no key"
  DELETE FROM vault.secrets WHERE id = secret_id;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_add_ai_key(text, text) FROM public, anon;
REVOKE ALL ON FUNCTION public.admin_delete_ai_key(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.admin_add_ai_key(text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_delete_ai_key(uuid) TO authenticated;

-- ------------------------------------------------------------
-- For Edge Functions only: what to use for a feature, right now.
-- Returns ready=false (with a reason) instead of a key when anything is off.
-- ------------------------------------------------------------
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

  IF f.key_id IS NOT NULL THEN
    SELECT * INTO k FROM public.ai_keys WHERE id = f.key_id;
    IF NOT k.enabled THEN
      RETURN jsonb_build_object('ready', false, 'reason', 'Key "' || k.label || '" is disabled');
    END IF;
    SELECT decrypted_secret INTO secret FROM vault.decrypted_secrets WHERE id = k.vault_secret_id;
  END IF;

  -- No key assigned: the function falls back to its ANTHROPIC_API_KEY secret.
  RETURN jsonb_build_object('ready', true, 'model', f.model, 'key_id', f.key_id, 'api_key', secret);
END;
$$;

REVOKE ALL ON FUNCTION public.get_ai_config(text) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_ai_config(text) TO service_role;

-- Monthly usage per key, for the admin panel
CREATE OR REPLACE FUNCTION public.admin_ai_key_usage()
RETURNS TABLE (key_id uuid, calls bigint, cost_usd numeric)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'admin only' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
    SELECT u.key_id, count(*), coalesce(sum(u.cost_usd), 0)
    FROM public.ai_usage u
    WHERE u.created_at >= date_trunc('month', now())
    GROUP BY u.key_id;
END;
$$;
REVOKE ALL ON FUNCTION public.admin_ai_key_usage() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.admin_ai_key_usage() TO authenticated;
