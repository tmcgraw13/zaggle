"use client";

import Link from "next/link";
import { FiBarChart2, FiPlus } from "react-icons/fi";
import CreateGame from "@/app/CreateGame";
import JoinGame from "@/app/JoinGame";
import { useFlags } from "@/lib/flags";
import { useAuth } from "./auth/AuthProvider";

export default function ChallengeCard({ onSignIn }: { onSignIn: () => void }) {
  const flags = useFlags();
  const { status } = useAuth();
  return (
    <section className="space-y-5" aria-labelledby="challenge-title">
      <h2 id="challenge-title" className="text-2xl font-black pr-8">Play with friends</h2>
      <p className="text-sm text-violet-100">Race for the highest score in 60 seconds. Everyone draws from the same letters.</p>
      {status === "ready" ? <CreateGame /> : (
        <button className="btn-grape w-full" onClick={onSignIn}><FiPlus /> Create a room</button>
      )}
      <div className="border-t border-white/10 pt-4">
        <JoinGame />
      </div>
      {flags.duel_stats && (
        <Link href="/duels" className="flex items-center justify-center gap-2 text-sm font-bold text-white/80 hover:text-white">
          <FiBarChart2 size={16} /> Your duel stats
        </Link>
      )}
    </section>
  );
}
