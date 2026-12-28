"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { FiSend, FiShare2, FiX } from "react-icons/fi";
import Sheet from "@/components/Sheet";
import PlayerSearch from "@/components/social/PlayerSearch";
import { useFlags } from "@/lib/flags";
import { buzz } from "@/lib/haptics";
import { inviteToRoom, type InviteResult } from "@/lib/roomInvites";
import { listFriends, REQUEST_RESULT_TEXT, requestByUsername, type Friend } from "@/lib/social";
import { sfx } from "@/services/soundService";
import PlayerIcon from "./PlayerIcon";

const ROOFS = ["#e2566b", "#5b8def", "#e8973a", "#3fa77a", "#a864d8"];

const PROBLEM: Partial<Record<InviteResult, string>> = {
  already_invited: "They already have your letter for this room.",
  wait: "You just wrote to them. Give it half a minute, then try again.",
  not_friends: "You can only invite friends.",
  not_in_room: "This room has closed. Start a new one.",
  full: "This room is full.",
  disabled: "Invitations are taking a break. Share the link instead.",
};

/** An envelope flies from one element to another in an arc. */
function flyLetter(from: Element, to: Element, delay: number): Promise<void> {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return Promise.resolve();
  const a = from.getBoundingClientRect();
  const b = to.getBoundingClientRect();
  const letter = document.createElement("div");
  letter.className = "flying-letter";
  letter.textContent = "💌";
  document.body.appendChild(letter);
  const [x0, y0, x1, y1] = [a.left + a.width / 2, a.top, b.left + b.width / 2, b.top + b.height / 2];
  const at = (x: number, y: number, turn: number, scale: number) =>
    `translate(${x}px, ${y}px) translate(-50%, -50%) rotate(${turn}deg) scale(${scale})`;
  const flight = letter.animate(
    [
      { transform: at(x0, y0, 0, 0.4), opacity: 0 },
      { transform: at((x0 + x1) / 2, Math.min(y0, y1) - 50, x1 < x0 ? -18 : 18, 1.3), opacity: 1, offset: 0.5 },
      { transform: at(x1, y1, 0, 0.5), opacity: 1 },
    ],
    { duration: 650, delay, easing: "ease-in-out", fill: "both" }
  );
  return flight.finished.then(() => {}, () => {}).finally(() => letter.remove());
}

interface InviteFriendsProps {
  gameCode: string;
  open: boolean;
  onClose: () => void;
  /** User IDs of everyone already in the room. */
  here: string[];
  /** For someone who doesn't have the app. */
  onShareLink: () => void;
  shareLabel: string;
}

