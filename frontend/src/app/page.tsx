"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FiArrowRight, FiBookOpen, FiHelpCircle, FiUser, FiUsers, FiX, FiZap } from "react-icons/fi";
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
import { hasPracticed } from "@/lib/practice";
import { getLetterValue } from "@/utils/scoring";
import PlayerIcon from "./room/(game-components)/PlayerIcon";

type Panel = "sign-in" | "help" | "room" | "host";

export default function GameDashboard() {
  const { status, profile } = useAuth();
  const flags = useFlags();
  const [panel, setPanel] = useState<Panel | null>(null);
  const [stats, setStats] = useState<PersonalStats | null>(null);
  const ready = status === "ready";
  const router = useRouter();
  const [toPractice, setToPractice] = useState(false);

  useEffect(() => {
    const saved = loadStats();
    if (saved.gamesPlayed > 0) setStats(saved);
  }, []);

  useEffect(() => {
    if (!ready) return;
    setPanel((current) => current === "host" ? "room" : current === "sign-in" ? null : current);
  }, [ready]);

  // A brand-new account starts in the practice round, unless they already tried
  // it as a guest. Guests and returning players stay here.
  const welcomeNewPlayer = () => {
    if (!flags.practice_round || hasPracticed()) return;
    setToPractice(true);
    router.replace("/practice");
  };

  // The server doesn't know this device's session. Keep the guest menu and
  // valley out of the initial HTML until we know which home screen to show.
  if (status === "loading" || !flags.loaded || toPractice) {
    return (
      <div className="title-loading" role="status">
        <span className="sr-only">Loading Zaggle…</span>
      </div>
    );
  }

  const character = profile?.icon ?? "frog";
  return (
    <div className="title-screen">
      <header className="title-nav">
        <button className="nav-control" onClick={() => setPanel("help")} aria-label="How to play">
          <FiHelpCircle size={19} /><span>How to play</span>
        </button>
        {ready ? (
          <div className="flex items-center gap-2">
            <NavLinks />
            <AccountButton />
          </div>
        ) : status === "signed-out" && (
          <button className="nav-control" onClick={() => setPanel("sign-in")}><FiUser size={18} /> Sign in</button>
        )}
      </header>

      <div className="title-center">
        <h1><Logo size="lg" animate /></h1>
        <NewYearCountdown />
        <p className="title-tagline">
          <NewYearGreeting />
          {ready ? <>Ready to play, <b>{profile?.display_name}</b>?</> : <>Seven tiles. Sixty seconds.</>}
        </p>
        <p className="title-pitch">{ready ? "Seven tiles. Sixty seconds." : "How many words can you make?"}</p>
        <div aria-hidden className="title-cast">
          <PlayerIcon icon={character === "cat" ? "frog" : "cat"} />
          <PlayerIcon icon={character} />
          <PlayerIcon icon={character === "ghost" ? "bee" : "ghost"} />
        </div>
        <section className="game-menu" aria-label="Choose a game">
          {status === "unconfigured" ? (
            <p className="text-amber-200 p-3">Sign-in isn’t configured. Run <code>make env-local</code> and restart the dev server.</p>
          ) : (
            <>
              <DailyCard />
              {flags.live_games && (
                <button className="mode-button mode-live" onClick={() => setPanel("room")}>
                  <FiUsers className="mode-icon" />
                  <span className="flex-1">
                    <strong>Play with friends</strong>
                    <small>Create or join a live room</small>
                  </span>
                  <FiArrowRight size={22} />
                </button>
              )}
              {flags.practice_round && (
                <Link className="practice-link" href="/practice">
                  <FiBookOpen size={17} /> Practice round
                  <span className="text-white/50">·</span>
                  <span className="font-medium text-violet-200">{ready ? "Untimed" : "No sign-in"}</span>
                </Link>
              )}
            </>
          )}
        </section>
        {ready && stats && (
          <div aria-label="Live game stats on this device" className="title-stats">
            <span><b>{stats.bestScore}</b> best</span>
            <span><b>{stats.bestCombo}×</b> combo</span>
            <span><b>{stats.gamesPlayed}</b> {stats.gamesPlayed === 1 ? "game" : "games"}</span>
          </div>
        )}
      </div>
      <footer className="title-footer">
        <Link href="/support">Support</Link>
        <Link href="/privacy">Privacy</Link>
        <Link href="/terms">Terms</Link>
      </footer>

      {(panel || status === "needs-profile") && (
        <MenuDialog close={status === "needs-profile" ? undefined : () => setPanel(null)}>
          {status === "needs-profile" ? <SignIn onNewPlayer={welcomeNewPlayer} /> : panel === "help" ? (
            <div>
              <h2 className="text-2xl font-black">How to play</h2>
              <p className="mt-1 text-sm text-violet-200">Score as many points as you can in 60 seconds.</p>
              <ol className="mt-1 divide-y divide-white/15">
                <PlayStep number={1} title="Spell a word" example={<ExampleWord />}>
                  Tap or type 3+ letters and press <b>Play word</b> or Enter. Each tile you use is replaced by the next one in the sequence.
                </PlayStep>
                <PlayStep number={2} title="Use a wildcard" example={<ExampleWord wildcard />}>
                  The purple tile can be any letter, like <b>A</b> in CAT. The wildcard itself is worth 0 points.
                </PlayStep>
                <PlayStep number={3} title="Chain words" example={
                  <span className="flex items-center gap-1 text-xl font-black text-zap">
                    <FiZap size={19} fill="currentColor" /> 3×
                  </span>
                }>
                  Play another word within <b>8 seconds</b>. Keep the combo going for up to <b>3× points</b>.
                </PlayStep>
              </ol>
              {flags.practice_round && <Link href="/practice" className="btn-zap mt-1 w-full">Try a practice round <FiArrowRight /></Link>}
            </div>
          ) : panel === "room" && flags.live_games ? (
            <ChallengeCard onSignIn={() => setPanel("host")} />
          ) : (
            <SignIn subtitle={panel === "host" ? "Sign in to host a room with friends." : undefined} />
          )}
        </MenuDialog>
      )}
    </div>
  );
}

