"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { FiHelpCircle } from "react-icons/fi";
import Logo from "@/components/Logo";
import AccountButton from "@/components/AccountButton";
import SignIn from "@/components/auth/SignIn";
import { useAuth } from "@/components/auth/AuthProvider";
import { loadStats, PersonalStats } from "@/utils/personalStats";
import DailyCard from "@/components/social/DailyCard";
import ChallengeCard from "@/components/ChallengeCard";
import { NewYearCountdown, NewYearGreeting } from "@/components/NewYearTheme";
import NavLinks from "@/components/social/NavLinks";
import { useFlags } from "@/lib/flags";

export default function GameDashboard() {
  const { status, profile } = useAuth();
  const flags = useFlags();
  const [stats, setStats] = useState<PersonalStats | null>(null);

  useEffect(() => {
    const s = loadStats();
    if (s.gamesPlayed > 0) setStats(s);
  }, []);

  return (
    <div className="h-full overflow-y-auto no-scrollbar relative">
      {status === "ready" && (
        <div className="absolute top-3 right-4 z-10 flex items-center gap-2">
          <NavLinks />
          <AccountButton />
        </div>
      )}

      <div className="relative min-h-full flex flex-col items-center justify-center px-5 pt-16 pb-10">
        <Logo size="lg" animate />

        {status === "ready" ? (
          <>
            <NewYearCountdown />
            <p className="mt-8 text-center text-white/60 text-lg leading-snug max-w-[18rem] animate-fade-up" style={{ animationDelay: "450ms" }}>
              Hey <span className="text-white font-bold">{profile?.display_name}</span>.
              <br />
              <NewYearGreeting />
              <span className="text-white font-semibold">Ready to spell fast?</span>
            </p>

            <div className="w-full max-w-sm mt-8 space-y-3 animate-fade-up" style={{ animationDelay: "550ms" }}>
              <DailyCard />
              {flags.live_games && <ChallengeCard />}
              {flags.practice_round && (
                <Link href="/practice" className="ny-solid mx-auto flex w-fit items-center justify-center gap-2 rounded-full px-4 py-2 text-sm font-bold text-white/70 hover:text-white">
                  <FiHelpCircle size={16} /> How to play
                </Link>
              )}
            </div>

            {stats && (
              <div className="mt-10 flex items-center gap-6 text-center animate-fade-up" style={{ animationDelay: "650ms" }}>
                <Stat value={stats.bestScore} label="best" />
                <div className="w-px h-8 bg-white/10" />
                <Stat value={`${stats.bestCombo}x`} label="combo" />
                <div className="w-px h-8 bg-white/10" />
                <Stat value={`🔥${stats.streakDays}`} label="streak" />
              </div>
            )}
          </>
        ) : status === "loading" ? (
          <div className="mt-12 w-8 h-8 rounded-full border-4 border-white/10 border-t-zap animate-spin" />
        ) : status === "unconfigured" ? (
          <p className="mt-10 max-w-xs text-center text-amber-300 text-sm">
            Sign-in isn&apos;t configured. Run <code className="font-mono">make env-local</code> and restart the dev server.
          </p>
        ) : (
          <>
            <p className="mt-8 text-center text-white/60 text-lg leading-snug max-w-[18rem] animate-fade-up" style={{ animationDelay: "450ms" }}>
              Spell fast. Chain combos.
              <br />
              <span className="text-white font-semibold">Beat your friends in 60 seconds.</span>
            </p>
            <div className="w-full max-w-xs mt-10 animate-fade-up" style={{ animationDelay: "550ms" }}>
              <SignIn />
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function Stat({ value, label }: { value: React.ReactNode; label: string }) {
  return (
    <div>
      <p className="text-xl font-black tabular-nums">{value}</p>
      <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-white/40">{label}</p>
    </div>
  );
}
