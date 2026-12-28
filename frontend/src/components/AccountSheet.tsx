"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  FiBarChart2, FiChevronDown, FiChevronRight, FiEdit2, FiGift, FiLogOut, FiSettings, FiSmile, FiStar, FiTrash2,
  FiUsers, FiX,
} from "react-icons/fi";
import type { IconType as FeatherIcon } from "react-icons";
import Sheet from "./Sheet";
import CharacterPicker from "./CharacterPicker";
import CustomAvatarSection from "./CustomAvatarSection";
import NotificationsRow from "./NotificationsRow";
import SoundRow from "./SoundRow";
import Badges from "./social/Badges";
import Diamonds from "./social/Diamonds";
import { useOnlineCount } from "./social/OnlineProvider";
import { useMyBadges } from "@/lib/badges";
import { myStats } from "@/lib/social";
import PlayerIcon from "@/app/room/(game-components)/PlayerIcon";
import { useAuth } from "./auth/AuthProvider";
import { IconType } from "@/utils/randomIcon";
import { prettyPhone } from "@/lib/phone";
import { sendsPushes, useFlags } from "@/lib/flags";
import { useAvatarRequests } from "@/lib/avatars";
import { useOwnedCharacters } from "@/lib/store";
import { hasWornAvatar } from "@/lib/wornAvatar";
import { nameProblem, profileErrorMessage } from "@/lib/profileNames";

type SectionId = "name" | "character" | "custom" | "settings";

const REQUEST_HINT = { open: "In progress", ready: "Ready", declined: "Try again" };

