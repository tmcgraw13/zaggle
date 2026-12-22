-- ============================================================
-- Zaggle: move the daily challenge drop from midnight to 4am (America/New_York)
-- ============================================================
-- pg_cron runs in UTC. 4am Eastern is 08:00 UTC in summer (EDT) and 09:00 UTC
-- in winter (EST), so the job fires at both. The function rolls the challenge
-- day over at 4am (DROP_HOUR), so in winter the 08:00 UTC run (3am EST) still
-- sees yesterday's challenge as "today", finds it exists, and skips without
-- an AI call. Same Vault secrets as ..._daily_challenge_cron.sql.

SELECT cron.unschedule('daily-challenge-drop')
WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'daily-challenge-drop');

SELECT cron.schedule(
  'daily-challenge-drop',
  '0 8,9 * * *',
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

UPDATE public.ai_features
SET description = 'One call at 4am: Claude checks 3 letter sets and picks the best clean one.'
WHERE feature = 'daily_challenge_review';
