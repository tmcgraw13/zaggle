"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import { FiShuffle, FiVolume2, FiVolumeX, FiList, FiX } from "react-icons/fi";
import Sheet from "@/components/Sheet";
import { playWord, getWordCount, shuffleHand } from "@/services/apiService";
import { Player } from "@/models/player";
import CountdownTimer from "@/components/CountdownTimer";
import PixiTileRack, { PixiTileRackRef } from "./PixiTileRack";
import { calculatePoints, formatPoints } from "@/utils/scoring";
import socket from "@/utils/socket";
import { sfx, isMuted, setMuted } from "@/services/soundService";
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

// Difficulty bonus based on available words (fewer words = bigger bonus)
// Free shuffle threshold: 15 words or less
function getDifficultyBonus(wordCount: number): number {
  if (wordCount === 1) return 15;      // Only 1 word possible - huge bonus!
  if (wordCount <= 3) return 10;       // Very limited options
  if (wordCount <= 5) return 7;        // Limited options
  if (wordCount <= 9) return 4;        // Somewhat limited
  if (wordCount <= 15) return 2;       // Slightly limited (free shuffle zone)
  return 0;                            // 16+ words - no bonus
}

interface PlayerActionPanelProps {
  player: Player;
  gameCode: string;
  startTime: string;
}

