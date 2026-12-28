"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import PlayerIcon from "@/app/room/(game-components)/PlayerIcon";
import { buzz } from "@/lib/haptics";
import { leaveRoom } from "@/lib/rooms";
import { useRoomInvites } from "@/lib/roomInvites";
import { sfx } from "@/services/soundService";

/**
 * A letter from a friend who wants to play: it drops in, opens, and their
 * character pops out. Hidden while a round is on screen (see globals.css).
 */
export default function RoomInviteLetter() {
  const { invites, close } = useRoomInvites();
  const router = useRouter();
  const inRoom = usePathname().startsWith("/room");
  // Invitations only exist in the browser, so this never runs while pre-rendering.
  const here = inRoom && invites.length > 0 ? new URLSearchParams(window.location.search).get("code")?.toUpperCase() : undefined;
  const invite = invites.find((i) => i.room_code !== here);
  const key = invite && `${invite.user_id}:${invite.created_at}`;

  useEffect(() => {
    if (!key || "playing" in document.documentElement.dataset) return;
    sfx.letter();
    buzz("tap");
  }, [key]);

  if (!invite) return null;

  const join = () => {
    close(invite, false);
    if (here) leaveRoom(here).catch(() => {});
    router.push(`/room?code=${invite.room_code}`);
  };

  return (
    <section key={key} aria-live="polite" aria-label="Room invitation" className="room-invite">
      <div aria-hidden className="letter">
        <span className="letter-back" />
        <span className="letter-friend"><PlayerIcon icon={invite.icon} /></span>
        <span className="letter-front" />
        <span className="letter-flap" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-[11px] font-bold uppercase tracking-wider text-[#8a5a24]">You&apos;ve got mail</p>
        <p className="font-black leading-tight break-words">{invite.display_name} wants to play!</p>
        <p className="text-sm text-[#5c4b6e]">Room {invite.room_code} is open.</p>
        <div className="mt-2 flex gap-2">
          <button onClick={join} className="btn-grape flex-1 !rounded-xl !px-3 !py-2 text-sm">Join</button>
          <button onClick={() => close(invite, true)} className="rounded-xl px-3 py-2 text-sm font-bold text-[#5c4b6e]">Not now</button>
        </div>
      </div>
    </section>
  );
}
