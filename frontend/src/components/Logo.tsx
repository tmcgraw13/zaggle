import { getLetterValue } from "@/utils/scoring";

const TILTS = [-9, -4, 3, -3, 5, 9];
const LIFTS = [9, -2, -8, -7, -1, 9];

export default function Logo({ size = "sm", animate = false }: { size?: "sm" | "lg"; animate?: boolean }) {
  const large = size === "lg";
  return (
    <span className={`wordmark wordmark-${size}`} role="img" aria-label="Zaggle">
      {"ZAGGLE".split("").map((letter, i) => (
        <span key={i} style={{ transform: large ? `translateY(${LIFTS[i]}%) rotate(${TILTS[i]}deg)` : undefined }}>
          <span className={`logo-key ${animate ? "animate-tile-drop" : ""}`} style={{ animationDelay: `${i * 52}ms` }}>
            {letter}
            {large && <span className="logo-value">{getLetterValue(letter)}</span>}
          </span>
        </span>
      ))}
    </span>
  );
}
