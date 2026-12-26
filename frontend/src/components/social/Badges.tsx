import { BADGES } from "@/lib/badges";

/** A player's badges: small icons next to a name, or labelled chips on a profile. */
export default function Badges({ badges, labelled = false }: { badges?: string[]; labelled?: boolean }) {
  const known = (badges ?? []).filter((b) => BADGES[b]);
  if (known.length === 0) return null;
  return (
    <span className={`inline-flex flex-wrap items-center gap-1 ${labelled ? "" : "ml-1.5 align-middle"}`}>
      {known.map((key) => {
        const b = BADGES[key];
        return (
          <span
            key={key}
            title={`${b.name}: ${b.how}`}
            aria-label={`${b.name} badge`}
            role="img"
            className={`inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-grape to-pink-500 font-black text-white ${
              labelled ? "px-2.5 py-1 text-xs" : "h-5 w-5 justify-center text-[11px]"
            }`}
          >
            <span aria-hidden>{b.icon}</span>
            {labelled && b.name}
          </span>
        );
      })}
    </span>
  );
}
