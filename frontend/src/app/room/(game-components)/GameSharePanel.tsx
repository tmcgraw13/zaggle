"use client";

import { useEffect, useState } from "react";
import { copyText, inviteUrl, shareInviteText } from "@/lib/invite";
import { useAuth } from "@/components/auth/AuthProvider";
import { FiCopy, FiCheck, FiShare2 } from "react-icons/fi";

interface GameSharePanelProps {
  gameCode: string;
  children: (invite: () => void) => React.ReactNode;
}

const GameSharePanel: React.FC<GameSharePanelProps> = ({ gameCode, children }) => {
  const { profile } = useAuth();
  const [copied, setCopied] = useState<"code" | "invite" | null>(null);
  const [manual, setManual] = useState("");

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(null), 2400);
    return () => clearTimeout(timer);
  }, [copied]);

  const copyCode = async () => {
    setManual("");
    try {
      await copyText(gameCode);
      setCopied("code");
    } catch {
      setManual(gameCode);
    }
  };

  const handleInvite = async () => {
    setManual("");
    const text = [
      `⚔️ ${profile?.display_name ?? "A friend"} challenged you to a live word duel on Zaggle!`,
      "Same letters. 60 seconds. Highest score wins.",
      `Join room ${gameCode} at ${inviteUrl("/room?code=" + gameCode).href}`,
    ].join("\n");
    const result = await shareInviteText(text);
    if (result === "copied") setCopied("invite");
    if (result === "manual") setManual(text);
  };

  return (
    <>
      <div className="text-center">
        <span className="label">Room code</span>
        <button
          onClick={copyCode}
          className="inline-flex gap-2 active:scale-95 transition"
          aria-label={`Room code ${gameCode}. Tap to copy`}
        >
          {gameCode.split("").map((ch, i) => (
            <span
              key={i}
              className="ztile w-14 h-14 text-3xl animate-tile-drop"
              style={{ animationDelay: `${i * 60}ms` }}
            >
              {ch}
            </span>
          ))}
        </button>

        <div className="flex gap-2 mt-6 max-w-xs mx-auto">
          <button onClick={copyCode} className="flex-1 btn-ghost py-3 !px-2 text-sm">
            {copied === "code" ? <FiCheck size={16} /> : <FiCopy size={16} />}
            {copied === "code" ? "Copied" : "Copy code"}
          </button>
          <button onClick={handleInvite} className="flex-1 btn-zap py-3 !px-2 text-sm">
            {copied === "invite" ? <FiCheck size={16} /> : <FiShare2 size={16} />}
            {copied === "invite" ? "Copied" : "Invite"}
          </button>
        </div>

        {manual && (
          <textarea readOnly aria-label="Copy this invitation" className="field mt-3 !text-sm" rows={manual === gameCode ? 1 : 5}
            onFocus={(e) => e.currentTarget.select()} value={manual} />
        )}
      </div>
      {children(handleInvite)}
    </>
  );
};

export default GameSharePanel;
