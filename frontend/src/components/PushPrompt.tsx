"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { useAuth } from "@/components/auth/AuthProvider";
import { sendsPushes, useFlags } from "@/lib/flags";
import { askForPushOnce } from "@/lib/push";

/** In the app, shows the system's "allow notifications?" question once, as soon as a player is signed in. */
export default function PushPrompt() {
  const ready = useAuth().status === "ready";
  const wanted = sendsPushes(useFlags());
  const path = usePathname();
  useEffect(() => {
    // Never over a round; the next page asks instead.
    if (!ready || !wanted || "playing" in document.documentElement.dataset) return;
    askForPushOnce().catch((err) => console.warn("Asking for notifications failed:", err));
  }, [ready, wanted, path]);
  return null;
}