function PlayStep({ number, title, example, children }: {
  number: number;
  title: string;
  example: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <li className="py-4">
      <div className="flex items-center gap-2">
        <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-zap font-black text-ink">{number}</span>
        <h3 className="flex-1 text-sm font-extrabold min-[340px]:text-base min-[360px]:text-lg">{title}</h3>
        <div aria-hidden className="flex gap-1">{example}</div>
      </div>
      <p className="mt-2 text-[15px] leading-snug text-violet-100">{children}</p>
    </li>
  );
}

function ExampleWord({ wildcard = false }: { wildcard?: boolean }) {
  return (wildcard ? "C_T" : "CAT").split("").map((tile) => (
    <span key={tile} className={`ztile size-7 min-[360px]:size-8 !rounded-lg pb-1 ${tile === "_" ? "ztile-wild" : ""}`}>
      {tile === "_" ? (
        <>★<span className="absolute bottom-0.5 text-[7px] leading-none">ANY</span></>
      ) : (
        <>{tile}<span className="absolute bottom-0.5 right-1 text-[7px] leading-none text-[#655572]">{getLetterValue(tile)}</span></>
      )}
    </span>
  ));
}

function MenuDialog({ children, close }: { children: React.ReactNode; close?: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);
  return (
    <dialog ref={dialog} aria-label="Zaggle" className="menu-dialog"
      onCancel={(e) => { e.preventDefault(); close?.(); }}
      onClick={(e) => { if (e.target === e.currentTarget) close?.(); }}>
      <div className="relative p-6">
        {close && <button aria-label="Close" className="icon-btn absolute z-10 right-4 top-4" onClick={close}><FiX size={18} /></button>}
        {children}
      </div>
    </dialog>
  );
}
