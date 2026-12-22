-- ============================================================
-- Zaggle: readable "model doesn't match key" message in get_ai_config
-- ============================================================

CREATE OR REPLACE FUNCTION public._provider_name(p text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT CASE p WHEN 'openai' THEN 'OpenAI' WHEN 'anthropic' THEN 'Anthropic' ELSE p END;
$$;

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
        m.label || ' needs ' || public._provider_name(m.provider) || ' but key "' || k.label || '" is for '
        || public._provider_name(k.provider));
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
