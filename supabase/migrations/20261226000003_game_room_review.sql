-- ============================================================
-- Zaggle: AI review of game room letters
-- ============================================================

-- Uses the same key and model as the daily review until an admin changes it.
INSERT INTO public.ai_features (feature, label, description, enabled, key_id, model)
SELECT 'game_room_review', 'Game challenge review',
       'Before each game room round the AI checks 3 letter sets (letters only, nothing about players) and picks the most fun clean one. If none is good enough it gets 3 new sets, up to 2 calls a round. If it isn''t done when the host starts, the round uses letters checked by the dictionary.',
       true, d.key_id, d.model
FROM public.ai_features d WHERE d.feature = 'daily_challenge_review'
ON CONFLICT (feature) DO NOTHING;

-- Letters reviewed ahead of a round, waiting for the host to start it.
-- Only the room-play function touches this: players must never see them early.
CREATE TABLE IF NOT EXISTS public.room_letters (
  room_code  text NOT NULL REFERENCES public.rooms (code) ON DELETE CASCADE,
  round      integer NOT NULL,
  letters    text CHECK (letters ~ '^[A-Z_]+$'), -- null while the AI is still looking, or if it found nothing
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (room_code, round)
);
ALTER TABLE public.room_letters ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.room_letters FROM anon, authenticated;
GRANT ALL ON public.room_letters TO service_role;

-- For the hourly and daily limits in room-play.
CREATE INDEX IF NOT EXISTS ai_usage_feature_created_idx ON public.ai_usage (feature, created_at);
