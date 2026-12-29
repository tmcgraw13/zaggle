"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "./auth/AuthProvider";
import PlayerIcon from "@/app/room/(game-components)/PlayerIcon";
import AccountSheet, { type SectionId } from "./AccountSheet";

/** Notifications about avatars open "/?profile=avatar": show that section, then drop it from the address. */
function OpenFromLink({ onOpen }: { onOpen: () => void }) {
  const router = useRouter();
  const path = usePathname();
  const asked = useSearchParams().get("profile") === "avatar";
  useEffect(() => {
    if (!asked) return;
    onOpen();
    router.replace(path);
  }, [asked, onOpen, router, path]);
  return null;
}

/** Small avatar button that opens the account sheet. Hidden when signed out. */
export default function AccountButton() {
  const { status, profile } = useAuth();
  const [open, setOpen] = useState<SectionId | "top" | null>(null);
  const openAvatar = useCallback(() => setOpen("custom"), []);
  if (status !== "ready" || !profile) return null;

  return (
    <>
      <button
        onClick={() => setOpen("top")}
        className="icon-btn w-10 h-10 p-1.5"
        aria-label="Account"
        title={profile.display_name}
      >
        <PlayerIcon icon={profile.icon} />
      </button>
      <Suspense><OpenFromLink onOpen={openAvatar} /></Suspense>
      {/* A new key, so a link also works while the sheet is open. */}
      {open && <AccountSheet key={open} show={open === "top" ? undefined : open} onClose={() => setOpen(null)} />}
    </>
  );
}
