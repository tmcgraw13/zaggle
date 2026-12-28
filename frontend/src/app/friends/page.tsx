"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { FiCheck, FiShare2, FiUserPlus, FiX } from "react-icons/fi";
import PlayerIcon from "@/app/room/(game-components)/PlayerIcon";
import SignIn from "@/components/auth/SignIn";
import { useAuth } from "@/components/auth/AuthProvider";
import { FRIENDS_CHANGED, useFriendRequests } from "@/components/social/useFriendRequests";
import {
  cancelRequest,
  listBlocks,
  listFriends,
  REQUEST_RESULT_TEXT,
  requestByPhone,
  requestByUsername,
  respondToRequest,
  unblockPlayer,
  type BlockedPlayer,
  type Friend,
} from "@/lib/social";
import { formatAsTyped } from "@/lib/phone";
import { inviteUrl, shareInviteText } from "@/lib/invite";
import { buzz } from "@/lib/haptics";
import { useFlags } from "@/lib/flags";
import BadgeButtons from "@/components/social/BadgeButtons";
import WinTally from "@/components/social/WinTally";
import NudgeButton from "@/components/social/NudgeButton";
import PlayerQuickActions from "@/components/social/PlayerQuickActions";
import { useRowSwipe } from "@/components/social/useRowSwipe";
import PlayerSearch from "@/components/social/PlayerSearch";
import PlayerActions, { type PlayerRef } from "@/components/social/PlayerActions";

type Mode = "username" | "phone";

