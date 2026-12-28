"use client";

import React, { useMemo, useEffect, useState, useRef } from "react";
import { recordGame, GameRecordResult } from "@/utils/personalStats";
import { sfx } from "@/services/soundService";
import { logEvent } from "@/lib/events";
import { Player } from "@/models/player";
import { calculatePoints, formatPoints } from "@/utils/scoring";
import Badges from "@/components/social/Badges";
import PlayerIcon from "./PlayerIcon";

interface GameEndModalProps {
  players: Player[];
  currentPlayer?: string;
  isLeader?: boolean;
  onPlayAgain?: () => void;
  onLeaveGame?: () => void;
  isVisible: boolean;
  /** Badges earned in this room. */
  newBadges?: string[];
}

interface PlayerStats extends Player {
  rank: number;
  bestWord: string | null;
  bestWordScore: number;
  wordsPlayed: number;
}

// Confetti piece component
const ConfettiPiece: React.FC<{ delay: number; color: string }> = ({
  delay,
  color,
}) => {
  const left = Math.random() * 100;
  const size = Math.random() * 10 + 5;

  return (
    <div
      className="absolute animate-confetti"
      style={{
        left: `${left}%`,
        width: size,
        height: size,
        backgroundColor: color,
        animationDelay: `${delay}s`,
        borderRadius: Math.random() > 0.5 ? "50%" : "0",
        transform: `rotate(${Math.random() * 360}deg)`,
      }}
    />
  );
};

// Confetti container
const Confetti: React.FC = () => {
  const pieces = useMemo(() => {
    const colors = [
      "#C6F432",
      "#8B5CF6",
      "#F472B6",
      "#FFFFFF",
      "#FBBF24",
      "#A78BFA",
    ];
    return Array.from({ length: 50 }, (_, i) => ({
      id: i,
      delay: Math.random() * 0.5,
      color: colors[Math.floor(Math.random() * colors.length)],
    }));
  }, []);

  return (
    <div className="absolute inset-0 overflow-hidden pointer-events-none z-10">
      {pieces.map((piece) => (
        <ConfettiPiece key={piece.id} delay={piece.delay} color={piece.color} />
      ))}
    </div>
  );
};

