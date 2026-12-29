/** An icon and a number in a coloured pill, read out as "12 diamonds". */
export default function CountPill({ icon, count, label, labelled = false, plus = false, className }: {
  icon: string;
  count: number;
  label: string;
  /** Writes the label out too. */
  labelled?: boolean;
  /** Writes the number as a gain, "+5". */
  plus?: boolean;
  className: string;
}) {
  return (
    <span
      role="img"
      aria-label={`${count} ${label}`}
      className={`inline-flex flex-shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-black ${className}`}
    >
      {icon} <span className="tabular-nums">{plus && "+"}{count.toLocaleString()}</span>
      {labelled && <span>{label}</span>}
    </span>
  );
}