export default function FriendsPage() {
  const { status, profile } = useAuth();
  const flags = useFlags();
  const { requests } = useFriendRequests();
  const [friends, setFriends] = useState<Friend[] | null>(null);
  const [mode, setMode] = useState<Mode>("username");
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<{ text: string; good: boolean } | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const swipe = useRowSwipe();
  const [blocks, setBlocks] = useState<BlockedPlayer[]>([]);
  const [reportTarget, setReportTarget] = useState<PlayerRef | null>(null);

  const refresh = useCallback(async () => {
    if (status !== "ready") return;
    try {
      const [f, b] = await Promise.all([listFriends(), listBlocks()]);
      setFriends(f);
      setBlocks(b);
    } catch {
      setFriends([]);
    }
    window.dispatchEvent(new Event(FRIENDS_CHANGED));
  }, [status]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  if (status !== "ready") {
    return (
      <div className="max-w-sm mx-auto px-5 py-10">
        {status === "loading" ? (
          <div className="mx-auto w-8 h-8 rounded-full border-4 border-white/10 border-t-zap animate-spin" />
        ) : (
          <SignIn subtitle="Sign in to add friends and see how you stack up." />
        )}
      </div>
    );
  }

  const incoming = requests.filter((r) => r.direction === "incoming");
  const outgoing = requests.filter((r) => r.direction === "outgoing");

  const sendTo = async (to: string) => {
    if (!to.trim() || busy) return;
    setBusy("send");
    setNote(null);
    try {
      const result = mode === "username" ? await requestByUsername(to) : await requestByPhone(to);
      setNote({ text: REQUEST_RESULT_TEXT[result], good: result === "sent" || result === "accepted" });
      if (result === "sent" || result === "accepted") {
        setInput("");
        buzz("tap");
      }
      refresh();
    } catch (err) {
      setNote({ text: err instanceof Error ? err.message : "Couldn't send that. Try again.", good: false });
    } finally {
      setBusy(null);
    }
  };

  const act = async (key: string, fn: () => Promise<unknown>) => {
    setBusy(key);
    try {
      await fn();
      await refresh();
    } finally {
      setBusy(null);
    }
  };

  const shareInvite = async () => {
    const text = `Add me on Zaggle! I’m @${profile?.username}. Can you beat me in today’s challenge?\n${inviteUrl("/daily").href}`;
    const result = await shareInviteText(text);
    if (result === "copied") setNote({ text: "Invite copied. Paste it in a text to a friend.", good: true });
    if (result === "manual") setNote({ text: `Copy this invite — ${text}`, good: true });
  };

  return (
    <div className="max-w-md mx-auto px-4 pb-16 pt-5 space-y-6">
      <header>
        <h1 className="text-2xl font-black">Friends</h1>
        <p className="text-white/70 text-sm">
          You&apos;re <span className="text-white font-bold">@{profile?.username}</span>. Add friends to compete on the
          daily challenge.
        </p>
        {flags.duel_stats && (
          <Link href="/duels" className="mt-2 inline-block text-sm font-bold text-zap">
            Your duel stats →
          </Link>
        )}
      </header>

      {/* Incoming requests */}
      {incoming.length > 0 && (
        <section className="space-y-2">
          <h2 className="label">Friend requests</h2>
          {incoming.map((r) => (
            <div key={r.id} className="flex items-center gap-3 rounded-2xl px-3 py-2.5 bg-zap/10 border border-zap/30">
              <span className="w-9 h-9 flex-shrink-0">
                <PlayerIcon icon={r.icon} />
              </span>
              <span className="flex-1 min-w-0">
                <span className="block font-bold truncate">{r.display_name}</span>
                <span className="block text-xs text-white/65 truncate">@{r.username}</span>
              </span>
              <button
                className="icon-btn w-10 h-10 !bg-zap !text-ink !border-zap"
                disabled={!!busy}
                onClick={() => act(r.id, () => respondToRequest(r.id, true))}
                aria-label={`Accept ${r.display_name}`}
              >
                <FiCheck size={18} />
              </button>
              <button
                className="icon-btn w-10 h-10"
                disabled={!!busy}
                onClick={() => act(r.id, () => respondToRequest(r.id, false))}
                aria-label={`Decline ${r.display_name}`}
              >
                <FiX size={18} />
              </button>
            </div>
          ))}
        </section>
      )}

      {/* Add a friend */}
      <section className="glass !rounded-3xl p-4 space-y-3">
        <div className="flex gap-1 p-1 rounded-2xl bg-white/[0.04]">
          {(["username", "phone"] as Mode[]).map((m) => (
            <button
              key={m}
              aria-pressed={mode === m}
              onClick={() => {
                setMode(m);
                setInput("");
                setNote(null);
              }}
              className={`flex-1 py-2 rounded-xl text-sm font-bold transition ${
                mode === m ? "bg-white/10 text-white" : "text-white/65"
              }`}
            >
              {m === "username" ? "Username" : "Phone number"}
            </button>
          ))}
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendTo(input);
          }}
          className="flex gap-2"
        >
          {mode === "username" ? (
            <PlayerSearch
              value={input}
              onChange={(value) => {
                setInput(value);
                setNote(null);
              }}
              onPick={sendTo}
              busy={busy === "send"}
              enabled={flags.friend_search}
            />
          ) : (
            <input
              className="field min-w-0 flex-1"
              type="tel"
              inputMode="tel"
              placeholder="(555) 555-0100"
              value={input}
              onChange={(e) => setInput(formatAsTyped(e.target.value))}
              aria-label="Friend's phone number"
            />
          )}
          {mode === "phone" && (
            <button type="submit" className="btn-zap px-4" disabled={!input.trim() || busy === "send"} aria-label="Send friend request">
              <FiUserPlus size={18} />
            </button>
          )}
        </form>
        {mode === "phone" && (
          <p className="text-white/65 text-xs">
            If they&apos;re on Zaggle, they&apos;ll get a request. Their number is never shown to you, and yours is
            never shown to them.
          </p>
        )}
        {note && <p className={`text-sm font-semibold ${note.good ? "text-zap" : "text-amber-300"}`}>{note.text}</p>}
        <button onClick={shareInvite} className="btn-ghost w-full py-3 text-sm">
          <FiShare2 size={16} /> Share an invite
        </button>
      </section>

      {/* Friends */}
      <section className="space-y-2">
        <div className="flex items-end justify-between">
          <h2 className="label !mb-0">Your friends</h2>
          {friends && friends.length > 0 && (
            <Link href="/leaderboard?tab=friends" className="text-xs font-bold text-zap">
              This week&apos;s ranking →
            </Link>
          )}
        </div>
        {friends === null ? (
          <div className="mx-auto my-8 w-7 h-7 rounded-full border-4 border-white/10 border-t-zap animate-spin" />
        ) : friends.length === 0 ? (
          <p className="text-white/65 text-sm py-6 text-center">
            Add your first friend to compare scores each day.
          </p>
        ) : (
          friends.map((f) => {
            const open = openId === f.user_id;
            const stats = (
              <>
                {flags.nudges && !f.played_today ? (
                  <span className="relative flex">
                    <NudgeButton friendId={f.user_id} nudged={f.nudged_today} name={f.display_name} />
                  </span>
                ) : (
                  <Score value={f.played_today ? f.today_score : "–"} label="today" />
                )}
                <Score value={f.week_score} label="week" />
              </>
            );
            return (
            <div
              key={f.user_id}
              className="ny-solid relative touch-pan-y rounded-2xl px-3 py-2 bg-ink-700/90 border border-white/10"
              {...swipe(
                () => setOpenId(f.user_id),
                () => setOpenId((id) => (id === f.user_id ? null : id))
              )}
            >
              <div className="flex flex-wrap items-center gap-y-2">
                {open && (
                  <PlayerQuickActions
                    player={f}
                    knownFriend
                    challenge="also"
                    disabled={!!busy}
                    onReport={() => setReportTarget(f)}
                    onRemoved={() => { setOpenId(null); refresh(); }}
                  />
                )}
                <div className={`flex flex-1 min-w-0 items-center ${open ? "order-1 mr-1.5" : ""}`}>
                  <span className={`w-9 h-9 flex-shrink-0 ${open ? "max-[380px]:hidden" : ""}`}>
                    <PlayerIcon icon={f.icon} />
                  </span>
                  <div className={`flex-1 min-w-0 ${open ? "ml-2 max-[380px]:ml-0" : "ml-3"}`}>
                    <div className="flex items-center gap-2">
                      {/* The button's ::after covers the whole card, so a tap anywhere opens it.
                          Anything else tappable in the card is `relative` to sit above that. */}
                      <button
                        className={`flex-1 min-w-0 text-left leading-tight after:absolute after:inset-0 after:rounded-2xl ${
                          open ? "" : "flex items-baseline gap-1.5"
                        }`}
                        aria-expanded={open}
                        aria-label={`Options for ${f.display_name}`}
                        onClick={() => setOpenId(open ? null : f.user_id)}
                      >
                        <span className={open ? "block font-bold break-words" : "max-w-full flex-shrink-0 truncate font-bold"}>
                          {f.display_name}
                          {!flags.wins_and_streaks && f.streak > 1 && (
                            <span className="ml-1.5 text-xs text-orange-300">🔥{f.streak}</span>
                          )}
                        </span>
                        <span className="block min-w-0 text-xs text-white/65 truncate">@{f.username}</span>
                      </button>
                      {!open && (
                        <span className="relative -my-1 flex-shrink-0">
                          <BadgeButtons badges={f.badges} name={f.display_name} friendId={f.user_id} />
                        </span>
                      )}
                    </div>
                    {!open && (
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1 text-sm">
                        {stats}
                        {flags.wins_and_streaks && <WinTally friend={f} compact />}
                      </div>
                    )}
                  </div>
                </div>
              </div>
              {open && (
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 pt-2 text-sm">
                  <span className="flex items-center gap-x-3">{stats}</span>
                  {flags.wins_and_streaks && <WinTally friend={f} />}
                </div>
              )}
            </div>
            );
          })
        )}
      </section>

      {/* Sent requests */}
      {outgoing.length > 0 && (
        <section className="space-y-2">
          <h2 className="label">Waiting on them</h2>
          {outgoing.map((r) => (
            <div key={r.id} className="flex items-center gap-3 rounded-2xl px-3 py-2 bg-white/[0.03] border border-white/[0.05]">
              <span className="w-8 h-8 flex-shrink-0 opacity-70">
                <PlayerIcon icon={r.icon} />
              </span>
              <span className="flex-1 min-w-0 text-sm">
                <span className="font-bold">{r.display_name}</span>{" "}
                <span className="text-white/65">@{r.username}</span>
              </span>
              <button
                className="text-xs font-semibold text-white/65 hover:text-white/70"
                disabled={!!busy}
                onClick={() => act(r.id, () => cancelRequest(r.id))}
              >
                Cancel
              </button>
            </div>
          ))}
        </section>
      )}

      {blocks.length > 0 && (
        <section className="space-y-2">
          <h2 className="label">Blocked</h2>
          {blocks.map((b) => (
            <div key={b.user_id} className="flex items-center gap-3 rounded-2xl px-3 py-2 bg-white/[0.03] border border-white/[0.05]">
              <span className="w-8 h-8 flex-shrink-0 opacity-50">
                <PlayerIcon icon={b.icon} />
              </span>
              <span className="flex-1 min-w-0 text-sm text-white/60 truncate">
                {b.display_name} {b.username && <span className="text-white/65">@{b.username}</span>}
              </span>
              <button
                className="text-xs font-semibold text-white/65 hover:text-white/70"
                disabled={!!busy}
                onClick={() => act(b.user_id, () => unblockPlayer(b.user_id))}
              >
                Unblock
              </button>
            </div>
          ))}
        </section>
      )}

      {reportTarget && <PlayerActions player={reportTarget} onClose={() => setReportTarget(null)} onChanged={refresh} />}
    </div>
  );
}

function Score({ value, label }: { value: React.ReactNode; label: string }) {
  return (
    <span className="flex items-center gap-1.5 flex-row-reverse">
      <span className="block font-black tabular-nums leading-none">{value}</span>
      <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-white/65">{label}</span>
    </span>
  );
}
