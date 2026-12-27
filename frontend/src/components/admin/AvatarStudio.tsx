"use client";

import { useCallback, useEffect, useState } from "react";
import { getSupabase } from "@/lib/supabase";

/** An avatar the AI drew. Only admins see it until it's assigned. */
export interface AvatarDraft {
  id: string;
  request_id: string | null;
  idea: string;
  change: string | null;
  name: string;
  story: string;
  gif: string; // base64
  checked: boolean; // the AI is finished with it
  reviews: { faults: string[] }[]; // one for each look it has had
  created_at: string;
}

const MAX_OPTIONS = 3;
const MAX_CHECKS = 4; // as in the avatar-generate function
const COLUMNS = "id, request_id, idea, change, name, story, gif, checked, reviews, created_at";
const src = (d: AvatarDraft) => `data:image/gif;base64,${d.gif}`;

export const draftFile = (d: AvatarDraft): File =>
  new File([Uint8Array.from(atob(d.gif), (c) => c.charCodeAt(0))], `${d.name.replace(/[^A-Za-z0-9]+/g, "-").toLowerCase()}.gif`, {
    type: "image/gif",
  });

async function generate(body: Record<string, unknown>): Promise<{ draft: AvatarDraft; concern?: string | null }> {
  const { data, error } = await getSupabase().functions.invoke("avatar-generate", { body });
  if (error) {
    const reply = await (error as { context?: Response }).context?.json?.().catch(() => null);
    throw new Error(reply?.error ?? "Couldn't reach the avatar drawer. Try again.");
  }
  return data;
}

interface Props {
  /** The player's request this is for. Without one it's a place to try ideas. */
  request?: { id: string; description: string };
  onPick?: (draft: AvatarDraft) => void;
  pickedId?: string;
}

