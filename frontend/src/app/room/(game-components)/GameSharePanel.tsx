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
  const [copyLinkSuccess, setCopyLinkSuccess] = useState<boolean>(false);
  const [canShare, setCanShare] = useState<boolean>(false);

  useEffect(() => {
    if (typeof window !== "undefined") {
      setRoomLink(`${process.env.NEXT_PUBLIC_SHARE_ORIGIN || window.location.origin}/room?code=${gameCode}`);
      // Check if Web Share API is available (requires HTTPS on mobile)
      setCanShare(!!navigator.share && window.isSecureContext);
    }
  }, [gameCode]);

  // What a friend reads above the link.
  const inviteText = [
    `⚔️ ${profile?.display_name ?? "A friend"} challenged you to a word duel on Zaggle!`,
    "Spell words from 7 letters. Use some, and the next ones in line slide in.",
    "We both get the same letters. 60 seconds, highest score wins.",
    `Room code: ${gameCode}`,
    "Tap to join:",
  ].join("\n");

  const handleCopyLink = async () => {
    // Without a share sheet, copying is the only way to invite, so include the message.
    const success = await copyToClipboard(canShare ? roomLink : `${inviteText}\n${roomLink}`);
    if (success) {
      setCopyLinkSuccess(true);
      setTimeout(() => setCopyLinkSuccess(false), 2000);
    } else {
      alert("Failed to copy. Please copy manually: " + roomLink);
    }
  };

  const handleShare = async () => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: "Zaggle word duel",
          text: inviteText,
          url: roomLink,
        });
      } catch {
        // User cancelled or share failed
      }
    }
  };

  return (
    <div className="text-center">
      <span className="label">Room code</span>
      <button
        onClick={handleCopyLink}
        className="inline-flex gap-2 active:scale-95 transition"
        aria-label={`Room code ${gameCode}. Tap to copy invite link`}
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
        <button
          onClick={handleCopyLink}
          className={`flex-1 ${copyLinkSuccess || !canShare ? "btn-zap" : "btn-ghost"} py-3 text-sm`}
        >
          {copyLinkSuccess ? <FiCheck size={16} /> : <FiCopy size={16} />}
          {copyLinkSuccess ? "Copied" : canShare ? "Copy link" : "Copy invite"}
        </button>
        {canShare && (
          <button onClick={handleShare} className="flex-1 btn-zap py-3 text-sm">
            <FiShare2 size={16} />
            Invite
          </button>
        )}
      </div>

      {!canShare && roomLink && (
        <p className="text-white/30 text-xs mt-3 break-all select-all">{roomLink}</p>
      )}
    </div>
  );
};

export default GameSharePanel;
