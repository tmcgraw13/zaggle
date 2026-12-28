import { useState } from "react";
import { useRouter } from "next/navigation";
import { useFlags } from "@/lib/flags";
import { inviteToRoom } from "@/lib/roomInvites";
import { createRoom, leaveRoom } from "@/lib/rooms";

/** Opens a new room, sends one friend a notification to join it, and goes there to wait. */
export function useChallenge(friendId: string) {
  const router = useRouter();
  const flags = useFlags();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const challenge = async () => {
    setBusy(true);
    setError(null);
    let code: string | undefined;
    try {
      code = await createRoom();
      const [invite] = await inviteToRoom(code, friendId);
      if (invite?.result === "ok" || invite?.result === "already_in" || invite?.result === "already_invited") {
        router.push(`/room?code=${code}`);
        return;
      }
      setError(invite?.result === "wait" ? "Wait 30 seconds before challenging them again." : "Couldn't invite this friend.");
    } catch (e) {
      console.warn("Challenge failed:", e);
      setError(
        e instanceof Error && e.message === "signed_out"
          ? "You've been signed out. Sign out and back in, then try again."
          : "Couldn't start a challenge. Try again."
      );
    }
    if (code) void leaveRoom(code).catch(() => {});
    setBusy(false);
  };

  return { available: flags.live_games && flags.room_invites, busy, error, challenge };
}
