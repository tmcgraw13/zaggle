-- ============================================================
-- Zaggle: reading the bell on one device updates the others
-- ============================================================
CREATE OR REPLACE FUNCTION public.read_notifications(p_kind text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  UPDATE public.notifications SET read_at = now()
  WHERE user_id = auth.uid() AND read_at IS NULL AND (p_kind IS NULL OR kind = p_kind);
  IF FOUND THEN PERFORM public._notifications_changed(auth.uid()); END IF;
END;
$$;
