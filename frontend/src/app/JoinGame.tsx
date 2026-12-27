"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { FiArrowRight } from "react-icons/fi";

const JoinGame: React.FC = () => {
  const router = useRouter();
  const [roomCode, setRoomCode] = useState<string>("");

  const handleJoinGame = (e?: React.FormEvent): void => {
    e?.preventDefault();
    if (roomCode.length === 4) {
      router.push(`/room?code=${roomCode}`);
    }
  };

  return (
    <form onSubmit={handleJoinGame} className="flex items-center gap-2">
      <label htmlFor="room-code" className="sr-only">Room code</label>
      <input
        id="room-code"
        type="text"
        placeholder="Room code"
        value={roomCode}
        onChange={(e) => setRoomCode(e.target.value.toUpperCase().replace(/[^A-Z]/g, ""))}
        maxLength={4}
        autoCapitalize="characters"
        autoComplete="off"
        className="field flex-1 min-w-0 !py-2.5 !px-2 !text-base text-center tracking-[0.2em] uppercase placeholder:normal-case placeholder:tracking-normal"
      />
      <button
        type="submit"
        disabled={roomCode.length !== 4}
        className="btn-ghost !px-4 !py-2.5 text-sm"
      >
        Join <FiArrowRight size={16} />
      </button>
    </form>
  );
};

export default JoinGame;
