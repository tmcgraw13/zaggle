"use client";

import { useCallback, useEffect, useState } from "react";
import { FiChevronDown, FiSend } from "react-icons/fi";
import { getSupabase } from "@/lib/supabase";
import AnnouncePanel from "./AnnouncePanel";
import BarChart from "./BarChart";
import { FlagSwitch } from "./FlagsPanel";
import type { Flag } from "./types";
import { Section, Tile } from "./ui";

interface PushMessage {
  kind: string;
  flag: string;
  label: string;
  title: string;
  body: string;
  default_title: string;
  default_body: string;
  sample: Record<string, string>;
  from_hour: number | null;
  until_hour: number | null;
  after_days: number | null;
}

interface Counts { sent: number; gone: number; failed: number; skipped: number }

interface Overview {
  players: number;
  reachable: number;
  ios: number;
  android: number;
  announce_everyone: number;
  announce_no_app: number;
  week: Record<string, Counts>;
  daily: { day: string; sent: number }[];
}

const COLUMNS = "kind, flag, label, title, body, default_title, default_body, sample, from_hour, until_hour, after_days";
const FIXED_TIMING: Record<string, string> = {
  streak: "Sent at 8pm the player's time, or 3 hours before the new letters where those arrive earlier.",
  daily_friends: "Sent at the same hour as the daily reminder.",
};

const fill = (text: string, sample: Record<string, string>) => text.replace(/\{(\w+)\}/g, (all, key) => sample[key] ?? all);
const hourName = (h: number) => (h % 24 === 0 ? "midnight" : h === 12 ? "noon" : h < 12 ? `${h}am` : `${h - 12}pm`);

/** Every push notification: on or off, what it says, when it goes out and how many were sent. */
export default function NotificationsPanel({ flags, onFlag, refreshes }: {
  flags: Flag[];
  onFlag: (f: Flag) => void;
  refreshes: number;
}) {
  const [messages, setMessages] = useState<PushMessage[]>([]);
  const [overview, setOverview] = useState<Overview | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const supabase = getSupabase();
    const [m, o] = await Promise.all([
      supabase.from("push_messages").select(COLUMNS).order("sort"),
      supabase.rpc("admin_push_overview"),
    ]);
    setError((m.error ?? o.error)?.message ?? null);
    if (m.data) setMessages(m.data as PushMessage[]);
    if (o.data) setOverview(o.data as Overview);
  }, []);
  useEffect(() => { load(); }, [load, refreshes]);

  const master = flags.find((f) => f.key === "push_enabled");
  const bell = flags.find((f) => f.key === "notification_center");
  const popup = flags.find((f) => f.key === "app_popup");
  const groups = messages.map((m) => m.flag).filter((f, i, all) => all.indexOf(f) === i);

  return (
    <>
      {error && <p role="alert" className="text-rose-400 text-sm">{error}</p>}
      {master && (
        <Section title="All notifications">
          <div className="glass !rounded-2xl p-4"><FlagSwitch flag={master} onChange={onFlag} /></div>
          {!master.enabled && <p className="text-amber-300 text-sm">Paused. Nothing is sent until you turn this back on.</p>}
        </Section>
      )}
      {overview && (
        <AnnouncePanel
          reach={{ everyone: overview.announce_everyone, no_app: overview.announce_no_app, phones: overview.ios + overview.android }}
          pushOn={master?.enabled !== false}
          bellOn={bell?.enabled === true}
          refreshes={refreshes}
          onSent={load}
        />
      )}
      {(bell || popup) && (
        <Section title="In the app and on the web">
          {bell && <div className="glass !rounded-2xl p-4"><FlagSwitch flag={bell} onChange={onFlag} /></div>}
          {popup && <div className="glass !rounded-2xl p-4"><FlagSwitch flag={popup} onChange={onFlag} /></div>}
        </Section>
      )}
      {overview && (
        <Section title="Reach">
          <div className="grid grid-cols-3 gap-2">
            <Tile value={`${overview.reachable} / ${overview.players}`} label="Players with notifications on" />
            <Tile value={overview.ios} label="iPhones" />
            <Tile value={overview.android} label="Android phones" />
          </div>
          <BarChart title="Sent per day" data={overview.daily.map((d) => ({ label: d.day, value: d.sent }))} />
        </Section>
      )}
      <Section title="Messages">
        {groups.map((key) => {
          const flag = flags.find((f) => f.key === key);
          return (
            <div key={key} className="glass !rounded-2xl p-4">
              {flag && <FlagSwitch flag={flag} onChange={onFlag} />}
              <div className="mt-3 divide-y divide-white/10 border-t border-white/10">
                {messages.filter((m) => m.flag === key).map((m) => (
                  <MessageRow
                    key={m.kind}
                    message={m}
                    counts={overview?.week[m.kind]}
                    onSaved={(next) => setMessages((all) => all.map((x) => (x.kind === next.kind ? next : x)))}
                  />
                ))}
              </div>
            </div>
          );
        })}
      </Section>
    </>
  );
}

