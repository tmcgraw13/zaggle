-- ============================================================
-- Zaggle: drop the daily challenge at midnight (America/New_York)
-- ============================================================
-- pg_cron runs in UTC. Midnight Eastern is 05:00 UTC in winter and 04:00 UTC
-- in summer, so the job fires at both. The function is idempotent: whichever
-- run lands after midnight creates the challenge (one AI call), the other
-- sees it already exists and does nothing.
--
-- If you change CHALLENGE_TIMEZONE, change the hours below to match.
--
-- The job reads two Vault secrets, set per environment by
-- `make cron-setup` (local) / `make cron-setup-prod`:
--   zaggle_functions_url  e.g. https://<ref>.supabase.co/functions/v1
--   zaggle_cron_secret    must equal the function's CRON_SECRET
-- Until they exist the job runs but the HTTP call has no URL and fails
-- harmlessly (visible in cron.job_run_details / net._http_response).

CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;

SELECT cron.schedule(
  'daily-challenge-drop',
  '0 4,5 * * *',
  $$
  SELECT net.http_post(
    url := (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'zaggle_functions_url') || '/daily-challenge',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'zaggle_cron_secret')
    ),
    body := '{"action":"drop"}'::jsonb,
    timeout_milliseconds := 120000
  );
  $$
);
