"use client";

import { useState } from "react";
import Link from "next/link";
import { FiBarChart2, FiLogOut, FiStar, FiTrash2, FiUsers, FiX } from "react-icons/fi";
import Sheet from "./Sheet";
import CharacterPicker from "./CharacterPicker";
import { useAuth } from "./auth/AuthProvider";
import { IconType } from "@/utils/randomIcon";
import { prettyPhone } from "@/lib/phone";
import { useFlags } from "@/lib/flags";
import { useOwnedCharacters } from "@/lib/store";

export default function AccountSheet({ onClose }: { onClose: () => void }) {
  const { profile, session, isAdmin, saveProfile, signOut, deleteAccount } = useAuth();
  const [name, setName] = useState(profile?.display_name ?? "");
  const [icon, setIcon] = useState<IconType>(profile?.icon ?? "dog");
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const storeOpen = useFlags().character_store;
  const ownsLimited = useOwnedCharacters().length > 0;

  if (!profile) return null;
  const changed = name.trim() !== profile.display_name || icon !== profile.icon;
  const phone = session?.user.phone ? prettyPhone(`+${session.user.phone.replace(/^\+/, "")}`) : null;

  const run = async (fn: () => Promise<unknown>, after?: () => void) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      after?.();
    } catch {
      setError("Something went wrong. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet onClose={onClose}>
      <div className="p-6 flex flex-col gap-6">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-2xl font-black">Account</h2>
            {profile.username && <p className="text-white/45 text-sm font-semibold">@{profile.username}</p>}
          </div>
          <button className="icon-btn w-9 h-9" onClick={onClose} aria-label="Close">
            <FiX size={18} />
          </button>
        </div>

        <div>
          <label className="label" htmlFor="acct-name">Name</label>
          <input
            id="acct-name"
            className="field"
            value={name}
            maxLength={12}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <div>
          <span className="label">Character</span>
          <CharacterPicker value={icon} onChange={setIcon} />
        </div>
        <button
          className="btn-zap w-full"
          disabled={!changed || !name.trim() || busy}
          onClick={() => run(() => saveProfile(name, icon), onClose)}
        >
          Save
        </button>

        <div className="border-t border-white/10 pt-5 space-y-3">
          {phone && <p className="text-white/40 text-sm text-center">Signed in as {phone}</p>}
          <Link href="/friends" onClick={onClose} className="btn-ghost w-full">
            <FiUsers size={16} /> Friends
          </Link>
          {(storeOpen || ownsLimited || isAdmin) && (
            <Link href="/characters" onClick={onClose} className="btn-ghost w-full">
              <FiStar size={16} /> Limited editions
            </Link>
          )}
          {isAdmin && (
            <Link href="/admin" onClick={onClose} className="btn-grape w-full">
              <FiBarChart2 size={16} /> Admin dashboard
            </Link>
          )}
          <button className="btn-ghost w-full" disabled={busy} onClick={() => run(signOut, onClose)}>
            <FiLogOut size={16} /> Sign out
          </button>

          {!confirmDelete ? (
            <button
              className="w-full text-center text-sm font-semibold text-rose-400/80 py-2"
              onClick={() => setConfirmDelete(true)}
            >
              Delete account
            </button>
          ) : (
            <div className="rounded-2xl border border-rose-400/30 bg-rose-500/10 p-4 space-y-3">
              <p className="text-sm text-white/80">
                This permanently deletes your account, name and character. It can&apos;t be undone.
                {ownsLimited && " You'll also lose your limited-edition characters."}
              </p>
              <div className="flex gap-2">
                <button className="btn-ghost flex-1 py-3" onClick={() => setConfirmDelete(false)} disabled={busy}>
                  Keep it
                </button>
                <button
                  className="btn flex-1 py-3 bg-rose-500 text-white"
                  disabled={busy}
                  onClick={() => run(deleteAccount, onClose)}
                >
                  <FiTrash2 size={16} /> Delete
                </button>
              </div>
            </div>
          )}
          {error && <p className="text-rose-400 text-sm text-center">{error}</p>}
          <p className="text-center text-[11px] text-white/35 space-x-3 pt-1">
            <Link href="/terms" onClick={onClose}>Terms</Link>
            <Link href="/privacy" onClick={onClose}>Privacy</Link>
            <Link href="/support" onClick={onClose}>Support</Link>
          </p>
        </div>
      </div>
    </Sheet>
  );
}
