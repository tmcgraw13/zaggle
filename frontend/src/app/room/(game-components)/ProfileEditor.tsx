"use client";

import React, { useState } from "react";
import { IconType } from "@/utils/randomIcon";
import Sheet from "@/components/Sheet";
import CharacterPicker from "@/components/CharacterPicker";
import { nameProblem, profileErrorMessage } from "@/lib/profileNames";

interface ProfileEditorProps {
  currentName: string;
  currentIcon: string;
  onSave: (name: string, icon: IconType) => Promise<void>;
  onClose: () => void;
}

const ProfileEditor: React.FC<ProfileEditorProps> = ({
  currentName,
  currentIcon,
  onSave,
  onClose,
}) => {
  const [name, setName] = useState(currentName);
  const [selectedIcon, setSelectedIcon] = useState<IconType>(
    (currentIcon as IconType) || "dog"
  );

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const nameIssue = nameProblem(name);
  const hasChanges = name.trim() !== currentName || selectedIcon !== currentIcon;
  const canSave = Boolean(name.trim()) && !nameIssue && hasChanges && !busy;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSave) return;
    setBusy(true);
    setError(null);
    try {
      await onSave(name.trim(), selectedIcon);
      onClose();
    } catch (err) {
      setError(profileErrorMessage(err));
      setBusy(false);
    }
  };

  return (
    <Sheet onClose={onClose} title="Edit profile">
      <form onSubmit={handleSave} className="px-5 pt-1 flex flex-col gap-6">
        <div>
          <label className="label" htmlFor="profile-name">Name</label>
          <input
            id="profile-name"
            type="text"
            className="field"
            placeholder="Your name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            aria-invalid={Boolean(nameIssue)}
          />
          {nameIssue && <p role="alert" className="text-amber-300 text-xs mt-1.5">{nameIssue}</p>}
        </div>

        <div>
          <span className="label">Character</span>
          <CharacterPicker value={selectedIcon} onChange={setSelectedIcon} />
        </div>

        {/* Stays in view however far down the characters you are. */}
        <div className="sticky bottom-0 -mx-5 px-5 pt-3 pb-5 bg-ink-800 border-t border-white/10">
          {error && <p role="alert" className="mb-3 text-rose-300 text-sm font-semibold text-center">{error}</p>}
          <div className="flex gap-3">
            <button type="button" onClick={onClose} className="btn-ghost flex-1">
              Cancel
            </button>
            <button type="submit" disabled={!canSave} className="btn-zap flex-1">
              {busy ? "Saving…" : "Save"}
            </button>
          </div>
        </div>
      </form>
    </Sheet>
  );
};

export default ProfileEditor;