function MessageRow({ message: m, counts, onSaved }: { message: PushMessage; counts?: Counts; onSaved: (m: PushMessage) => void }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(m);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; good: boolean } | null>(null);
  // Someone else's change, or a refresh.
  useEffect(() => setDraft(m), [m]);

  const words = Object.keys(m.sample);
  const unknown = (`${draft.title} ${draft.body}`.match(/\{\w*\}/g) ?? []).map((x) => x.slice(1, -1)).filter((w) => !words.includes(w));
  const problem = !draft.title.trim() || !draft.body.trim() ? "The title and message can't be empty."
    : unknown.length ? `This message can't use {${unknown[0]}}.`
    : draft.until_hour !== null && draft.from_hour !== null && draft.until_hour <= draft.from_hour ? "The end has to be later than the start."
    : null;
  const fields = ["title", "body", "from_hour", "until_hour", "after_days"] as const;
  const changed = fields.some((f) => draft[f] !== m[f]);
  const edited = m.title !== m.default_title || m.body !== m.default_body;
  const set = (patch: Partial<PushMessage>) => { setNote(null); setDraft((d) => ({ ...d, ...patch })); };

  const save = async () => {
    setBusy(true);
    const { data, error } = await getSupabase()
      .from("push_messages")
      .update(Object.fromEntries(fields.map((f) => [f, typeof draft[f] === "string" ? (draft[f] as string).trim() : draft[f]])))
      .eq("kind", m.kind)
      .select(COLUMNS)
      .single();
    setBusy(false);
    if (error) return setNote({ text: "Couldn't save. Try again.", good: false });
    onSaved(data as PushMessage);
    setNote({ text: "Saved. The next one sent uses this.", good: true });
  };

  const test = async () => {
    setBusy(true);
    setNote(null);
    const { data, error } = await getSupabase().functions.invoke("notify", { body: { action: "test", kind: m.kind } });
    setBusy(false);
    const r = data as (Counts & { devices: number }) | null;
    if (error || !r) setNote({ text: "Couldn't send the test.", good: false });
    else if (r.devices === 0) setNote({ text: "None of your phones have notifications on. Sign in on one and allow them first.", good: false });
    else if (r.sent === 0) setNote({ text: r.skipped ? "The push keys for your phone aren't set up on this server." : "Your phone didn't accept it.", good: false });
    else setNote({ text: `Sent to ${r.sent} of your phones.`, good: true });
  };

  const hours = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
  const undelivered = counts ? counts.gone + counts.failed + counts.skipped : 0;

  return (
    <div className="py-3 last:pb-0">
      <button type="button" className="w-full flex items-center gap-3 text-left" aria-expanded={open} aria-controls={`push-${m.kind}`} onClick={() => setOpen(!open)}>
        <span className="flex-1 min-w-0">
          <span className="block font-bold text-sm">{m.label}{edited && <span className="ml-2 text-zap text-xs">Edited</span>}</span>
          <span className="block text-white/60 text-sm truncate">{fill(m.title, m.sample)}</span>
          <span className="block text-white/45 text-xs mt-0.5 tabular-nums">
            {counts?.sent ?? 0} sent in 7 days{undelivered > 0 && `, ${undelivered} not delivered`}
          </span>
        </span>
        <FiChevronDown size={18} className={`flex-shrink-0 text-white/40 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div id={`push-${m.kind}`} className="pt-3 space-y-3">
          <div className="rounded-2xl bg-white/90 text-ink px-4 py-3" aria-label="Preview">
            <p className="font-bold text-sm break-words">{fill(draft.title, m.sample)}</p>
            <p className="text-sm break-words">{fill(draft.body, m.sample)}</p>
          </div>
          <label className="block">
            <span className="label">Title</span>
            <input className="field text-base" maxLength={80} value={draft.title} onChange={(e) => set({ title: e.target.value })} />
          </label>
          <label className="block">
            <span className="label">Message</span>
            <textarea className="field text-base resize-none" rows={2} maxLength={200} value={draft.body} onChange={(e) => set({ body: e.target.value })} />
          </label>
          {words.length > 0 && (
            <p className="text-white/50 text-xs">Filled in for each player: {words.map((w) => `{${w}}`).join(", ")}</p>
          )}
          {draft.from_hour !== null && (
            <div className="flex flex-wrap items-center gap-2 text-sm text-white/70">
              {draft.until_hour === null ? "Send at" : "Send between"}
              <HourSelect label="From" value={draft.from_hour} options={hours(0, 23)} onChange={(h) => set({ from_hour: h })} />
              {draft.until_hour !== null && (
                <>and <HourSelect label="Until" value={draft.until_hour} options={hours(1, 24)} onChange={(h) => set({ until_hour: h })} /></>
              )}
              the player&apos;s time
            </div>
          )}
          {draft.after_days !== null && (
            <label className="flex items-center gap-2 text-sm text-white/70">
              Send
              <input
                type="number" min={1} max={60} className="field !w-20 !py-2 text-base"
                value={draft.after_days}
                onChange={(e) => set({ after_days: Math.min(60, Math.max(1, Math.round(Number(e.target.value)) || 1)) })}
              />
              days after they join
            </label>
          )}
          {FIXED_TIMING[m.kind] && <p className="text-white/50 text-xs">{FIXED_TIMING[m.kind]}</p>}
          {problem && <p role="alert" className="text-amber-300 text-sm">{problem}</p>}
          <div className="flex flex-wrap gap-2">
            <button className="btn-zap py-2.5 px-4 text-sm" disabled={busy || !changed || problem !== null} onClick={save}>Save</button>
            <button className="btn-ghost py-2.5 px-4 text-sm" disabled={busy || changed} onClick={test}>
              <FiSend size={14} /> Send to my phone
            </button>
            {(draft.title !== m.default_title || draft.body !== m.default_body) && (
              <button className="btn-ghost py-2.5 px-4 text-sm" disabled={busy} onClick={() => set({ title: m.default_title, body: m.default_body })}>
                Use original wording
              </button>
            )}
          </div>
          {changed && !problem && <p className="text-white/50 text-xs">Save first to try it on your phone.</p>}
          {note && <p role="status" className={`text-sm ${note.good ? "text-zap" : "text-amber-300"}`}>{note.text}</p>}
        </div>
      )}
    </div>
  );
}

function HourSelect({ label, value, options, onChange }: { label: string; value: number; options: number[]; onChange: (h: number) => void }) {
  return (
    <select aria-label={label} className="field !w-auto !py-2 text-base" value={value} onChange={(e) => onChange(Number(e.target.value))}>
      {options.map((h) => <option key={h} value={h}>{hourName(h)}</option>)}
    </select>
  );
}
