/**
 * Sound effects service for Zaggle.
 *
 * Provides audio feedback for game events.
 * Uses use-sound library which is already installed.
 */

import { useSyncExternalStore } from "react";
import { Capacitor, registerPlugin } from "@capacitor/core";

// Sound effect URLs (using free sounds)
// These should be placed in the public folder
export const SOUNDS = {
  validWord: "/sounds/success.mp3",
  invalidWord: "/sounds/error.mp3",
  tilePlace: "/sounds/tile-place.mp3",
  tilePick: "/sounds/tile-pick.mp3",
  gameEnd: "/sounds/game-end.mp3",
  countdown: "/sounds/countdown.mp3",
  buttonClick: "/sounds/click.mp3",
};

// Volume levels
export const VOLUME = {
  effects: 0.5,
  music: 0.3,
};

/**
 * Create a simple audio player for a sound effect.
 * Falls back gracefully if sound file doesn't exist.
 */
export function createSoundPlayer(
  soundUrl: string,
  volume: number = VOLUME.effects
): () => void {
  if (typeof window === "undefined") {
    return () => {};
  }

  let audio: HTMLAudioElement | null = null;

  return () => {
    try {
      if (!audio) {
        audio = new Audio(soundUrl);
        audio.volume = volume;
      }

      // Reset and play
      audio.currentTime = 0;
      audio.play().catch(() => {
        // Ignore autoplay errors
      });
    } catch {
      // Ignore errors (sound file might not exist)
    }
  };
}

/**
 * Preload sounds for better performance.
 */
export function preloadSounds(): void {
  if (typeof window === "undefined") return;

  Object.values(SOUNDS).forEach((url) => {
    try {
      const audio = new Audio(url);
      audio.preload = "auto";
    } catch {
      // Ignore errors
    }
  });
}

/**
 * Sound effects hook for React components.
 */
export function useSoundEffects() {
  const playValidWord = createSoundPlayer(SOUNDS.validWord);
  const playInvalidWord = createSoundPlayer(SOUNDS.invalidWord);
  const playTilePlace = createSoundPlayer(SOUNDS.tilePlace, 0.3);
  const playTilePick = createSoundPlayer(SOUNDS.tilePick, 0.3);
  const playGameEnd = createSoundPlayer(SOUNDS.gameEnd);
  const playCountdown = createSoundPlayer(SOUNDS.countdown);
  const playClick = createSoundPlayer(SOUNDS.buttonClick, 0.4);

  return {
    playValidWord,
    playInvalidWord,
    playTilePlace,
    playTilePick,
    playGameEnd,
    playCountdown,
    playClick,
  };
}

// ------------------------------------------------------------------ //
//  Synthesized SFX (Web Audio) — no asset files required.            //
// ------------------------------------------------------------------ //

let audioCtx: AudioContext | null = null;
const MUTE_KEY = "zaggle:muted";
const MUTE_CHANGED = "zaggle:mute-changed";

// A sound that couldn't start within this long is dropped, not played late.
const MAX_LATE_MS = 250;

interface Note {
  freq: number;
  start: number;
  duration: number;
  type: OscillatorType;
  gain: number;
  slideTo?: number;
}

/**
 * The iPhone app plays its sounds natively (ios/App/App/GameSoundPlugin.swift): iOS silences
 * Web Audio in silent mode.
 */
const GameSound = registerPlugin<{
  prepare(): Promise<void>;
  play(options: { notes: Note[] }): Promise<void>;
}>("GameSound");

function playsNatively(): boolean {
  return Capacitor.getPlatform() === "ios" && Capacitor.isPluginAvailable("GameSound");
}

let queued: Note[] = [];

/** Sends all the notes of one sound together, so they stay in time with each other. */
function playNatively(note: Note) {
  queued.push(note);
  if (queued.length > 1) return;
  queueMicrotask(() => {
    const notes = queued;
    queued = [];
    GameSound.play({ notes }).catch(() => {});
  });
}

/**
 * Browsers start audio "suspended" until the player taps, and iOS leaves it "interrupted" after
 * a call or a trip to another app, so anything but "running" needs a resume.
 */
function resumeAudio() {
  if (!audioCtx || audioCtx.state === "running" || isMuted()) return;
  audioCtx.resume().catch(() => {});
}

