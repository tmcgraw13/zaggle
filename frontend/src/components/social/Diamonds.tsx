import CountPill from "./CountPill";

/** The pill's colours, also used in the legend. */
export const DIAMONDS_COLOR = "bg-sky-400/15 text-sky-200";

/** A player's diamonds; nothing until they have one. `won` shows them as a prize, "+5". */
export default function Diamonds({ count, labelled, won }: { count?: number | null; labelled?: boolean; won?: boolean }) {
  if (!count) return null;
  return <CountPill icon="💎" count={count} label={count === 1 ? "diamond" : "diamonds"} labelled={labelled} plus={won} className={DIAMONDS_COLOR} />;
}
