"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import GameRoom from "./(game-components)/GameRoom";
import ProfileEditor from "./(game-components)/ProfileEditor";
import socket from "@/utils/socket";
import { IconType } from "@/utils/randomIcon";
import { useAuth } from "@/components/auth/AuthProvider";
import SignIn from "@/components/auth/SignIn";

/** Rooms live at /room?code=ABCD so the app can be pre-built for iOS/Android. */
export default function RoomPage() {
  return (
    <Suspense fallback={<Loading />}>
      <Room />
    </Suspense>
  );
}

function Loading() {
  return (
    <div className="flex items-center justify-center h-full">
      <div className="w-8 h-8 rounded-full border-4 border-white/10 border-t-zap animate-spin" />
    </div>
  );
}

function Room() {
  const router = useRouter();
  const roomCode = (useSearchParams().get("code") ?? "").toUpperCase().replace(/[^A-Z]/g, "");
  const { status, profile, saveProfile } = useAuth();
  const [showProfileEditor, setShowProfileEditor] = useState(false);
  const joinedAs = useRef<string | null>(null);

  useEffect(() => {
    if (!roomCode) router.replace("/");
  }, [roomCode, router]);

  // Join the room once signed in (and again only if we haven't joined under this name)
  useEffect(() => {
    if (status !== "ready" || !profile || !roomCode) return;
    if (joinedAs.current === profile.display_name) return;
    joinedAs.current = profile.display_name;
    socket.emit("join_game", {
      gameCode: roomCode,
      playerName: profile.display_name,
      playerIcon: profile.icon,
    });
  }, [status, profile, roomCode]);

  const handleProfileSave = async (newName: string, newIcon: IconType) => {
    if (!profile) return;
    if (newName === profile.display_name && newIcon === profile.icon) return;
    // Rename in the live room first (keeps host status), then save to the account.
    socket.emit("update_profile", {
      gameCode: roomCode,
      oldUsername: profile.display_name,
      newUsername: newName,
      newIcon,
    });
    joinedAs.current = newName;
    await saveProfile(newName, newIcon);
  };

  if (!roomCode || status === "loading") return <Loading />;

  if (status !== "ready" || !profile) {
    return (
      <div className="h-full overflow-y-auto no-scrollbar">
        <div className="min-h-full flex flex-col items-center justify-center px-5 py-10">
          <p className="label">You&apos;re invited to room</p>
          <div className="flex gap-2 mb-8">
            {roomCode.split("").map((ch, i) => (
              <span key={i} className="ztile w-12 h-12 text-2xl">{ch}</span>
            ))}
          </div>
          <div className="w-full max-w-xs">
            <SignIn subtitle="Sign in with your phone to join. No passwords." />
          </div>
        </div>
      </div>
    );
  }

  return (
    <>
      <GameRoom
        userName={profile.display_name}
        gameCode={roomCode}
        userIcon={profile.icon}
        onEditProfile={() => setShowProfileEditor(true)}
      />
      {showProfileEditor && (
        <ProfileEditor
          currentName={profile.display_name}
          currentIcon={profile.icon}
          onSave={handleProfileSave}
          onClose={() => setShowProfileEditor(false)}
        />
      )}
    </>
  );
}