export default function AccountSheet({ onClose }: { onClose: () => void }) {
  const { profile, session, isAdmin, saveProfile, signOut, deleteAccount } = useAuth();
  const [name, setName] = useState(profile?.display_name ?? "");
  const [icon, setIcon] = useState<IconType>(profile?.icon ?? "dog");
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [section, setSection] = useState<SectionId | null>(null);
  const flags = useFlags();
  const badges = useMyBadges();
  const [diamonds, setDiamonds] = useState(0);
  useEffect(() => {
    let stale = false;
    myStats().then((s) => !stale && setDiamonds(s.diamonds ?? 0)).catch(() => {});
    return () => {
      stale = true;
    };
  }, []);
  const online = useOnlineCount();
  const ownsLimited = useOwnedCharacters().length > 0;
  const request = useAvatarRequests()[0];

  if (!profile) return null;
  const nameIssue = nameProblem(name);
  const changed = name.trim() !== profile.display_name || icon !== profile.icon;
  const phone = session?.user.phone ? prettyPhone(`+${session.user.phone.replace(/^\+/, "")}`) : null;
  // Once they've picked their avatar it lives under Character, so the row has done its job.
  const madeIcon = request?.status === "ready" ? `custom/${request.file}` : null;
  const usedCustom = madeIcon !== null && (icon === madeIcon || hasWornAvatar(madeIcon));
  // After the offer ends, players who asked can still follow their request.
  const showCustom = !usedCustom && (flags.avatar_requests || Boolean(request));

  const run = async (fn: () => Promise<unknown>, after?: () => void) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      after?.();
    } catch (err) {
      setError(profileErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  // One section open at a time keeps the sheet short.
  const fold = (id: SectionId) => ({
    id,
    open: section === id,
    onToggle: () => setSection((s) => (s === id ? null : id)),
  });

  return (
    <Sheet onClose={onClose}>
      <div className="p-6 flex flex-col gap-5">
        <div className="flex items-center gap-4">
          <div className="w-14 h-14 flex-shrink-0"><PlayerIcon icon={icon} /></div>
          <div className="flex-1 min-w-0">
            <h2 className="text-2xl font-black truncate">{name.trim() || profile.display_name}</h2>
            {profile.username && <p className="text-white/45 text-sm font-semibold">@{profile.username}</p>}
            {online !== null && online > 0 && (
              <p className="mt-1 flex items-center gap-1.5 text-xs font-bold text-white/60 tabular-nums">
                <span className="w-2 h-2 rounded-full bg-emerald-400" aria-hidden />
                {online.toLocaleString()} online now
              </p>
            )}
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5 empty:hidden">
              {flags.badges && <Badges badges={badges} labelled />}
              {flags.diamonds && <Diamonds count={diamonds} labelled />}
            </div>
          </div>
          <button className="icon-btn w-9 h-9 flex-shrink-0" onClick={onClose} aria-label="Close">
            <FiX size={18} />
          </button>
        </div>

        <div className="rounded-2xl border border-white/10 bg-white/[0.03] divide-y divide-white/[0.07]">
          <Fold {...fold("name")} icon={FiEdit2} title="Name">
            <input
              className="field"
              aria-label="Name"
              value={name}
              aria-invalid={Boolean(nameIssue)}
              onChange={(e) => setName(e.target.value)}
            />
            {nameIssue && <p role="alert" className="text-amber-300 text-xs mt-1.5">{nameIssue}</p>}
          </Fold>
          <Fold {...fold("character")} icon={FiSmile} title="Character">
            <CharacterPicker value={icon} onChange={setIcon} />
          </Fold>
          {showCustom && (
            <Fold
              {...fold("custom")}
              icon={FiGift}
              title="Custom avatar"
              hint={request && (request.status !== "declined" || flags.avatar_requests)
                ? REQUEST_HINT[request.status]
                : flags.avatar_requests ? "Free for now" : undefined}
            >
              <CustomAvatarSection request={request} open={flags.avatar_requests} onUse={setIcon} />
            </Fold>
          )}
          <RowLink href="/friends" icon={FiUsers} title="Friends" onClick={onClose} />
          {(flags.character_store || ownsLimited || isAdmin) && (
            <RowLink href="/characters" icon={FiStar} title="Limited editions" onClick={onClose} />
          )}
          {isAdmin && <RowLink href="/admin" icon={FiBarChart2} title="Admin dashboard" onClick={onClose} />}
          <Fold {...fold("settings")} icon={FiSettings} title="Account">
            <div className="space-y-4">
              {sendsPushes(flags) && <NotificationsRow />}
              <SoundRow />
              {phone && <p className="text-white/40 text-sm text-center">Signed in as {phone}</p>}
              <button className="btn-ghost w-full py-3" disabled={busy} onClick={() => run(signOut, onClose)}>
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
                    {request?.status === "ready" && " Your custom avatar will be deleted too."}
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
            </div>
          </Fold>
        </div>

        {error && <p className="text-rose-400 text-sm text-center" role="alert">{error}</p>}
        <p className="text-center text-[11px] text-white/35 space-x-3">
          <Link href="/terms" onClick={onClose}>Terms</Link>
          <Link href="/privacy" onClick={onClose}>Privacy</Link>
          <Link href="/support" onClick={onClose}>Support</Link>
        </p>

        {/* Stays in view whichever section the change was made in. */}
        {changed && (
          <div className="sticky bottom-0 -mx-6 -mb-6 px-6 pt-3 pb-6 bg-ink-800 border-t border-white/10">
            <button
              className="btn-zap w-full"
              disabled={!name.trim() || Boolean(nameIssue) || busy}
              onClick={() => run(() => saveProfile(name, icon), onClose)}
            >
              Save
            </button>
          </div>
        )}
      </div>
    </Sheet>
  );
}

const ROW = "w-full flex items-center gap-3 px-4 py-3.5 text-left font-bold";

function Fold({ id, icon: Icon, title, hint, open, onToggle, children }: {
  id: string;
  icon: FeatherIcon;
  title: string;
  hint?: string;
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  return (
    <div>
      <button type="button" className={ROW} aria-expanded={open} aria-controls={`acct-${id}`} onClick={onToggle}>
        <Icon size={17} className="text-white/50" />
        <span className="flex-1">{title}</span>
        {hint && <span className="text-zap text-xs">{hint}</span>}
        <FiChevronDown size={18} className={`text-white/40 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      <div id={`acct-${id}`} hidden={!open} className="px-4 pb-4 pt-1">{open && children}</div>
    </div>
  );
}

function RowLink({ href, icon: Icon, title, onClick }: {
  href: string;
  icon: FeatherIcon;
  title: string;
  onClick: () => void;
}) {
  return (
    <Link href={href} onClick={onClick} className={ROW}>
      <Icon size={17} className="text-white/50" />
      <span className="flex-1">{title}</span>
      <FiChevronRight size={18} className="text-white/40" />
    </Link>
  );
}