const PlayerActionPanel: React.FC<PlayerActionPanelProps> = ({
  player,
  gameCode,
  startTime,
}) => {
  const [submittedInputs, setSubmittedInputs] = useState<string[]>(
    player.word_history
  );
  const [message, setMessage] = useState<string>("");
  const [current_player, setPlayer] = useState<Player>(player);
  const [error, setError] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const [dictionary, setDictionary] = useState<Set<string>>(new Set());
  const [dictionaryLoaded, setDictionaryLoaded] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isTimeUp, setIsTimeUp] = useState(false);
  const [wordCount, setWordCount] = useState<number | null>(null);
  const [isShuffling, setIsShuffling] = useState(false);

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

  useEffect(() => setMutedState(isMuted()), []);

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
    console.log("Time's up! Ending game...");
    socket.emit("end_game", gameCode);
  }, [gameCode]);

  // Reset game state when startTime changes (new game)
  useEffect(() => {
    hasEndedGame.current = false;
    setIsTimeUp(false);
    setCombo(0);
    setComboFraction(0);
    setTimeLeft(null);
  }, [startTime]);

  // Load dictionary on mount
  useEffect(() => {
    const loadDictionary = async () => {
      try {
        const response = await fetch("/curated_dictionary.json");
        if (!response.ok) {
          throw new Error("Failed to load dictionary");
        }
        const words: string[] = await response.json();
        setDictionary(new Set(words.map((w) => w.toUpperCase())));
        setDictionaryLoaded(true);
        console.log(`Dictionary loaded: ${words.length} words`);
      } catch (err) {
        console.error("Failed to load dictionary:", err);
        // Fallback: still allow gameplay, server will validate
        setDictionaryLoaded(true);
      }
    };

    loadDictionary();
  }, []);

  // Handle word submission from PixiTileRack
  const handleWordSubmit = useCallback(
    async (word: string) => {
      if (isSubmitting || isTimeUp) return;

      setIsSubmitting(true);
      setError(null);

      // Calculate difficulty bonus before submission (based on current word count)
      const difficultyBonus = wordCount !== null ? getDifficultyBonus(wordCount) : 0;

      try {
        const result = await playWord(word.toLowerCase(), current_player, gameCode, difficultyBonus);

        if (result.message === "Valid word") {
          const basePoints: number = result.base_points ?? calculatePoints(word);
          const totalPoints: number = result.points ?? basePoints + difficultyBonus;
          const newCombo: number = result.combo ?? 1;
          const windowMs = (result.combo_window ?? 8) * 1000;
          const isSeven = word.length >= 7;

          const parts = [`+${formatPoints(totalPoints)}`];
          if (newCombo >= 2) parts.push(`x${result.multiplier} combo`);
          if (difficultyBonus > 0) parts.push(`+${difficultyBonus} tough hand`);
          setMessage(parts.join(" · "));

          // Combo bookkeeping (server is authoritative on the multiplier)
          setCombo(newCombo);
          setComboWindowMs(windowMs);
          comboExpiresAt.current = Date.now() + windowMs;
          setComboFraction(1);

          // Feedback
          const big = isSeven || newCombo >= 5 || totalPoints >= 30;
          const label = isSeven
            ? "ZAGGLE! ALL 7"
            : newCombo >= 2
            ? `${comboLabel(newCombo)} x${result.multiplier}`
            : "";
          addPopup(totalPoints, label, big);
          setScoreBump((n) => n + 1);
          sfx.word(newCombo, word.length);
          if (big) {
            sfx.jackpot();
            triggerFlash("jackpot");
          } else {
            triggerFlash("good");
          }
          buzz(big ? "big" : "tap");

          console.log("New player data from server:", result.player);
          console.log("New hand:", result.player.hand);
          setPlayer(result.player);
          setSubmittedInputs((prev) => [...prev, word.toUpperCase()]);

          // Clear the tile rack
          tileRackRef.current?.clearWord();

          // Notify other players of score update
          socket.emit("score_update", { gameCode });
        } else {
          setMessage(combo >= 2 ? `${result.message} — combo lost!` : result.message);
          if (combo >= 2) sfx.comboLost();
          else sfx.invalid();
          buzz("error");
          setCombo(0);
          setComboFraction(0);
          triggerFlash("bad");
          // Shake the tiles for invalid word
          tileRackRef.current?.shakeInvalidWord();
        }
      } catch (err) {
        if (err instanceof Error) {
          setError(err.message);
        } else {
          setError("An unknown error occurred");
        }
        tileRackRef.current?.shakeInvalidWord();
      } finally {
        setIsSubmitting(false);
      }
    },
    [current_player, gameCode, isSubmitting, isTimeUp, wordCount, combo, addPopup, triggerFlash]
  );

  // Handle word change (for real-time feedback)
  const handleWordChange = useCallback(
    (word: string, isValid: boolean, points: number) => {
      // Clear previous message when word changes
      if (word.length === 0) {
        setMessage("");
      }
    },
    []
  );

  // Update current_player when player prop changes
  useEffect(() => {
    setPlayer(player);
    setSubmittedInputs(player.word_history);
  }, [player]);

  // Perform shuffle (with or without penalty)
  const performShuffle = useCallback(async (withPenalty: boolean) => {
    if (isShuffling || isTimeUp) return;

    setIsShuffling(true);
    try {
      const result = await shuffleHand(gameCode, current_player.username, withPenalty);
      if (result.player) {
        setPlayer(result.player);

        // Show appropriate message
        if (result.penalty_applied) {
          setMessage(`-${result.penalty_amount} pts (shuffle)`);
        } else {
          setMessage("Auto-shuffled!");
        }

        // Clear the tile rack
        tileRackRef.current?.clearWord();

        // Notify other players of score update
        socket.emit("score_update", { gameCode });
      }
    } catch (err) {
      console.error("Failed to shuffle hand:", err);
      setError("Failed to shuffle letters");
    } finally {
      setIsShuffling(false);
      isAutoShuffling.current = false;
    }
  }, [gameCode, current_player.username, isShuffling, isTimeUp]);

  // Fetch word count when hand changes and auto-shuffle if no words possible
  useEffect(() => {
    const fetchWordCount = async () => {
      if (!current_player.hand || current_player.hand.length === 0) {
        setWordCount(null);
        return;
      }

      // Skip if already auto-shuffling
      if (isAutoShuffling.current) return;

      try {
        const result = await getWordCount(current_player.hand);
        setWordCount(result.count);
        console.log(`Word count for hand: ${result.count}`, result.sample_words);

        // Auto-shuffle if no words possible (no penalty)
        if (result.count === 0 && !isTimeUp && !isShuffling) {
          console.log("No words possible - auto-shuffling...");
          isAutoShuffling.current = true;
          performShuffle(false); // false = no penalty
        }
      } catch (err) {
        console.error("Failed to get word count:", err);
        setWordCount(null);
      }
    };

    fetchWordCount();
  }, [current_player.hand, isTimeUp, isShuffling, performShuffle]);

  // Handle manual shuffle button click (free if <= 15 words, otherwise penalty)
  const handleShuffle = useCallback(async () => {
    if (isShuffling || isTimeUp) return;
    const applyPenalty = wordCount !== null && wordCount > 15;
    await performShuffle(applyPenalty);
  }, [performShuffle, isShuffling, isTimeUp, wordCount]);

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
      <div className="px-4 pt-2">
        <div className="glass !rounded-[1.75rem] flex items-center gap-3 pl-2 pr-4 py-2">
          {/* Timer */}
          <div className="w-14 h-14 flex-shrink-0">
            <CountdownTimer startTime={startTime} onTimeUp={handleTimeUp} onTick={handleTick} />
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
                  <span className="chip bg-amber-300/15 text-amber-300">+{getDifficultyBonus(wordCount)} tough</span>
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
        <div className="h-7 px-2 flex items-center gap-2">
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
            <span className="text-[11px] font-semibold text-white/30">Chain words within 8s for up to 3x</span>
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

      {/* PixiTileRack - takes all remaining space */}
      <div className="flex-1 min-h-0 overflow-hidden">
        <PixiTileRack
          ref={tileRackRef}
          hand={current_player.hand || []}
          dictionary={dictionary}
          onWordSubmit={handleWordSubmit}
          onWordChange={handleWordChange}
          disabled={isSubmitting || isTimeUp}
        />
      </div>

      {/* Time's up overlay */}
      {isTimeUp && (
        <div className="absolute inset-0 bg-ink/80 backdrop-blur-sm flex items-center justify-center z-30">
          <div className="text-center animate-pop-in">
            <p className="text-5xl font-black mb-2">Time!</p>
            <p className="text-white/50 font-semibold">Tallying scores…</p>
          </div>
        </div>
      )}

      {/* Side tools: shuffle, sound, history */}
      <div className="absolute right-3 top-1/2 -translate-y-1/2 z-20 flex flex-col gap-2">
        {wordCount !== null && wordCount > 0 && !isTimeUp && (
          <button
            onClick={handleShuffle}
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
          {submittedInputs.length > 0 && (
            <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-zap text-ink text-[10px] font-black flex items-center justify-center">
              {submittedInputs.length}
            </span>
          )}
        </button>
      </div>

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
            {submittedInputs.length === 0 ? (
              <p className="text-white/40 text-center py-10 font-semibold">No words yet. Get spelling!</p>
            ) : (
              <div className="space-y-2">
                {submittedInputs.map((word, index) => (
                  <div
                    key={index}
                    className="flex justify-between items-center bg-white/[0.04] border border-white/[0.06] rounded-2xl px-4 py-3"
                  >
                    <span className="font-black tracking-[0.12em]">{word.toUpperCase()}</span>
                    <span className="text-zap font-black tabular-nums">{calculatePoints(word)}</span>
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