const GameEndModal: React.FC<GameEndModalProps> = ({
  players,
  currentPlayer,
  isLeader,
  onPlayAgain,
  onLeaveGame,
  isVisible,
  newBadges,
}) => {
  const [showConfetti, setShowConfetti] = useState(false);
  const [record, setRecord] = useState<GameRecordResult | null>(null);
  const hasRecorded = useRef(false);

  // Calculate player stats and rankings
  const playerStats: PlayerStats[] = useMemo(() => {
    const stats = players.map((player) => {
      // Find best word
      let bestWord: string | null = null;
      let bestWordScore = 0;

      for (const word of player.word_history || []) {
        const score = calculatePoints(word);
        if (score > bestWordScore) {
          bestWordScore = score;
          bestWord = word;
        }
      }

      return {
        ...player,
        rank: 0,
        bestWord,
        bestWordScore,
        wordsPlayed: player.word_history?.length || 0,
      };
    });

    // Sort by score descending
    stats.sort((a, b) => (b.score || 0) - (a.score || 0));

    // Assign ranks
    stats.forEach((player, index) => {
      player.rank = index + 1;
    });

    return stats;
  }, [players]);

  const winner = playerStats[0];
  const isCurrentPlayerWinner = winner && currentPlayer && winner.username === currentPlayer;

  const me = playerStats.find((p) => p.username === currentPlayer);
  const myRank = me?.rank ?? 0;
  const playerAhead = me && myRank > 1 ? playerStats[myRank - 2] : null;
  const gapToNext = playerAhead ? (playerAhead.score || 0) - (me?.score || 0) : 0;
  const playerBehind = me && myRank === 1 ? playerStats[1] : null;
  const leadMargin = playerBehind ? (me?.score || 0) - (playerBehind.score || 0) : 0;

  // Save personal records once per game end
  useEffect(() => {
    if (!isVisible) {
      hasRecorded.current = false;
      return;
    }
    if (hasRecorded.current || !me) return;
    hasRecorded.current = true;
    const result = recordGame({
      score: me.score || 0,
      words: me.word_history || [],
      maxCombo: me.max_combo || 0,
    });
    setRecord(result);
    logEvent("game_finished", {
      score: me.score || 0,
      words: me.wordsPlayed,
      max_combo: me.max_combo || 0,
      players: playerStats.length,
    });
    if (result.newBestScore || result.newBestWord || result.newBestCombo) {
      setTimeout(() => sfx.newBest(), 400);
      setShowConfetti(true);
      setTimeout(() => setShowConfetti(false), 3000);
    }
  }, [isVisible, me, playerStats.length]);

  // Show confetti when modal appears (only for the winner)
  useEffect(() => {
    if (isVisible && isCurrentPlayerWinner) {
      setShowConfetti(true);
      const timer = setTimeout(() => setShowConfetti(false), 3000);
      return () => clearTimeout(timer);
    } else {
      setShowConfetti(false);
    }
  }, [isVisible, isCurrentPlayerWinner]);

  if (!isVisible) return null;

  const medal = (rank: number) => (rank === 1 ? "\u{1F947}" : rank === 2 ? "\u{1F948}" : rank === 3 ? "\u{1F949}" : `${rank}`);
  const headline = playerStats.length <= 1 ? "Nice run!" : isCurrentPlayerWinner ? "You win!" : "Game over";

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-md" />
      {showConfetti && <Confetti />}

      <div
        className="relative z-20 w-full sm:max-w-md bg-ink-800/95 border border-white/10 rounded-t-[2rem] sm:rounded-[2rem]
                   shadow-2xl max-h-[92dvh] overflow-y-auto no-scrollbar animate-slide-in"
      >
        {/* Hero */}
        <div className="relative px-6 pt-8 pb-6 text-center overflow-hidden">
          <div className="absolute inset-0 bg-[radial-gradient(30rem_14rem_at_50%_0%,rgba(198,244,50,0.18),transparent_70%)]" />
          <div className="relative">
            <p className="label mb-1">{headline}</p>
            {me ? (
              <>
                <p className="text-7xl font-black tabular-nums leading-none animate-pop-in">{me.score || 0}</p>
                <p className="text-white/50 font-semibold mt-2">
                  {me.wordsPlayed} {me.wordsPlayed === 1 ? "word" : "words"}
                  {me.bestWord && (
                    <>
                      {" · best "}
                      <span className="text-white font-black tracking-wider">{me.bestWord.toUpperCase()}</span>
                    </>
                  )}
                </p>
              </>
            ) : winner ? (
              <p className="text-4xl font-black">{winner.username}</p>
            ) : null}

            {record?.newBestScore && (
              <p className="inline-block mt-4 chip bg-zap text-ink text-xs px-3 py-1 animate-pop-in">
                {"\u{1F3C6}"} New personal best
              </p>
            )}
            {newBadges && newBadges.length > 0 && (
              <p className="mt-4 flex flex-wrap items-center justify-center gap-2 text-sm font-bold animate-pop-in">
                New on your profile: <Badges badges={newBadges} labelled />
              </p>
            )}
          </div>
        </div>

        {/* Personal stats */}
        {me && record && (
          <div className="px-6">
            <div className="grid grid-cols-3 gap-2">
              <StatTile value={record.stats.bestScore} label="Best score" />
              <StatTile
                value={`${me.max_combo || 0}x`}
                label={record.newBestCombo ? "New best combo" : `Combo · best ${record.stats.bestCombo}x`}
                highlight={record.newBestCombo}
              />
              <StatTile value={`\u{1F525}${record.stats.streakDays}`} label="Day streak" />
            </div>

            <div className="mt-4 space-y-1 text-center text-sm font-semibold">
              {record.newBestWord && record.stats.bestWord && (
                <p className="text-zap">
                  New best word: {record.stats.bestWord} ({formatPoints(record.stats.bestWordScore)})
                </p>
              )}
              {!record.newBestScore && record.previous.bestScore > 0 && (me.score || 0) < record.previous.bestScore && (
                <p className="text-white/60">
                  {record.previous.bestScore - (me.score || 0)} pts short of your best. One more?
                </p>
              )}
              {playerAhead && gapToNext >= 0 && (
                <p className="text-amber-300">
                  {gapToNext === 0
                    ? `Tied with ${playerAhead.username}!`
                    : `Only ${gapToNext} pts behind ${playerAhead.username}. Rematch?`}
                </p>
              )}
              {playerBehind && leadMargin <= 10 && (
                <p className="text-amber-300">
                  Won by just {leadMargin} pts. {playerBehind.username} wants a rematch.
                </p>
              )}
            </div>
          </div>
        )}

        {/* Standings (multiplayer) */}
        {playerStats.length > 1 && (
          <div className="px-6 pt-6">
            <span className="label">Standings</span>
            <div className="space-y-2">
              {playerStats.map((player) => {
                const isMe = player.username === currentPlayer;
                return (
                  <div
                    key={player.username}
                    className={`flex items-center gap-3 px-3 py-2.5 rounded-2xl border ${
                      isMe ? "bg-zap/10 border-zap/30" : "bg-white/[0.03] border-white/[0.06]"
                    }`}
                  >
                    <span className="w-7 text-center text-lg font-black text-white/50">{medal(player.rank)}</span>
                    <div className="w-9 h-9 flex-shrink-0">
                      <PlayerIcon icon={player.icon} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className={`font-bold truncate ${isMe ? "text-zap" : ""}`}>{player.username}</p>
                      <p className="text-white/40 text-xs font-semibold truncate">
                        {player.wordsPlayed} words
                        {player.bestWord && ` · ${player.bestWord.toUpperCase()}`}
                      </p>
                    </div>
                    <p className="text-xl font-black tabular-nums">{player.score || 0}</p>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Actions stay in reach however long the standings are */}
        <div
          className="sticky bottom-0 bg-ink-800 px-6 pt-4 flex flex-col gap-3"
          style={{ paddingBottom: "calc(1.5rem + env(safe-area-inset-bottom))" }}
        >
          {isLeader && onPlayAgain ? (
            <button onClick={onPlayAgain} className="btn-zap w-full text-lg">
              {playerStats.length > 1 ? "Rematch" : "Play again"}
            </button>
          ) : (
            <p className="text-center text-white/50 font-semibold py-3 animate-pulse">
              Waiting for the host…
            </p>
          )}
          {onLeaveGame && (
            <button onClick={onLeaveGame} className="btn-ghost w-full">
              Leave
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

function StatTile({ value, label, highlight }: { value: React.ReactNode; label: string; highlight?: boolean }) {
  return (
    <div className={`rounded-2xl p-3 text-center border ${highlight ? "bg-zap/10 border-zap/40" : "bg-white/[0.04] border-white/[0.06]"}`}>
      <p className={`text-2xl font-black tabular-nums ${highlight ? "text-zap" : ""}`}>{value}</p>
      <p className="text-[10px] font-bold uppercase tracking-wider text-white/40 mt-0.5 leading-tight">{label}</p>
    </div>
  );
}

export default GameEndModal;
