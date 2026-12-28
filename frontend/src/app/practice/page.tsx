"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { FiChevronLeft, FiRotateCcw, FiX } from "react-icons/fi";
import TourBox from "@/components/TourBox";
import { inviteCode } from "@/lib/social";
import PlayerActionPanel from "@/app/room/(game-components)/PlayerActionPanel";
import { practiceEngine } from "@/app/room/(game-components)/engines";
import type { WordChange } from "@/app/room/(game-components)/PixiTileRack/TileManager";
import { loadDictionary, SHUFFLE_PENALTY, type Dictionary } from "@/lib/gameRules";
import { markPracticed, PRACTICE_HAND, PRACTICE_LETTERS } from "@/lib/practice";
import type { Player } from "@/models/player";

type Play = { combo: number; usedWildcard: boolean };

/**
 * `target` is the data-tour name of what the tip is about; it gets a box around
 * it. `action` is what moves on to the next tip; without one, only "Next tip" does.
 */
const STEPS: { title: string; body: string; target: string; action?: "letter" | "valid" | "word" | "arrange" | "wildcard" | "combo" | "shuffle" }[] = [
  {
    title: "Welcome! These are your letters",
    body: "You always have 7 tiles. Tap one to send it up. The small number is what it’s worth.",
    target: "rack",
    action: "letter",
  },
  {
    title: "Spell a word",
    body: "Add letters to spell CAT, or any word with 3 or more. Tapped the wrong one? Tap it again to take it back.",
    target: "slots",
    action: "valid",
  },
  {
    title: "Play it",
    body: "The slots turn green when it’s a real word. Press Play word to score.",
    target: "play",
    action: "word",
  },
  {
    title: "Watch your rack refill",
    body: "The tiles you use are replaced by the ones in Next, from left to right. Play another word to see it.",
    target: "next",
    action: "word",
  },
  {
    title: "Change your mind",
    body: "Put up a few letters. Tap one to take it out and the rest slide over, or drag a tile in between two others.",
    target: "slots",
    action: "arrange",
  },
  {
    title: "★ is a wildcard",
    body: "Use the ★ in a word. It can be any letter and scores zero.",
    target: "wild",
    action: "wildcard",
  },
  {
    title: "Build a combo",
    body: "Play two words within 8 seconds. This bar shows how long you have. Keep going for up to 3× points.",
    target: "combo",
    action: "combo",
  },
  {
    title: "How many words are hiding?",
    body: "This counts the words your letters can make. With 15 or fewer, you earn bonus points for a tough hand.",
    target: "count",
  },
  {
    title: "Try Shuffle",
    body: `Stuck? Shuffle swaps 3 tiles for the ones in Next. It’s free here. In timed rounds, look for Free or −${SHUFFLE_PENALTY} points.`,
    target: "shuffle",
    action: "shuffle",
  },
  {
    title: "Sound on or off",
    body: "Tap the speaker to turn the game’s sounds off. Tap it again to bring them back.",
    target: "sound",
  },
  {
    title: "The clock",
    body: "There’s no timer in practice, so take as long as you like. In a real round, 60 seconds count down here.",
    target: "timer",
  },
];

