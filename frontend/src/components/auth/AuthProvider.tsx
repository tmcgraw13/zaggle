"use client";

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { isAuthRetryableFetchError, type Session } from "@supabase/supabase-js";
import { getSupabase, supabaseConfigured } from "@/lib/supabase";
import type { IconType } from "@/utils/randomIcon";
import { logDailyOpen } from "@/lib/events";
import { forgetThisDevice, resumePush } from "@/lib/push";
import { noteWornAvatar } from "@/lib/wornAvatar";
import { nameProblem, normalizeUsername, ProfileError, toProfileError, usernameProblem } from "@/lib/profileNames";

export interface Profile {
  id: string;
  display_name: string;
  username: string | null;
  icon: IconType;
}

/**
 * loading        - restoring a saved session
 * signed-out     - needs phone sign-in
 * needs-profile  - signed in, hasn't picked a name/character/username yet
 * ready          - good to play
 * unconfigured   - Supabase env vars missing (dev setup problem)
 */
export type AuthStatus = "loading" | "signed-out" | "needs-profile" | "ready" | "unconfigured";

interface AuthContextValue {
  status: AuthStatus;
  session: Session | null;
  profile: Profile | null;
  isAdmin: boolean;
  sendCode: (phoneE164: string) => Promise<void>;
  verifyCode: (phoneE164: string, code: string) => Promise<void>;
  saveProfile: (displayName: string, icon: IconType, username?: string) => Promise<Profile>;
  signOut: () => Promise<void>;
  deleteAccount: () => Promise<void>;
}

// Without a connection, try again after 1 second, then 2, 4, 8 and every 10.
const pause = (attempt: number) => new Promise((done) => setTimeout(done, Math.min(1000 * 2 ** attempt, 10_000)));

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const configured = supabaseConfigured();
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [status, setStatus] = useState<AuthStatus>(configured ? "loading" : "unconfigured");
  const [isAdmin, setIsAdmin] = useState(false);

  // Once a player is fully signed in: log a daily open and check admin access.
  useEffect(() => {
    if (status !== "ready") {
      setIsAdmin(false);
      return;
    }
    logDailyOpen();
    resumePush().catch(() => {});
    getSupabase()
      .rpc("is_admin")
      .then(({ data }) => setIsAdmin(data === true));
  }, [status, session?.user.id]);

  useEffect(() => noteWornAvatar(profile?.icon), [profile?.icon]);

  const latestLoad = useRef(0);
  const loadProfile = useCallback(async (s: Session | null) => {
    const load = ++latestLoad.current;
    if (!s) {
      setProfile(null);
      setStatus("signed-out");
      return;
    }
    for (let attempt = 0; ; attempt++) {
      const { data, error } = await getSupabase()
        .from("profiles")
        .select("id, display_name, username, icon")
        .eq("id", s.user.id)
        .maybeSingle();
      if (load !== latestLoad.current) return; // signed in or out since
      if (!error) {
        setProfile((data as Profile) ?? null);
        // Players from before usernames existed pick one on their next visit.
        setStatus(data?.username ? "ready" : "needs-profile");
        return;
      }
      // Failing to load isn't having no profile: the form for new players would replace theirs.
      console.warn("Failed to load profile:", error.message);
      await pause(attempt);
      if (load !== latestLoad.current) return;
    }
  }, []);

  useEffect(() => {
    if (!configured) return;
    const supabase = getSupabase();

    let stopped = false;
    (async () => {
      for (let attempt = 0; !stopped; attempt++) {
        const { data, error } = await supabase.auth.getSession();
        if (stopped) return;
        // An old session has to be renewed online. Until then the player isn't signed out.
        if (error && isAuthRetryableFetchError(error)) {
          await pause(attempt);
          continue;
        }
        setSession(data.session);
        return loadProfile(data.session);
      }
    })();

    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      setSession(s);
      // Token refreshes don't change who's signed in; skip the profile refetch.
      if (event === "SIGNED_IN" || event === "SIGNED_OUT" || event === "USER_UPDATED") {
        loadProfile(s);
      }
    });
    return () => {
      stopped = true;
      sub.subscription.unsubscribe();
    };
  }, [configured, loadProfile]);

  const sendCode = useCallback(async (phone: string) => {
    const { error } = await getSupabase().auth.signInWithOtp({ phone });
    if (error) throw error;
  }, []);

  const verifyCode = useCallback(
    async (phone: string, token: string) => {
      const { data, error } = await getSupabase().auth.verifyOtp({ phone, token, type: "sms" });
      if (error) throw error;
      setSession(data.session);
      await loadProfile(data.session);
    },
    [loadProfile]
  );

  const saveProfile = useCallback(
    async (displayName: string, icon: IconType, username?: string) => {
      if (!session) throw new Error("Not signed in");
      const row: Record<string, string> = { id: session.user.id, display_name: displayName.trim(), icon };
      if (username !== undefined) row.username = normalizeUsername(username);
      const problem = nameProblem(row.display_name) ?? (username !== undefined ? usernameProblem(row.username) : null);
      if (problem) throw new ProfileError(problem);
      const { data, error, status: httpStatus } = await getSupabase()
        .from("profiles")
        .upsert(row)
        .select("id, display_name, username, icon")
        .single();
      if (error) {
        console.error("Failed to save profile:", error);
        throw toProfileError(error, httpStatus);
      }
      setProfile(data as Profile);
      setStatus((data as Profile).username ? "ready" : "needs-profile");
      return data as Profile;
    },
    [session]
  );

  const signOut = useCallback(async () => {
    await forgetThisDevice().catch(() => {});
    // Only this device. The default ends the account's sessions everywhere, and
    // other phones would look signed in while every Edge Function refused them.
    await getSupabase().auth.signOut({ scope: "local" });
    setSession(null);
    setProfile(null);
    setStatus("signed-out");
  }, []);

  const deleteAccount = useCallback(async () => {
    const supabase = getSupabase();
    const { error } = await supabase.functions.invoke("delete-account", { method: "POST" });
    if (error) throw error;
    // The server-side user is gone; just clear the local session.
    await supabase.auth.signOut({ scope: "local" });
    setSession(null);
    setProfile(null);
    setStatus("signed-out");
  }, []);

  const value = useMemo(
    () => ({ status, session, profile, isAdmin, sendCode, verifyCode, saveProfile, signOut, deleteAccount }),
    [status, session, profile, isAdmin, sendCode, verifyCode, saveProfile, signOut, deleteAccount]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}
