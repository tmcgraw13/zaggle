"use client";

import { useState } from "react";
import { useAuth } from "./auth/AuthProvider";
import PlayerIcon from "@/app/room/(game-components)/PlayerIcon";
import AccountSheet from "./AccountSheet";

/** Small avatar button that opens the account sheet. Hidden when signed out. */
export default function AccountButton() {
  const { status, profile } = useAuth();
  const [open, setOpen] = useState(false);
  if (status !== "ready" || !profile) return null;

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="icon-btn w-10 h-10 p-1.5"
        aria-label="Account"
        title={profile.display_name}
      >
        <PlayerIcon icon={profile.icon} />
      </button>
      {open && <AccountSheet onClose={() => setOpen(false)} />}
    </>
  );
}
