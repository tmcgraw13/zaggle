import React from "react";
import PlayerIcon from "./PlayerIcon";
import Badges from "@/components/social/Badges";
import { useFlags } from "@/lib/flags";
import { Player } from "@/models/player";
import { FiEdit2 } from "react-icons/fi";

interface PlayersInLobbyProps {
  players: Player[];
  onInvite: () => void;
  currentPlayer?: string;
  onEditProfile?: () => void;
}

const PlayersInLobby: React.FC<PlayersInLobbyProps> = ({
  players,
  onInvite,
  currentPlayer,
  onEditProfile,
}) => {
  const showBadges = useFlags().badges;
  return (
    <div>
      <div className="flex items-baseline justify-between mb-3 px-1">
        <span className="label mb-0">Players</span>
        <span className="text-xs font-bold text-white/40 tabular-nums">{players.length}</span>
      </div>
      <div className="grid grid-cols-3 gap-2.5">
        {players.map((player) => {
          const isMe = player.username === currentPlayer;
          const Card = isMe && onEditProfile ? "button" : "div";
          return (
            <Card
              key={player.username}
              {...(isMe && onEditProfile ? { onClick: onEditProfile, type: "button" as const } : {})}
              className={`relative glass !rounded-2xl px-1.5 py-3 min-w-0 flex flex-col items-center gap-1.5 animate-pop-in ${
                isMe ? "ring-2 ring-zap/60" : ""
              } ${isMe && onEditProfile ? "active:scale-95 transition" : ""}`}
            >
              <div className="w-12 h-12">
                <PlayerIcon icon={player.icon} />
              </div>
              <span className="flex max-w-full flex-wrap justify-center gap-y-1 items-center text-sm font-bold">
                <span className="truncate">{player.username}</span>
                {showBadges && <Badges badges={player.badges} />}
              </span>
              <div className="flex gap-1 flex-wrap justify-center">
                {player.isLeader && <span className="chip !px-1 bg-grape/25 text-grape-400">Host</span>}
                {isMe && <span className="chip !px-1 bg-zap/15 text-zap">You</span>}
              </div>
              {isMe && onEditProfile && (
                <span className="absolute top-2 right-2 text-white/40">
                  <FiEdit2 size={12} />
                </span>
              )}
            </Card>
          );
        })}
        {players.length < 3 && (
          <button type="button" onClick={onInvite}
            className="rounded-2xl border-2 border-dashed border-violet-300/40 hover:bg-grape/20 p-2 flex flex-col items-center justify-center gap-1 text-violet-200 min-h-[116px]">
            <span className="text-2xl leading-none">+</span>
            <span className="text-[11px] font-semibold">Invite a friend</span>
          </button>
        )}
      </div>
    </div>
  );
};

export default PlayersInLobby;
