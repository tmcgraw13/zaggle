"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { FiPlay } from "react-icons/fi";
import { createRoom } from "@/lib/rooms";

/** Creates a room on the server (it picks the code) and opens it. */
const CreateGame: React.FC<{ label?: string }> = ({ label = "Create a room" }) => {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleCreateGame = async () => {
    setBusy(true);
    setError(null);
    try {
      const code = await createRoom();
      router.push(`/room?code=${code}`);
    } catch (e) {
      setError(e instanceof Error && e.message === "live_games_off" ? "Live games are taking a break." : "Couldn't create a game. Try again.");
      setBusy(false);
    }
  };

  return (
    <>
      <button onClick={handleCreateGame} disabled={busy} className="btn-grape w-full">
        <FiPlay size={18} className="fill-current" />
        {busy ? "Creating…" : label}
      </button>
      {error && <p className="text-rose-400 text-sm text-center mt-2">{error}</p>}
    </>
  );
};

export default CreateGame;
