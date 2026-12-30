"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { FiX } from "react-icons/fi";
import { useAuth } from "@/components/auth/AuthProvider";
import { useFlags } from "@/lib/flags";
import { useNotifications } from "@/lib/notifications";
import { isNativeApp, safariOffersApp, storeForThisDevice } from "@/lib/platform";

const HIDDEN_KEY = "zaggle:app-popup-hidden";
const HIDE_FOR_MS = 7 * 24 * 60 * 60 * 1000;
// Never over a game, or on the page it leads to.
const PAGES = ["/", "/leaderboard", "/friends", "/duels", "/characters"];

/**
 * On the website, offers the app: the store on a phone, /get-app on a computer. Closing it hides it for a week.
 * Not in Safari on iPhones and iPads, which has its own bar for this.
 */
export default function AppPopup() {
  const { status } = useAuth();
  const flags = useFlags();
  const { available, phones } = useNotifications();
  const path = usePathname();
  const router = useRouter();
  const [wanted, setWanted] = useState(false);

  useEffect(() => {
    if (isNativeApp() || safariOffersApp()) return;
    try {
      setWanted(Date.now() - Number(localStorage.getItem(HIDDEN_KEY) ?? 0) > HIDE_FOR_MS);
    } catch {
      // Without storage it would come back on every page.
    }
  }, []);

  // A player whose phone gets our pushes already has the app; wait until that's known.
  const noApp = status === "signed-out" || (status === "ready" && (available ? phones === 0 : true));
  if (!wanted || !flags.app_popup || !noApp || !PAGES.includes(path)) return null;

  const hide = () => {
    setWanted(false);
    try { localStorage.setItem(HIDDEN_KEY, String(Date.now())); } catch {}
  };
  const get = () => {
    hide();
    const store = storeForThisDevice();
    if (store) window.location.assign(store);
    else router.push("/get-app");
  };

  return (
    <aside
      aria-label="Get the app"
      className="fixed inset-x-3 z-40 flex animate-slide-in items-center gap-3 rounded-3xl border border-white/15 bg-ink-800 p-3 shadow-2xl sm:left-auto sm:right-5 sm:w-[380px]"
      style={{ bottom: "calc(12px + env(safe-area-inset-bottom))" }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/icon-192.png" alt="" width={48} height={48} className="rounded-xl" />
      <div className="min-w-0 flex-1">
        <p className="font-bold leading-tight">Zaggle is now an app</p>
        <p className="mt-0.5 text-sm leading-snug text-white/70">Get reminders and game invites on your phone.</p>
      </div>
      <button type="button" className="tray-action flex-shrink-0 bg-zap text-ink" onClick={get}>Get it</button>
      <button type="button" className="-ml-1 flex size-9 flex-shrink-0 items-center justify-center text-white/60 hover:text-white" onClick={hide} aria-label="Not now">
        <FiX size={18} />
      </button>
    </aside>
  );
}
