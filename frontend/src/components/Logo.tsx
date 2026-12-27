import { getLetterValue } from "@/utils/scoring";

interface LogoProps {
  size?: "sm" | "lg";
  animate?: boolean;
}

const LETTERS = ["Z", "A", "G", "G", "L", "E"];
// Slight playful tilt per tile
const TILTS = [-3, 1.5, -1, 2, -1.5, 2.5];

export default function Logo({ size = "sm", animate = false }: LogoProps) {
  const lg = size === "lg";
  const dims = lg
    ? "w-12 h-12 text-[28px] sm:w-16 sm:h-16 sm:text-[38px] rounded-2xl"
    : "w-7 h-7 text-[16px] max-[379px]:w-[22px] max-[379px]:h-[22px] max-[379px]:text-[13px] rounded-lg max-[379px]:rounded-md ztile-retro-sm";
  const gap = lg ? "gap-1.5 sm:gap-2" : "gap-1 max-[379px]:gap-0.5";

  return (
    <div className="inline-flex flex-col items-center" aria-label="Zaggle">
      {/* Skew lives on the wrapper so it composes with the tiles' own transforms */}
      <div className={`flex ${gap}`} style={{ transform: "skewX(-8deg)" }}>
        {LETTERS.map((l, i) => (
          <span
            key={i}
            className={`ztile-retro ${dims} ${animate ? "animate-tile-drop" : ""}`}
            style={{
              // --tilt is also where the drop-in animation comes to rest
              ["--tilt" as string]: lg ? `${TILTS[i]}deg` : "0deg",
              transform: lg ? `rotate(${TILTS[i]}deg)` : undefined,
              animationDelay: animate ? `${i * 70}ms` : undefined,
            }}
          >
            <span>{l}</span>
            {lg && <span className="ztile-points">{getLetterValue(l)}</span>}
          </span>
        ))}
      </div>
      {lg && (
        <div
          aria-hidden
          className="mt-4 h-[2px] w-[70%] rounded-full"
          style={{
            background: "linear-gradient(90deg, transparent, #FF4F9A, #22D3EE, transparent)",
            boxShadow: "0 0 10px rgba(255, 79, 154, .7), 0 0 18px rgba(34, 211, 238, .45)",
          }}
        />
      )}
    </div>
  );
}
