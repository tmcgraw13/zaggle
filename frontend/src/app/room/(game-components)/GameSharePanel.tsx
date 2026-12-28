"use client";

import { useEffect, useState } from "react";
import { copyText, inviteUrl, shareInviteText } from "@/lib/invite";
import { useAuth } from "@/components/auth/AuthProvider";
import { useFlags } from "@/lib/flags";
import { ROOM_CAPACITY, type RoomPlayer } from "@/lib/rooms";
import InviteFriends from "./InviteFriends";
import WaitingRoom from "./WaitingRoom";
import { FiCopy, FiCheck, FiShare2, FiUserPlus } from "react-icons/fi";

interface GameSharePanelProps {
  gameCode: string;
  players: RoomPlayer[];
  children: (invite: () => void) => React.ReactNode;
}

const GameSharePanel: React.FC<GameSharePanelProps> = ({ gameCode, players, children }) => {
  const { profile } = useAuth();
  const [copied, setCopied] = useState<"code" | "invite" | null>(null);
  const fromApp = useFlags().room_invites;
  const [inviting, setInviting] = useState(false);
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
    return result;
  };

  return (
    <>
      <div>
        <div className={`lobby-scene ${fromApp ? "" : "lobby-scene-compact"}`}>
          <button
            type="button"
            onClick={copyCode}
            className="lobby-code"
            aria-label={`Room code ${gameCode}. Copy code`}
          >
            <span className="lobby-code-label">Room code</span>
            <span className="flex gap-1.5">
              {gameCode.split("").map((ch, i) => (
                <span
                  key={i}
                  className="logo-key animate-tile-drop"
                  style={{ animationDelay: `${i * 60}ms` }}
                >
                  {ch}
                </span>
              ))}
            </span>
            <span className="lobby-copy" role="status">
              {copied === "code" ? <FiCheck size={14} /> : <FiCopy size={14} />}
              {copied === "code" ? "Copied!" : "Copy code"}
            </span>
          </button>
          {fromApp && <WaitingRoom key={gameCode} players={players} />}
        </div>

        {players.length < ROOM_CAPACITY && (
          <div className="lobby-actions">
            {fromApp ? (
              <button onClick={() => setInviting(true)} className={players.length < 2 ? "btn-zap" : "btn-grape"}>
                <FiUserPlus size={19} /> Invite friends
              </button>
            ) : (
              <button onClick={handleInvite} className="btn-zap">
                {copied === "invite" ? <FiCheck size={17} /> : <FiShare2 size={17} />}
                {copied === "invite" ? "Copied!" : "Share link"}
              </button>
            )}
          </div>
        )}

        {manual && (
          <textarea readOnly aria-label="Copy this invitation" className="field mt-3 !text-sm" rows={manual === gameCode ? 1 : 5}
            onFocus={(e) => e.currentTarget.select()} value={manual} />
        )}
      </div>
      {children(fromApp ? () => setInviting(true) : handleInvite)}
      {fromApp && (
        <InviteFriends
          gameCode={gameCode}
          open={inviting}
          onClose={() => setInviting(false)}
          here={players.map((p) => p.user_id)}
          onShareLink={async () => {
            // If the link has to be copied by hand, it's shown behind this sheet.
            if ((await handleInvite()) === "manual") setInviting(false);
          }}
          shareLabel={copied === "invite" ? "Copied. Paste it in a text" : "Send them an invite link"}
        />
      )}
    </>
  );
};

export default GameSharePanel;
