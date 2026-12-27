-- The title screen can offer the existing untimed tutorial and room entry
-- before sign-in. Keep the flags table and all other switches private.
CREATE FUNCTION public.title_screen_modes()
RETURNS TABLE (key text, enabled boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT f.key, f.enabled FROM public.feature_flags f
  WHERE f.key IN ('practice_round', 'live_games');
$$;
REVOKE ALL ON FUNCTION public.title_screen_modes() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.title_screen_modes() TO anon, authenticated;
