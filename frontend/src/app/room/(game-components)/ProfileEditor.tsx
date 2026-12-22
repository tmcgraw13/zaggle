"use client";

import React, { useState } from "react";
import { IconType } from "@/utils/randomIcon";
import Sheet from "@/components/Sheet";
import CharacterPicker from "@/components/CharacterPicker";

interface ProfileEditorProps {
  currentName: string;
  currentIcon: string;
  onSave: (name: string, icon: IconType) => void;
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

  const hasChanges = name.trim() !== currentName || selectedIcon !== currentIcon;

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (name.trim() && hasChanges) {
      onSave(name.trim(), selectedIcon);
      onClose();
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
            maxLength={12}
          />
        </div>

        <div>
          <span className="label">Character</span>
          <CharacterPicker value={selectedIcon} onChange={setSelectedIcon} />
        </div>

        <div className="flex gap-3">
          <button type="button" onClick={onClose} className="btn-ghost flex-1">
            Cancel
          </button>
          <button type="submit" disabled={!name.trim() || !hasChanges} className="btn-zap flex-1">
            Save
          </button>
        </div>
      </form>
    </Sheet>
  );
};

export default ProfileEditor;
