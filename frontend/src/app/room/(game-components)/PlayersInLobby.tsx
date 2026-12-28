import PlayerIcon from "./PlayerIcon";
import Badges from "@/components/social/Badges";
import { useFlags } from "@/lib/flags";
import { ROOM_CAPACITY, type RoomPlayer } from "@/lib/rooms";
import { FiEdit2, FiPlus, FiUsers } from "react-icons/fi";
import { LuCrown } from "react-icons/lu";

interface PlayersInLobbyProps {
  players: RoomPlayer[];
  onInvite?: () => void;
  /** Someone already has an invitation to this room. */
  invited?: boolean;
  onEditProfile?: () => void;
}

export default function PlayersInLobby({ players, onInvite, invited = false, onEditProfile }: PlayersInLobbyProps) {
  const showBadges = useFlags().badges;
  return (
    <section aria-label="Players">
      <h2 className="flex items-center gap-2 px-1 mb-3 text-lg font-bold">
        <FiUsers className="text-violet-300" size={19} />
        Players
        <span className="ml-auto text-sm font-semibold text-violet-200 tabular-nums">
          {players.length} <span className="text-violet-200/70">/ {ROOM_CAPACITY}</span>
        </span>
      </h2>
      <ul className="space-y-2.5">
        {players.map((player) => {
          const edit = player.is_me ? onEditProfile : undefined;
          const Row = edit ? "button" : "div";
          return (
            <li key={player.user_id}>
              <Row
                {...(edit && { onClick: edit, type: "button" as const })}
                className="lobby-player"
              >
                <span className="lobby-avatar"><PlayerIcon icon={player.icon} /></span>
                <span className="min-w-0 flex flex-1 flex-wrap items-center text-left">
                  <span className={`break-words max-w-full font-bold ${player.is_me ? "w-full" : ""}`}>{player.display_name}</span>
                  <span className="inline-flex items-center text-sm text-violet-200">
                    {player.is_me && "You"}
                    {showBadges && <Badges badges={player.badges} />}
                  </span>
                </span>
                {player.is_host && (
                  <span className="inline-flex items-center gap-1.5 text-amber-200 bg-amber-300/10 px-2.5 py-1 rounded-full text-xs font-bold max-[359px]:p-1.5">
                    <LuCrown size={14} /><span className="max-[359px]:sr-only">Host</span>
                  </span>
                )}
                {edit && (
                  <span className="text-violet-200 p-2 rounded-full bg-white/10">
                    <FiEdit2 size={15} /><span className="sr-only">Edit profile</span>
                  </span>
                )}
              </Row>
            </li>
          );
        })}
        {onInvite && (
          <li>
            <button type="button" onClick={onInvite} className="lobby-player lobby-vacancy">
              <span className="lobby-avatar"><FiPlus size={22} /></span>
              <span className="text-left">
                <span className="block font-semibold">{invited ? "Invitation sent!" : "Waiting for a player…"}</span>
                <span className="block text-sm text-violet-200/80">{invited ? "Waiting for them to join" : "Invite a friend to start"}</span>
              </span>
            </button>
          </li>
        )}
      </ul>
    </section>
  );
}
