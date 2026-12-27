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
    <Sheet onClose={onClose}>
      <form onSubmit={handleSave} className="p-6 flex flex-col gap-6">
        <h2 className="text-2xl font-black text-center">Edit profile</h2>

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

        {error && <p role="alert" className="text-rose-300 text-sm font-semibold text-center">{error}</p>}

        <div className="flex gap-3">
          <button type="button" onClick={onClose} className="btn-ghost flex-1">
            Cancel
          </button>
          <button type="submit" disabled={!canSave} className="btn-zap flex-1">
            {busy ? "Saving…" : "Save"}
          </button>
        </div>
      </form>
    </Sheet>
  );
};

export default ProfileEditor;
