"use client";

import { useState } from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import { getSupabase } from "@/lib/supabase";
import { ago } from "./format";
import type { Flag } from "./types";
import { Section, Switch } from "./ui";

/** Flags listed under another one: they only matter while that one is on. */
const PARENT_FLAG: Record<string, string> = {
  new_years_ball: "new_years_theme",
  new_years_year: "new_years_theme",
  new_years_countdown: "new_years_theme",
  new_years_greeting: "new_years_theme",
};

/** How the Flags tab is laid out. A flag that isn't listed shows under "Other". */
const GROUPS: { title: string; keys: string[] }[] = [
  { title: "Daily challenge and rewards", keys: ["daily_friends", "practice_round", "weekly_medals", "wins_and_streaks", "badges", "diamonds"] },
  { title: "Friends and rooms", keys: ["live_games", "room_invites", "duel_stats", "friend_search", "online_count"] },
  { title: "Characters and themes", keys: ["character_store", "avatar_requests", "new_years_theme"] },
  { title: "AI and app review", keys: ["ai_enabled", "app_review_account"] },
];

/** On the Alerts tab, next to what they send. */
const ON_ALERTS_TAB = ["push_enabled", "daily_reminders", "streak_reminders", "nudges", "friend_request_push", "avatar_pushes", "notification_center", "app_popup"];

/** Every other flag, grouped by what it's for. */
export function FlagGroups({ flags, onChange }: { flags: Flag[]; onChange: (f: Flag) => void }) {
  const listed = [...GROUPS.flatMap((g) => g.keys), ...Object.keys(PARENT_FLAG), ...ON_ALERTS_TAB];
  const other = { title: "Other", keys: flags.map((f) => f.key).filter((k) => !listed.includes(k)) };
  return (
    <>
      {[...GROUPS, other].map((g) => {
        const inGroup = flags.filter((f) => g.keys.includes(PARENT_FLAG[f.key] ?? f.key));
        return inGroup.length > 0 && (
          <Section key={g.title} title={g.title}>
            <FlagsPanel flags={inGroup} onChange={onChange} />
          </Section>
        );
      })}
    </>
  );
}

export default function FlagsPanel({ flags, onChange }: { flags: Flag[]; onChange: (f: Flag) => void }) {
  return (
    <>
      {flags.filter((f) => !PARENT_FLAG[f.key]).map((f) => (
        <FlagRow key={f.key} flag={f} parts={flags.filter((x) => PARENT_FLAG[x.key] === f.key)} onChange={onChange} />
      ))}
    </>
  );
}

function FlagRow({ flag, parts, onChange }: { flag: Flag; parts: Flag[]; onChange: (f: Flag) => void }) {
  return (
    <div className="glass !rounded-2xl p-4">
      <FlagSwitch flag={flag} onChange={onChange} />
      {parts.length > 0 && (
        <div className="mt-4 ml-1 space-y-4 border-l-2 border-white/10 pl-4">
          {!flag.enabled && <p className="text-xs text-amber-300">These have no effect while {flag.key} is off.</p>}
          {parts.map((p) => <FlagSwitch key={p.key} flag={p} onChange={onChange} />)}
        </div>
      )}
    </div>
  );
}

export function FlagSwitch({ flag, onChange }: { flag: Flag; onChange: (f: Flag) => void }) {
  const { session } = useAuth();
  const [busy, setBusy] = useState(false);

  const toggle = async () => {
    setBusy(true);
    const { data, error } = await getSupabase()
      .from("feature_flags")
      .update({ enabled: !flag.enabled, updated_by: session?.user.id })
      .eq("key", flag.key)
      .select("key, enabled, description, updated_at")
      .single();
    setBusy(false);
    if (!error && data) onChange(data as Flag);
  };

  return (
    <div className="flex items-start gap-4">
      <div className="flex-1 min-w-0">
        <p className="font-bold font-mono text-sm">{flag.key}</p>
        <p className="text-white/50 text-sm mt-1">{flag.description}</p>
        <p className="text-white/30 text-[11px] mt-1">Changed {ago(flag.updated_at)}</p>
      </div>
      <Switch on={flag.enabled} label={flag.key} onClick={toggle} disabled={busy} />
    </div>
  );
}
