import { BADGES } from "@/lib/badges";

/** A player's badges as small icons next to their name. */
export default function Badges({ badges }: { badges?: string[] }) {
  const known = (badges ?? []).filter((b) => BADGES[b]);
  if (known.length === 0) return null;
  return (
    <span className="ml-1.5 inline-flex flex-wrap items-center gap-1 align-middle">
      {known.map((key) => {
        const b = BADGES[key];
        return (
          <span
            key={key}
            title={`${b.name}: ${b.how}`}
            aria-label={`${b.name} badge`}
            role="img"
            className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-gradient-to-r from-grape to-pink-500 text-[11px] font-black text-white"
          >
            <span aria-hidden>{b.icon}</span>
          </span>
        );
      })}
    </span>
  );
}
