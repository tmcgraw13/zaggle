// Live rooms: start a round, play words, shuffle.
//
// The lobby (create, join, leave, state) is SQL RPCs; this function does the
// parts that need the dictionary. Rows in public.rooms / public.room_players
// are written only here (service role), so every word is checked and scored
// on the server. Each write fires a Realtime "changed" message on the room's
// channel (see the rooms migration) and the app re-reads room_state().
//
//   start    { code }         host only, with at least two players: a brand-new letter sequence for this room and round
//                             (never the daily letters, never reused), same for everyone in it
//   prepare  { code }         host's app, in the lobby and on the results screen, once a second
//                             player is in: when the "game_room_review" AI feature is on,
//                             have the AI pick the next round's letters in the background.
//                             Starting never waits for it.
//   play     { code, word }   validate, score, refill from the room's sequence
//   shuffle  { code }         swap 3 tiles for the next ones in the sequence
//
// The rules are the daily challenge's (../_shared/game.ts).
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";
import {
  COMBO_SLACK_MS, COMBO_WINDOW_S, FREE_SHUFFLE_MAX_WORDS, GRACE_MS, ROOM_COUNTDOWN_MS, RUN_SECONDS, SHUFFLE_PENALTY,
  claimedUserId, comboMultiplier, corsHeaders, countWords, difficultyBonus, funSequence, json,
  randomIndex, randomSequence, refill, removeTiles, resolveWord, showWord, tilesFor, upcoming, wordPoints,
} from "../_shared/game.ts";

// Long enough that nobody runs out in 60 seconds; past the end the bag takes over.
const SEQUENCE_LENGTH = 400;
const MIN_PLAYERS = 2; // a duel needs an opponent; the app disables Start too

// ------------------------------------------------------------ AI review
const REVIEW_FEATURE = "game_room_review";
const REVIEWED_LENGTH = 150; // the part anyone could reach in 60 seconds
const REVIEWS_PER_ROUND = 2;
// Anyone can open rooms, so cap what they can spend. Past a cap, rounds use
// letters checked by the dictionary only.
const CALLS_PER_HOST_HOUR = 30;
const CALLS_PER_DAY = 1000;

async function enoughPlayers(admin: SupabaseClient, code: string): Promise<boolean> {
  const { count, error } = await admin
    .from("room_players").select("user_id", { count: "exact", head: true }).eq("room_code", code);
  if (error) throw error;
  return (count ?? 0) >= MIN_PLAYERS;
}

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void };

async function overLimit(admin: SupabaseClient, host: string): Promise<boolean> {
  const since = (ms: number) => new Date(Date.now() - ms).toISOString();
  const calls = () => admin.from("ai_usage").select("id", { count: "exact", head: true }).eq("feature", REVIEW_FEATURE);
  const [mine, all] = await Promise.all([
    calls().eq("triggered_by", host).gte("created_at", since(3_600_000)),
    calls().gte("created_at", since(86_400_000)),
  ]);
  if (mine.error || all.error) return true;
  return (mine.count ?? 0) >= CALLS_PER_HOST_HOUR || (all.count ?? 0) >= CALLS_PER_DAY;
}

/** Have the AI choose the letters for a coming round, and keep them for "start". */
async function reviewRound(admin: SupabaseClient, code: string, round: number, host: string) {
  try {
    // Loaded here so playing a word never waits for the AI libraries.
    const { decide } = await import("../_shared/review.ts");
    const draw = () => Array.from({ length: 3 }, () => funSequence(REVIEWED_LENGTH).letters);
    const pick = await decide(admin, {
      feature: REVIEW_FEATURE, first: draw(), draw, maxReviews: REVIEWS_PER_ROUND, triggeredBy: host, autoPublish: true,
    });
    // Not reviewed, or all offensive: "start" draws its own.
    if (pick.reviewed_by !== "ai" || pick.status !== "approved") return;
    const { error } = await admin
      .from("room_letters")
      .update({ letters: pick.letters + randomSequence(SEQUENCE_LENGTH - REVIEWED_LENGTH) })
      .eq("room_code", code)
      .eq("round", round); // gone if the round already started
    if (error) throw error;
  } catch (err) {
    console.error("room letter review failed:", err);
  }
}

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

    // ---------------------------------------------------- prepare
    if (body.action === "prepare") {
      if (room.host !== user.id) return json({ error: "Only the host can prepare" }, 403);
      if (room.status === "playing" && room.deadline && Date.now() < Date.parse(room.deadline)) {
        return json({ ok: true, reviewing: false });
      }
      // No opponent yet, maybe never: don't spend a review on this room.
      if (!await enoughPlayers(admin, code)) return json({ ok: true, reviewing: false });
      const { data: cfg } = await admin.rpc("get_ai_config", { p_feature: REVIEW_FEATURE });
      if (!cfg?.ready || await overLimit(admin, user.id)) return json({ ok: true, reviewing: false });
      // One review per round, however often the app asks.
      const { error: claimError } = await admin.from("room_letters").insert({ room_code: code, round: room.round + 1 });
      if (claimError) return json({ ok: true, reviewing: claimError.code === "23505" });
      EdgeRuntime.waitUntil(reviewRound(admin, code, room.round + 1, user.id));
      return json({ ok: true, reviewing: true });
    }

    // ---------------------------------------------------- start
    if (body.action === "start") {
      if (room.host !== user.id) return json({ error: "Only the host can start" }, 403);
      const { data: flag } = await admin.from("feature_flags").select("enabled").eq("key", "live_games").maybeSingle();
      if (!flag?.enabled) return json({ error: "Live games are off" }, 403);
      if (room.status === "playing" && room.deadline && Date.now() < Date.parse(room.deadline)) {
        return json({ error: "A round is already running" }, 409);
      }
      if (!await enoughPlayers(admin, code)) return json({ error: "You need at least two players to start" }, 409);

      // Letters the AI picked for this round, if it's done; otherwise the dictionary's pick.
      const { data: prepared } = await admin
        .from("room_letters").delete().eq("room_code", code).lte("round", room.round + 1).select("round, letters");
      const letters: string = prepared?.find((p) => p.round === room.round + 1)?.letters ??
        funSequence(SEQUENCE_LENGTH).letters;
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
