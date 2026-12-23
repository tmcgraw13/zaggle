"use client";

import { useEffect, useState } from "react";
import { FiBell } from "react-icons/fi";
import { disablePush, enablePush, pushEnabled, pushState, type PushState } from "@/lib/push";

/** Account sheet switch for reminders and nudges on this device. Hidden on the web. */
export default function NotificationsRow() {
  const [state, setState] = useState<PushState>("unsupported");
  const [on, setOn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  // Read again on return to the app: permission may have changed in Settings.
  useEffect(() => {
    let stale = false;
    const refresh = async () => {
      if (document.visibilityState !== "visible") return;
      const [nextState, nextOn] = await Promise.all([pushState(), pushEnabled()]);
      if (stale) return;
      setState(nextState);
      setOn(nextOn);
    };
    const update = () => void refresh().catch(() => {});
    update();
    document.addEventListener("visibilitychange", update);
    return () => {
      stale = true;
      document.removeEventListener("visibilitychange", update);
    };
  }, []);

  if (state === "unsupported") return null;

  const toggle = async () => {
    setBusy(true);
    setFailed(false);
    try {
      if (on) {
        await disablePush();
        setOn(false);
      } else {
        const next = await enablePush();
        setState(next);
        setOn(next === "granted");
      }
    } catch {
      setOn(on);
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="px-4 py-3.5">
      <div className="flex items-center gap-3 font-bold">
        <FiBell size={17} className="text-white/50" />
        <span className="flex-1">Notifications</span>
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-label="Notifications"
          disabled={busy || state === "denied"}
          onClick={toggle}
          className={`relative w-12 h-7 rounded-full transition-colors disabled:opacity-50 ${on ? "bg-zap" : "bg-white/15"}`}
        >
          <span
            className={`absolute top-1 left-1 w-5 h-5 rounded-full transition-transform ${on ? "translate-x-5 bg-ink" : "bg-white"}`}
          />
        </button>
      </div>
      {state === "denied" && (
        <p className="mt-2 text-sm text-white/50">Turn on notifications for Zaggle in your phone&apos;s Settings.</p>
      )}
      {failed && (
        <p className="mt-2 text-sm text-rose-400" role="alert">Couldn&apos;t change notifications. Try again.</p>
      )}
    </div>
  );
}
