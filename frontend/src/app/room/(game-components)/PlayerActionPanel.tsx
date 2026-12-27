"use client";

import React, { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { FiShuffle, FiVolume2, FiVolumeX, FiList, FiX } from "react-icons/fi";
import Sheet from "@/components/Sheet";
import { roomEngine, type GameEngine } from "./engines";
import { Player } from "@/models/player";
import CountdownTimer from "@/components/CountdownTimer";
import PixiTileRack, { type PixiTileRackRef, type RackBand } from "./PixiTileRack";
import { calculatePoints, formatPoints } from "@/utils/scoring";
import { COMBO_WINDOW_MS, difficultyBonus, loadDictionary, predictPlay, type Dictionary } from "@/lib/gameRules";
import type { PlayResult } from "./engines";
import { sfx, isMuted, setMuted, warmUpSound } from "@/services/soundService";
import { buzz } from "@/lib/haptics";

const COMBO_LABELS = ["", "", "NICE", "GREAT", "AWESOME", "ON FIRE", "UNSTOPPABLE"];
function comboLabel(combo: number) {
  return COMBO_LABELS[Math.min(combo, COMBO_LABELS.length - 1)];
}

interface ScorePopup {
  id: number;
  points: number;
  label: string;
  big: boolean;
}

// Point penalty for manual shuffle
const SHUFFLE_PENALTY = 5;

// Three 44px buttons, their gaps, and a little air.
const TOOLS_COLUMN_HEIGHT = 160;

interface PlayerActionPanelProps {
  player: Player;
  gameCode: string;
  startTime: string;
  /** Defaults to the live room (room-play). */
  engine?: GameEngine;
  /** Text under "Time!" when the clock runs out. */
  timeUpNote?: string;
  /** Practice: no clock. */
  untimed?: boolean;
  /** Every word that counted, as it's played. `usedWildcard` if a wildcard was in it. */
  onWord?: (play: { combo: number; usedWildcard: boolean }) => void;
  /** Shown between the word slots and the tiles (the live scores); told how many px high that space is. */
  aside?: (height: number) => React.ReactNode;
}

const PlayerActionPanel: React.FC<PlayerActionPanelProps> = ({
  player,
  gameCode,
  startTime,
  engine,
  timeUpNote = "Tallying scores…",
  untimed = false,
  onWord,
  aside,
}) => {
  const eng = useMemo(() => engine ?? roomEngine(gameCode), [engine, gameCode]);
  const [message, setMessage] = useState<string>("");
  const [current_player, setPlayer] = useState<Player>(player);
  const [error, setError] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const [dictionary, setDictionary] = useState<Dictionary | null>(null);
  const [dictionaryLoaded, setDictionaryLoaded] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isTimeUp, setIsTimeUp] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [isShuffling, setIsShuffling] = useState(false);
  const [band, setBand] = useState<RackBand | null>(null);

  // Juice / engagement state
  const [combo, setCombo] = useState(0);
  const [comboWindowMs, setComboWindowMs] = useState(8000);
  const [comboFraction, setComboFraction] = useState(0); // 1 → 0 as the combo window drains
  const [popups, setPopups] = useState<ScorePopup[]>([]);
  const [flash, setFlash] = useState<"good" | "jackpot" | "bad" | null>(null);
  const [scoreBump, setScoreBump] = useState(0);
  const [timeLeft, setTimeLeft] = useState<number | null>(null);
  const [muted, setMutedState] = useState(false);
  const comboExpiresAt = useRef(0);
  const popupId = useRef(0);

  // Words are scored here first and confirmed by the server in the background,
  // one at a time and in order. playerRef is always the newest state.
  const playerRef = useRef<Player>(player);
  const comboRef = useRef(0);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const waiting = useRef(0);
  const epoch = useRef(0); // bumped when queued words no longer apply

  const commit = useCallback((next: Player) => {
    playerRef.current = next;
    setPlayer(next);
  }, []);
  const history = current_player.words ?? current_player.word_history.map((word) => ({ word, points: calculatePoints(word) }));
  const wordCount = useMemo(
    () => (dictionary && current_player.hand?.length ? dictionary.count(current_player.hand) : null),
    [dictionary, current_player.hand]
  );

  useEffect(() => {
    setMutedState(isMuted());
    warmUpSound();
  }, []);

  const triggerFlash = useCallback((kind: "good" | "jackpot" | "bad") => {
    setFlash(kind);
    setTimeout(() => setFlash(null), kind === "jackpot" ? 600 : 250);
  }, []);

  const addPopup = useCallback((points: number, label: string, big: boolean) => {
    const id = ++popupId.current;
    setPopups((prev) => [...prev, { id, points, label, big }]);
    setTimeout(() => setPopups((prev) => prev.filter((p) => p.id !== id)), 1200);
  }, []);

  // Drain the combo meter; when it empties the streak is gone.
  useEffect(() => {
    if (combo === 0) return;
    const interval = setInterval(() => {
      const remaining = comboExpiresAt.current - Date.now();
      if (remaining <= 0) {
        if (combo >= 2) sfx.comboLost();
        comboRef.current = 0;
        setCombo(0);
        setComboFraction(0);
      } else {
        setComboFraction(remaining / comboWindowMs);
      }
    }, 50);
    return () => clearInterval(interval);
  }, [combo, comboWindowMs]);

  // Ticking clock in the final 10 seconds.
  const handleTick = useCallback((left: number) => {
    setTimeLeft(left);
    if (left > 0 && left <= 10) sfx.tick(left <= 5);
  }, []);

  const toggleMute = useCallback(() => {
    setMutedState((m) => {
      setMuted(!m);
      return !m;
    });
  }, []);

  const tileRackRef = useRef<PixiTileRackRef>(null);
  const hasEndedGame = useRef(false);
  const isAutoShuffling = useRef(false);

  // Handle timer expiration
  const handleTimeUp = useCallback(() => {
    if (hasEndedGame.current) return;
    hasEndedGame.current = true;
    setIsTimeUp(true);
    // Let words that are still on their way land first (the server allows 2.5s).
    Promise.race([queue.current, new Promise((r) => setTimeout(r, 2500))]).then(() => eng.timeUp());
  }, [eng]);

  // Reset game state when startTime changes (new game)
  useEffect(() => {
    hasEndedGame.current = false;
    setIsTimeUp(false);
    comboRef.current = 0;
    setCombo(0);
    setComboFraction(0);
    setTimeLeft(null);
  }, [startTime]);

  // Load dictionary on mount. Without it the server still checks every word.
  useEffect(() => {
    let gone = false;
    loadDictionary().then((d) => {
      if (gone) return;
      setDictionary(d);
      setDictionaryLoaded(true);
    });
    return () => {
      gone = true;
    };
  }, []);

  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showNotice = useCallback((text: string) => {
    setNotice(text);
    if (noticeTimer.current) clearTimeout(noticeTimer.current);
    noticeTimer.current = setTimeout(() => setNotice(null), 2600);
  }, []);
  useEffect(
    () => () => {
      if (noticeTimer.current) clearTimeout(noticeTimer.current);
    },
    []
  );

  /** Points, combo, sound and new tiles for a word that counted. */
  const celebrate = useCallback(
    (word: string, result: PlayResult) => {
      const points = result.points ?? 0;
      const tough = result.difficulty_bonus ?? 0;
      const newCombo = result.combo || 1;
      const windowMs = result.combo_window ? result.combo_window * 1000 : COMBO_WINDOW_MS;
      const isSeven = word.length >= 7;

      const parts = [`+${formatPoints(points)}`];
      if (newCombo >= 2) parts.push(`x${result.multiplier} combo`);
      if (tough > 0) parts.push(`+${tough} tough hand`);
      setError(null);
      setMessage(parts.join(" · "));

      comboRef.current = newCombo;
      comboExpiresAt.current = Date.now() + windowMs;
      setCombo(newCombo);
      setComboWindowMs(windowMs);
      setComboFraction(1);

      const big = isSeven || newCombo >= 5 || points >= 30;
      const label = isSeven ? "ZAGGLE! ALL 7" : newCombo >= 2 ? `${comboLabel(newCombo)} x${result.multiplier}` : "";
      addPopup(points, label, big);
      setScoreBump((n) => n + 1);
      sfx.word(newCombo, word.length);
      if (big) sfx.jackpot();
      triggerFlash(big ? "jackpot" : "good");
      buzz(big ? "big" : "tap");

      tileRackRef.current?.spendWord();
      commit(result.player);
      if (result.swapped) showNotice("No words in that hand. Here are 3 free new tiles!");
      const last = result.player.words?.[result.player.words.length - 1]?.word ?? "";
      onWord?.({ combo: newCombo, usedWildcard: /[a-z_]/.test(last) });
    },
    [addPopup, commit, onWord, showNotice, triggerFlash]
  );

  const reject = useCallback(
    (text: string) => {
      const lost = comboRef.current >= 2;
      setMessage(lost ? `${text} — combo lost!` : text);
      if (lost) sfx.comboLost();
      else sfx.invalid();
      buzz("error");
      comboRef.current = 0;
      setCombo(0);
      setComboFraction(0);
      triggerFlash("bad");
      tileRackRef.current?.shakeInvalidWord();
    },
    [triggerFlash]
  );

  /** A request failed, so we can't tell what the server has. Ask, and carry on from there. */
  const recover = useCallback(async () => {
    epoch.current++;
    setIsSubmitting(true);
    const expected = playerRef.current.word_history.length;
    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        const fresh = await eng.sync(playerRef.current);
        commit(fresh);
        setError(null);
        if (fresh.word_history.length < expected) showNotice("Connection hiccup. Your last word didn't count.");
        setIsSubmitting(false);
        return;
      } catch {
        setMessage("");
        setError("Reconnecting…");
        await new Promise((r) => setTimeout(r, 700 * (attempt + 1)));
      }
    }
    setError("No connection");
    setIsSubmitting(false);
  }, [commit, eng, showNotice]);

  /** Confirm a word already shown as played. */
  const confirm = useCallback(
    (word: string) => {
      const mine = epoch.current;
      waiting.current++;
      queue.current = queue.current.then(async () => {
        try {
          if (epoch.current !== mine) return;
          const result = await eng.play(word, playerRef.current);
          if (!result.valid) {
            // The server disagrees: go back to what it has, dropping words played since.
            epoch.current++;
            commit(result.player);
            reject(result.message);
          } else if (waiting.current === 1) {
            commit(result.player); // nothing newer on screen: take the server's version
          }
        } catch {
          await recover();
        } finally {
          waiting.current--;
        }
      });
    },
    [commit, eng, recover, reject]
  );

  // Handle word submission from PixiTileRack
  const handleWordSubmit = useCallback(
    async (raw: string) => {
      if (isSubmitting || isShuffling || isTimeUp) return;
      const word = raw.toUpperCase();
      const now = playerRef.current;
      const comboBefore = Date.now() < comboExpiresAt.current ? comboRef.current : 0;

      const play = dictionary && now.next ? predictPlay(dictionary, now.hand, now.next, word, comboBefore) : null;
      if (play) {
        const words = [...(now.words ?? now.word_history.map((w) => ({ word: w, points: calculatePoints(w) }))), play.word];
        celebrate(word, {
          valid: true,
          message: "Valid word",
          swapped: play.swapped,
          combo: play.combo,
          points: play.word.points,
          multiplier: play.multiplier,
          difficulty_bonus: play.bonus,
          player: {
            ...now,
            hand: play.hand,
            next: play.next,
            score: now.score + play.word.points,
            words,
            word_history: words.map((w) => w.word),
            combo: play.combo,
          },
        });
        confirm(word);
        return;
      }

      // Can't work it out here (no word list, or the next letters aren't known yet): wait for the server.
      setIsSubmitting(true);
      setError(null);
      await queue.current;
      try {
        const result = await eng.play(word, playerRef.current);
        if (result.valid) celebrate(word, result);
        else {
          commit(result.player);
          reject(result.message);
        }
      } catch {
        await recover();
      } finally {
        setIsSubmitting(false);
      }
    },
    [celebrate, commit, confirm, dictionary, eng, isShuffling, isSubmitting, isTimeUp, recover, reject]
  );

  // The last word's points stay up until the next word is started.
  const handleWordChange = useCallback((word: string) => {
    if (word.length === 1) setMessage("");
  }, []);

  // A new round hands us a fresh player.
  useEffect(() => {
    epoch.current++;
    commit(player);
  }, [player, commit]);

  const performShuffle = useCallback(async () => {
    if (isShuffling || isTimeUp) return;
    setIsShuffling(true);
    try {
      await queue.current; // words first, then the shuffle
      const result = await eng.shuffle(playerRef.current);
      tileRackRef.current?.clearWord();
      commit(result.player);
      if (result.penalty_applied) setMessage(`-${result.penalty_amount} pts (shuffle)`);
      else showNotice("Free shuffle: 3 new tiles");
    } catch (err) {
      console.error("Failed to shuffle hand:", err);
      await recover();
    } finally {
      setIsShuffling(false);
      isAutoShuffling.current = false;
    }
  }, [commit, eng, isShuffling, isTimeUp, recover, showNotice]);

  // Never leave a player stuck: a hand with no words gets shuffled for them.
  useEffect(() => {
    if (wordCount !== 0 || isTimeUp || isShuffling || isAutoShuffling.current) return;
    isAutoShuffling.current = true;
    performShuffle();
  }, [wordCount, isTimeUp, isShuffling, performShuffle]);

  if (!dictionaryLoaded) {
    return (
      <div className="h-full flex items-center justify-center overflow-hidden">
        <div className="text-center">
          <div className="w-10 h-10 rounded-full border-4 border-white/10 border-t-zap animate-spin mx-auto mb-4" />
          <p className="text-white/50 font-semibold">Shuffling the tiles…</p>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col relative">
      {/* HUD */}
      <div className="w-full max-w-xl mx-auto px-4 pt-2">
        <div className="glass !rounded-[1.75rem] flex items-center gap-3 pl-2 pr-4 py-2">
          {/* Timer */}
          <div className="w-14 h-14 flex-shrink-0">
            {untimed ? (
              <span
                className="w-full h-full rounded-full border-4 border-white/10 flex items-center justify-center text-2xl font-black text-white/60"
                role="img"
                aria-label="No time limit"
              >
                ∞
              </span>
            ) : (
              <CountdownTimer startTime={startTime} onTimeUp={handleTimeUp} onTick={handleTick} />
            )}
          </div>

          {/* Center: message + word count */}
          <div className="flex-1 min-w-0 flex flex-col justify-center">
            {message ? (
              <p
                key={message}
                className={`text-sm font-black truncate animate-pop-in ${
                  message.startsWith("+")
                    ? "text-zap"
                    : message.startsWith("-")
                    ? "text-rose-400"
                    : "text-amber-300"
                }`}
              >
                {message}
              </p>
            ) : error ? (
              <p className="text-xs text-rose-400 truncate">{error}</p>
            ) : (
              <p className="text-sm font-bold text-white/40">Go!</p>
            )}

            {wordCount !== null && (
              <div className="flex items-center gap-1.5 mt-0.5">
                <span
                  className={`text-[11px] font-semibold ${
                    wordCount === 0 ? "text-rose-400 animate-pulse" : "text-white/40"
                  }`}
                >
                  {wordCount === 0 ? "Shuffling…" : wordCount === 1 ? "1 word possible" : `${wordCount}+ words possible`}
                </span>
                {wordCount > 0 && wordCount <= 15 && (
                  <span className="chip bg-amber-300/15 text-amber-300">+{difficultyBonus(wordCount)} tough</span>
                )}
              </div>
            )}
          </div>

          {/* Score */}
          <div className="text-right flex-shrink-0">
            <p
              key={scoreBump}
              className={`text-3xl font-black tabular-nums leading-none ${scoreBump ? "animate-score-pop" : ""}`}
            >
              {current_player.score ?? 0}
            </p>
            <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-white/40 mt-1">pts</p>
          </div>
        </div>

        {/* Combo meter */}
        <div className="h-9 px-2 flex items-center gap-3">
        <div className="flex-1 min-w-0 flex items-center gap-2">
          {combo >= 2 ? (
            <>
              <span
                key={combo}
                className={`text-xs font-black tracking-wider animate-score-pop ${
                  combo >= 5 ? "text-orange-400" : combo >= 3 ? "text-amber-300" : "text-zap"
                }`}
              >
                {combo >= 5 ? "\u{1F525} " : ""}
                {combo}x COMBO
              </span>
              <div className="flex-1 h-1.5 bg-white/10 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full ${
                    comboFraction < 0.3 ? "bg-rose-400" : combo >= 5 ? "bg-orange-400" : "bg-zap"
                  }`}
                  style={{ width: `${Math.max(0, comboFraction) * 100}%` }}
                />
              </div>
            </>
          ) : combo === 1 ? (
            <>
              <span className="text-[11px] font-semibold text-white/50">Quick, play another!</span>
              <div className="flex-1 h-1 bg-white/10 rounded-full overflow-hidden">
                <div className="h-full bg-white/40 rounded-full" style={{ width: `${Math.max(0, comboFraction) * 100}%` }} />
              </div>
            </>
          ) : (
            <span className="text-[11px] font-semibold text-white/40 truncate">Chain words within 8s for up to 3x</span>
          )}
        </div>
          {/* The tiles you'll get next: used letters are replaced from here, in order. */}
          {current_player.next && current_player.next.length > 0 && (
            <div className="flex items-center gap-1 flex-shrink-0" aria-label={`Next letters: ${current_player.next.slice(0, 3).join(", ").replace(/_/g, "wildcard")}`}>
              <span className="text-[10px] font-black uppercase tracking-[0.14em] text-white/40 mr-0.5">Next</span>
              {current_player.next.slice(0, 3).map((l, i) => (
                <span
                  key={i}
                  className={`ztile !rounded-md w-6 h-6 text-xs ${l === "_" ? "ztile-wild" : ""}`}
                  style={{ opacity: 1 - i * 0.2 }}
                >
                  {l === "_" ? "★" : l}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Final-seconds vignette */}
      {timeLeft !== null && timeLeft > 0 && timeLeft <= 10 && !isTimeUp && (
        <div
          className="pointer-events-none absolute inset-0 z-10 animate-pulse"
          style={{ boxShadow: `inset 0 0 ${timeLeft <= 5 ? 80 : 40}px rgba(239,68,68,${timeLeft <= 5 ? 0.55 : 0.3})` }}
        />
      )}

      {/* Screen flash */}
      {flash && (
        <div
          className={`pointer-events-none absolute inset-0 z-10 transition-opacity ${
            flash === "jackpot"
              ? "bg-zap/25"
              : flash === "good"
              ? "bg-zap/[0.06]"
              : "bg-rose-500/15"
          }`}
        />
      )}

      {/* Floating score popups */}
      <div className="pointer-events-none absolute inset-x-0 top-1/3 z-20 flex flex-col items-center">
        {popups.map((p) => (
          <div key={p.id} className={`absolute text-center ${p.big ? "animate-jackpot" : "animate-float-up"}`}>
            <div
              className={`font-black drop-shadow-lg ${
                p.big ? "text-6xl text-zap" : "text-4xl text-white"
              }`}
            >
              +{p.points}
            </div>
            {p.label && (
              <div className={`font-black tracking-widest ${p.big ? "text-lg text-white" : "text-sm text-zap"}`}>
                {p.label}
              </div>
            )}
          </div>
        ))}
      </div>

      {notice && (
        <p
          key={notice}
          role="status"
          className="pointer-events-none absolute inset-x-0 top-[46%] z-20 mx-auto w-fit max-w-[16rem] rounded-2xl bg-grape px-4 py-2 text-center text-sm font-bold text-white shadow-lg animate-pop-in"
        >
          {notice}
        </p>
      )}

      {/* PixiTileRack - takes all remaining space */}
      <div className="relative flex-1 min-h-0 overflow-hidden">
        <PixiTileRack
          ref={tileRackRef}
          hand={current_player.hand || []}
          dictionary={dictionary?.words ?? null}
          onWordSubmit={handleWordSubmit}
          onWordChange={handleWordChange}
          disabled={isSubmitting || isShuffling || isTimeUp}
          onBandChange={setBand}
        />
        {/* Floats between the word slots and the tiles, so it never covers either. */}
        {band && (
          <div className="pointer-events-none absolute inset-x-0" style={{ top: band.top, height: band.height }}>
            {aside?.(band.height)}
            {/* Side tools: shuffle, sound, history. In a row when there's no room for a column. */}
            <div
              className={`absolute right-3 lg:right-[calc(50%-22rem)] top-1/2 -translate-y-1/2 z-20 flex gap-2 pointer-events-auto ${
                band.height >= TOOLS_COLUMN_HEIGHT ? "flex-col" : "flex-row"
              }`}
            >
              {wordCount !== null && wordCount > 0 && !isTimeUp && (
                <button
                  onClick={performShuffle}
                  disabled={isShuffling}
                  className={`icon-btn w-11 h-11 disabled:opacity-50 ${
                    wordCount <= 15 ? "!bg-zap/15 !border-zap/50 !text-zap" : ""
                  }`}
                  title={wordCount <= 15 ? "Free shuffle!" : `Shuffle costs ${SHUFFLE_PENALTY} points`}
                  aria-label={wordCount <= 15 ? "Free shuffle" : `Shuffle (-${SHUFFLE_PENALTY}pts)`}
                >
                  <FiShuffle size={18} className={isShuffling ? "animate-spin" : ""} />
                </button>
              )}
              <button
                onClick={toggleMute}
                className="icon-btn w-11 h-11"
                aria-label={muted ? "Unmute sounds" : "Mute sounds"}
                title={muted ? "Unmute" : "Mute"}
              >
                {muted ? <FiVolumeX size={18} /> : <FiVolume2 size={18} />}
              </button>
              <button
                type="button"
                className="icon-btn w-11 h-11 relative"
                onClick={() => setShowHistory(true)}
                aria-label="Show word history"
                title="Your words"
              >
                <FiList size={18} />
                {history.length > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-zap text-ink text-[10px] font-black flex items-center justify-center">
                    {history.length}
                  </span>
                )}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Time's up overlay */}
      {isTimeUp && (
        <div className="absolute inset-0 bg-ink/80 backdrop-blur-sm flex items-center justify-center z-30">
          <div className="text-center animate-pop-in">
            <p className="text-5xl font-black mb-2">Time!</p>
            <p className="text-white/50 font-semibold">{timeUpNote}</p>
          </div>
        </div>
      )}

      {/* Word history sheet */}
      {showHistory && (
        <Sheet onClose={() => setShowHistory(false)}>
          <div className="flex items-center justify-between px-6 pt-4 pb-2">
            <h2 className="text-xl font-black">Your words</h2>
            <button
              type="button"
              className="icon-btn w-9 h-9"
              onClick={() => setShowHistory(false)}
              aria-label="Close"
            >
              <FiX size={18} />
            </button>
          </div>
          <div className="px-6 pb-6 pt-2">
            {history.length === 0 ? (
              <p className="text-white/40 text-center py-10 font-semibold">No words yet. Get spelling!</p>
            ) : (
              <div className="space-y-2">
                {history.map(({ word, points }, index) => (
                  <div
                    key={index}
                    className="flex justify-between items-center bg-white/[0.04] border border-white/[0.06] rounded-2xl px-4 py-3"
                  >
                    <span className="font-black tracking-[0.12em]">{word.toUpperCase()}</span>
                    <span className="text-zap font-black tabular-nums">{points}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </Sheet>
      )}
    </div>
  );
};

export default PlayerActionPanel;
