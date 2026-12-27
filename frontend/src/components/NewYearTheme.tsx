"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { useFlags } from "@/lib/flags";

/**
 * New Year's Eve look (new_years_theme flag): a night sky and city skyline
 * behind the app, plus fireworks and the ball drop on the home page.
 * Colors are in globals.css under [data-theme="new-year"].
 */
export default function NewYearTheme() {
  const { loaded, new_years_theme: on } = useFlags();
  const path = usePathname();
  // Apply the palette before the browser paints the matching menu and sky.
  useLayoutEffect(() => {
    if (!loaded) return;
    document.documentElement.dataset.theme = on ? "new-year" : "valley";
    return () => {
      delete document.documentElement.dataset.theme;
    };
  }, [loaded, on]);
  if (!on) return null;
  // Pages with a round on them keep the sky but nothing that competes with the tiles.
  const playing = ["/room", "/daily", "/practice"].some((p) => path.startsWith(p));
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      <div className="ny-stars absolute inset-0" />
      {path === "/" &&
        BURSTS.map((b, i) => (
          <span
            key={i}
            className="firework"
            style={{ left: b.x, top: b.y, animationDelay: `${b.delay}s`, ["--spark" as string]: b.color, ["--size" as string]: b.size }}
          />
        ))}
      {!playing && <Skyline />}
    </div>
  );
}

const BURSTS = [
  { x: "14%", y: "16%", delay: 0, color: "#FFD76A", size: "150px" },
  { x: "82%", y: "12%", delay: 1.1, color: "#FF7AB8", size: "120px" },
  { x: "88%", y: "46%", delay: 2.3, color: "#7DE3FF", size: "140px" },
  { x: "8%", y: "58%", delay: 3.2, color: "#C6F432", size: "110px" },
  { x: "50%", y: "7%", delay: 4.1, color: "#FFF3C4", size: "160px" },
];

// ------------------------------------------------------------ skyline
const WIDTH = 1600;
const HEIGHT = 320;

/** Buildings as two SVG paths (walls, lit windows). Seeded, so it's the same city every time. */
function buildCity(seed: number, minH: number, maxH: number) {
  let n = seed;
  const rand = () => (n = (n * 16807) % 2147483647) / 2147483647;
  let walls = "";
  let lights = "";
  for (let x = -10; x < WIDTH; ) {
    const w = 44 + Math.floor(rand() * 50);
    const h = minH + Math.floor(rand() * (maxH - minH));
    const top = HEIGHT - h;
    walls += `M${x} ${HEIGHT}V${top}h${w}V${HEIGHT}z`;
    if (rand() < 0.3) walls += `M${x + w / 2 - 2} ${top}v-26h4v26z`; // antenna
    for (let wy = top + 12; wy < HEIGHT - 8; wy += 15) {
      for (let wx = x + 8; wx < x + w - 10; wx += 12) if (rand() < 0.3) lights += `M${wx} ${wy}h5v7h-5z`;
    }
    x += w + (rand() < 0.25 ? 10 : 0);
  }
  return { walls, lights };
}
const FAR = buildCity(71, 120, 270);
const NEAR = buildCity(2027, 50, 170);

function Skyline() {
  return (
    <svg
      className="absolute inset-x-0 bottom-0 h-[38%] w-full"
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      preserveAspectRatio="xMidYMax slice"
    >
      <path d={FAR.walls} fill="#161a3d" />
      <path d={FAR.lights} fill="#ffd76a" opacity="0.22" />
      <path d={NEAR.walls} fill="#0a0c20" />
      <path d={NEAR.lights} fill="#ffcf5a" opacity="0.38" />
    </svg>
  );
}

// ------------------------------------------------------------ ball drop
const DROP_SECONDS = 60; // the real one, like Times Square
const PREVIEW_MS = 4000;

/**
 * The ball and the time left until midnight where the player is. It comes down
 * for real over the last minute of the year; opening the page or tapping it
 * plays a quick preview. The ball, the year and the time left each have their
 * own flag; without the ball, the year is simply lit.
 */
