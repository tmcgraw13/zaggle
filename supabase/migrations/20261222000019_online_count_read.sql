-- Realtime only lets someone join a private channel if they can read
-- broadcasts on it, so the presence-only policy kept everyone out of "online".
-- There is still no INSERT policy for broadcasts: players can't send any.
DROP POLICY IF EXISTS "Players see the online count" ON realtime.messages;
CREATE POLICY "Players see the online count"
  ON realtime.messages FOR SELECT TO authenticated
  USING (
    realtime.messages.extension IN ('broadcast', 'presence')
    AND (SELECT realtime.topic()) = 'online'
  );
