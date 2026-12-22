"use client";

import { useState } from "react";
import { startGame } from "@/services/apiService";
import socket from "@/utils/socket";
import { FiPlay } from "react-icons/fi";

interface GameStartButtonProps {
  roomCode: string;
}

const GameStartButton: React.FC<GameStartButtonProps> = ({ roomCode }) => {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleClick = async () => {
    if (isLoading) return;

    setIsLoading(true);
    setError(null);

    try {
      const activateStartTime = new Date();
      await startGame(roomCode, activateStartTime);
      socket.emit("start_game", { gameCode: roomCode });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to start game";
      setError(message);
      setIsLoading(false);
    }
  };

  return (
    <div className="text-center">
      <button onClick={handleClick} disabled={isLoading} className="btn-zap w-full text-lg">
        {isLoading ? (
          <>
            <div className="w-5 h-5 border-2 border-ink/30 border-t-ink rounded-full animate-spin" />
            Starting…
          </>
        ) : (
          <>
            <FiPlay size={20} className="fill-current" />
            Start game
          </>
        )}
      </button>
      {error && <p className="mt-3 text-rose-400 text-sm">{error}</p>}
    </div>
  );
};

export default GameStartButton;
