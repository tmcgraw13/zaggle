"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { FiBookOpen, FiChevronDown } from "react-icons/fi";
import type { Player } from "@/models/player";
import { leaveRoom, resetRoom, roomPlay, toLocalTime, type RoomPlayer, type RoomState } from "@/lib/rooms";
import { BADGES } from "@/lib/badges";
import { useFlags } from "@/lib/flags";
import { lettersSent } from "@/lib/roomInvites";
import { FREE_SHUFFLE_MAX_WORDS, SHUFFLE_PENALTY } from "@/lib/gameRules";
import PlayersInLobby from "./PlayersInLobby";
import GameStartButton from "./GameStartButton";
import GameSharePanel from "./GameSharePanel";
import PlayerActionPanel from "./PlayerActionPanel";
import RoundCountdown from "./RoundCountdown";
import GameEndModal from "./GameEndModal";
import Leaderboard from "./Leaderboard";
import "../lobby.css";

interface GameRoomProps {
  room: RoomState;
  onEditProfile?: () => void;
}

const toPlayer = (p: RoomPlayer, hand: string[] = [], next?: string[]): Player => ({
  username: p.display_name,
  score: p.score,
  hand,
  next,
  badges: p.badges,
  word_history: p.words,
  isLeader: p.is_host,
  icon: p.icon,
  max_combo: p.max_combo,
});

/** How many players the live scores can list in this height, keeping a row for you if not everyone fits. */
function scoreRows(height: number, players: number): number {
  const rows = Math.floor((height - 44) / 30); // header, padding and borders, then 30px each
  return Math.max(1, Math.min(10, rows >= players ? rows : rows - 1));
}

/** Lobby, round and results for one room. `room` is kept current by useRoom. */
function GameRoom({ room, onEditProfile }: GameRoomProps) {
  const router = useRouter();
  const meRow = room.players.find((p) => p.is_me);
  // Memoized: the live scores re-rank (and drop their highlight) whenever this changes.
  const racers = useMemo(() => room.players.filter((p) => p.in_round).map((p) => toPlayer(p)), [room.players]);
  const isHost = !!meRow?.is_host;
  const myName = meRow?.display_name ?? "";

  // The panel owns the hand during a round (from room-play responses), so it
  // only takes a fresh player when a new round starts.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const roundPlayer = useMemo(() => (meRow ? toPlayer(meRow, room.me.hand, room.me.next) : null), [room.round, room.me.in_round]);
  const startTime = useMemo(
    () => (room.started_at ? toLocalTime(room.started_at, room.server_now) : ""),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [room.round, room.started_at]
  );

  const handlePlayAgain = useCallback(() => {
    resetRoom(room.code).catch(() => {});
  }, [room.code]);

  const handleLeaveGame = useCallback(() => {
    leaveRoom(room.code).catch(() => {});
    router.push("/");
  }, [room.code, router]);

  // Badges earned while in this room are shown with the results.
  const flags = useFlags();
  const hadBadges = useRef<string[] | null>(null);
  const [newBadges, setNewBadges] = useState<string[]>([]);
  useEffect(() => {
    if (!meRow?.badges) return;
    const before = hadBadges.current;
    const earned = before ? meRow.badges.filter((b) => BADGES[b] && !before.includes(b)) : [];
    if (earned.length > 0) setNewBadges((all) => [...all, ...earned]);
    hadBadges.current = meRow.badges;
  }, [meRow]);

  const playing = room.status === "playing";

  // Once there's an opponent, let the server get the next round's letters reviewed while
  // everyone waits (if that's on). A host alone in the lobby doesn't spend a review.
  const canStart = room.players.length >= 2;
  useEffect(() => {
    if (isHost && canStart && !playing) roomPlay({ action: "prepare", code: room.code }).catch(() => {});
  }, [isHost, canStart, playing, room.code, room.round]);

  const inRound = playing && room.me.in_round;
  const waitingForPlayer = isHost && !playing && !canStart;

  return (
    <div className="h-full overflow-hidden">
      {/* Lobby, or a round you joined too late for */}
      {(room.status === "lobby" || (playing && !inRound)) && (
        <div className="lobby h-full flex flex-col">
          <div className="lobby-scroll flex-1 overflow-y-auto no-scrollbar px-4 pt-4 pb-6">
            <div className="max-w-md mx-auto flex flex-col gap-5">
              <GameSharePanel gameCode={room.code} players={room.players}>
                {(invite) => (
                  <PlayersInLobby
                    players={room.players}
                    onInvite={waitingForPlayer ? invite : undefined}
                    invited={lettersSent(room.code).length > 0}
                    onEditProfile={onEditProfile}
                  />
                )}
              </GameSharePanel>
              <details className="group text-sm text-violet-100">
                <summary className="flex items-center gap-2.5 font-semibold cursor-pointer px-1 py-3">
                  <FiBookOpen size={17} className="text-violet-300" />
                  How to play a live round
                  <FiChevronDown size={18} className="ml-auto transition-transform group-open:rotate-180" />
                </summary>
                <ul className="mt-1 text-white/80 list-disc pl-5 space-y-2">
                  <li>Everyone starts with the same seven letters. Score the most points in 60 seconds to win.</li>
                  <li>Tap, drag or type to spell words of 3+ letters. US and UK spellings are accepted.</li>
                  <li>The ★ stands for any letter and scores zero.</li>
                  <li>Play within 8 seconds of your last word for up to 3× points.</li>
                  <li><b>Next</b> shows the first 3 tiles that will replace the letters you play.</li>
                  <li><b>Shuffle</b> swaps 3 random tiles for the ones in Next. It costs {SHUFFLE_PENALTY} points unless your rack can make {FREE_SHUFFLE_MAX_WORDS} words or fewer.</li>
                </ul>
              </details>
            </div>
          </div>
          {!waitingForPlayer && (
            <div className="lobby-footer w-full max-w-[30rem] mx-auto px-4 pt-3 pb-5">
              {playing ? (
                <p role="status" className="text-center text-violet-100 font-semibold py-3">
                  A round is in progress. You&apos;ll play in the next one.
                </p>
              ) : isHost ? (
                <GameStartButton roomCode={room.code} />
              ) : (
                <p role="status" className="text-center text-violet-100 font-semibold py-3">Waiting for the host to start…</p>
              )}
            </div>
          )}
        </div>
      )}

      {/* Round in progress */}
      {inRound && roundPlayer && startTime && (
        <div className="h-full overflow-hidden relative">
          <PlayerActionPanel
            key={room.round}
            player={roundPlayer}
            gameCode={room.code}
            startTime={startTime}
            aside={(height) =>
              room.players.length > 1 && (
                <div className="race-scores absolute left-2 lg:left-[calc(50%-26rem)] top-1/2 -translate-y-1/2 z-40 w-32 max-w-[calc(100%-10.5rem)]">
                  <Leaderboard
                    players={racers}
                    currentPlayer={myName}
                    collapsed={false}
                    maxPlayers={scoreRows(height, racers.length)}
                  />
                </div>
              )
            }
          />
          <RoundCountdown
            key={`countdown-${room.round}`}
            startTime={startTime}
            players={room.players.filter((p) => p.in_round).map((p) => p.display_name)}
          />
        </div>
      )}

      <GameEndModal
        isVisible={room.status === "finished"}
        players={room.players.filter((p) => p.in_round).map((p) => toPlayer(p))}
        currentPlayer={myName}
        isLeader={isHost}
        onPlayAgain={handlePlayAgain}
        onLeaveGame={handleLeaveGame}
        newBadges={flags.badges ? newBadges : undefined}
      />
    </div>
  );
}

export default GameRoom;
