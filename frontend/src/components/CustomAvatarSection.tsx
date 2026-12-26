"use client";

import { useState } from "react";
import { AvatarRequest, requestAvatar } from "@/lib/avatars";
import { iconSrc, IconType } from "@/utils/randomIcon";

interface Props {
  /** The newest request, if there is one. */
  request?: AvatarRequest;
  open: boolean;
  onUse: (icon: IconType) => void;
}

/** Ask for a custom avatar, then follow it until it's ready. */
export default function CustomAvatarSection({ request, open, onUse }: Props) {
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (request?.status === "ready") {
    const icon = `custom/${request.file}` as const;
    return (
      <div className="flex items-center gap-4">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={iconSrc(icon)} alt="" className="w-16 h-16 object-contain" />
        <div className="flex-1 min-w-0">
          <p className="font-bold truncate">{request.avatar_name}</p>
          <p className="text-white/50 text-sm">Made just for you.</p>
        </div>
        <button className="btn-zap py-2.5 px-4 text-sm" onClick={() => onUse(icon)}>Use it</button>
      </div>
    );
  }

  if (request?.status === "open") {
    return (
      <div className="space-y-2" role="status">
        <p className="font-bold">We&apos;re on it!</p>
        <p className="text-white/60 text-sm">
          Your avatar will show up in your characters when it&apos;s ready.
        </p>
        <p className="text-white/40 text-sm break-words">You asked for: {request.description}</p>
      </div>
    );
  }

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await requestAvatar(description);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      {request?.status === "declined" && (
        <p className="text-amber-300 text-sm">
          We couldn&apos;t make your last request. {request.note ?? (open && "Try a different idea.")}
        </p>
      )}
      {open && (
        <form onSubmit={send} className="space-y-3">
          <p className="text-white/60 text-sm">
            Tell us what you want and we&apos;ll make an avatar only you can use. Free for a limited time, one per
            player.
          </p>
          <p className="text-white/40 text-sm">
            We may send your description to an AI service to draw it, so leave out personal details.
          </p>
          <textarea
            className="field text-base resize-none"
            rows={3}
            maxLength={300}
            aria-label="Describe your avatar"
            placeholder="A corgi in a space helmet"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
          {error && <p className="text-rose-400 text-sm" role="alert">{error}</p>}
          <button className="btn-grape w-full py-3" disabled={busy || description.trim().length < 3}>
            {busy ? "Sending…" : "Request my avatar"}
          </button>
        </form>
      )}
    </div>
  );
}
