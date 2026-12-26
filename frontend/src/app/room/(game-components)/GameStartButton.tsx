"use client";

import { useState } from "react";
import { FiPlay } from "react-icons/fi";
import { roomPlay } from "@/lib/rooms";

/** Host only. The round appears for everyone through the room's Realtime channel. */
export default function GameStartButton({ roomCode, canStart }: { roomCode: string; canStart: boolean }) {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleClick = async () => {
    if (isLoading || !canStart) return;
    setIsLoading(true);
    setError(null);
    try {
      const result = await roomPlay<{ ok?: boolean; error?: string }>({ action: "start", code: roomCode });
      if (!result.ok) setError(result.error ?? "Couldn't start the game");
    } catch {
      setError("Couldn't start the game");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="text-center">
      <button onClick={handleClick} disabled={isLoading || !canStart} className="btn-zap w-full text-lg">
        {isLoading ? (
          <>
            <div className="w-5 h-5 border-2 border-ink/30 border-t-ink rounded-full animate-spin" />
            Starting…
          </>
        ) : !canStart ? (
          "Waiting for another player…"
        ) : (
          <>
            <FiPlay size={20} className="fill-current" />
            Start game
          </>
        )}
      </button>
      {!canStart && <p className="mt-3 text-sm text-white/50">Invite a friend. You need two players to start.</p>}
      {error && canStart && <p className="mt-3 text-rose-400 text-sm">{error}</p>}
    </div>
  );
}
