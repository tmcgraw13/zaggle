"use client";

import { useEffect, useState } from "react";
import { FiGitBranch, FiRefreshCw, FiShare2 } from "react-icons/fi";
import { inviteUrl, shareInviteText } from "@/lib/invite";
import { FRIENDS_CHANGED } from "@/components/social/useFriendRequests";
import { loadDictionary, tilesFor } from "@/lib/gameRules";
import { allowedForDisplay, dailyFriends, requestByUsername, type DailyFriends, type DailyRival, type DailyStatus } from "@/lib/social";

export function useDailyFriends(enabled: boolean, invite: string | null, day: string | undefined, done: boolean) {
  const [data, setData] = useState<DailyFriends | null>(null);
  const [failed, setFailed] = useState(false);
  const [revision, setRevision] = useState(0);
  const reload = () => setRevision((n) => n + 1);
  useEffect(() => {
    if (!enabled || !day) {
      setData(null);
      setFailed(false);
      return;
    }
    let stale = false;
    let timer: ReturnType<typeof setTimeout>;
    async function load(retry: boolean) {
      try {
        const result = await dailyFriends(invite);
        if (stale) return;
        setFailed(!result || result.day !== day || (done && !result.code && !retry));
        setData(result);
        // Results can mount before the server's last-word window closes.
        if (result && done && !result.code && retry) timer = setTimeout(() => load(false), 3200);
      } catch {
        if (!stale) { setData(null); setFailed(true); }
      }
    }
    load(true);
    const resume = () => { if (!document.hidden) reload(); };
    document.addEventListener("visibilitychange", resume);
    return () => {
      stale = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", resume);
    };
  }, [enabled, day, done, invite, revision]);
  return { data: enabled && data?.day === day ? data : null, failed, reload };
}

export function InviteBanner({ data, refresh }: { data: DailyFriends; refresh: () => void }) {
  const [status, setStatus] = useState("");
  const invite = data.invitation;
  if (!invite) return null;
  const friend = data.rivals.some((r) => r.username === invite.username);
  async function add(username: string) {
    setStatus("Sending…");
    try {
      const result = await requestByUsername(username);
      window.dispatchEvent(new Event(FRIENDS_CHANGED));
      if (result === "not_found" || result === "self") setStatus("Invite unavailable");
      else if (result === "sent") setStatus("Request sent. Compare once they accept.");
      else { setStatus(""); refresh(); }
    } catch {
      setStatus("Try again");
    }
  }
  return (
    <section className="glass p-4 text-sm space-y-2">
      <p className="text-zap font-black">@{invite.username} challenged you</p>
      {invite.expired && <p>That round has closed. You can still compare today’s run.</p>}
      {friend ? <p>See The Split once you’ve both finished today.</p> : (
        <>
          <p>Become friends to compare words after you both finish.</p>
          <button className="btn-grape w-full !py-3" disabled={!!status && status !== "Try again"}
            onClick={() => add(invite.username)}>{status || "Add friend"}</button>
        </>
      )}
    </section>
  );
}

export function ShareDaily({ daily, code }: { daily: DailyStatus; code?: string | null }) {
  const [notice, setNotice] = useState("");
  const [manual, setManual] = useState("");
  async function share() {
    setNotice("");
    setManual("");
    const url = inviteUrl("/daily");
    if (code) url.searchParams.set("invite", code);
    const length = daily.words[0]?.word.length;
    const text = [
      `⚡ Zaggle · ${daily.score} points · ${daily.words.length} ${daily.words.length === 1 ? "word" : "words"}`,
      length ? `My first word was ${length} letters. What would you play?` : "Seven tiles. 60 seconds. Your turn!",
      url.href,
    ].join("\n");
    const result = await shareInviteText(text);
    if (result === "copied") setNotice("Copied!");
    if (result === "manual") setManual(text);
  }
  return (
    <div>
      <button onClick={share} className={code ? "btn-zap w-full" : "btn-ghost w-full"}>
        <FiShare2 size={16} /> {notice || (code ? "Challenge a friend" : "Share")}
      </button>
      {code && <p className="mt-3 text-center text-xs text-white/60">Includes your username and score. No words revealed.</p>}
      {manual && <textarea readOnly aria-label="Copy this challenge" className="field mt-2 !text-sm" rows={5}
        onFocus={(e) => e.currentTarget.select()} value={manual} />}
    </div>
  );
}

function Tiles({ hand }: { hand: string[] }) {
  return <div className="flex justify-center gap-0.5 max-w-52 mx-auto">
    {hand.map((c, i) => <span key={i} className="rounded bg-violet-100 text-ink flex-1 shadow-[0_2px_0_#a294c2] py-0.5 text-center text-xs font-black">
      {c === "_" ? "★" : c}
    </span>)}
  </div>;
}

// Until a friend finishes, let a solo player explore the same decision.
function SoloOpening({ hand, word }: { hand: string[]; word: string }) {
  const [option, setOption] = useState<{ word: string; left: string[] } | null>(null);
  const letters = hand.join("");
  useEffect(() => {
    let stale = false;
    setOption(null);
    async function findOpening() {
      const dict = await loadDictionary();
      if (!dict || stale) return;
      const tiles = letters.split("");
      let best = "";
      let used = "";
      dict.words.forEach((candidate) => {
        if (candidate === word || candidate.length <= best.length) return;
        const match = tilesFor(tiles, candidate);
        if (match) {
          best = candidate;
          used = match;
        }
      });
      if (!best || !(await allowedForDisplay(best)) || stale) return;
      for (const c of used.split("")) tiles.splice(tiles.indexOf(c), 1);
      setOption({ word: best, left: tiles });
    }
    findOpening().catch(() => { /* The original play still works offline. */ });
    return () => { stale = true; };
  }, [letters, word]);

  return (
    <div className="text-center space-y-2 text-sm">
      <Tiles hand={hand} />
      <p>You opened with <b className="text-zap">{word}</b>.</p>
      {option && <p>Playing <b>{option.word}</b> instead would {option.left.length
        ? <>leave <b>{option.left.join(" ").replaceAll("_", "★")}</b> before the refill.</>
        : "use all seven tiles."}</p>}
    </div>
  );
}

