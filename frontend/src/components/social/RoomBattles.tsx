import CountPill from "./CountPill";

/** The pill's colours, also used in the legend. */
export const ROOM_BATTLES_COLOR = "bg-violet-600 text-white";

/** How many game room rounds a player has played; nothing until their first. */
export default function RoomBattles({ count = 0 }: { count?: number }) {
  if (count === 0) return null;
  return <CountPill icon="⚔️" count={count} label={count === 1 ? "room battle" : "room battles"} className={ROOM_BATTLES_COLOR} />;
}
