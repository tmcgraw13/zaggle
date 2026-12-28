"use client";

import { useEffect, useRef, useState } from "react";
import type { RoomPlayer } from "@/lib/rooms";
import { buzz } from "@/lib/haptics";
import { sfx } from "@/services/soundService";
import PlayerIcon from "./PlayerIcon";

/** More characters than this would be too small to see. */
const PIER_PLACES = 10;

/** The pier is decorative. The roster below has the same players and their full names. */
export default function WaitingRoom({ players }: { players: RoomPlayer[] }) {
  const [news, setNews] = useState("");
  const known = useRef<Set<string> | null>(null);

  useEffect(() => {
    const before = known.current;
    known.current = new Set(players.map((p) => p.user_id));
    const arrivals = before ? players.filter((p) => !before.has(p.user_id)) : [];
    if (arrivals.length) {
      setNews(arrivals.length === 1 ? `${arrivals[0].display_name} joined!` : `${arrivals.length} players joined!`);
      sfx.playerJoined();
      buzz("tap");
    }
  }, [players]);

  useEffect(() => {
    if (!news) return;
    const timer = setTimeout(() => setNews(""), 2500);
    return () => clearTimeout(timer);
  }, [news]);

  // In a big room, the first to arrive, and always you.
  const onPier = players.slice(0, PIER_PLACES);
  const me = players.find((p) => p.is_me);
  if (me && !onPier.includes(me)) onPier[PIER_PLACES - 1] = me;

  return (
    <>
      <p role="status" className="lobby-news">{news}</p>
      <div aria-hidden className={`pier ${players.length <= 2 ? "pier-walking" : ""}`}>
        {/* Give each character a stretch of the pier so they never cross paths. */}
        {onPier.map((player) => (
          <div className="pier-place" key={player.user_id}>
            <div className="pier-stroll">
              {players.length <= 4 && (
                <span className={`pier-name ${player.is_me ? "text-amber-200" : "text-white"}`}>{player.display_name}</span>
              )}
              <div className="pier-character">
                <PlayerIcon icon={player.icon} />
              </div>
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
