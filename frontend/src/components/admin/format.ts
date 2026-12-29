export const usd = (v: number) => (v < 1 ? `$${v.toFixed(v === 0 ? 2 : 4)}` : `$${v.toFixed(2)}`);
export const ago = (iso: string) => {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
};
// Challenge days roll over at the drop hour in the drop time zone (4am Eastern
// by default), matching challengeDay() in the daily-challenge function.
const CHALLENGE_TZ = process.env.NEXT_PUBLIC_CHALLENGE_TZ || "America/New_York";
const DROP_HOUR = Number(process.env.NEXT_PUBLIC_CHALLENGE_DROP_HOUR || 4);
export const isoDay = (offset: number) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: CHALLENGE_TZ }).format(
    new Date(Date.now() - DROP_HOUR * 3_600_000 + offset * 86_400_000),
  );
