"use client";

import { useEffect, useState } from "react";
import { buzz } from "@/lib/haptics";
import { sfx } from "@/services/soundService";

const GO_MS = 700;

/**
 * "Get ready, 3, 2, 1, GO!" over a round that's about to begin. The start time
 * comes from the server, so everyone in the room counts down together. It hides
 * the letters and blocks input until then; "GO!" is only decoration.
 */
export default function RoundCountdown({ startTime, players }: { startTime: string; players: string[] }) {
  const start = Date.parse(startTime);
  const [left, setLeft] = useState(() => start - Date.now());
  const waiting = left > 0;
  const count = Math.ceil(left / 1000);

  useEffect(() => {
    const t = setInterval(() => {
      const ms = start - Date.now();
      setLeft(ms);
      if (ms <= -GO_MS) clearInterval(t);
    }, 50);
    return () => clearInterval(t);
  }, [start]);

  // The tile rack listens for typing on the window; hold keys back until the start.
  useEffect(() => {
    if (!waiting) return;
    const hold = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return; // leave browser shortcuts alone
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    window.addEventListener("keydown", hold, true);
    return () => window.removeEventListener("keydown", hold, true);
  }, [waiting]);

  useEffect(() => {
    if (count > 3 || count < 0) return;
    if (count === 0 && start - Date.now() < -GO_MS) return; // opened mid-round
    sfx.tick(count <= 0);
    buzz(count <= 0 ? "big" : "tap");
  }, [count, start]);

  if (left <= -GO_MS) return null;
  if (!waiting) {
    return (
      <div aria-hidden className="pointer-events-none absolute inset-0 z-50 flex items-center justify-center">
        <span className="animate-score-pop text-8xl font-black text-zap drop-shadow-lg">GO!</span>
      </div>
    );
  }
  return (
    <div className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-ink px-6 text-center" role="status">
      <p className="label">Round starting</p>
      {players.length > 1 && (
        <p className="mt-2 max-w-sm text-lg font-bold text-white/80">
          {players.length === 2 ? players.join(" vs ") : `${players.length} players`}
        </p>
      )}
      <div className="flex h-44 items-center justify-center">
        {count > 3 ? (
          <span className="text-5xl font-black">Get ready!</span>
        ) : (
          <span key={count} className="animate-score-pop text-9xl font-black tabular-nums text-zap">{count}</span>
        )}
      </div>
      <p className="text-sm text-white/50">60 seconds. Same letters for everyone.</p>
    </div>
  );
}
