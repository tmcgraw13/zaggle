"use client";

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import GameRoom from "./(game-components)/GameRoom";
import ProfileEditor from "./(game-components)/ProfileEditor";
import { IconType } from "@/utils/randomIcon";
import { useRoom, type JoinProblem } from "@/lib/rooms";
import { useAuth } from "@/components/auth/AuthProvider";
import SignIn from "@/components/auth/SignIn";
import Link from "next/link";
import { useFlags } from "@/lib/flags";

/** Rooms live at /room?code=ABCD so the app can be pre-built for iOS/Android. */
export default function RoomPage() {
  const { status } = useAuth();
  const flags = useFlags();
  // Flags can only be read once signed in; until then the room asks them to sign in.
  if (status === "ready") {
    if (!flags.loaded) return <Loading />;
    if (!flags.live_games) return <LiveGamesOff />;
  }
  return (
    <Suspense fallback={<Loading />}>
      <Room />
    </Suspense>
  );
}

/** Shown for room links while the live_games flag is off. */
function LiveGamesOff() {
  return (
    <div className="h-full flex flex-col items-center justify-center px-6 text-center gap-4">
      <h1 className="text-2xl font-black">Live games are taking a break</h1>
      <p className="text-white/50 max-w-xs">Play today&apos;s daily challenge and see how you stack up against your friends.</p>
      <Link href="/daily" className="btn-zap px-6">Play the daily challenge</Link>
    </div>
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
  const { state, problem } = useRoom(roomCode, status === "ready" && !!profile);

  useEffect(() => {
    if (!roomCode) router.replace("/");
  }, [roomCode, router]);

  // Names and characters come from the profile; the room updates itself when it changes.
  const handleProfileSave = async (newName: string, newIcon: IconType) => {
    if (!profile) return;
    if (newName === profile.display_name && newIcon === profile.icon) return;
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

  if (problem) return <RoomProblem problem={problem} code={roomCode} />;
  if (!state) return <Loading />;

  return (
    <>
      <GameRoom room={state} onEditProfile={() => setShowProfileEditor(true)} />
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

const PROBLEMS: Record<JoinProblem, { title: string; body: string }> = {
  not_found: { title: "Room not found", body: "Check the code, or start a new game and share yours." },
  full: { title: "This room is full", body: "Rooms hold up to 10 players. Start your own game instead." },
  off: { title: "Live games are taking a break", body: "Play today's daily challenge in the meantime." },
  error: { title: "Couldn't join the room", body: "Check your connection and try again." },
};

function RoomProblem({ problem, code }: { problem: JoinProblem; code: string }) {
  const p = PROBLEMS[problem];
  return (
    <div className="h-full flex flex-col items-center justify-center px-6 text-center gap-4">
      <p className="label">Room {code}</p>
      <h1 className="text-2xl font-black">{p.title}</h1>
      <p className="text-white/50 max-w-xs">{p.body}</p>
      <Link href={problem === "off" ? "/daily" : "/"} className="btn-zap px-6">
        {problem === "off" ? "Play the daily challenge" : "Back home"}
      </Link>
    </div>
  );
}
