-- Remember the last test of each provider's Edge Function secret
-- (ANTHROPIC_API_KEY / OPENAI_API_KEY). Those keys have no ai_keys row, so the
-- admin panel used to forget the result on reload.
-- key_hint is the tested key's last 4 characters: when the secret is replaced,
-- the hint stops matching and the old result is ignored.
CREATE TABLE IF NOT EXISTS public.ai_secret_checks (
  provider        text PRIMARY KEY CHECK (provider IN ('anthropic', 'openai')),
  key_hint        text NOT NULL,
  last_checked_at timestamptz NOT NULL DEFAULT now(),
  last_check_ok   boolean NOT NULL,
  last_check_note text
);
ALTER TABLE public.ai_secret_checks ENABLE ROW LEVEL SECURITY;

-- Only the ai-keys Edge Function (which checks for an admin) touches this.
REVOKE ALL ON public.ai_secret_checks FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.ai_secret_checks TO service_role;