function ctx(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (isMuted()) return null;
  try {
    if (!audioCtx) {
      const Ctor = window.AudioContext || (window as any).webkitAudioContext;
      if (!Ctor) return null;
      audioCtx = new Ctor();
      // Capture, so a handler that stops the event can't keep the sound off.
      for (const event of ["pointerup", "touchend", "click", "keydown"]) {
        window.addEventListener(event, resumeAudio, { capture: true, passive: true });
      }
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") resumeAudio();
      });
    }
    return audioCtx;
  } catch {
    return null;
  }
}

/** Start the audio engine ahead of time: the first start can freeze the page for a third of a second. */
export function warmUpSound(): void {
  if (playsNatively()) {
    if (!isMuted()) GameSound.prepare().catch(() => {});
    return;
  }
  ctx();
  resumeAudio();
}

export function isMuted(): boolean {
  if (typeof window === "undefined") return true;
  return window.localStorage.getItem(MUTE_KEY) === "1";
}

export function setMuted(muted: boolean): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(MUTE_KEY, muted ? "1" : "0");
  window.dispatchEvent(new Event(MUTE_CHANGED));
}

function onMuteChange(update: () => void) {
  window.addEventListener(MUTE_CHANGED, update);
  return () => window.removeEventListener(MUTE_CHANGED, update);
}

/** Whether sounds are off, kept current wherever the setting is changed. */
export function useMuted(): boolean {
  return useSyncExternalStore(onMuteChange, isMuted, () => false);
}

function tone(
  freq: number,
  start: number,
  duration: number,
  type: OscillatorType = "sine",
  gain = 0.15,
  slideTo?: number
) {
  if (typeof window === "undefined" || isMuted()) return;
  const note: Note = { freq, start, duration, type, gain, slideTo };
  if (playsNatively()) {
    playNatively(note);
    return;
  }
  const c = ctx();
  if (!c) return;
  if (c.state === "running") {
    schedule(c, note);
    return;
  }
  // The clock stands still until audio starts: notes scheduled now would all play at once later.
  const asked = Date.now();
  c.resume()
    .then(() => {
      if (Date.now() - asked <= MAX_LATE_MS) schedule(c, note);
    })
    .catch(() => {});
}

function schedule(c: AudioContext, { freq, start, duration, type, gain, slideTo }: Note) {
  const t0 = c.currentTime + start;
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + duration);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain, t0 + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
  osc.connect(g).connect(c.destination);
  osc.start(t0);
  osc.stop(t0 + duration + 0.02);
}

// Major pentatonic so rising combos always sound good.
const PENTA = [0, 2, 4, 7, 9];
function noteFreq(step: number, base = 523.25 /* C5 */) {
  const octave = Math.floor(step / PENTA.length);
  const semis = PENTA[step % PENTA.length] + 12 * octave;
  return base * Math.pow(2, semis / 12);
}

export const sfx = {
  /** Valid word. Pitch climbs with the combo so streaks feel like they're building. */
  word(combo: number, wordLength: number) {
    const root = Math.min(combo - 1, 8);
    const notes = Math.min(Math.max(wordLength - 1, 2), 5);
    for (let i = 0; i < notes; i++) {
      tone(noteFreq(root + i), i * 0.06, 0.18, "triangle", 0.14);
    }
  },
  /** Big moment: 7-letter word or a high combo. */
  jackpot() {
    [0, 2, 4, 5, 7, 10].forEach((s, i) =>
      tone(noteFreq(s, 392), i * 0.07, 0.35, "square", 0.06)
    );
    tone(1046.5, 0.45, 0.6, "triangle", 0.12);
  },
  invalid() {
    tone(180, 0, 0.18, "sawtooth", 0.08, 110);
  },
  comboLost() {
    tone(440, 0, 0.25, "triangle", 0.08, 220);
  },
  /** A letter arrives, or is on its way. */
  letter() {
    [0, 7, 12].forEach((s, i) => tone(noteFreq(0) * Math.pow(2, s / 12), i * 0.09, 0.22, "triangle", 0.1));
  },
  /** A player joins the room. */
  playerJoined() {
    tone(220, 0, 0.45, "sine", 0.12, 880);
    tone(1320, 0.4, 0.25, "triangle", 0.07);
  },
  tick(urgent: boolean) {
    tone(urgent ? 1200 : 900, 0, 0.05, "square", urgent ? 0.06 : 0.035);
  },
  newBest() {
    [0, 4, 7, 12, 16].forEach((s, i) => tone(noteFreq(0) * Math.pow(2, s / 12), i * 0.1, 0.4, "triangle", 0.12));
  },
};
