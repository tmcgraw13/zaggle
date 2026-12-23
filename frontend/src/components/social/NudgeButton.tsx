"use client";

import { useState } from "react";
import { nudgeFriend } from "@/lib/push";
import { buzz } from "@/lib/haptics";

const RESULT: Record<string, string> = {
  ok: "Nudged!",
  already_nudged: "Nudged!",
  already_played: "Played",
  unreachable: "Not delivered",
};

/** "Nudge" a friend who hasn't played today: one push per friend per day. */
export default function NudgeButton({ friendId, nudged, name }: { friendId: string; nudged: boolean; name: string }) {
  const [state, setState] = useState<string | null>(nudged ? "already_nudged" : null);
  const [busy, setBusy] = useState(false);

  if (state) return <span className="text-xs font-bold text-white/40 px-2">{RESULT[state] ?? "Can't nudge"}</span>;

  return (
    <button
      className="chip bg-grape/25 text-white hover:bg-grape/40 disabled:opacity-50"
      disabled={busy}
      aria-label={`Nudge ${name}`}
      onClick={async () => {
        setBusy(true);
        try {
          setState(await nudgeFriend(friendId));
          buzz("tap");
        } catch {
          setBusy(false);
        }
      }}
    >
      👀 Nudge
    </button>
  );
}
