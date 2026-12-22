-- ============================================================
-- Zaggle: daily challenge review defaults to OpenAI GPT-6 Luna; drop the
-- unused 1v1 battle AI placeholder
-- ============================================================
-- The battle feature hasn't been built; its row only added a switch that did
-- nothing. Add it back in the migration that builds battles.

DELETE FROM public.ai_features f
WHERE f.feature = 'battle'
  AND NOT EXISTS (SELECT 1 FROM public.ai_usage u WHERE u.feature = 'battle');

-- Prices start at 0 (cost column reads $0) until set in the admin panel.
INSERT INTO public.ai_models (model, provider, label, input_usd, output_usd, cache_read_usd)
VALUES ('gpt-6-luna', 'openai', 'GPT-6 Luna', 0, 0, 0)
ON CONFLICT (model) DO NOTHING;

-- Default: GPT-6 Luna with the first enabled OpenAI key (or, with none yet,
-- the OPENAI_API_KEY function secret). Only applied while the review is
-- still on a model of the wrong provider for that key, so a choice already
-- made in the admin panel stays.
UPDATE public.ai_features f
SET model = 'gpt-6-luna',
    key_id = (SELECT k.id FROM public.ai_keys k
              WHERE k.provider = 'openai' AND k.enabled
              ORDER BY k.created_at LIMIT 1)
WHERE f.feature = 'daily_challenge_review'
  AND NOT EXISTS (SELECT 1 FROM public.ai_models m WHERE m.model = f.model AND m.provider = 'openai');

UPDATE public.ai_features
SET description = 'One call at 4am: the AI checks 3 letter sets (letters only, nothing about players) and picks the best clean one.'
WHERE feature = 'daily_challenge_review';
