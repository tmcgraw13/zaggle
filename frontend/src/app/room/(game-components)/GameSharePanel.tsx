"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import { FiCopy, FiCheck, FiShare2 } from "react-icons/fi";

interface GameSharePanelProps {
  gameCode: string;
}

// Fallback copy function for non-HTTPS contexts
const copyToClipboard = async (text: string): Promise<boolean> => {
  // Try modern clipboard API first
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to fallback
    }
  }

  // Fallback for HTTP or older browsers
  try {
    const textArea = document.createElement("textarea");
    textArea.value = text;
    textArea.style.position = "fixed";
    textArea.style.left = "-9999px";
    textArea.style.top = "-9999px";
    document.body.appendChild(textArea);
    textArea.focus();
    textArea.select();
    const success = document.execCommand("copy");
    document.body.removeChild(textArea);
    return success;
  } catch {
    return false;
  }
};

const GameSharePanel: React.FC<GameSharePanelProps> = ({ gameCode }) => {
  const { profile } = useAuth();
  const [roomLink, setRoomLink] = useState<string>("");
  const [copied, setCopied] = useState<"code" | "invite" | null>(null);
  const [canShare, setCanShare] = useState<boolean>(false);

  useEffect(() => {
    if (typeof window !== "undefined") {
      setRoomLink(`${process.env.NEXT_PUBLIC_SHARE_ORIGIN || window.location.origin}/room?code=${gameCode}`);
      // Check if Web Share API is available (requires HTTPS on mobile)
      setCanShare(!!navigator.share && window.isSecureContext);
    }
  }, [gameCode]);

  // One message with the link inside it. Passing the link separately makes many
  // apps drop the text and send only the link.
  const inviteText = [
    `⚔️ ${profile?.display_name ?? "A friend"} challenged you to a word duel on Zaggle!`,
    "Make words from your 7 letters. Each letter you use gets replaced by the next one in the queue.",
    "We both get the same letters. 60 seconds, highest score wins.",
    `Room code: ${gameCode}`,
    `Tap to join: ${roomLink}`,
  ].join("\n");

  const copy = async (what: "code" | "invite") => {
    const text = what === "code" ? gameCode : inviteText;
    if (await copyToClipboard(text)) {
      setCopied(what);
      setTimeout(() => setCopied(null), 2000);
    } else {
      alert("Failed to copy. Please copy manually: " + text);
    }
  };

  const handleInvite = async () => {
    if (!canShare) return copy("invite"); // no share sheet here: copy the message to paste
    try {
      await navigator.share({ text: inviteText });
    } catch {
      // User cancelled or share failed
    }
  };

  return (
    <div className="text-center">
      <span className="label">Room code</span>
      <button
        onClick={() => copy("code")}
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
        <button onClick={() => copy("code")} className="flex-1 btn-ghost py-3 text-sm">
          {copied === "code" ? <FiCheck size={16} /> : <FiCopy size={16} />}
          {copied === "code" ? "Copied" : "Copy code"}
        </button>
        <button onClick={handleInvite} className="flex-1 btn-zap py-3 text-sm">
          {copied === "invite" ? <FiCheck size={16} /> : <FiShare2 size={16} />}
          {copied === "invite" ? "Copied" : "Invite"}
        </button>
      </div>

      {!canShare && roomLink && (
        <p className="text-white/30 text-xs mt-3 break-all select-all">{roomLink}</p>
      )}
    </div>
  );
};

export default GameSharePanel;
