import CountPill from "./CountPill";

/** A player's diamonds; nothing until they have one. */
export default function Diamonds({ count, labelled }: { count?: number | null; labelled?: boolean }) {
  if (!count) return null;
  return <CountPill icon="💎" count={count} label={count === 1 ? "diamond" : "diamonds"} labelled={labelled} className="bg-sky-400/15 text-sky-200" />;
}
