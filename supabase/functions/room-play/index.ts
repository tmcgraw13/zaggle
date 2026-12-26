// Live rooms: start a round, play words, shuffle.
//
// The lobby (create, join, leave, state) is SQL RPCs; this function does the
// parts that need the dictionary. Rows in public.rooms / public.room_players
// are written only here (service role), so every word is checked and scored
// on the server. Each write fires a Realtime "changed" message on the room's
// channel (see the rooms migration) and the app re-reads room_state().
//
//   start    { code }         host only: a brand-new letter sequence for this room and round
//                             (never the daily letters, never reused), same for everyone in it
//   play     { code, word }   validate, score, refill from the room's sequence
//   shuffle  { code }         swap 3 tiles for the next ones in the sequence
//
// The rules are the daily challenge's (../_shared/game.ts).
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";
import {
  COMBO_SLACK_MS, COMBO_WINDOW_S, FREE_SHUFFLE_MAX_WORDS, GRACE_MS, ROOM_COUNTDOWN_MS, RUN_SECONDS, SHUFFLE_PENALTY,
  claimedUserId, comboMultiplier, corsHeaders, countWords, difficultyBonus, funSequence, json,
  randomIndex, refill, removeTiles, resolveWord, showWord, tilesFor, upcoming, wordPoints,
} from "../_shared/game.ts";

// Long enough that nobody runs out in 60 seconds; past the end the bag takes over.
const SEQUENCE_LENGTH = 400;

interface Room {
  code: string;
  host: string;
  status: "lobby" | "playing" | "finished";
  round: number;
  letters: string | null;
  started_at: string | null;
  deadline: string | null;
}

interface Seat {
  room_code: string;
  user_id: string;
  round: number;
  hand: string[];
  seq_index: number;
  score: number;
  combo: number;
  max_combo: number;
  last_play_at: string | null;
  words: { word: string; points: number }[];
  version: number;
}

function publicSeat(seat: Seat, room: Room, extra: Record<string, unknown> = {}) {
  return {
    hand: seat.hand,
    next: upcoming(room.letters ?? "", seat.seq_index),
    score: seat.score,
    combo: seat.combo,
    max_combo: seat.max_combo,
    words: seat.words,
    word_count: countWords(seat.hand),
    combo_window: COMBO_WINDOW_S,
    started_at: room.started_at,
    deadline: room.deadline,
    server_now: new Date().toISOString(),
    ...extra,
  };
}

