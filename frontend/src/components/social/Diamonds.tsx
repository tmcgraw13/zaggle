import CountPill from "./CountPill";

/** The pill's colours, also used in the legend. */
export const DIAMONDS_COLOR = "bg-sky-400/15 text-sky-200";

/** A player's diamonds; nothing until they have one. */
export default function Diamonds({ count, labelled }: { count?: number | null; labelled?: boolean }) {
  if (!count) return null;
  return <CountPill icon="💎" count={count} label={count === 1 ? "diamond" : "diamonds"} labelled={labelled} className={DIAMONDS_COLOR} />;
}
