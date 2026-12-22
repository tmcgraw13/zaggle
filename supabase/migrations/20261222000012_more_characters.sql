-- ============================================================
-- Zaggle: more player characters
-- ============================================================
-- Adds 24 characters to the original six. Keep this list in step with
-- frontend/src/utils/randomIcon.ts and AVAILABLE_ICONS in backend/main.py.

ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_icon_check;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_icon_check
  CHECK (icon IN ('dog', 'water', 'fire', 'penguin', 'christmas', 'computer',
                  'cat', 'frog', 'ghost', 'robot', 'octopus', 'ufo',
                  'panda', 'dino', 'shark', 'unicorn', 'bee', 'cactus', 'pizza', 'astronaut',
                  'owl', 'turtle', 'crab', 'chick', 'snowman',
                  'mushroom', 'donut', 'wizard', 'ninja', 'volcano'));
