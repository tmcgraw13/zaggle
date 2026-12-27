"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import PlayerActionPanel from "@/app/room/(game-components)/PlayerActionPanel";
import { practiceEngine } from "@/app/room/(game-components)/engines";
import { loadDictionary, type Dictionary } from "@/lib/gameRules";
import { markPracticed } from "@/lib/practice";
import type { Player } from "@/models/player";

// An easy opening hand, then a wildcard among the first new tiles.
const HAND = "CATSERN".split("");
const LETTERS = "_LODIPEHMAGSTUR_BEANDLIKOTEWISRAFNE_COTYDALEMPURISH".split("");

type Play = { combo: number; usedWildcard: boolean };

const STEPS: { title: string; body: string; done: (p: Play) => boolean }[] = [
  {
    title: "Spell a word",
    body: "Tap tiles (or type) to spell CAT, or any word of 3+ letters. Then press Play word.",
    done: () => true,
  },
  {
    title: "Your letters change as you play",
    body: "The letters you use are replaced by the ones under NEXT. The rest stay put. Play a word and watch.",
    done: () => true,
  },
  {
    title: "★ is a wildcard",
    body: "It can be any letter you need, and scores 0. Use the ★ tile in a word.",
    done: (p) => p.usedWildcard,
  },
  {
    title: "Build a combo",
    body: "Play two words within 8 seconds of each other. Keep the chain going for up to 3x points.",
    done: (p) => p.combo >= 2,
  },
];

/** Untimed practice that teaches one thing at a time. Runs entirely on the device. */
export default function PracticePage() {
  const [dict, setDict] = useState<Dictionary | null | undefined>(undefined);
  const [step, setStep] = useState(0);
  const [usedWildcard, setUsedWildcard] = useState(false);

  useEffect(() => {
    loadDictionary().then(setDict);
  }, []);

  const player: Player = useMemo(
    () => ({ username: "You", score: 0, hand: HAND, next: LETTERS, word_history: [], words: [], isLeader: false, icon: "dog" }),
    []
  );
  const engine = useMemo(() => (dict ? practiceEngine(dict, player, LETTERS) : null), [dict, player]);

  const goTo = useCallback((next: number) => {
    setStep(next);
    if (next >= STEPS.length) markPracticed();
  }, []);

  const onWord = useCallback(
    (play: Play) => {
      const wild = usedWildcard || play.usedWildcard;
      setUsedWildcard(wild);
      if (!STEPS[step]?.done({ ...play, usedWildcard: wild })) return;
      // Already found out what the star does? Skip that lesson.
      goTo(step + 1 === 2 && wild ? 3 : step + 1);
    },
    [step, usedWildcard, goTo]
  );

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
    <div className="h-full flex flex-col">
      <section className="mx-4 mt-1 rounded-2xl border border-grape/50 bg-grape/15 px-4 py-3 sm:mx-auto sm:w-full sm:max-w-md" aria-live="polite">
        {finished ? (
          <div className="space-y-3 [@media(max-height:620px)]:space-y-2">
            <p>
              <span className="block font-black">You&apos;re ready!</span>
              {/* Short screens need this space for the tiles. */}
              <span className="block text-sm text-white/75 [@media(max-height:620px)]:hidden">
                Rounds last 60 seconds. Words must be in Zaggle&apos;s English word list (US and UK spellings). Stuck? Shuffle 3 tiles.
              </span>
            </p>
            <div className="flex gap-2">
              <Link href="/daily" className="btn-zap flex-1 !px-3 !py-2.5 text-sm">Today&apos;s challenge</Link>
              <Link href="/" className="btn-ghost flex-1 !px-3 !py-2.5 text-sm">Home</Link>
            </div>
          </div>
        ) : (
          <div>
            {/* The buttons float beside the title so the text can use the full width below them. */}
            <div className="relative z-10 float-right ml-3 flex items-center gap-3">
              <Link href="/" onClick={markPracticed} className="py-1.5 text-xs font-bold text-white/60 underline underline-offset-2">
                Skip
              </Link>
              <button type="button" onClick={() => goTo(step + 1)} className="btn-ghost !px-3 !py-1.5 text-xs">
                Next
              </button>
            </div>
            <p key={step}>
              <span className="block font-black leading-tight animate-fade-up">
                <span className="text-grape-400">{step + 1}/{STEPS.length}</span> {STEPS[step].title}
              </span>
              <span className="block text-sm leading-snug text-white/75">{STEPS[step].body}</span>
            </p>
          </div>
        )}
      </section>
      <div className="flex-1 min-h-0">
        <PlayerActionPanel player={player} gameCode="practice" startTime="practice" engine={engine} untimed onWord={onWord} />
      </div>
    </div>
  );
}
