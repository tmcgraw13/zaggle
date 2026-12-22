-- For Edge Functions only: read one key by id (used by the admin "Test" button).
CREATE OR REPLACE FUNCTION public.get_ai_key(p_key_id uuid)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT s.decrypted_secret
  FROM public.ai_keys k
  JOIN vault.decrypted_secrets s ON s.id = k.vault_secret_id
  WHERE k.id = p_key_id;
$$;
REVOKE ALL ON FUNCTION public.get_ai_key(uuid) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_ai_key(uuid) TO service_role;