/** Write only if nobody else updated this seat meanwhile. */
async function save(admin: SupabaseClient, seat: Seat, patch: Partial<Seat>): Promise<Seat | null> {
  const { data, error } = await admin
    .from("room_players")
    .update({ ...patch, version: seat.version + 1 })
    .eq("room_code", seat.room_code)
    .eq("user_id", seat.user_id)
    .eq("round", seat.round) // a word from the last round can't land in a new one
    .eq("version", seat.version)
    .select("*")
    .maybeSingle();
  if (error) throw error;
  return data as Seat | null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const authHeader = req.headers.get("Authorization");
  if (!authHeader) return json({ error: "Not signed in" }, 401);

  const url = Deno.env.get("SUPABASE_URL")!;
  const asUser = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: authHeader } },
  });
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

  let body: { action?: string; code?: string; word?: string };
  try {
    body = await req.json();
  } catch {
    return json({ error: "Bad request" }, 400);
  }
  const code = String(body.code ?? "").toUpperCase();
  if (!/^[A-Z]{4}$/.test(code)) return json({ error: "Missing room" }, 400);

  try {
    // Check who's asking and read their room and seat at the same time: every
    // round trip is a delay the player feels. Nothing is used until the check passes.
    const claimed = claimedUserId(authHeader);
    const [{ data: { user } }, { data: roomRow }, { data: seatRow }] = await Promise.all([
      asUser.auth.getUser(),
      admin.from("rooms").select("*").eq("code", code).maybeSingle(),
      claimed
        ? admin.from("room_players").select("*").eq("room_code", code).eq("user_id", claimed).maybeSingle()
        : Promise.resolve({ data: null }),
    ]);
    if (!user) return json({ error: "Not signed in" }, 401);
    if (!roomRow) return json({ error: "Room not found" }, 404);
    const room = roomRow as Room;
    if (!seatRow || seatRow.user_id !== user.id) return json({ error: "You're not in this room" }, 403);
    const seat = seatRow as Seat;

    // ---------------------------------------------------- start
    if (body.action === "start") {
      if (room.host !== user.id) return json({ error: "Only the host can start" }, 403);
      const { data: flag } = await admin.from("feature_flags").select("enabled").eq("key", "live_games").maybeSingle();
      if (!flag?.enabled) return json({ error: "Live games are off" }, 403);
      if (room.status === "playing" && room.deadline && Date.now() < Date.parse(room.deadline)) {
        return json({ error: "A round is already running" }, 409);
      }

      const { letters } = funSequence(SEQUENCE_LENGTH);
      const opening = refill([], letters, 0);
      const now = Date.now();
      const startsAt = now + ROOM_COUNTDOWN_MS; // everyone counts down to this
      const round = room.round + 1;
      const started_at = new Date(startsAt).toISOString();
      const deadline = new Date(startsAt + RUN_SECONDS * 1000).toISOString();

      // Deal players first, then flip the room to playing, so nobody sees a
      // running round without a hand.
      const { error: dealError } = await admin
        .from("room_players")
        .update({
          round, hand: opening.hand, seq_index: opening.index, score: 0, combo: 0, max_combo: 0,
          last_play_at: null, words: [],
        })
        .eq("room_code", code);
      if (dealError) throw dealError;
      const { error: roomError } = await admin
        .from("rooms")
        .update({ status: "playing", round, letters, started_at, deadline, updated_at: new Date(now).toISOString() })
        .eq("code", code)
        .eq("round", room.round); // two starts at once: only one wins
      if (roomError) throw roomError;
      return json({ ok: true, round, started_at, deadline, server_now: new Date().toISOString() });
    }

    // ---------------------------------------------------- play / shuffle
    if (body.action !== "play" && body.action !== "shuffle") return json({ error: "Unknown action" }, 400);
    // "finished" too: another player's app may close the round while this
    // player's last word is still on its way. The deadline below still applies.
    if (room.status === "lobby" || seat.round !== room.round || !room.deadline) {
      return json({ error: "You're not in this round" }, 409);
    }
    const now = Date.now();
    if (now > Date.parse(room.deadline) + GRACE_MS) {
      return json({ ...publicSeat(seat, room), message: "Time's up" }, 409);
    }
    // Small allowance for clocks that are a touch ahead.
    if (room.started_at && now < Date.parse(room.started_at) - 250) {
      return json({ error: "The round hasn't started yet" }, 409);
    }
    const seq = room.letters ?? "";

    if (body.action === "shuffle") {
      const penalty = countWords(seat.hand) > FREE_SHUFFLE_MAX_WORDS ? SHUFFLE_PENALTY : 0;
      const hand = [...seat.hand];
      for (let k = 0; k < 3 && hand.length; k++) hand.splice(randomIndex(hand.length), 1);
      const dealt = refill(hand, seq, seat.seq_index);
      const saved = await save(admin, seat, {
        hand: dealt.hand,
        seq_index: dealt.index,
        score: Math.max(0, seat.score - penalty),
      });
      if (!saved) return json({ error: "Busy, try again" }, 409);
      return json(publicSeat(saved, room, {
        message: penalty ? `Hand shuffled (-${penalty} pts)` : "Hand shuffled",
        penalty_applied: penalty > 0,
        penalty_amount: penalty,
      }));
    }

    // play
    const word = String(body.word ?? "").toUpperCase();
    const breakCombo = async (message: string) => {
      const saved = seat.combo ? await save(admin, seat, { combo: 0, last_play_at: null }) : seat;
      return json(publicSeat(saved ?? seat, room, { message, valid: false }));
    };
    if (!/^[A-Z_]{3,7}$/.test(word)) return breakCombo("Words are 3 to 7 letters");
    const tiles = tilesFor(seat.hand, word);
    if (!tiles) return breakCombo("Letters used not in player hand");
    const spelled = resolveWord(word);
    if (!spelled) return breakCombo("Invalid word");

    const base = wordPoints(tiles); // wildcards score 0, whatever letter they stand for
    const shown = showWord(tiles, spelled);
    const withinWindow = seat.last_play_at && now - Date.parse(seat.last_play_at) <= COMBO_WINDOW_S * 1000 + COMBO_SLACK_MS;
    const combo = withinWindow ? seat.combo + 1 : 1;
    const multiplier = comboMultiplier(combo);
    const comboBonus = Math.round(base * multiplier) - base;
    const toughBonus = difficultyBonus(countWords(seat.hand));
    const points = base + comboBonus + toughBonus;

    const dealt = refill(removeTiles(seat.hand, tiles), seq, seat.seq_index);
    const saved = await save(admin, seat, {
      hand: dealt.hand,
      seq_index: dealt.index,
      score: seat.score + points,
      combo,
      max_combo: Math.max(seat.max_combo, combo),
      last_play_at: new Date(now).toISOString(),
      words: [...seat.words, { word: shown, points }],
    });
    if (!saved) return json({ error: "Busy, try again" }, 409);

    return json(publicSeat(saved, room, {
      message: "Valid word",
      valid: true,
      swapped: dealt.swapped,
      base_points: base,
      combo_bonus: comboBonus,
      difficulty_bonus: toughBonus,
      points,
      multiplier,
    }));
  } catch (err) {
    console.error("room-play failed:", err);
    return json({ error: "Something went wrong" }, 500);
  }
});
