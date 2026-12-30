"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { FiSend } from "react-icons/fi";
import { getSupabase } from "@/lib/supabase";
import { ago } from "./format";
import { Section, Switch } from "./ui";

type Audience = "everyone" | "no_app" | "me";

interface Draft {
  title: string;
  body: string;
  page: string;
  audience: Audience;
  bell: boolean;
  push: boolean;
}

interface Sent extends Draft {
  id: string;
  created_at: string;
  players: number;
  sent: number;
  gone: number;
  failed: number;
  skipped: number;
}

const EMPTY: Draft = { title: "", body: "", page: "", audience: "everyone", bell: true, push: true };
const GET_THE_APP: Draft = {
  title: "Zaggle is now an app",
  body: "Get it on your iPhone or Android phone. Sign in with the same number to keep your streak and friends.",
  page: "/get-app", audience: "no_app", bell: true, push: false,
};
const PAGES = [
  ["", "Nothing"], ["/", "Home"], ["/daily", "Daily challenge"], ["/leaderboard", "Leaderboards"], ["/friends", "Friends"], ["/get-app", "The app stores"],
];
const AUDIENCES: Record<Audience, string> = { everyone: "Everyone", no_app: "Players without the app", me: "Only me, as a test" };
const count = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/** Write one message and send it now: in the bell, as a push, or both. */
export default function AnnouncePanel({ reach, pushOn, bellOn, refreshes, onSent }: {
  reach: { everyone: number; no_app: number; phones: number };
  pushOn: boolean;
  bellOn: boolean;
  refreshes: number;
  onSent: () => void;
}) {
  const [draft, setDraft] = useState(EMPTY);
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; good: boolean } | null>(null);
  const [past, setPast] = useState<Sent[]>([]);
  // Kept until it's known to be sent, so trying again can't send it twice.
  const id = useRef<string | null>(null);

  const load = useCallback(async () => {
    const { data } = await getSupabase()
      .from("announcements")
      .select("id, title, body, page, audience, bell, push, created_at, players, sent, gone, failed, skipped")
      .neq("audience", "me")
      .order("created_at", { ascending: false })
      .limit(5);
    if (data) setPast(data as Sent[]);
  }, []);
  useEffect(() => { load(); }, [load, refreshes]);

  const set = (patch: Partial<Draft>) => {
    id.current = null;
    setSure(false);
    setNote(null);
    setDraft((d) => ({ ...d, ...patch }));
  };
  const canPush = pushOn && draft.audience !== "no_app";
  const bell = draft.bell && bellOn;
  const push = draft.push && canPush;
  const written = draft.title.trim() !== "" && draft.body.trim() !== "";

  const bells = draft.audience === "me" ? "your bell" : count(reach[draft.audience], "player");
  const phones = draft.audience === "me" ? "your phones" : count(reach.phones, "phone");

  const send = async () => {
    setBusy(true);
    setNote(null);
    id.current ??= crypto.randomUUID();
    const { data, error } = await getSupabase().functions.invoke("notify", {
      body: { action: "announce", id: id.current, ...draft, bell, push },
    });
    setBusy(false);
    setSure(false);
    if (error || !data) return setNote({ text: "Couldn't tell if that was sent. Try again: nobody gets it twice.", good: false });
    id.current = null;
    const r = data as { result: string; players: number; devices: number; sent: number };
    const parts = [bell && `to ${count(r.players, "bell")}`, push && `to ${r.sent} of ${count(r.devices, "phone")}`].filter(Boolean);
    setNote({ text: r.result === "already_sent" ? "That one had already been sent." : `Sent ${parts.join(" and ")}.`, good: true });
    // A test is usually followed by the real thing.
    if (draft.audience !== "me") setDraft(EMPTY);
    load();
    onSent();
  };

  return (
    <Section title="Send an announcement">
      <div className="glass !rounded-2xl p-4 space-y-4">
        <label className="block">
          <span className="label">Title</span>
          <input className="field text-base" maxLength={80} value={draft.title} onChange={(e) => set({ title: e.target.value })} />
        </label>
        <label className="block">
          <span className="label">Message</span>
          <textarea className="field text-base resize-none" rows={3} maxLength={200} value={draft.body} onChange={(e) => set({ body: e.target.value })} />
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block">
            <span className="label">Send to</span>
            <select className="field text-base" value={draft.audience} onChange={(e) => set({ audience: e.target.value as Audience })}>
              {Object.entries(AUDIENCES).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="label">A tap opens</span>
            <select className="field text-base" value={draft.page} onChange={(e) => set({ page: e.target.value })}>
              {PAGES.map(([path, name]) => <option key={path} value={path}>{name}</option>)}
            </select>
          </label>
        </div>
        <div className="space-y-3 border-t border-white/10 pt-4">
          <Way name="Bell" on={bell} disabled={!bellOn} onClick={() => set({ bell: !draft.bell })}>
            {bellOn ? `Shows in ${draft.audience === "me" ? bells : `the bell of ${bells}`}, on the web and in the app.` : "The bell is switched off."}
          </Way>
          <Way name="Push notification" on={push} disabled={!canPush} onClick={() => set({ push: !draft.push })}>
            {!pushOn ? "All pushes are paused." : canPush ? `Goes to ${phones} with the app and notifications on.` : "Pushes only reach phones that have the app."}
          </Way>
        </div>
        {sure ? (
          <div className="flex flex-wrap items-center gap-2">
            <p className="w-full text-sm text-amber-300">
              This goes to {[bell && bells, push && phones].filter(Boolean).join(" and ")} right away and can&apos;t be taken back.
            </p>
            <button className="btn-zap py-2.5 px-4 text-sm" disabled={busy} onClick={send}><FiSend size={14} /> {busy ? "Sending…" : "Send now"}</button>
            <button className="btn-ghost py-2.5 px-4 text-sm" disabled={busy} onClick={() => setSure(false)}>Cancel</button>
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            <button
              className="btn-zap py-2.5 px-4 text-sm"
              disabled={busy || !written || (!bell && !push)}
              onClick={() => (draft.audience === "me" ? send() : setSure(true))}
            >
              <FiSend size={14} /> {busy ? "Sending…" : draft.audience === "me" ? "Send test" : "Send"}
            </button>
            {!draft.title && !draft.body && (
              <button className="btn-ghost py-2.5 px-4 text-sm" onClick={() => set(GET_THE_APP)}>Write &ldquo;get the app&rdquo; for me</button>
            )}
          </div>
        )}
        {note && <p role="status" className={`text-sm ${note.good ? "text-zap" : "text-amber-300"}`}>{note.text}</p>}
      </div>
      {past.length > 0 && (
        <ul className="glass !rounded-2xl px-4 divide-y divide-white/10" aria-label="Sent before">
          {past.map((a) => {
            const missed = a.gone + a.failed + a.skipped;
            return (
              <li key={a.id} className="py-3">
                <p className="font-bold text-sm break-words">{a.title}</p>
                <p className="text-white/60 text-sm break-words">{a.body}</p>
                <p className="text-white/45 text-xs mt-1 tabular-nums">
                  {[ago(a.created_at), AUDIENCES[a.audience], a.bell && count(a.players, "bell"),
                    a.push && `${count(a.sent, "phone")}${missed ? `, ${missed} not delivered` : ""}`].filter(Boolean).join(" · ")}
                </p>
              </li>
            );
          })}
        </ul>
      )}
    </Section>
  );
}

function Way({ name, on, disabled, onClick, children }: { name: string; on: boolean; disabled: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-4">
      <div className="min-w-0 flex-1">
        <p className="font-bold text-sm">{name}</p>
        <p className="text-white/50 text-sm">{children}</p>
      </div>
      <Switch on={on} label={name} disabled={disabled} onClick={onClick} />
    </div>
  );
}
