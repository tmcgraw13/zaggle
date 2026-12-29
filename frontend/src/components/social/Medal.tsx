const MEDALS = {
  1: { icon: "🥇", name: "Gold" },
  2: { icon: "🥈", name: "Silver" },
  3: { icon: "🥉", name: "Bronze" },
};

/** Gold, silver or bronze, from last week unless it says otherwise. */
export default function Medal({ place, period = "last week", className = "" }: {
  place: 1 | 2 | 3;
  period?: "yesterday" | "last week";
  className?: string;
}) {
  const { icon, name } = MEDALS[place];
  return (
    <span role="img" aria-label={`${name} medal ${period}`} title={`${name} medal ${period}`} className={`flex-shrink-0 leading-none ${className}`}>
      {icon}
    </span>
  );
}
