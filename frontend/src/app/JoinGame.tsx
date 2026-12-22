"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { FiArrowRight } from "react-icons/fi";

const JoinGame: React.FC = () => {
  const router = useRouter();
  const [roomCode, setRoomCode] = useState<string>("");

  const handleJoinGame = (e?: React.FormEvent): void => {
    e?.preventDefault();
    if (roomCode.trim()) {
      router.push(`/room?code=${roomCode.toUpperCase()}`);
    }
  };

  return (
    <form onSubmit={handleJoinGame} className="flex gap-2">
      <input
        type="text"
        placeholder="ROOM CODE"
        value={roomCode}
        onChange={(e) => setRoomCode(e.target.value.toUpperCase().replace(/[^A-Z]/g, ""))}
        maxLength={6}
        autoCapitalize="characters"
        autoComplete="off"
        className="field flex-1 min-w-0 text-center tracking-[0.3em] placeholder:tracking-[0.2em] placeholder:text-sm uppercase"
        aria-label="Room code"
      />
      <button
        type="submit"
        disabled={roomCode.trim().length === 0}
        className="btn-ghost px-5"
        aria-label="Join game"
      >
        <FiArrowRight size={22} />
      </button>
    </form>
  );
};

export default JoinGame;
