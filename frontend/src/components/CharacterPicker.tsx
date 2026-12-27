"use client";

import { useAvatarRequests } from "@/lib/avatars";
import { useOwnedCharacters } from "@/lib/store";
import { AVAILABLE_ICONS, getIconLabel, iconSrc, IconType } from "@/utils/randomIcon";

interface CharacterPickerProps {
  value: IconType;
  onChange: (icon: IconType) => void;
}

interface Choice {
  icon: IconType;
  label: string;
  tag?: string;
}

const FREE: Choice[] = AVAILABLE_ICONS.map((icon) => ({ icon, label: getIconLabel(icon) }));

/** Characters only this player has (custom-made or bought), then the free ones. */
export default function CharacterPicker({ value, onChange }: CharacterPickerProps) {
  const bought = useOwnedCharacters();
  const requests = useAvatarRequests() ?? [];
  const unique: Choice[] = [
    ...requests
      .filter((r) => r.status === "ready")
      .map((r) => ({ icon: `custom/${r.file}` as const, label: r.avatar_name!, tag: "Custom" })),
    ...bought.map((icon) => ({ icon, label: getIconLabel(icon), tag: "Limited" })),
  ];

  const grid = (choices: Choice[]) => (
    <div className="grid grid-cols-5 gap-2">
      {choices.map(({ icon, label, tag }) => {
        const selected = value === icon;
        return (
          <div key={icon}>
            <button
              type="button"
              onClick={() => onChange(icon)}
              aria-pressed={selected}
              aria-label={tag ? `${label} (${tag})` : label}
              className={`w-full aspect-square rounded-2xl flex items-center justify-center transition-all duration-150 ${
                selected
                  ? "bg-zap/15 ring-2 ring-zap scale-[1.03]"
                  : `${tag ? "bg-grape/15 ring-grape/50" : "bg-white/[0.04] ring-white/10"} ring-1 hover:bg-white/[0.08] active:scale-95`
              }`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={iconSrc(icon)} alt="" className={`w-4/5 h-4/5 object-contain ${selected ? "animate-bob" : ""}`} />
            </button>
            {tag && <p className="mt-1.5 text-center text-[10px] font-bold text-white/50" aria-hidden>{tag}</p>}
          </div>
        );
      })}
    </div>
  );

  if (unique.length === 0) return grid(FREE);
  return (
    <div className="space-y-4">
      <section>
        <h3 className="label">Unique</h3>
        {grid(unique)}
      </section>
      <section>
        <h3 className="label">Free</h3>
        {grid(FREE)}
      </section>
    </div>
  );
}
