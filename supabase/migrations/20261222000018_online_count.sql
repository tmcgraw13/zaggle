-- ============================================================
-- Zaggle: "N online now" on the Friends page
-- ============================================================
-- Every signed-in app joins the private Realtime channel "online" and tracks
-- itself with Presence; the count is how many are there. Nothing is stored,
-- and the app sends a random ID, not the player's, so the channel can't be
-- used to work out who is online.

INSERT INTO public.feature_flags (key, enabled, description) VALUES
  ('online_count', true,
   'Show how many players are online on the Friends page. When off, apps don''t connect to the online channel.')
ON CONFLICT (key) DO NOTHING;

DROP POLICY IF EXISTS "Players see the online count" ON realtime.messages;
CREATE POLICY "Players see the online count"
  ON realtime.messages FOR SELECT TO authenticated
  USING (
    realtime.messages.extension = 'presence'
    AND (SELECT realtime.topic()) = 'online'
  );

DROP POLICY IF EXISTS "Players join the online count" ON realtime.messages;
CREATE POLICY "Players join the online count"
  ON realtime.messages FOR INSERT TO authenticated
  WITH CHECK (
    realtime.messages.extension = 'presence'
    AND (SELECT realtime.topic()) = 'online'
  );
