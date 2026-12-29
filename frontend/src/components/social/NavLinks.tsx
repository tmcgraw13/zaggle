"use client";

import { usePathname } from "next/navigation";
import Link from "next/link";
import { FiAward, FiUsers } from "react-icons/fi";
import { useAuth } from "@/components/auth/AuthProvider";
import BellButton from "./BellButton";
import { useFriendRequests } from "./useFriendRequests";

/** Leaderboard, friends (with a badge for waiting friend requests) and the bell. */
export default function NavLinks() {
  const path = usePathname();
  const { status } = useAuth();
  const { incoming } = useFriendRequests();
  if (status !== "ready") return null;

  return (
    <>
      <Link href="/leaderboard" aria-current={path.startsWith("/leaderboard") ? "page" : undefined} className="nav-destination icon-btn" aria-label="Leaderboards" title="Leaderboards">
        <FiAward size={18} /><span className="hidden sm:inline">Leaderboards</span>
      </Link>
      <Link href="/friends" aria-current={path.startsWith("/friends") ? "page" : undefined} className="nav-destination icon-btn relative" aria-label="Friends" title="Friends">
        <FiUsers size={18} /><span className="hidden sm:inline">Friends</span>
        {incoming.length > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-zap text-ink text-[10px] font-black flex items-center justify-center">
            {incoming.length}
          </span>
        )}
      </Link>
      <BellButton />
    </>
  );
}
