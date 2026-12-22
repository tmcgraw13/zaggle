"use client";

import React from "react";
import { useRouter } from "next/navigation";
import { generateFourRandomLetters } from "@/utils/randomLetterGenerator";
import { FiPlay } from "react-icons/fi";

const CreateGame: React.FC = () => {
  const router = useRouter();

  const handleCreateGame = (): void => {
    const roomCode: string = generateFourRandomLetters();
    router.push(`/room?code=${roomCode}`);
  };

  return (
    <button onClick={handleCreateGame} className="btn-zap w-full text-lg">
      <FiPlay size={20} className="fill-current" />
      New Game
    </button>
  );
};

export default CreateGame;
