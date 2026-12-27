"use client";

import { useState } from "react";
import { FiX } from "react-icons/fi";
import Sheet from "@/components/Sheet";
import PlayerIcon from "@/app/room/(game-components)/PlayerIcon";
import { blockPlayer, reportPlayer, type ReportReason } from "@/lib/social";
import type { IconType } from "@/utils/randomIcon";

const REASONS: { id: ReportReason; label: string }[] = [
  { id: "offensive_name", label: "Offensive name" },
  { id: "harassment", label: "Harassment" },
  { id: "cheating", label: "Cheating" },
  { id: "other", label: "Something else" },
];

export interface PlayerRef {
  user_id: string;
  display_name: string;
  username: string | null;
  icon: IconType;
}

/**
 * Report or block another player (App Store guideline 1.2). Blocking hides them
 * from your leaderboards and stops friend requests and nudges both ways.
 */
export default function PlayerActions({
  player,
  onClose: closeSheet,
  onChanged,
}: {
  player: PlayerRef;
  onClose: () => void;
  /** Called on closing after a block, so the caller can reload its list. */
  onChanged?: () => void;
}) {
  const [reason, setReason] = useState<ReportReason>("offensive_name");
  const [details, setDetails] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const [changed, setChanged] = useState(false);

  // Reloading only once the sheet closes keeps its message on screen: some
  // callers unmount their list, and this sheet with it, while they reload.
  const onClose = () => {
    closeSheet();
    if (changed) onChanged?.();
  };

  const run = async (fn: () => Promise<void>, message: string, blocked: boolean) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      setDone(message);
      if (blocked) setChanged(true);
    } catch (e) {
      setError(e instanceof Error && e.message.includes("too many") ? "You've sent a lot of reports today. Try again tomorrow." : "Something went wrong. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet onClose={onClose}>
      <div className="p-5 space-y-4">
        <div className="flex items-center gap-3">
          <span className="w-11 h-11 flex-shrink-0">
            <PlayerIcon icon={player.icon} />
          </span>
          <span className="flex-1 min-w-0">
            <span className="block font-black text-lg truncate">{player.display_name}</span>
            {player.username && <span className="block text-xs text-white/40">@{player.username}</span>}
          </span>
          <button className="icon-btn w-9 h-9" onClick={onClose} aria-label="Close">
            <FiX />
          </button>
        </div>

        {done ? (
          <>
            <p className="text-white/70 text-sm">{done}</p>
            <button className="btn-zap w-full py-3" onClick={onClose}>
              Done
            </button>
          </>
        ) : (
          <>
            <div className="space-y-2">
              <p className="label">Report</p>
              <div className="grid grid-cols-2 gap-2">
                {REASONS.map((r) => (
                  <button
                    key={r.id}
                    className={`rounded-xl px-3 py-2 text-sm font-bold border ${
                      reason === r.id ? "bg-zap/15 border-zap/50 text-white" : "bg-white/[0.04] border-white/10 text-white/60"
                    }`}
                    onClick={() => setReason(r.id)}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
              <textarea
                className="field !text-sm min-h-[4.5rem]"
                placeholder="Anything we should know? (optional)"
                maxLength={500}
                value={details}
                onChange={(e) => setDetails(e.target.value)}
              />
            </div>
            {error && <p className="text-rose-400 text-sm">{error}</p>}
            <div className="space-y-2">
              <button
                className="btn w-full py-3 bg-rose-500 text-white"
                disabled={busy}
                onClick={() =>
                  run(
                    () => reportPlayer(player.user_id, reason, details, true),
                    `Thanks. We'll review ${player.display_name}, and you won't see them anymore.`,
                    true
                  )
                }
              >
                Report and block
              </button>
              <button
                className="btn-ghost w-full"
                disabled={busy}
                onClick={() => run(() => reportPlayer(player.user_id, reason, details, false), "Thanks. We'll take a look.", false)}
              >
                Report only
              </button>
              <button
                className="btn-ghost w-full"
                disabled={busy}
                onClick={() =>
                  run(
                    () => blockPlayer(player.user_id),
                    `${player.display_name} is blocked. You can unblock them from the Friends page.`,
                    true
                  )
                }
              >
                Block only
              </button>
            </div>
          </>
        )}
      </div>
    </Sheet>
  );
}
