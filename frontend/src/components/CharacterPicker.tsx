"use client";

import { AVAILABLE_ICONS, ICON_SRC, IconType } from "@/utils/randomIcon";

interface CharacterPickerProps {
  value: IconType;
  onChange: (icon: IconType) => void;
}

export default function CharacterPicker({ value, onChange }: CharacterPickerProps) {
  return (
    <div className="grid grid-cols-3 gap-2.5">
      {AVAILABLE_ICONS.map((icon) => {
        const selected = value === icon;
        return (
          <button
            key={icon}
            type="button"
            onClick={() => onChange(icon)}
            aria-pressed={selected}
            aria-label={icon}
            className={`aspect-square rounded-2xl flex items-center justify-center transition-all duration-150 ${
              selected
                ? "bg-zap/15 ring-2 ring-zap scale-[1.03]"
                : "bg-white/[0.04] ring-1 ring-white/10 hover:bg-white/[0.08] active:scale-95"
            }`}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={ICON_SRC[icon]} alt="" className={`w-14 h-14 object-contain ${selected ? "animate-bob" : ""}`} />
          </button>
        );
      })}
    </div>
  );
}
