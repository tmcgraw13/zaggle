"use client";

import { useEffect, useState } from "react";
import { FiUserPlus } from "react-icons/fi";
import PlayerIcon from "@/app/room/(game-components)/PlayerIcon";
import { searchPlayers, type FoundPlayer } from "@/lib/social";

const MIN_CHARS = 2;
const LIST_ID = "player-search-results";
const canAdd = (p: FoundPlayer) => p.relation === "none" || p.relation === "incoming";

/**
 * Username field and send button that suggest players while typing. Picking a
 * suggestion calls onPick; submitting without one is left to the form around it.
 */
export default function PlayerSearch({
  value,
  onChange,
  onPick,
  busy,
  enabled,
}: {
  value: string;
  onChange: (value: string) => void;
  onPick: (username: string) => void;
  busy: boolean;
  /** When false this is a plain username field. */
  enabled: boolean;
}) {
  const query = value.trim().replace(/^@+/, "");
  const searching = enabled && query.length >= MIN_CHARS;
  const [found, setFound] = useState<{ query: string; players: FoundPlayer[] } | null>(null);
  const [active, setActive] = useState(-1);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    setActive(-1);
    setDismissed(false);
    if (!searching) return setFound(null);
    let stale = false;
    const timer = setTimeout(async () => {
      try {
        const players = await searchPlayers(query);
        if (!stale) {
          setActive(-1);
          setFound({ query, players });
        }
      } catch {
        // Suggestions are optional: the exact username still works.
        if (!stale) setFound(null);
      }
    }, 200);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [query, searching]);

  // The last results stay up while the next ones load, so the list doesn't flicker.
  const open = searching && !dismissed && found !== null;
  const players = open ? found.players : [];

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.nativeEvent.isComposing || !open) return;
    if (e.key === "Escape") {
      setDismissed(true);
      setActive(-1);
    } else if ((e.key === "ArrowDown" || e.key === "ArrowUp") && players.length > 0) {
      e.preventDefault();
      const step = e.key === "ArrowDown" ? 1 : -1;
      setActive((i) => (i < 0 ? (step > 0 ? 0 : players.length - 1) : (i + step + players.length) % players.length));
    } else if (e.key === "Enter" && players[active]) {
      e.preventDefault();
      if (!busy && canAdd(players[active])) onPick(players[active].username);
    }
  };

  return (
    <div className="flex-1 min-w-0 space-y-2">
      <div className="flex gap-2">
        <div className="relative min-w-0 flex-1">
          <span className="absolute left-4 top-1/2 -translate-y-1/2 text-white/65 font-bold">@</span>
          <input
            className="field !pl-9 !pr-2 !text-base"
            placeholder={enabled ? "username or name" : "username"}
            value={value}
            // Display names can contain spaces; usernames can't.
            onChange={(e) => onChange(enabled ? e.target.value.trimStart() : e.target.value.replace(/\s/g, ""))}
            onKeyDown={onKeyDown}
            autoCapitalize="none"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            aria-label={enabled ? "Friend's username or name" : "Friend's username"}
            role={enabled ? "combobox" : undefined}
            aria-autocomplete={enabled ? "list" : undefined}
            aria-expanded={enabled ? players.length > 0 : undefined}
            aria-controls={players.length > 0 ? LIST_ID : undefined}
            aria-activedescendant={players[active] ? `${LIST_ID}-${active}` : undefined}
          />
        </div>
        <button type="submit" className="btn-zap px-4" disabled={!value.trim() || busy} aria-label="Send friend request">
          <FiUserPlus size={18} />
        </button>
      </div>

      {players.length > 0 && (
        <ul id={LIST_ID} role="listbox" aria-label="Matching players" className="rounded-2xl bg-white/[0.04] border border-white/[0.06] overflow-hidden">
          {players.map((p, i) => {
            const disabled = busy || !canAdd(p);
            return (
              <li
                key={p.user_id}
                id={`${LIST_ID}-${i}`}
                role="option"
                aria-selected={i === active}
                aria-disabled={disabled}
                onMouseEnter={() => setActive(i)}
                // Keep focus (and the phone keyboard) in the field.
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => !disabled && onPick(p.username)}
                className={`flex items-center gap-3 px-3 py-2.5 ${i === active ? "bg-white/10" : ""} ${
                  disabled ? "opacity-60" : "cursor-pointer"
                }`}
              >
                <span className="w-8 h-8 flex-shrink-0">
                  <PlayerIcon icon={p.icon} />
                </span>
                <span className="flex-1 min-w-0">
                  <span className="block font-bold truncate">{p.display_name}</span>
                  <span className="block text-xs text-white/65 truncate">@{p.username}</span>
                </span>
                <span className={`text-xs font-bold ${canAdd(p) ? "text-zap" : "text-white/65"}`}>
                  {{ none: "Add", incoming: "Accept", outgoing: "Requested", friend: "Friends" }[p.relation]}
                </span>
              </li>
            );
          })}
        </ul>
      )}
      {open && found.query === query && players.length === 0 && (
        <p className="text-white/65 text-sm" role="status">No players match that.</p>
      )}
    </div>
  );
}
