-- ============================================================
-- Zaggle: separate switches for the parts of the New Year's Eve look
-- ============================================================
-- They only matter while new_years_theme is on. On by default, so nothing
-- changes until an admin turns one off. The admin panel lists them under it.
INSERT INTO public.feature_flags (key, enabled, description) VALUES
  ('new_years_ball', true, 'The ball that drops on the home page.'),
  ('new_years_year', true, 'The big number of the coming year on the home page.'),
  ('new_years_countdown', true, 'The time left until midnight, then "Happy New Year!" on January 1.'),
  ('new_years_greeting', true, 'The "Happy almost New Year!" line in the home page greeting.')
ON CONFLICT (key) DO NOTHING;

UPDATE public.feature_flags
SET description = 'New Year''s Eve look: midnight-and-gold colors, skyline and fireworks. The parts below can be turned off one by one.'
WHERE key = 'new_years_theme';
