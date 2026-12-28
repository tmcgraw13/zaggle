"use client";

import { FiVolume2, FiVolumeX } from "react-icons/fi";
import { setMuted, sfx, useMuted } from "@/services/soundService";
import SwitchRow from "./SwitchRow";

/** Account sheet switch for the game's sounds, the same setting as the speaker button in a round. */
export default function SoundRow() {
  const muted = useMuted();
  const toggle = () => {
    setMuted(!muted);
    if (muted) sfx.letter(); // so they hear that it's on
  };
  return <SwitchRow icon={muted ? FiVolumeX : FiVolume2} title="Sound" on={!muted} onToggle={toggle} />;
}
