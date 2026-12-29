"use client";

import { useCallback, useEffect, useState } from "react";
import PlayerIcon from "@/app/room/(game-components)/PlayerIcon";
import AvatarStudio, { AvatarDraft, draftFile } from "@/components/admin/AvatarStudio";
import type { QueueProps } from "@/components/admin/types";
import { getSupabase } from "@/lib/supabase";

interface RequestRow {
  id: string;
  user_id: string;
  display_name: string;
  username: string | null;
  icon: string;
  description: string;
  status: "open" | "ready";
  avatar_name: string | null;
  file: string | null;
  created_at: string;
  resolved_at: string | null;
}

const EXTENSIONS: Record<string, string> = {
  "image/gif": "gif",
  "image/png": "png",
  "image/webp": "webp",
  "image/jpeg": "jpg",
};
const MAX_BYTES = 2 * 1024 * 1024; // the avatars bucket's limit
const bucket = () => getSupabase().storage.from("avatars");
const shortDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });

export default function AvatarRequestsPanel({ refreshes, onCount }: QueueProps) {
  const [rows, setRows] = useState<RequestRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data, error } = await getSupabase().rpc("admin_avatar_requests");
    if (error) {
      setError(error.message);
      return setRows((shown) => shown ?? []); // keep requests being worked on
    }
    const next = (data as RequestRow[]) ?? [];
    setRows(next);
    onCount(next.filter((r) => r.status === "open").length);
  }, [onCount]);
  useEffect(() => {
    setError(null);
    load();
  }, [load, refreshes]);

  if (rows === null) return <p className="text-white/40 text-sm">Loading…</p>;
  const open = rows.filter((r) => r.status === "open");
  const done = rows.filter((r) => r.status === "ready");
  return (
    <div className="space-y-2">
      {error && <p className="text-rose-400 text-sm">{error}</p>}
      <p className="text-white/50 text-sm">
        {open.length === 0 ? "No open requests." : `${open.length} waiting.`} The avatar_requests flag opens and closes the offer.
      </p>
      <details className="glass !rounded-2xl p-4">
        <summary className="text-sm font-bold cursor-pointer">Try an idea</summary>
        <div className="mt-3"><AvatarStudio /></div>
      </details>
      {open.map((r) => <OpenRequest key={r.id} row={r} onChanged={load} />)}
      {done.length > 0 && (
        <details className="glass !rounded-2xl p-4">
          <summary className="text-sm font-bold cursor-pointer">Recently assigned ({done.length})</summary>
          <ul className="divide-y divide-white/5 mt-2">
            {done.map((r) => <DoneRequest key={r.id} row={r} onChanged={load} />)}
          </ul>
        </details>
      )}
    </div>
  );
}

function Player({ row }: { row: RequestRow }) {
  return (
    <p className="font-bold truncate">
      {row.display_name} {row.username && <span className="text-white/40 font-normal">@{row.username}</span>}
    </p>
  );
}

