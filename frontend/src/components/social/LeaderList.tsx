import PlayerIcon from "@/app/room/(game-components)/PlayerIcon";
import { useEffect, useState } from "react";
import { listFriends, type LeaderRow } from "@/lib/social";
import { useFlags } from "@/lib/flags";
import Diamonds from "./Diamonds";
import PlayerActions from "./PlayerActions";
import PlayerQuickActions from "./PlayerQuickActions";
import { WeeklyWins } from "./WinTally";
import { FRIENDS_CHANGED } from "./useFriendRequests";
import { useRowSwipe } from "./useRowSwipe";

const MEDALS = ["🥇", "🥈", "🥉"];

/** Who on the list is a friend, so their row can offer a challenge as soon as it opens. */
function useFriendIds(skip: boolean) {
  const [ids, setIds] = useState<Set<string>>(new Set());
  useEffect(() => {
    if (skip) return;
    let stale = false;
    const load = () =>
      listFriends()
        .then((friends) => !stale && setIds(new Set(friends.map((f) => f.user_id))))
        .catch(() => {}); // an opened row looks it up again
    load();
    window.addEventListener(FRIENDS_CHANGED, load);
    return () => {
      stale = true;
      window.removeEventListener(FRIENDS_CHANGED, load);
    };
  }, [skip]);
  return ids;
}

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
  friendsList = false,
  onChanged,
}: {
  rows: LeaderRow[];
  unit?: string;
  pendingLabel?: string;
  secondary?: (row: LeaderRow) => string | null;
  /** Shown instead of pendingLabel on rows of players who haven't played (e.g. a nudge button). */
  pendingAction?: (row: LeaderRow) => React.ReactNode;
  empty?: string;
  friendsList?: boolean;
  /** Refresh after blocking or removing a friend. */
  onChanged?: () => void;
}) {
  // The row showing its buttons, and the player whose report / block sheet is open.
  const [openId, setOpenId] = useState<string | null>(null);
  const [reporting, setReporting] = useState<LeaderRow | null>(null);
  const swipe = useRowSwipe();
  const flags = useFlags();
  const friendIds = useFriendIds(friendsList);
  const show = (id: string | null) => {
    if (id === openId) return;
    setOpenId(id);
  };
  const toggle = (id: string) => show(openId === id ? null : id);
  if (rows.length === 0) return <p className="text-white/65 text-center py-10 font-semibold">{empty}</p>;

  return (
    <>
    {reporting && <PlayerActions player={reporting} onClose={() => setReporting(null)} onChanged={onChanged} />}
    <ol className="space-y-2">
      {rows.map((r, i) => {
        const pending = pendingLabel && !r.played_today;
        // A gap before the caller's row when they're outside the top 50.
        const gap = i > 0 && r.rank - rows[i - 1].rank > 1;
        const sub = secondary?.(r);
        const openable = !r.is_me;
        const open = openable && openId === r.user_id;
        const friend = !r.is_me && (friendsList || friendIds.has(r.user_id));
        return (
          <li key={r.user_id}>
            {gap && <div className="text-center text-white/25 text-xs font-bold py-1">• • •</div>}
            <div
              className={`flex flex-wrap gap-y-2 ${openable ? "touch-pan-y" : ""}`}
              {...(openable ? swipe(() => show(r.user_id), () => open && show(null)) : {})}
            >
            {open && (
              <PlayerQuickActions
                player={r}
                knownFriend={friend}
                challenge
                onReport={() => setReporting(r)}
                onRemoved={() => { show(null); onChanged?.(); }}
              />
            )}
            <div
              className={`flex-1 min-w-0 flex items-center ${open ? "order-1 mr-1.5" : ""} gap-2 rounded-2xl px-3 max-[380px]:gap-1 max-[380px]:px-2 py-2.5 border ${
                r.is_me ? "bg-zap/10 border-zap/40" : "bg-white/[0.04] border-white/[0.06]"
              } ${pending && !pendingAction ? "opacity-85" : ""}`}
            >
              {/* Rank and score make way so the name and username stay readable. */}
              {!open && (
                <span className="w-6 text-center font-black tabular-nums text-white/60">
                  {pending ? "–" : r.rank <= 3 ? MEDALS[r.rank - 1] : r.rank}
                </span>
              )}
              <span className="w-9 h-9 flex-shrink-0">
                <PlayerIcon icon={r.icon} />
              </span>
              <span
                className={`flex-1 min-w-0 ${openable ? "cursor-pointer" : ""}`}
                role={openable ? "button" : undefined}
                tabIndex={openable ? 0 : undefined}
                aria-expanded={openable ? open : undefined}
                aria-label={openable ? `Options for ${r.display_name}` : undefined}
                onClick={openable ? () => toggle(r.user_id) : undefined}
                onKeyDown={
                  openable
                    ? (e) => {
                        if (e.key !== "Enter" && e.key !== " ") return;
                        e.preventDefault();
                        toggle(r.user_id);
                      }
                    : undefined
                }
              >
                <span className="block font-bold break-words leading-tight">
                  {r.display_name}
                  {r.is_me && <span className="text-zap text-xs font-black ml-1.5">YOU</span>}
                </span>
                <span className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs">
                  <span className="max-w-full truncate text-white/65">{sub ?? (r.username ? `@${r.username}` : "")}</span>
                  {flags.diamonds && !friendsList && <Diamonds count={r.diamonds} />}
                  {flags.wins_and_streaks && friendsList && <WeeklyWins count={r.weekly_wins} />}
                </span>
              </span>
              <span className={open ? "hidden" : "text-right max-w-24"}>
                {pending ? (
                  (!r.is_me && pendingAction?.(r)) || <span className="text-xs font-semibold text-white/65">{pendingLabel}</span>
                ) : (
                  <>
                    <span className="block text-lg font-black tabular-nums leading-none">{r.score}</span>
                    <span className="text-[10px] font-bold uppercase tracking-[0.15em] text-white/65">{unit}</span>
                  </>
                )}
              </span>
            </div>
            </div>
          </li>
        );
      })}
    </ol>
    </>
  );
}