function Split({ daily, data, rival }: { daily: DailyStatus; data: DailyFriends; rival: DailyRival }) {
  const other = rival.split!;
  const us = new Set(daily.words.map((w) => w.word.toUpperCase()));
  const them = new Set(other.words.filter((w): w is string => !!w));
  const shared = Array.from(us).filter((w) => them.has(w));
  const same = data.first && other.first && data.first.join("") === other.first.join("");
  const players = [
    { name: "You", score: daily.score, word: daily.words[0]?.word.toUpperCase(), hand: data, words: us },
    { name: rival.name, score: other.score, word: other.words[0], hand: other, words: them },
  ];
  return (
    <div className="space-y-3">
      {same && <div><p className="label text-center">Same first hand</p><Tiles hand={data.first!} /></div>}
      <div className="grid grid-cols-2 gap-2 text-center text-sm">
        {players.map(({ name, score, word, hand, words }, index) => (
          <div className={`min-w-0 rounded-2xl px-1 py-3 space-y-1 ${index ? "bg-grape/20" : "bg-zap/10"}`} key={index}>
            <p className="truncate font-bold">{name} · {score}</p>
            {hand.first && !same && <Tiles hand={hand.first} />}
            <p className="text-xs text-white/60 pt-1">First word</p>
            <p className="font-black tracking-wider">{word ?? "—"}</p>
            {hand.next && <><p className="text-xs text-white/60">Next hand</p><Tiles hand={hand.next} /></>}
            <p className="text-xs text-white/60 pt-2">Unique finds</p>
            <p className="font-bold text-xs break-words">{Array.from(words).filter((w) => !shared.includes(w)).join(" · ") || "—"}</p>
          </div>
        ))}
      </div>
      <p className="text-sm text-center">{shared.length ? <><b>Both found</b> {shared.join(" · ")}</> : "No shared words today."}</p>
      {other.words.includes(null) && <p className="text-xs text-white/60">Some words are hidden by the language filter.</p>}
    </div>
  );
}

export function Rivalries({ data, daily, reload }: { data: DailyFriends; daily: DailyStatus; reload: () => void }) {
  const [selected, setSelected] = useState<string>();
  const { rivals, invitation } = data;
  const keyFor = (r: DailyRival, i: number) => r.username ?? `legacy-${i}`;
  const rival = rivals.find((r, i) => keyFor(r, i) === (selected ?? invitation?.username)) ?? rivals[0];
  const solo = !rival?.split && data.first && daily.words[0] &&
    <SoloOpening hand={data.first} word={daily.words[0].word.toUpperCase()} />;
  if (!rival) return solo ? (
    <section className="glass p-4 space-y-3">
      <h2 className="text-center font-black text-xl">Your opening</h2>
      {solo}
      <p className="text-center text-xs text-white/60">Challenge a friend to see how your paths split.</p>
    </section>
  ) : null;
  return (
    <section className="glass p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex gap-2 items-center font-black text-xl"><FiGitBranch className="text-zap" />The Split</h2>
        <button className="icon-btn" aria-label="Refresh rivalries" onClick={reload}><FiRefreshCw /></button>
      </div>
      {rivals.length > 1 && (
        <div className="flex flex-wrap gap-2">
          {rivals.map((r, i) => (
            <button key={keyFor(r, i)} aria-pressed={r === rival} onClick={() => setSelected(keyFor(r, i))}
              className={`px-3 py-2.5 rounded-full text-sm font-bold ${r === rival ? "bg-zap text-ink" : "bg-white/10"}`}>
              {r.name} {rivals.some((other) => other !== r && other.name === r.name) && r.username && `@${r.username}`} {r.finished && "✓"}
            </button>
          ))}
        </div>
      )}
      {solo}
      {rival.split ? <Split daily={daily} data={data} rival={rival} /> : (
        <p className="text-sm text-white/80">
          {rival.finished ? `${rival.name} has finished. Complete your run to compare words.` :
            data.code ? `See how your words compare once ${rival.name} finishes today’s run.` :
            `Compare words with ${rival.name} after you both finish.`}
        </p>
      )}
      <div className="rounded-2xl bg-black/20 px-3 py-3 text-center text-sm">
        <p className="label">Weekly rivalry</p>
        <div className="grid grid-cols-[1fr_auto_1fr] gap-2 items-center font-bold">
          <span className="text-right text-zap">You</span>
          <span className="text-xl tabular-nums">{rival.wins} – {rival.losses}</span>
          <span className="text-left truncate text-violet-300">{rival.name}</span>
        </div>
        <p className="text-xs text-white/65">
          {rival.ties > 0 && `${rival.ties} tied · `}One win per day · Resets Monday
        </p>
      </div>
      <p className="text-sm text-center text-orange-200">
        {rival.streak ? <>🔥 <b>{rival.streak}-day streak together</b> · {rival.split ? "See you tomorrow!" : "Keep it going today."}</>
          : "Play on the same day to start a friend streak."}
      </p>
    </section>
  );
}
