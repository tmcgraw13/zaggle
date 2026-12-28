const MEDALS = {
  1: { icon: "🥇", name: "Gold" },
  2: { icon: "🥈", name: "Silver" },
  3: { icon: "🥉", name: "Bronze" },
};

/** Last week's gold, silver or bronze. */
export default function Medal({ place, className = "" }: { place: 1 | 2 | 3; className?: string }) {
  const { icon, name } = MEDALS[place];
  return (
    <span role="img" aria-label={`${name} medal last week`} title={`${name} medal last week`} className={`flex-shrink-0 leading-none ${className}`}>
      {icon}
    </span>
  );
}
