"use client";

import { useEffect, useState } from "react";
import { FiSmartphone } from "react-icons/fi";
import { useNotifications } from "@/lib/notifications";
import { disablePush, enablePush, pushEnabled, pushState, type PushState } from "@/lib/push";
import SwitchRow from "./SwitchRow";

const NOTE = "mt-1 ml-[1.8rem] mr-14 text-sm text-white/55";
const PROBLEM = "mt-2 ml-[1.8rem] text-sm text-rose-400";

/**
 * Account sheet switch for push notifications on this phone. The bell isn't affected: it's always on.
 * A browser can't switch a phone's notifications, so there it says whether they're on and where to change it.
 */
export default function NotificationSettings() {
  const { phones } = useNotifications();
  const [state, setState] = useState<PushState | null>(null);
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

  if (state === null) return null;

  if (state === "unsupported") {
    return (
      <div>
        <div className="flex items-center gap-3 font-bold">
          <FiSmartphone size={17} className="text-white/50" />
          <span className="flex-1">Push notifications on your phone</span>
          {phones !== null && <span className="text-sm text-white/60">{phones > 0 ? "On" : "Off"}</span>}
        </div>
        <p className={NOTE}>
          Pop up on your phone even when Zaggle is closed. Turn them {phones ? "off" : "on"} in the Zaggle app, under Account.
        </p>
      </div>
    );
  }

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
    <SwitchRow icon={FiSmartphone} title="Push notifications on this phone" on={on} onToggle={toggle} disabled={busy || state === "denied"}>
      <p className={NOTE}>
        {state === "denied"
          ? "Turn on notifications for Zaggle in your phone's Settings."
          : "Pop up even when Zaggle is closed, and include daily reminders and streak warnings."}
      </p>
      {failed && <p className={PROBLEM} role="alert">Couldn&apos;t change notifications. Try again.</p>}
    </SwitchRow>
  );
}
