"use client";

import { useState } from "react";
import { useAuth } from "./auth/AuthProvider";
import PlayerIcon from "@/app/room/(game-components)/PlayerIcon";
import AccountSheet from "./AccountSheet";
import { useAvatarNews, useAvatarRequests } from "@/lib/avatars";

/**
 * Small avatar button that opens the account sheet. Hidden when signed out.
 * Its badge means there's something new in the custom avatar section.
 */
export default function AccountButton() {
  const { status, profile } = useAuth();
  const [open, setOpen] = useState(false);
  const requests = useAvatarRequests();
  const { news, markSeen } = useAvatarNews(requests);
  if (status !== "ready" || !profile) return null;

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="icon-btn relative w-10 h-10 p-1.5"
        aria-label={news ? "Account, 1 new: custom avatar" : "Account"}
        title={profile.display_name}
      >
        <PlayerIcon icon={profile.icon} />
        {news && (
          <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-zap text-ink text-[10px] font-black flex items-center justify-center">
            1
          </span>
        )}
      </button>
      {open && (
        <AccountSheet
          request={requests?.[0]}
          avatarNews={news}
          onAvatarSeen={markSeen}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}