/** A street with a house for every friend. Tap one to send a letter, or write to them all. */
export default function InviteFriends({ gameCode, open, onClose, here, onShareLink, shareLabel }: InviteFriendsProps) {
  const flags = useFlags();
  const [friends, setFriends] = useState<Friend[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [sent, setSent] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; good: boolean } | null>(null);
  const [search, setSearch] = useState("");
  const houses = useRef<Record<string, HTMLButtonElement | null>>({});
  const post = useRef<HTMLButtonElement>(null);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      setFriends(await listFriends());
    } catch {
      setFailed(true);
    }
  }, []);
  useEffect(() => {
    if (!open) return;
    setNote(null);
    load();
  }, [open, load]);

  if (!open) return null;

  const away = (friends ?? []).filter((f) => !here.includes(f.user_id));
  const waiting = away.filter((f) => !sent.includes(f.user_id));

  const send = async (friend?: Friend) => {
    if (busy) return;
    setBusy(true);
    setNote(null);
    try {
      const results = await inviteToRoom(gameCode, friend?.user_id);
      const delivered = results.filter((r) => r.result === "ok" || r.result === "already_invited").map((r) => r.user_id!);
      const letters = results.filter((r) => r.result === "ok").map((r) => r.user_id!);
      if (letters.length > 0) {
        sfx.letter();
        buzz("tap");
      }
      await Promise.all(
        letters.map(async (id, i) => {
          const house = houses.current[id];
          if (post.current && house) await flyLetter(post.current, house, Math.min(i, 6) * 90);
        })
      );
      setSent((all) => Array.from(new Set(all.concat(delivered))));
      const problem = results.map((r) => PROBLEM[r.result]).find(Boolean);
      if (letters.length > 0) {
        setNote({
          text: friend ? `${friend.display_name} has your letter!` : letters.length === 1 ? "1 letter delivered!" : `${letters.length} letters delivered!`,
          good: true,
        });
      } else if (problem) setNote({ text: friend || results.length === 1 ? problem : "Everyone has your letter already.", good: false });
    } catch {
      setNote({ text: "Couldn't send that. Check your connection and try again.", good: false });
    } finally {
      setBusy(false);
    }
  };

  const addFriend = async (username: string) => {
    if (!username.trim() || busy) return;
    setBusy(true);
    setNote(null);
    try {
      const result = await requestByUsername(username);
      const good = result === "sent" || result === "accepted";
      setNote({ text: REQUEST_RESULT_TEXT[result], good });
      if (good) setSearch("");
      if (result === "accepted") await load();
    } catch (e) {
      setNote({ text: e instanceof Error ? e.message : "Couldn't send that. Try again.", good: false });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet onClose={onClose}>
      <div className="space-y-4 px-5 pb-6 pt-4">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-black">Invite friends</h2>
          <button type="button" className="icon-btn w-9 h-9" onClick={onClose} aria-label="Close"><FiX size={18} /></button>
        </div>

        {failed ? (
          <button onClick={load} className="btn-ghost w-full py-3 text-sm">Couldn&apos;t load your friends. Try again</button>
        ) : friends === null ? (
          <div className="mx-auto my-8 w-7 h-7 rounded-full border-4 border-white/10 border-t-zap animate-spin" />
        ) : friends.length === 0 ? (
          <p className="text-sm text-white/75">No friends here yet. Add one below, or share a link.</p>
        ) : (
          <>
            <button ref={post} onClick={() => send()} disabled={busy || waiting.length === 0} className="btn-zap w-full !py-3">
              <FiSend size={17} />
              {away.length === 0 ? "Everyone's here!" : waiting.length === 0 ? "Letters sent" : "Send a letter to all friends"}
            </button>
            <ul className="street">
              {friends.map((f, i) => {
                const inRoom = here.includes(f.user_id);
                const delivered = sent.includes(f.user_id);
                return (
                  <li key={f.user_id}>
                    <button
                      ref={(node) => { houses.current[f.user_id] = node; }}
                      onClick={() => send(f)}
                      disabled={busy || inRoom}
                      className={`house ${delivered || inRoom ? "house-lit" : ""}`}
                      style={{ "--roof": ROOFS[i % ROOFS.length] } as React.CSSProperties}
                      aria-label={inRoom ? `${f.display_name} is in the room` : `Send ${f.display_name} a letter`}
                    >
                      <span aria-hidden className="house-roof" />
                      <span aria-hidden className="house-wall">
                        {!inRoom && <PlayerIcon icon={f.icon} />}
                        {delivered && !inRoom && <span className="house-mail">💌</span>}
                      </span>
                      <span className="block w-full truncate text-xs font-bold">{f.display_name}</span>
                      <span className={`block text-[11px] font-bold ${inRoom || delivered ? "text-zap" : "text-white/65"}`}>
                        {inRoom ? "In the room" : delivered ? "Delivered" : "Send letter"}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </>
        )}
        {note && <p role="status" className={`text-sm font-semibold ${note.good ? "text-zap" : "text-amber-300"}`}>{note.text}</p>}

        <form className="space-y-2 border-t border-white/10 pt-4" onSubmit={(e) => { e.preventDefault(); addFriend(search); }}>
          <h3 className="text-sm font-bold">Add a friend</h3>
          <PlayerSearch value={search} onChange={setSearch} onPick={addFriend} busy={busy} enabled={flags.friend_search} />
        </form>

        <div className="space-y-2 border-t border-white/10 pt-4">
          <h3 className="text-sm font-bold">Not on Zaggle yet?</h3>
          <button onClick={onShareLink} className="btn-ghost w-full !py-3 text-sm"><FiShare2 size={16} /> {shareLabel}</button>
        </div>
      </div>
    </Sheet>
  );
}
