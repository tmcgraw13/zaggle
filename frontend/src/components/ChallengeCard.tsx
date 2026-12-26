"use client";

import Link from "next/link";
import { FiBarChart2, FiUsers } from "react-icons/fi";
import CreateGame from "@/app/CreateGame";
import JoinGame from "@/app/JoinGame";
import { useFlags } from "@/lib/flags";

/** Home-page card for live rooms: start one and invite people, or join with a code. */
export default function ChallengeCard() {
  const flags = useFlags();
  return (
    <section className="ny-solid rounded-3xl border border-white/10 bg-white/[0.04] p-4 space-y-4" aria-labelledby="challenge-title">
      <div className="flex items-center gap-3">
        <span className="w-11 h-11 flex-shrink-0 rounded-2xl bg-grape text-white flex items-center justify-center">
          <FiUsers size={20} />
        </span>
        <div className="min-w-0 text-left">
          <h2 id="challenge-title" className="font-black">Challenge friends</h2>
          <p className="text-xs text-white/60">Race live in a private room. Same letters, 60 seconds, highest score wins.</p>
        </div>
      </div>
      <CreateGame />
      <JoinGame />
      {flags.duel_stats && (
        <Link href="/duels" className="flex items-center justify-center gap-2 text-sm font-bold text-white/70 hover:text-white">
          <FiBarChart2 size={16} /> Your duel stats
        </Link>
      )}
    </section>
  );
}