export function NewYearCountdown() {
  const flags = useFlags();
  const ball = flags.new_years_theme && flags.new_years_ball;
  const sign = flags.new_years_theme && flags.new_years_year;
  const countdown = flags.new_years_theme && flags.new_years_countdown;
  const on = ball || sign || countdown;
  // Include the countdown in the first menu layout to avoid shifting the buttons.
  const [now, setNow] = useState(() => new Date());
  const [preview, setPreview] = useState<"off" | "dropping" | "landed">("off");
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  useEffect(() => {
    if (!on) return;
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, [on]);

  const play = useCallback(() => {
    timers.current.forEach(clearTimeout);
    setPreview("dropping");
    timers.current = [
      setTimeout(() => setPreview("landed"), PREVIEW_MS),
      setTimeout(() => setPreview("off"), PREVIEW_MS + 3000),
    ];
  }, []);
  useEffect(() => {
    if (!ball || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = setTimeout(play, 1200);
    return () => {
      clearTimeout(t);
      timers.current.forEach(clearTimeout);
    };
  }, [ball, play]);

  if (!on) return null;
  const newYearsDay = now.getMonth() === 0 && now.getDate() === 1;
  const year = newYearsDay ? now.getFullYear() : now.getFullYear() + 1;
  const left = Math.max(0, Math.ceil((new Date(year, 0, 1).getTime() - now.getTime()) / 1000));
  const days = Math.floor(left / 86400);
  if (days > 14) return null; // the flag was left on

  // The real drop always wins over a preview.
  const real = newYearsDay || left <= DROP_SECONDS;
  const progress = real ? 1 - left / DROP_SECONDS : preview === "off" ? 0 : 1;
  const landed = real ? left === 0 : preview === "landed";
  const move = real ? "1s linear" : preview === "off" ? "1.2s ease-in-out" : `${PREVIEW_MS}ms linear`;
  const two = (n: number) => String(n).padStart(2, "0");

  return (
    <div className="mt-6 flex flex-col items-center">
      {ball ? (
        <button
          type="button"
          onClick={play}
          disabled={real}
          aria-label="Play the ball drop"
          className={`relative w-40 ${sign ? "h-36" : "h-28"}`}
          style={{ ["--drop" as string]: progress, ["--move" as string]: move }}
        >
          <span className="ny-pole" />
          <span className={`ny-ball ${landed ? "ny-ball-lit" : ""}`} />
          {sign && <span className={`ny-year ${landed ? "ny-year-lit" : ""}`}>{year}</span>}
          {landed && CONFETTI.map((c, i) => (
            <i key={i} className="ny-confetti" style={{ background: c.color, ["--x" as string]: `${c.x}px`, ["--y" as string]: `${c.y}px` }} />
          ))}
        </button>
      ) : (
        sign && (
          <p className="relative h-10 w-40">
            <span className="ny-year ny-year-lit">{year}</span>
          </p>
        )
      )}
      {countdown && <p className="mt-3 text-center text-sm font-bold text-amber-200" role={real ? "status" : undefined}>
        {newYearsDay ? (
          <span className="text-xl font-black">Happy New Year!</span>
        ) : left <= 10 ? (
          <span className="text-4xl font-black tabular-nums">{left}</span>
        ) : (
          <span className="tabular-nums">
            {days > 0 && `${days}d `}
            {two(Math.floor(left / 3600) % 24)}:{two(Math.floor(left / 60) % 60)}:{two(left % 60)} to midnight
          </span>
        )}
      </p>}
    </div>
  );
}

const CONFETTI = Array.from({ length: 22 }, (_, i) => {
  const angle = (i / 22) * Math.PI * 2;
  const reach = 60 + (i % 4) * 22;
  return {
    x: Math.round(Math.cos(angle) * reach),
    y: Math.round(Math.sin(angle) * reach * 0.7 - 40),
    color: ["#FFD76A", "#FF7AB8", "#7DE3FF", "#FFFFFF"][i % 4],
  };
});

/** Extra line in the home page greeting. Shown whenever its flags are on, whatever the date. */
export function NewYearGreeting() {
  const flags = useFlags();
  if (!flags.new_years_theme || !flags.new_years_greeting) return null;
  return (
    <>
      <span className="text-amber-200 font-semibold">Happy almost New Year! 🎉</span>
      <br />
    </>
  );
}