/** Describe an avatar, watch the AI draw it, ask for changes. */
export default function AvatarStudio({ request, onPick, pickedId }: Props) {
  const requestId = request?.id;
  const [idea, setIdea] = useState(request?.description ?? "");
  const [options, setOptions] = useState(MAX_OPTIONS);
  const [drafts, setDrafts] = useState<AvatarDraft[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [change, setChange] = useState("");
  const [busy, setBusy] = useState(false);
  const [working, setWorking] = useState<string[]>([]); // drafts still being improved
  const [notes, setNotes] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const query = getSupabase().from("avatar_drafts").select(COLUMNS).order("created_at", { ascending: false }).limit(12);
    const { data, error } = await (requestId ? query.eq("request_id", requestId) : query.is("request_id", null));
    if (error) return setError(error.message);
    setDrafts((data as AvatarDraft[]) ?? []);
  }, [requestId]);
  useEffect(() => {
    load();
  }, [load]);

  const draft = drafts.find((d) => d.id === selected) ?? drafts[0];

  /** Has the AI look a draft over and fix it until it's happy, showing each version. */
  const improve = async (first: AvatarDraft) => {
    setWorking((all) => [...all, first.id]);
    let current = first;
    // Every version is already saved, so a failed look only means it stays as it is. Now and then one is too slow.
    let failures = 0;
    while (!current.checked && failures < 2) {
      const next = await generate({ action: "check", id: first.id }).catch(() => null);
      if (!next) {
        failures++;
        continue;
      }
      current = next.draft;
      setDrafts((all) => all.map((d) => (d.id === first.id ? next.draft : d)));
    }
    setWorking((all) => all.filter((id) => id !== first.id));
  };

  /** Draws, shows the result straight away, then improves it. */
  const drawOne = async (body: Record<string, unknown>) => {
    const { draft: first, concern } = await generate({ action: "draft", ...body });
    setDrafts((all) => [first, ...all]);
    if (concern) setNotes((all) => [...all, concern]);
    await improve(first);
  };

  const draw = async (body: Record<string, unknown>, count: number) => {
    setBusy(true);
    setError(null);
    setNotes([]);
    setSelected(null);
    const results = await Promise.allSettled(Array.from({ length: count }, () => drawOne(body)));
    const failed = results.find((r): r is PromiseRejectedResult => r.status === "rejected");
    if (failed) setError((failed.reason as Error).message);
    else setChange("");
    setBusy(false);
  };

  const remove = async (d: AvatarDraft) => {
    const { error } = await getSupabase().from("avatar_drafts").delete().eq("id", d.id);
    if (error) return setError(error.message);
    setDrafts((all) => all.filter((x) => x.id !== d.id));
  };

  const download = (d: AvatarDraft) => {
    const a = document.createElement("a");
    a.href = src(d);
    a.download = draftFile(d).name;
    a.click();
  };

  const improving = draft && working.includes(draft.id);
  return (
    <div className="space-y-3">
      <textarea
        className="field text-sm resize-none"
        rows={2}
        maxLength={300}
        aria-label="Describe the avatar"
        placeholder="A corgi in a space helmet"
        value={idea}
        onChange={(e) => setIdea(e.target.value)}
      />
      <div className="flex gap-2">
        <select
          className="field !w-20 py-2.5 text-sm"
          aria-label="Number of drafts"
          title="Number of drafts"
          disabled={busy}
          value={options}
          onChange={(e) => setOptions(Number(e.target.value))}
        >
          {Array.from({ length: MAX_OPTIONS }, (_, i) => <option key={i + 1} value={i + 1}>{i + 1}</option>)}
        </select>
        <button
          className="btn-grape flex-1 py-2.5 text-sm"
          disabled={busy || idea.trim().length < 3}
          onClick={() => draw({ idea, request_id: requestId }, options)}
        >
          {busy ? (working.length ? "Improving…" : "Drawing…") : options === 1 ? "Draw 1 draft" : `Draw ${options} drafts`}
        </button>
      </div>
      {busy && <p className="text-white/45 text-xs" role="status">This takes 2 to 6 minutes. Drafts show up as soon as they&apos;re drawn, then get better while you watch.</p>}
      {error && <p className="text-rose-400 text-sm" role="alert">{error}</p>}
      {notes.map((n) => <p key={n} className="text-amber-300 text-sm">{n}</p>)}

      {draft && (
        <div className="rounded-2xl bg-white/[0.04] p-3 space-y-3">
          <div className="flex items-end gap-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={src(draft)} alt={draft.name} className="w-28 h-28" style={{ imageRendering: "pixelated" }} />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={src(draft)} alt="" className="w-8 h-8" title="Size on the leaderboard" />
            <div className="flex-1 min-w-0 self-center">
              <p className="font-bold break-words">{draft.name}</p>
              <p className="text-white/50 text-xs break-words">{draft.story}</p>
              <p className="text-white/35 text-xs break-words mt-1">{draft.change ? `Changed: ${draft.change}` : draft.idea}</p>
              {improving && (
                <p className="text-amber-300 text-xs mt-1" role="status">
                  Looking it over, round {draft.reviews.length + 1} of up to {MAX_CHECKS}
                </p>
              )}
            </div>
          </div>
          {!draft.checked && !busy && !improving && (
            <button className="btn-ghost w-full py-2 text-xs" onClick={() => improve(draft)}>Keep improving it</button>
          )}
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              draw({ from_id: draft.id, change }, 1);
            }}
          >
            <input
              className="field py-2 text-sm flex-1 min-w-0"
              maxLength={300}
              aria-label="What to change"
              placeholder="Bigger ears, make him wink"
              value={change}
              onChange={(e) => setChange(e.target.value)}
            />
            <button className="btn-ghost py-2 px-3 text-xs" disabled={busy || improving || change.trim().length < 3}>Change it</button>
          </form>
          <div className="flex gap-2">
            <button className="btn-ghost flex-1 py-2 text-xs" disabled={busy || improving} onClick={() => remove(draft)}>Delete</button>
            <button className="btn-ghost flex-1 py-2 text-xs" onClick={() => download(draft)}>Download</button>
            {onPick && (
              <button className="btn-zap flex-1 py-2 text-xs" disabled={improving || pickedId === draft.id} onClick={() => onPick(draft)}>
                {pickedId === draft.id ? "Chosen" : "Use this one"}
              </button>
            )}
          </div>
        </div>
      )}

      {drafts.length > 1 && (
        <ul className="flex flex-wrap gap-2" aria-label="Drafts">
          {drafts.map((d) => (
            <li key={d.id}>
              <button
                className={`rounded-xl p-1 bg-white/[0.04] ${d.id === draft?.id ? "ring-2 ring-white/60" : ""}`}
                aria-label={`Show ${d.name}`}
                aria-pressed={d.id === draft?.id}
                onClick={() => setSelected(d.id)}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={src(d)} alt="" className={`w-12 h-12 ${working.includes(d.id) ? "animate-pulse" : ""}`} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
