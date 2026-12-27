"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { FiShuffle } from "react-icons/fi";
import { inviteCode } from "@/lib/social";
import PlayerActionPanel from "@/app/room/(game-components)/PlayerActionPanel";
import { practiceEngine } from "@/app/room/(game-components)/engines";
import { loadDictionary, SHUFFLE_PENALTY, type Dictionary } from "@/lib/gameRules";
import { markPracticed, PRACTICE_HAND, PRACTICE_LETTERS } from "@/lib/practice";
import type { Player } from "@/models/player";

type Play = { combo: number; usedWildcard: boolean };

const STEPS = [
  {
    title: "Spell a word",
    body: "Tap or type C, A, T. Then press Play word. Any word with 3+ letters works.",
    action: "word",
  },
  {
    title: "Watch your rack refill",
    body: "Everyone draws letters in the same order. Play a 3-letter word to get the 3 tiles shown beside Next, from left to right.",
    action: "word",
  },
  {
    title: "★ is a wildcard",
    body: "Use the ★ in a word. It can be any letter and scores zero.",
    action: "wildcard",
  },
  {
    title: "Build a combo",
    body: "Play two words within 8 seconds. Keep going for up to 3× points.",
    action: "combo",
  },
  {
    title: "Try Shuffle",
    body: `Tap Shuffle to swap 3 tiles for the ones in Next. It’s free here. In timed rounds, look for Free or −${SHUFFLE_PENALTY} points.`,
    action: "shuffle",
  },
] as const;

/** Untimed practice that teaches one thing at a time. Runs entirely on the device. */
export default function PracticePage() {
  const [dict, setDict] = useState<Dictionary | null | undefined>(undefined);
  const [invite, setInvite] = useState<string | null>(null);
  const [step, setStep] = useState(0);
  const [usedWildcard, setUsedWildcard] = useState(false);

  useEffect(() => {
    setInvite(inviteCode());
    loadDictionary().then(setDict);
  }, []);

  const player: Player = useMemo(
    () => ({ username: "You", score: 0, hand: PRACTICE_HAND, next: PRACTICE_LETTERS, word_history: [], words: [], isLeader: false, icon: "dog" }),
    []
  );
  const engine = useMemo(() => (dict ? practiceEngine(dict, player, PRACTICE_LETTERS) : null), [dict, player]);

  const goTo = useCallback((next: number) => {
    setStep(next);
    if (next >= STEPS.length) markPracticed();
  }, []);

  const onWord = useCallback(
    (play: Play) => {
      const wild = usedWildcard || play.usedWildcard;
      setUsedWildcard(wild);
      const action = STEPS[step]?.action;
      if (!action || action === "shuffle") return;
      if (action === "wildcard" && !wild) return;
      if (action === "combo" && play.combo < 2) return;
      // Already found out what the star does? Skip that lesson.
      const next = step + 1;
      goTo(STEPS[next]?.action === "wildcard" && wild ? next + 1 : next);
    },
    [step, usedWildcard, goTo]
  );

  const onShuffle = useCallback(() => {
    if (STEPS[step]?.action === "shuffle") goTo(step + 1);
  }, [step, goTo]);

  if (dict === undefined) {
    return (
      <div className="h-full flex items-center justify-center">
        <div className="w-8 h-8 rounded-full border-4 border-white/10 border-t-zap animate-spin" />
      </div>
    );
  }
  if (!engine) {
    return (
      <div className="h-full flex flex-col items-center justify-center gap-4 px-6 text-center">
        <p className="text-white/60">Couldn&apos;t load the word list. Check your connection and try again.</p>
        <button className="btn-zap" onClick={() => loadDictionary().then(setDict)}>Try again</button>
      </div>
    );
  }

  const finished = step >= STEPS.length;
  return (
    <div className="practice-layout h-full flex flex-col">
      <section className="practice-coach" aria-live="polite">
        {finished ? (
          <div className="space-y-3 [@media(max-height:620px)]:space-y-2">
            <p>
              <span className="block font-black">You&apos;re ready!</span>
              {/* Short screens need this space for the tiles. */}
              <span className="block text-sm text-white/75 [@media(max-height:620px)]:hidden">
                Rounds last 60 seconds. Words must be in Zaggle&apos;s English word list (US and UK spellings).
              </span>
            </p>
            <div className="flex gap-2">
              <Link href={invite ? `/daily?invite=${invite}` : "/daily"} className="btn-zap flex-1 !px-3 !py-2.5 text-sm">Today&apos;s challenge</Link>
              <Link href="/" className="btn-ghost flex-1 !px-3 !py-2.5 text-sm">Home</Link>
            </div>
          </div>
        ) : (
          <>
            <div className="flex gap-2 justify-between items-center">
              <p className="text-xs font-bold text-violet-200">Practice · {step + 1}/{STEPS.length}</p>
              <div className="flex gap-3 items-center">
                <Link href={invite ? `/daily?invite=${invite}` : "/"} onClick={markPracticed}
                  className="py-2 text-xs font-bold text-white/80 underline underline-offset-2">Skip</Link>
                <button type="button" onClick={() => goTo(step + 1)} className="rounded-full px-3 py-2 bg-white/10 text-xs font-bold">
                  {step === STEPS.length - 1 ? "Finish" : "Next tip"}
                </button>
              </div>
            </div>
            <p key={step} className="animate-fade-up">
              <span className="flex items-center gap-2 font-black">
                {STEPS[step].action === "shuffle" && <FiShuffle aria-hidden />}
                {STEPS[step].title}
              </span>
              <span className="block text-sm leading-snug text-violet-100">{STEPS[step].body}</span>
            </p>
            <div className="flex gap-1 mt-3" aria-hidden>
              {STEPS.map(({ title }, i) => <span key={title} className={`flex-1 h-1 rounded-full ${i <= step ? "bg-zap" : "bg-white/15"}`} />)}
            </div>
          </>
        )}
      </section>
      <div className="flex-1 min-h-0">
        <PlayerActionPanel player={player} gameCode="practice" startTime="practice" engine={engine} untimed onWord={onWord} onShuffle={onShuffle} />
      </div>
    </div>
  );
}
