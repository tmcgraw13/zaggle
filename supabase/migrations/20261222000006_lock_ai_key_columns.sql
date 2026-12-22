-- Supabase grants every table to `authenticated` by default, which overrode the
-- column-level grants in the AI keys migration. Reset to exactly the columns
-- the admin panel needs; vault_secret_id stays server-side only.
REVOKE ALL ON public.ai_keys FROM anon, authenticated;
GRANT SELECT (id, label, provider, key_hint, enabled, last_checked_at, last_check_ok, last_check_note, created_at)
  ON public.ai_keys TO authenticated;
GRANT UPDATE (label, enabled) ON public.ai_keys TO authenticated;

REVOKE ALL ON public.ai_features FROM anon, authenticated;
GRANT SELECT ON public.ai_features TO authenticated;
GRANT UPDATE (enabled, key_id, model) ON public.ai_features TO authenticated;

REVOKE ALL ON public.ai_usage FROM anon, authenticated;
GRANT SELECT ON public.ai_usage TO authenticated;
