import { getSupabase, supabaseConfigured } from "./supabase";

type EventType = "app_open" | "game_finished";

/** Fire-and-forget activity log for the admin dashboard. Never throws. */
export function logEvent(type: EventType, meta: Record<string, unknown> = {}): void {
  if (!supabaseConfigured()) return;
  getSupabase()
    .from("events")
    .insert({ type, meta })
    .then(({ error }) => {
      if (error) console.warn("logEvent failed:", error.message);
    });
}

/** Log app_open at most once per calendar day per device. */
export function logDailyOpen(): void {
  if (typeof window === "undefined") return;
  const today = new Date().toISOString().slice(0, 10);
  if (localStorage.getItem("zaggle:last-open") === today) return;
  localStorage.setItem("zaggle:last-open", today);
  logEvent("app_open", { platform: (window as unknown as { Capacitor?: { getPlatform(): string } }).Capacitor?.getPlatform?.() ?? "web" });
}
