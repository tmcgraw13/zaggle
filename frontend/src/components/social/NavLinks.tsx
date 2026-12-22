"use client";

import Link from "next/link";
import { FiAward, FiUsers } from "react-icons/fi";
import { useAuth } from "@/components/auth/AuthProvider";
import { useFriendRequests } from "./useFriendRequests";

/** Leaderboard + friends buttons (with a badge for waiting friend requests). */
export default function NavLinks() {
  const { status } = useAuth();
  const { incoming } = useFriendRequests();
  if (status !== "ready") return null;

  return (
    <>
      <Link href="/leaderboard" className="icon-btn w-10 h-10" aria-label="Leaderboards" title="Leaderboards">
        <FiAward size={18} />
      </Link>
      <Link href="/friends" className="icon-btn w-10 h-10 relative" aria-label="Friends" title="Friends">
        <FiUsers size={18} />
        {incoming.length > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-zap text-ink text-[10px] font-black flex items-center justify-center">
            {incoming.length}
          </span>
        )}
      </Link>
    </>
  );
}
