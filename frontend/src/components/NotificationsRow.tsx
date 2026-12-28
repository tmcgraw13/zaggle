"use client";

import { useEffect, useState } from "react";
import { FiBell } from "react-icons/fi";
import { disablePush, enablePush, pushEnabled, pushState, type PushState } from "@/lib/push";
import SwitchRow from "./SwitchRow";

/** Account sheet switch for every notification on this device. Hidden on the web. */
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
    <SwitchRow icon={FiBell} title="Notifications" on={on} onToggle={toggle} disabled={busy || state === "denied"}>
      {state === "denied" && (
        <p className="mt-2 text-sm text-white/50">Turn on notifications for Zaggle in your phone&apos;s Settings.</p>
      )}
      {failed && (
        <p className="mt-2 text-sm text-rose-400" role="alert">Couldn&apos;t change notifications. Try again.</p>
      )}
    </SwitchRow>
  );
}
