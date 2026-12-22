import { createClient, SupabaseClient, SupportedStorage } from "@supabase/supabase-js";
import { Preferences } from "@capacitor/preferences";
import { isNativeApp } from "./platform";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

/**
 * Inside the app the session lives in native storage (UserDefaults /
 * SharedPreferences), which survives the OS clearing WebView storage.
 * In a browser it uses localStorage as usual.
 */
const nativeStorage: SupportedStorage = {
  getItem: async (key) => (await Preferences.get({ key })).value,
  setItem: async (key, value) => {
    await Preferences.set({ key, value });
  },
  removeItem: async (key) => {
    await Preferences.remove({ key });
  },
};

let client: SupabaseClient | null = null;

export function supabaseConfigured(): boolean {
  return Boolean(url && anonKey);
}

export function getSupabase(): SupabaseClient {
  if (!url || !anonKey) {
    throw new Error(
      "Supabase isn't configured: NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY are missing. Run `make env-local`."
    );
  }
  if (!client) {
    const native = typeof window !== "undefined" && isNativeApp();
    client = createClient(url, anonKey, {
      auth: {
        storage: native ? nativeStorage : undefined,
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
      },
    });
  }
  return client;
}
