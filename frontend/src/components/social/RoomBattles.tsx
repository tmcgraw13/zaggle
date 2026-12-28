import CountPill from "./CountPill";

/** How many game room rounds a player has played; nothing until their first. */
export default function RoomBattles({ count = 0 }: { count?: number }) {
  if (count === 0) return null;
  return <CountPill icon="⚔️" count={count} label={count === 1 ? "room battle" : "room battles"} className="bg-violet-600 text-white" />;
}
