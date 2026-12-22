import PlayerIcon from "@/app/room/(game-components)/PlayerIcon";
import { useState } from "react";
import type { LeaderRow } from "@/lib/social";
import PlayerActions from "./PlayerActions";

const MEDALS = ["🥇", "🥈", "🥉"];

/**
 * Ranked list of players. `pendingLabel` marks rows of players who haven't
 * played today (friends_today); `secondary` adds a small line under the name.
 */
export default function LeaderList({
  rows,
  unit = "pts",
  pendingLabel,
  secondary,
  pendingAction,
  empty = "Nobody here yet.",
  onChanged,
}: {
  rows: LeaderRow[];
  unit?: string;
  pendingLabel?: string;
  secondary?: (row: LeaderRow) => string | null;
  /** Shown instead of pendingLabel on rows of players who haven't played (e.g. a nudge button). */
  pendingAction?: (row: LeaderRow) => React.ReactNode;
  empty?: string;
  /** Called after the player blocks someone from this list. */
  onChanged?: () => void;
}) {
  // Tapping another player opens report / block.
  const [selected, setSelected] = useState<LeaderRow | null>(null);
  if (rows.length === 0) return <p className="text-white/40 text-center py-10 font-semibold">{empty}</p>;

  return (
    <>
    {selected && <PlayerActions player={selected} onClose={() => setSelected(null)} onChanged={onChanged} />}
    <ol className="space-y-2">
      {rows.map((r, i) => {
        const pending = pendingLabel && !r.played_today;
        // A gap before the caller's row when they're outside the top 50.
        const gap = i > 0 && r.rank - rows[i - 1].rank > 1;
        const sub = secondary?.(r);
        return (
          <li key={r.user_id}>
            {gap && <div className="text-center text-white/25 text-xs font-bold py-1">• • •</div>}
            <div
              className={`flex items-center gap-3 rounded-2xl px-3 py-2.5 border ${
                r.is_me ? "bg-zap/10 border-zap/40" : "bg-white/[0.04] border-white/[0.06]"
              } ${pending && !pendingAction ? "opacity-60" : ""}`}
            >
              <span className="w-7 text-center font-black tabular-nums text-white/60">
                {pending ? "–" : r.rank <= 3 ? MEDALS[r.rank - 1] : r.rank}
              </span>
              <span className="w-9 h-9 flex-shrink-0">
                <PlayerIcon icon={r.icon} />
              </span>
              <span
                className={`flex-1 min-w-0 ${r.is_me ? "" : "cursor-pointer"}`}
                role={r.is_me ? undefined : "button"}
                tabIndex={r.is_me ? undefined : 0}
                aria-label={r.is_me ? undefined : `Report or block ${r.display_name}`}
                onClick={r.is_me ? undefined : () => setSelected(r)}
                onKeyDown={r.is_me ? undefined : (e) => e.key === "Enter" && setSelected(r)}
              >
                <span className="block font-bold truncate">
                  {r.display_name}
                  {r.is_me && <span className="text-zap text-xs font-black ml-1.5">YOU</span>}
                </span>
                <span className="block text-xs text-white/40 truncate">
                  {sub ?? (r.username ? `@${r.username}` : "")}
                </span>
              </span>
              <span className="text-right">
                {pending ? (
                  (!r.is_me && pendingAction?.(r)) || <span className="text-xs font-semibold text-white/40">{pendingLabel}</span>
                ) : (
                  <>
                    <span className="block text-lg font-black tabular-nums leading-none">{r.score}</span>
                    <span className="text-[10px] font-bold uppercase tracking-[0.15em] text-white/35">{unit}</span>
                  </>
                )}
              </span>
            </div>
          </li>
        );
      })}
    </ol>
    </>
  );
}