function OpenRequest({ row, onChanged }: { row: RequestRow; onChanged: () => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [draftId, setDraftId] = useState<string>();
  const [preview, setPreview] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [declining, setDeclining] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!file) return setPreview(null);
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const choose = (f: File | undefined) => {
    setError(null);
    setFile(null);
    setDraftId(undefined);
    if (!f) return;
    if (!EXTENSIONS[f.type]) return setError("Use a GIF, PNG, WebP or JPEG.");
    if (f.size > MAX_BYTES) return setError("That picture is over 2 MB.");
    setFile(f);
  };

  const pick = (d: AvatarDraft) => {
    setError(null);
    setFile(draftFile(d));
    setDraftId(d.id);
    setName(d.name);
  };

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      onChanged();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const assign = () =>
    run(async () => {
      // A new name every time, so a replaced picture never comes from a cache.
      const path = `${row.id}-${Date.now()}.${EXTENSIONS[file!.type]}`;
      const { error: uploadError } = await bucket().upload(path, file!, { contentType: file!.type, cacheControl: "31536000" });
      if (uploadError) throw uploadError;
      const { error } = await getSupabase().rpc("admin_complete_avatar_request", { p_id: row.id, p_name: name, p_file: path });
      if (error) {
        await bucket().remove([path]);
        throw error;
      }
    });

  const decline = () =>
    run(async () => {
      const { error } = await getSupabase().rpc("admin_decline_avatar_request", { p_id: row.id, p_note: note });
      if (error) throw error;
    });

  return (
    <div className="glass !rounded-2xl p-4 space-y-3">
      <div className="flex items-center gap-3">
        <div className="w-8 h-8"><PlayerIcon icon={row.icon} /></div>
        <div className="flex-1 min-w-0">
          <Player row={row} />
          <p className="text-white/45 text-xs">Asked {shortDate(row.created_at)}</p>
        </div>
      </div>
      <p className="text-sm text-white/80 whitespace-pre-wrap break-words">{row.description}</p>
      {error && <p className="text-rose-400 text-sm" role="alert">{error}</p>}

      {declining ? (
        <>
          <input
            className="field py-2.5 text-sm"
            maxLength={200}
            aria-label="Reason, shown to the player"
            placeholder="Reason, shown to the player (optional)"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          <div className="flex gap-2">
            <button className="btn-ghost flex-1 py-2 text-xs" disabled={busy} onClick={() => setDeclining(false)}>Back</button>
            <button className="btn flex-1 py-2 text-xs bg-rose-500 text-white" disabled={busy} onClick={decline}>Decline request</button>
          </div>
        </>
      ) : (
        <>
          <details>
            <summary className="text-sm font-bold cursor-pointer">Draw it with AI</summary>
            <div className="mt-3"><AvatarStudio request={row} onPick={pick} pickedId={draftId} /></div>
          </details>
          <div className="flex items-center gap-3">
            {preview && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={preview} alt="Preview" className="w-14 h-14 object-contain rounded-xl bg-white/[0.04]" />
            )}
            <input
              type="file"
              accept={Object.keys(EXTENSIONS).join(",")}
              aria-label={`Finished avatar for ${row.display_name}`}
              className="flex-1 min-w-0 text-xs text-white/60 file:mr-3 file:rounded-xl file:border-0 file:bg-white/10 file:px-3 file:py-2 file:font-bold file:text-white"
              onChange={(e) => choose(e.target.files?.[0])}
            />
          </div>
          <p className="text-white/35 text-xs">Square with a clear background, up to 2 MB. The built-in ones are 224 × 224 GIFs.</p>
          {file && (
            <input
              className="field py-2.5 text-sm"
              maxLength={30}
              aria-label="Avatar name"
              placeholder="Name this avatar"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          )}
          <div className="flex gap-2">
            <button className="btn-ghost flex-1 py-2 text-xs" disabled={busy} onClick={() => setDeclining(true)}>Decline</button>
            <button className="btn-zap flex-1 py-2 text-xs" disabled={busy || !file || !name.trim()} onClick={assign}>
              {busy ? "Assigning…" : `Assign to ${row.display_name}`}
            </button>
          </div>
        </>
      )}
    </div>
  );
}

function DoneRequest({ row, onChanged }: { row: RequestRow; onChanged: () => void }) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const undo = async () => {
    setBusy(true);
    const { error } = await getSupabase().rpc("admin_undo_avatar", { p_id: row.id });
    if (!error) await bucket().remove([row.file!]);
    setBusy(false);
    if (error) return setError(error.message);
    onChanged();
  };

  return (
    <li className="py-2 space-y-2">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10"><PlayerIcon icon={`custom/${row.file}`} /></div>
        <div className="flex-1 min-w-0">
          <Player row={row} />
          <p className="text-white/45 text-xs truncate">{row.avatar_name} · {shortDate(row.resolved_at!)}</p>
        </div>
        {!confirming && (
          <button className="btn-ghost py-2 px-3 text-xs" onClick={() => setConfirming(true)}>Take back</button>
        )}
      </div>
      {confirming && (
        <div className="space-y-2">
          <p className="text-white/60 text-xs">This removes the picture from {row.display_name} and reopens the request.</p>
          <div className="flex gap-2">
            <button className="btn-ghost flex-1 py-2 text-xs" disabled={busy} onClick={() => setConfirming(false)}>Keep</button>
            <button className="btn flex-1 py-2 text-xs bg-rose-500 text-white" disabled={busy} onClick={undo}>Take back</button>
          </div>
        </div>
      )}
      {error && <p className="text-rose-400 text-sm" role="alert">{error}</p>}
    </li>
  );
}