/** Untimed practice that teaches one thing at a time. Runs entirely on the device. */
export default function PracticePage() {
  const [dict, setDict] = useState<Dictionary | null | undefined>(undefined);
  const [invite, setInvite] = useState<string | null>(null);
  const [step, setStep] = useState(0);
  const [round, setRound] = useState(0); // goes up when they start over
  const [usedWildcard, setUsedWildcard] = useState(false);
  const [open, setOpen] = useState(true);

  useEffect(() => {
    markPracticed(); // signing up later won't bring them back here
    setInvite(inviteCode());
    loadDictionary().then(setDict);
  }, []);

  // Starting over deals the first hand again, so the tips match the tiles.
  const player: Player = useMemo(
    () => ({ username: "You", score: 0, hand: PRACTICE_HAND, next: PRACTICE_LETTERS, word_history: [], words: [], isLeader: false, icon: "dog" }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [round]
  );
  const engine = useMemo(() => (dict ? practiceEngine(dict, player, PRACTICE_LETTERS) : null), [dict, player]);

  const action = STEPS[step]?.action;

  /** On to the next tip, past the wildcard one if they already found out what it does. */
  const advance = useCallback((knowsWildcard: boolean) => {
    setStep((now) => (STEPS[now + 1]?.action === "wildcard" && knowsWildcard ? now + 2 : now + 1));
  }, []);

  const startOver = () => {
    setStep(0);
    setUsedWildcard(false);
    setRound((n) => n + 1);
  };

  const onWord = useCallback(
    (play: Play) => {
      const wild = usedWildcard || play.usedWildcard;
      setUsedWildcard(wild);
      if (action === "word" || (action === "wildcard" && play.usedWildcard) || (action === "combo" && play.combo >= 2)) advance(wild);
    },
    [action, usedWildcard, advance]
  );

  const onSpell = useCallback(
    (word: string, isValid: boolean, change: WordChange) => {
      if (
        (action === "letter" && word.length > 0) ||
        (action === "valid" && isValid) ||
        (action === "arrange" && (change === "arrange" || (change === "remove" && word.length > 0)))
      ) advance(usedWildcard);
    },
    [action, usedWildcard, advance]
  );

  const onShuffle = useCallback(() => {
    if (action === "shuffle") advance(usedWildcard);
  }, [action, usedWildcard, advance]);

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
  /** Picks up at the tip they closed, or from the first one if they'd seen them all. */
  const showTips = () => {
    if (finished) startOver();
    setOpen(true);
  };
  const links = (
    <div className="flex gap-2">
      <Link href={invite ? `/daily?invite=${invite}` : "/daily"} className="btn-zap flex-1 !px-3 !py-2.5 text-sm">Today&apos;s challenge</Link>
      <Link href="/" className="btn-ghost flex-1 !px-3 !py-2.5 text-sm">Home</Link>
    </div>
  );
  return (
    <div className="practice-layout h-full flex flex-col">
      {!open ? (
        <section className="practice-coach">
          <div className="coach-bar mb-1 flex min-h-9 items-center gap-2">
            <p className="coach-label flex-1 text-xs font-bold text-violet-200">Practice</p>
            <button type="button" onClick={showTips} className="flex items-center gap-1.5 rounded-full px-3 py-2 bg-white/10 text-xs font-bold">
              <FiRotateCcw className="coach-label" aria-hidden /> Show tips again
            </button>
          </div>
          <div className="space-y-3 [@media(max-height:680px)]:space-y-2">
            <p>
              <span className="block font-black">Keep playing, or move on</span>
              <span className="block text-sm text-white/75 [@media(max-height:680px)]:hidden">
                There&apos;s no timer here, so practice as long as you like.
              </span>
            </p>
            {links}
          </div>
        </section>
      ) : (
        <section className="practice-coach" aria-live="polite">
          <div className="coach-bar mb-1 flex items-center gap-2">
            <button type="button" onClick={() => setOpen(false)} aria-label="Close tips"
              className="-ml-2 flex size-9 shrink-0 items-center justify-center rounded-full text-white/80 hover:bg-white/10">
              <FiX size={18} />
            </button>
            <p className="flex-1 text-xs font-bold text-violet-200">
              {finished ? <span className="coach-label">Practice</span> : <><span className="coach-label">Practice · </span>{step + 1}/{STEPS.length}</>}
            </p>
            {step > 0 && (
              <button type="button" onClick={() => setStep(step - 1)} aria-label="Previous tip"
                className="flex items-center gap-0.5 rounded-full py-2 pl-2 pr-3 bg-white/10 text-xs font-bold">
                <FiChevronLeft size={16} aria-hidden /><span className="coach-label">Back</span>
              </button>
            )}
            {finished ? (
              <button type="button" onClick={startOver} className="flex items-center gap-1.5 rounded-full px-3 py-2 bg-white/10 text-xs font-bold">
                <FiRotateCcw className="coach-label" aria-hidden /> Start over
              </button>
            ) : (
              <button type="button" onClick={() => advance(usedWildcard)} className="rounded-full px-3 py-2 bg-white/10 text-xs font-bold">
                {step === STEPS.length - 1 ? "Finish" : "Next tip"}
              </button>
            )}
          </div>
          {finished ? (
            <div className="space-y-3 [@media(max-height:680px)]:space-y-2">
              <p>
                <span className="block font-black">You&apos;re ready!</span>
                {/* Short screens need this space for the tiles. */}
                <span className="block text-sm text-white/75 [@media(max-height:680px)]:hidden">
                  Rounds last 60 seconds. Words must be in Zaggle&apos;s English word list (US and UK spellings).
                </span>
              </p>
              {links}
            </div>
          ) : (
            <>
              <p key={step} className="coach-tip min-h-[4.1rem] animate-fade-up">
                <span className="block font-black">{STEPS[step].title}</span>
                <span className="block text-sm leading-snug text-violet-100">{STEPS[step].body}</span>
              </p>
              <div className="coach-progress flex gap-1 mt-2" aria-hidden>
                {STEPS.map(({ title }, i) => <span key={title} className={`flex-1 h-1 rounded-full ${i <= step ? "bg-zap" : "bg-white/15"}`} />)}
              </div>
            </>
          )}
        </section>
      )}
      <div className="flex-1 min-h-0">
        <PlayerActionPanel key={round} player={player} gameCode="practice" startTime="practice" engine={engine} untimed
          needsWildcard={open && action === "wildcard"}
          onWord={onWord} onShuffle={onShuffle} onSpell={onSpell} />
      </div>
      {open && !finished && <TourBox target={STEPS[step].target} />}
    </div>
  );
}
