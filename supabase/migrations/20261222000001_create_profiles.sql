-- ============================================================
-- Zaggle: player profiles
-- ============================================================
-- Accounts are created by Supabase Auth (phone + SMS code). The phone number
-- lives only in auth.users and is never copied into public tables.
--
-- A profile row is created the first time a player picks a name and
-- character. Other signed-in players can read display names and characters
-- (needed for friends and leaderboards); only the owner can change theirs.

CREATE TABLE IF NOT EXISTS public.profiles (
  id            uuid PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
  display_name  text NOT NULL CHECK (char_length(btrim(display_name)) BETWEEN 1 AND 12),
  icon          text NOT NULL DEFAULT 'dog'
                CHECK (icon IN ('dog', 'water', 'fire', 'penguin', 'christmas', 'computer')),
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.profiles IS 'One row per player; phone number stays in auth.users.';

-- Keep updated_at current
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS profiles_set_updated_at ON public.profiles;
CREATE TRIGGER profiles_set_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============================================================
-- Row-level security
-- ============================================================
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Signed-in players can view profiles" ON public.profiles;
CREATE POLICY "Signed-in players can view profiles"
  ON public.profiles FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "Players can create their own profile" ON public.profiles;
CREATE POLICY "Players can create their own profile"
  ON public.profiles FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT auth.uid()) = id);

DROP POLICY IF EXISTS "Players can update their own profile" ON public.profiles;
CREATE POLICY "Players can update their own profile"
  ON public.profiles FOR UPDATE
  TO authenticated
  USING ((SELECT auth.uid()) = id)
  WITH CHECK ((SELECT auth.uid()) = id);

-- No DELETE policy: accounts are removed through the delete-account Edge
-- Function, which deletes the auth user and cascades to this row.

GRANT SELECT, INSERT, UPDATE ON public.profiles TO authenticated;
REVOKE ALL ON public.profiles FROM anon;
