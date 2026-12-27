"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { FiEye, FiEyeOff, FiRefreshCw, FiTrash2 } from "react-icons/fi";
import { useAuth } from "@/components/auth/AuthProvider";
import { getSupabase } from "@/lib/supabase";
import { readClipboardText } from "@/lib/clipboard";
import BarChart from "@/components/admin/BarChart";
import DuelsPanel, { type AdminDuelStats } from "@/components/admin/DuelsPanel";
import AvatarRequestsPanel from "@/components/admin/AvatarRequestsPanel";
import PlayerIcon from "@/app/room/(game-components)/PlayerIcon";

interface Dashboard {
  totals: {
    players: number;
    with_profile: number;
    new_today: number;
    new_7d: number;
    active_today: number;
    active_7d: number;
    games_7d: number;
    ai_calls_month: number;
    ai_cost_month: number;
  };
  daily: { day: string; signups: number; active: number; games: number; ai_calls: number; ai_cost: number }[];
  recent_players: { display_name: string; icon: string; created_at: string }[];
  recent_ai: {
    created_at: string;
    feature: string;
    model: string | null;
    input_tokens: number;
    output_tokens: number;
    cost_usd: number;
    status: string;
    error: string | null;
    latency_ms: number | null;
  }[];
}

interface Flag {
  key: string;
  enabled: boolean;
  description: string;
  updated_at: string;
}

/** Flags listed under another one: they only matter while that one is on. */
const PARENT_FLAG: Record<string, string> = {
  new_years_ball: "new_years_theme",
  new_years_year: "new_years_theme",
  new_years_countdown: "new_years_theme",
  new_years_greeting: "new_years_theme",
};

type Provider = "anthropic" | "openai";
const PROVIDER_NAME: Record<Provider, string> = { anthropic: "Anthropic", openai: "OpenAI" };

interface AiKey {
  id: string;
  label: string;
  provider: Provider;
  key_hint: string;
  enabled: boolean;
  last_checked_at: string | null;
  last_check_ok: boolean | null;
  last_check_note: string | null;
  created_at: string;
}

/** A provider key set as an Edge Function secret (`make secrets-prod`) instead of in this panel. */
interface AiSecret {
  provider: Provider;
  key_hint: string;
  last_checked_at: string | null;
  last_check_ok: boolean | null;
  last_check_note: string | null;
}

interface AiFeature {
  feature: string;
  label: string;
  description: string;
  enabled: boolean;
  key_id: string | null;
  model: string;
}

interface AiModel {
  model: string;
  provider: Provider;
  label: string;
  input_usd: number;
  output_usd: number;
  cache_read_usd: number;
  selectable: boolean;
}

const priceText = (m: AiModel) => `$${Number(m.input_usd)} / $${Number(m.output_usd)} per M tokens`;

interface Challenge {
  challenge_date: string;
  letters: string;
  status: "pending" | "needs_attention" | "approved" | "rejected";
  ai_review: {
    skipped?: string;
    candidates_reviewed?: number;
    rounds?: number;
    fallback?: string;
    verdict?: string;
    opening_hand_score?: number;
    issues?: { kind: string; detail: string }[];
    summary?: string;
    model?: string;
    error?: string;
  } | null;
  reviewed_by: string | null;
}

const usd = (v: number) => (v < 1 ? `$${v.toFixed(v === 0 ? 2 : 4)}` : `$${v.toFixed(2)}`);
const ago = (iso: string) => {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
};
// Challenge days roll over at the drop hour in the drop time zone (4am Eastern
// by default), matching challengeDay() in the daily-challenge function.
const CHALLENGE_TZ = process.env.NEXT_PUBLIC_CHALLENGE_TZ || "America/New_York";
const DROP_HOUR = Number(process.env.NEXT_PUBLIC_CHALLENGE_DROP_HOUR || 4);
const isoDay = (offset: number) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: CHALLENGE_TZ }).format(
    new Date(Date.now() - DROP_HOUR * 3_600_000 + offset * 86_400_000),
  );

export default function AdminPage() {
  const { status, isAdmin } = useAuth();

  if (status === "loading") return <Centered>Loading…</Centered>;
  if (status !== "ready" || !isAdmin) {
    return (
      <Centered>
        <p className="font-semibold">This page is for admins.</p>
        <Link href="/" className="btn-ghost mt-4 py-3">Back to the game</Link>
      </Centered>
    );
  }
  return <AdminDashboard />;
}

interface DailyRetention {
  profiles: number;
  activated: number;
  starts: number;
  finished: number;
  eligible1: number;
  returned1: number;
  eligible7: number;
  returned7: number;
}

function Retention({ stats: s }: { stats: DailyRetention }) {
  const ratio = (count: number, eligible: number) => eligible ? `${count} / ${eligible}` : "Pending";
  return (
    <section className="space-y-3">
      <h2 className="label">Daily challenge retention · last 30 days</h2>
      <div className="grid grid-cols-2 gap-3">
        <Tile label="New profiles who tried it" value={ratio(s.activated, s.profiles)} />
        <Tile label="First runs finished" value={ratio(s.finished, s.starts)} />
        <Tile label="Day 1 return" value={ratio(s.returned1, s.eligible1)} />
        <Tile label="Day 7 return" value={ratio(s.returned7, s.eligible7)} />
      </div>
      <p className="text-xs text-white/60">
        A finish means the app reported reaching results within five minutes of time up.
        Returns count players who started another daily exactly 1 or 7 challenge days after their first.
        Only completed return days count. Pending means nobody is eligible yet.
      </p>
    </section>
  );
}

interface DailyStat {
  challenge_date: string;
  players: number;
  avg_score: number;
  top_score: number;
}

function Centered({ children }: { children: React.ReactNode }) {
  return <div className="h-full flex flex-col items-center justify-center text-white/60 px-6 text-center">{children}</div>;
}

function AdminDashboard() {
  const [data, setData] = useState<Dashboard | null>(null);
  const [flags, setFlags] = useState<Flag[]>([]);
  const [challenges, setChallenges] = useState<Challenge[]>([]);
  const [retention, setRetention] = useState<DailyRetention | null>(null);
  const [dailyStats, setDailyStats] = useState<DailyStat[]>([]);
  const [duels, setDuels] = useState<AdminDuelStats | null>(null);
  const [keys, setKeys] = useState<AiKey[]>([]);
  const [secrets, setSecrets] = useState<AiSecret[] | null>(null); // null until known
  const [features, setFeatures] = useState<AiFeature[]>([]);
  const [models, setModels] = useState<AiModel[]>([]);
  const [keyUsage, setKeyUsage] = useState<Record<string, { calls: number; cost: number }>>({});
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const supabase = getSupabase();
    // Not awaited with the rest: a slow function shouldn't hold up the page.
    supabase.functions
      .invoke("ai-keys", { body: { action: "secrets" } })
      .then(({ data }) => setSecrets((data as { secrets?: AiSecret[] } | null)?.secrets ?? null));
    const [dash, fl, ch, ks, fs, ku, ds, ms, du, retentionResult] = await Promise.all([
      supabase.rpc("admin_dashboard", { days: 30 }),
      supabase.from("feature_flags").select("key, enabled, description, updated_at").order("key"),
      // Letters are hidden from players at the column level; admins read them here.
      supabase.rpc("admin_challenges", { p_since: isoDay(-1) }),
      supabase
        .from("ai_keys")
        .select("id, label, provider, key_hint, enabled, last_checked_at, last_check_ok, last_check_note, created_at")
        .order("created_at"),
      supabase.from("ai_features").select("feature, label, description, enabled, key_id, model").order("feature"),
      supabase.rpc("admin_ai_key_usage"),
      supabase.rpc("admin_daily_stats", { days: 14 }),
      supabase.from("ai_models").select("*").order("provider").order("label"),
      supabase.rpc("admin_duel_stats", { days: 30 }),
      supabase.rpc("admin_daily_retention"),
    ]);
    const firstError = [dash, fl, ch, ks, fs, ku, ds, ms, du, retentionResult].find((r) => r.error)?.error;
    if (firstError) setError(firstError.message);
    setKeys((ks.data as AiKey[]) ?? []);
    setFeatures((fs.data as AiFeature[]) ?? []);
    setKeyUsage(
      Object.fromEntries(
        ((ku.data as { key_id: string | null; calls: number; cost_usd: number }[]) ?? []).map((r) => [
          r.key_id ?? "env",
          { calls: Number(r.calls), cost: Number(r.cost_usd) },
        ])
      )
    );
    setData(dash.data as Dashboard);
    setFlags((fl.data as Flag[]) ?? []);
    setChallenges((ch.data as Challenge[]) ?? []);
    setRetention(retentionResult.data as DailyRetention | null);
    setDailyStats((ds.data as DailyStat[]) ?? []);
    setDuels(du.data as AdminDuelStats | null);
    setModels((ms.data as AiModel[]) ?? []);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const reviewFeature = features.find((f) => f.feature === "daily_challenge_review");
  const aiOn = flags.find((f) => f.key === "ai_enabled")?.enabled ?? false;

  return (
    <div className="h-full overflow-y-auto no-scrollbar">
      <div className="max-w-3xl mx-auto px-4 pb-16 pt-2 space-y-8">
        <header className="flex items-center justify-between">
          <h1 className="text-2xl font-black">Admin</h1>
          <button onClick={load} className="icon-btn" aria-label="Refresh" disabled={loading}>
            <FiRefreshCw size={16} className={loading ? "animate-spin" : ""} />
          </button>
        </header>
        {error && <p className="text-rose-400 text-sm">{error}</p>}

        {/* Growth & activity */}
        {data && (
          <section className="space-y-3">
            <h2 className="label">Players</h2>
            <div className="grid grid-cols-3 gap-2">
              <Tile value={data.totals.players} label="Total players" />
              <Tile value={data.totals.new_today} label="New today" />
              <Tile value={data.totals.new_7d} label="New · 7 days" />
              <Tile value={data.totals.active_today} label="Active today" />
              <Tile value={data.totals.active_7d} label="Active · 7 days" />
              <Tile value={data.totals.games_7d} label="Games · 7 days" />
            </div>
            <BarChart title="New players" data={data.daily.map((d) => ({ label: d.day, value: d.signups }))} />
            <BarChart title="Daily active players" data={data.daily.map((d) => ({ label: d.day, value: d.active }))} />
            <BarChart title="Games finished" data={data.daily.map((d) => ({ label: d.day, value: d.games }))} />

            {data.recent_players.length > 0 && (
              <div className="glass !rounded-2xl p-4">
                <p className="text-sm font-bold mb-2">Newest players</p>
                <ul className="divide-y divide-white/5">
                  {data.recent_players.map((p, i) => (
                    <li key={i} className="flex items-center gap-3 py-2">
                      <div className="w-7 h-7"><PlayerIcon icon={p.icon} /></div>
                      <span className="flex-1 font-semibold">{p.display_name}</span>
                      <span className="text-xs text-white/40">{ago(p.created_at)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        )}

        {retention && <Retention stats={retention} />}

        {/* Daily challenge participation */}
        {dailyStats.length > 0 && (
          <section className="space-y-3">
            <h2 className="label">Daily challenge players</h2>
            <div className="grid grid-cols-3 gap-2">
              <Tile value={dailyStats[dailyStats.length - 1].players} label="Played today" />
              <Tile value={dailyStats[dailyStats.length - 1].avg_score} label="Avg score today" />
              <Tile value={dailyStats[dailyStats.length - 1].top_score} label="Top score today" />
            </div>
            <BarChart
              title="Players per challenge"
              data={dailyStats.map((d) => ({ label: d.challenge_date, value: d.players }))}
            />
          </section>
        )}

        {/* Live duels in game rooms */}
        {duels && (
          <section className="space-y-3">
            <h2 className="label">Duels</h2>
            <div className="grid grid-cols-3 gap-2">
              <Tile value={duels.totals.duels_today} label="Duels today" />
              <Tile value={duels.totals.duels_7d} label="Duels · 7 days" />
              <Tile value={duels.totals.duels} label="Duels · all time" />
              <Tile value={duels.totals.players_7d} label="Players · 7 days" />
              <Tile value={duels.totals.players} label="Players · all time" />
              <Tile value={duels.totals.avg_score_7d} label="Avg score · 7 days" />
            </div>
            <DuelsPanel stats={duels} />
          </section>
        )}

        {/* Custom avatars */}
        <section className="space-y-3">
          <h2 className="label">Custom avatar requests</h2>
          <AvatarRequestsPanel />
        </section>

        {/* Player reports */}
        <section className="space-y-3">
          <h2 className="label">Player reports</h2>
          <ReportsPanel />
        </section>

        {/* Feature flags */}
        <section className="space-y-3">
          <h2 className="label">Feature flags</h2>
          {flags.filter((f) => !PARENT_FLAG[f.key]).map((f) => (
            <FlagRow
              key={f.key}
              flag={f}
              parts={flags.filter((x) => PARENT_FLAG[x.key] === f.key)}
              onChange={(next) => setFlags((all) => all.map((x) => (x.key === next.key ? next : x)))}
            />
          ))}
        </section>

        {/* AI keys + features */}
        <section className="space-y-3">
          <h2 className="label">AI keys</h2>
          <KeysPanel keys={keys} secrets={secrets ?? []} usage={keyUsage} onChanged={load} />
        </section>

        <section className="space-y-3">
          <h2 className="label">AI features</h2>
          {!aiOn && (
            <p className="text-amber-300 text-sm">The ai_enabled flag is off, so no feature will make AI calls until you turn it on.</p>
          )}
          {features.map((f) => (
            <FeatureRow
              key={f.feature}
              feature={f}
              keys={keys}
              secrets={secrets}
              models={models}
              onModelsChanged={load}
              onChange={(next) => setFeatures((all) => all.map((x) => (x.feature === next.feature ? next : x)))}
            />
          ))}
        </section>

        <section className="space-y-3">
          <h2 className="label">AI models &amp; prices</h2>
          <ModelsPanel models={models} features={features} onChanged={load} />
        </section>

        {/* Daily challenge */}
        <section className="space-y-3">
          <h2 className="label">Daily challenge</h2>
          <ChallengePanel
            challenges={challenges}
            aiOn={aiOn && !!reviewFeature?.enabled}
            models={models}
            reviewModel={reviewFeature?.model}
            onChanged={load}
          />
        </section>

        {/* AI usage */}
        {data && (
          <section className="space-y-3">
            <h2 className="label">AI usage</h2>
            <div className="grid grid-cols-3 gap-2">
              <Tile value={aiOn ? "On" : "Off"} label="AI switch" highlight={aiOn} />
              <Tile value={data.totals.ai_calls_month} label="Calls this month" />
              <Tile value={usd(Number(data.totals.ai_cost_month))} label="Cost this month" />
            </div>
            <BarChart
              title="AI cost per day"
              data={data.daily.map((d) => ({ label: d.day, value: Number(d.ai_cost) }))}
              format={usd}
            />
            <div className="glass !rounded-2xl p-4 overflow-x-auto">
              <p className="text-sm font-bold mb-2">Recent calls</p>
              {data.recent_ai.length === 0 ? (
                <p className="text-white/40 text-sm">No AI calls yet.</p>
              ) : (
                <table className="w-full text-xs tabular-nums">
                  <thead>
                    <tr className="text-white/40 text-left">
                      <th className="font-semibold py-1">When</th>
                      <th className="font-semibold py-1">Feature</th>
                      <th className="font-semibold py-1">Result</th>
                      <th className="font-semibold py-1 text-right">Tokens in/out</th>
                      <th className="font-semibold py-1 text-right">Cost</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.recent_ai.map((r, i) => (
                      <tr key={i} className="border-t border-white/5 align-top">
                        <td className="py-1.5 text-white/60 whitespace-nowrap">{ago(r.created_at)}</td>
                        <td className="py-1.5">
                          {r.feature.replace(/_/g, " ")}
                          {r.model && <span className="block text-white/35">{r.model}</span>}
                        </td>
                        <td className="py-1.5">
                          <StatusChip status={r.status} />
                          {r.error && <span className="block text-white/40 mt-0.5 max-w-[14rem]">{r.error}</span>}
                        </td>
                        <td className="py-1.5 text-right">
                          {r.input_tokens.toLocaleString()} / {r.output_tokens.toLocaleString()}
                        </td>
                        <td className="py-1.5 text-right">{usd(Number(r.cost_usd))}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              <p className="text-[11px] text-white/35 mt-3">
                Costs are estimated from token counts at list prices. Your Anthropic Console has the billed totals.
              </p>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}

function Tile({ value, label, highlight }: { value: React.ReactNode; label: string; highlight?: boolean }) {
  return (
    <div className={`rounded-2xl p-3 border ${highlight ? "bg-zap/10 border-zap/40" : "bg-white/[0.04] border-white/[0.06]"}`}>
      <p className={`text-2xl font-black tabular-nums ${highlight ? "text-zap" : ""}`}>{value}</p>
      <p className="text-[10px] font-bold uppercase tracking-wider text-white/40 mt-0.5">{label}</p>
    </div>
  );
}

function StatusChip({ status }: { status: string }) {
  const style =
    status === "ok" || status === "approved"
      ? "bg-zap/15 text-zap"
      : status === "pending"
      ? "bg-white/10 text-white/70"
      : status === "rejected"
      ? "bg-white/10 text-white/50"
      : "bg-amber-300/15 text-amber-300";
  const label = status.replace(/_/g, " ");
  const icon = status === "ok" || status === "approved" ? "✓ " : status === "pending" ? "• " : status === "rejected" ? "✕ " : "! ";
  return <span className={`chip ${style}`}>{icon}{label}</span>;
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

function FlagSwitch({ flag, onChange }: { flag: Flag; onChange: (f: Flag) => void }) {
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

function Switch({ on, label, onClick, disabled }: { on: boolean; label: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button
      role="switch"
      aria-checked={on}
      aria-label={`${label} ${on ? "on" : "off"}`}
      onClick={onClick}
      disabled={disabled}
      className={`relative w-14 h-8 rounded-full transition-colors flex-shrink-0 disabled:opacity-50 ${
        on ? "bg-zap" : "bg-white/15"
      }`}
    >
      <span className={`absolute top-1 w-6 h-6 rounded-full transition-all ${on ? "left-7 bg-ink" : "left-1 bg-white"}`} />
      <span className="sr-only">{on ? "On" : "Off"}</span>
    </button>
  );
}

function SecretCard({ secret }: { secret: AiSecret }) {
  const [busy, setBusy] = useState(false);
  // A test run from this card; until then, show the saved result.
  const [result, setResult] = useState<{ ok: boolean; note: string; at: string | null } | null>(null);
  const shown =
    result ??
    (secret.last_check_ok == null
      ? null
      : { ok: secret.last_check_ok, note: secret.last_check_note ?? "", at: secret.last_checked_at });

  const test = async () => {
    setBusy(true);
    const { data, error } = await getSupabase().functions.invoke("ai-keys", {
      body: { action: "test", provider: secret.provider },
    });
    setBusy(false);
    setResult(
      error || !data
        ? { ok: false, note: "The test couldn't run", at: null }
        : { ...(data as { ok: boolean; note: string }), at: new Date().toISOString() }
    );
  };

  return (
    <div className="glass !rounded-2xl p-4 space-y-3">
      <div>
        <p className="font-bold truncate">
          Function secret <span className="font-mono text-white/40 text-sm font-normal">{secret.key_hint}</span>{" "}
          <span className="chip bg-white/10 text-white/60 align-middle">{PROVIDER_NAME[secret.provider]}</span>
        </p>
        <p className="text-xs mt-1">
          {!shown ? (
            <span className="chip bg-white/10 text-white/60">• not tested</span>
          ) : shown.ok ? (
            <span className="chip bg-zap/15 text-zap">✓ {shown.note}</span>
          ) : (
            <span className="chip bg-amber-300/15 text-amber-300">! {shown.note}</span>
          )}
          {shown?.at && <span className="text-white/30 ml-2">{ago(shown.at)}</span>}
        </p>
        <p className="text-white/40 text-xs mt-1">Set on the server, so it can&apos;t be changed or deleted here.</p>
      </div>
      <button className="btn-ghost py-2 px-4 text-sm" disabled={busy} onClick={test}>
        {busy ? "Testing…" : "Test"}
      </button>
    </div>
  );
}

function KeysPanel({
  keys,
  secrets,
  usage,
  onChanged,
}: {
  keys: AiKey[];
  secrets: AiSecret[];
  usage: Record<string, { calls: number; cost: number }>;
  onChanged: () => void;
}) {
  const [label, setLabel] = useState("");
  const [secret, setSecret] = useState("");
  const [showSecret, setShowSecret] = useState(false);
  const [pasteError, setPasteError] = useState<string | null>(null);
  const [provider, setProvider] = useState<Provider>("anthropic");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  const run = async (id: string, fn: () => PromiseLike<{ error: { message: string } | null }>) => {
    setBusy(id);
    setError(null);
    const { error } = await fn();
    setBusy(null);
    if (error) setError(error.message);
    onChanged();
  };

  const paste = async () => {
    setPasteError(null);
    try {
      const text = (await readClipboardText()).trim();
      if (text) setSecret(text);
      else setPasteError("There's no text on the clipboard. Copy the key first.");
    } catch {
      setPasteError("Couldn't read the clipboard. Copy the key again, then allow pasting if you're asked.");
    }
  };

  const add = (e: React.FormEvent) => {
    e.preventDefault();
    if (!label.trim() || !secret.trim()) return;
    // Save, then verify right away with a free call to the provider's models list.
    run("add", async () => {
      const supabase = getSupabase();
      const { data: id, error } = await supabase.rpc("admin_add_ai_key", { p_label: label, p_secret: secret, p_provider: provider });
      if (error || !id) return { error };
      setLabel("");
      setSecret("");
      setShowSecret(false);
      const { error: testError } = await supabase.functions.invoke("ai-keys", { body: { action: "test", key_id: id } });
      return { error: testError ? { message: "Saved, but the test couldn't run. Press Test to retry." } : null };
    });
  };

  const envUsage = usage["env"];

  return (
    <div className="space-y-3">
      <p className="text-white/50 text-sm">
        Keys are stored encrypted in Supabase Vault. Only the last 4 characters are ever shown here.
      </p>
      {error && <p className="text-rose-400 text-sm">{error}</p>}

      {keys.map((k) => {
        const u = usage[k.id];
        return (
          <div key={k.id} className={`glass !rounded-2xl p-4 space-y-3 ${k.enabled ? "" : "opacity-60"}`}>
            <div className="flex items-start gap-4">
              <div className="flex-1 min-w-0">
                <p className="font-bold truncate">
                  {k.label} <span className="font-mono text-white/40 text-sm font-normal">{k.key_hint}</span>{" "}
                  <span className="chip bg-white/10 text-white/60 align-middle">{PROVIDER_NAME[k.provider]}</span>
                </p>
                <p className="text-xs mt-1">
                  {k.last_check_ok == null ? (
                    <span className="chip bg-white/10 text-white/60">• not tested</span>
                  ) : k.last_check_ok ? (
                    <span className="chip bg-zap/15 text-zap">✓ {k.last_check_note}</span>
                  ) : (
                    <span className="chip bg-amber-300/15 text-amber-300">! {k.last_check_note}</span>
                  )}
                  {k.last_checked_at && <span className="text-white/30 ml-2">{ago(k.last_checked_at)}</span>}
                </p>
                <p className="text-white/40 text-xs mt-1 tabular-nums">
                  This month: {u?.calls ?? 0} calls · {usd(u?.cost ?? 0)}
                </p>
              </div>
              <Switch
                on={k.enabled}
                label={k.label}
                disabled={!!busy}
                onClick={() => run(k.id, () => getSupabase().from("ai_keys").update({ enabled: !k.enabled }).eq("id", k.id))}
              />
            </div>
            <div className="flex gap-2">
              <button
                className="btn-ghost py-2 px-4 text-sm"
                disabled={!!busy}
                onClick={() => run(k.id, () => getSupabase().functions.invoke("ai-keys", { body: { action: "test", key_id: k.id } }))}
              >
                {busy === k.id ? "Testing…" : "Test"}
              </button>
              {confirmDelete === k.id ? (
                <>
                  <button
                    className="btn py-2 px-4 text-sm bg-rose-500 text-white"
                    disabled={!!busy}
                    onClick={() => run(k.id, () => getSupabase().rpc("admin_delete_ai_key", { p_id: k.id })).then(() => setConfirmDelete(null))}
                  >
                    Delete for good
                  </button>
                  <button className="btn-ghost py-2 px-4 text-sm" onClick={() => setConfirmDelete(null)}>
                    Keep
                  </button>
                </>
              ) : (
                <button className="btn-ghost py-2 px-3 text-sm text-rose-300" onClick={() => setConfirmDelete(k.id)} aria-label={`Delete ${k.label}`}>
                  <FiTrash2 size={14} />
                </button>
              )}
            </div>
          </div>
        );
      })}

      {secrets.map((s) => (
        <SecretCard key={s.provider} secret={s} />
      ))}

      {envUsage && (
        <p className="text-white/40 text-xs tabular-nums">
          Function secrets (ANTHROPIC_API_KEY / OPENAI_API_KEY) this month: {envUsage.calls} calls · {usd(envUsage.cost)}
        </p>
      )}

      <form onSubmit={add} className="glass !rounded-2xl p-4 space-y-3">
        <p className="font-bold text-sm">Add a key</p>
        <div className="flex gap-1 p-1 rounded-xl bg-white/[0.04]">
          {(["anthropic", "openai"] as Provider[]).map((p) => (
            <button
              type="button"
              key={p}
              onClick={() => setProvider(p)}
              className={`flex-1 py-2 rounded-lg text-sm font-bold ${provider === p ? "bg-white/10 text-white" : "text-white/45"}`}
            >
              {PROVIDER_NAME[p]}
            </button>
          ))}
        </div>
        <input
          className="field !text-base"
          placeholder="Label, e.g. Main or Cheap test key"
          value={label}
          maxLength={40}
          onChange={(e) => setLabel(e.target.value)}
        />
        <div className="flex items-center gap-2">
          <input
            className="field !text-base font-mono flex-1 min-w-0"
            type={showSecret ? "text" : "password"}
            aria-label="API key"
            placeholder={provider === "anthropic" ? "sk-ant-…" : "sk-…"}
            value={secret}
            onChange={(e) => setSecret(e.target.value)}
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
          />
          <button
            type="button"
            className="icon-btn shrink-0"
            aria-label={showSecret ? "Hide key" : "Show key"}
            onClick={() => setShowSecret((v) => !v)}
          >
            {showSecret ? <FiEyeOff /> : <FiEye />}
          </button>
          <button type="button" className="icon-btn !w-auto px-4 shrink-0 text-sm font-bold" onClick={paste}>
            Paste
          </button>
        </div>
        {pasteError && <p className="text-amber-300 text-xs">{pasteError}</p>}
        <button type="submit" className="btn-zap w-full py-3" disabled={!label.trim() || !secret.trim() || !!busy}>
          {busy === "add" ? "Saving and testing…" : "Save and test key"}
        </button>
      </form>
    </div>
  );
}

function FeatureRow({
  feature,
  keys,
  secrets,
  models,
  onChange,
  onModelsChanged,
}: {
  feature: AiFeature;
  keys: AiKey[];
  secrets: AiSecret[] | null;
  models: AiModel[];
  onChange: (f: AiFeature) => void;
  onModelsChanged: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const update = async (patch: Partial<Pick<AiFeature, "enabled" | "key_id" | "model">>) => {
    setBusy(true);
    setError(null);
    const { data, error } = await getSupabase()
      .from("ai_features")
      .update(patch)
      .eq("feature", feature.feature)
      .select("feature, label, description, enabled, key_id, model")
      .single();
    setBusy(false);
    if (error) setError(error.message);
    else if (data) onChange(data as AiFeature);
  };

  // A function secret picked before any of its provider's models: saved once a model is chosen.
  const [pendingSecret, setPendingSecret] = useState<Provider | null>(null);
  const selectedKey = pendingSecret ? undefined : keys.find((k) => k.id === feature.key_id);
  const currentModel = models.find((m) => m.model === feature.model);
  // No key_id means the function secret for the model's provider.
  const secretProvider = pendingSecret ?? (feature.key_id ? undefined : currentModel?.provider);
  const provider = selectedKey?.provider ?? secretProvider;
  const secretMissing = !!secretProvider && !!secrets && !secrets.some((s) => s.provider === secretProvider);
  const secretChoices = (["anthropic", "openai"] as Provider[]).filter(
    (p) => p === secretProvider || secrets?.some((s) => s.provider === p)
  );
  // Only the chosen key's provider makes sense.
  const choices = models.filter(
    (m) => (m.selectable || m.model === feature.model) && (!provider || m.provider === provider)
  );

  // Everything the selected key can use, so a model can be picked here directly.
  const [available, setAvailable] = useState<string[]>([]);
  const [listFailed, setListFailed] = useState(false);
  const usableKeyId = selectedKey?.enabled ? selectedKey.id : undefined;
  const usableSecret = secrets?.find((s) => s.provider === secretProvider)?.provider;
  useEffect(() => {
    setAvailable([]);
    setListFailed(false);
    if (!usableKeyId && !usableSecret) return;
    let stale = false; // the key was changed before this list arrived
    getSupabase()
      .functions.invoke("ai-keys", {
        body: { action: "models", ...(usableKeyId ? { key_id: usableKeyId } : { provider: usableSecret }) },
      })
      .then(({ data, error }) => {
        if (stale) return;
        setAvailable((data as { models?: string[] } | null)?.models ?? []);
        setListFailed(!!error);
      });
    return () => {
      stale = true;
    };
  }, [usableKeyId, usableSecret]);
  const extra = available.filter((id) => !models.some((m) => m.model === id));
  const currentValid = choices.some((m) => m.model === feature.model);

  // Picking a model that isn't in AI models & prices yet adds it (prices 0 until set below).
  const pickModel = async (id: string) => {
    if (!id) return;
    if (!models.some((m) => m.model === id) && provider) {
      setBusy(true);
      const { error } = await getSupabase()
        .from("ai_models")
        .insert({ model: id, provider, label: id });
      setBusy(false);
      if (error) return setError(error.message);
      onModelsChanged();
    }
    await update(pendingSecret ? { key_id: null, model: id } : { model: id });
    setPendingSecret(null);
  };

  // value is a key's id, or "secret:<provider>" for a function secret.
  const pickKey = (value: string) => {
    const key = keys.find((k) => k.id === value);
    const nextProvider = key?.provider ?? (value.replace("secret:", "") as Provider);
    const patch: Partial<AiFeature> = { key_id: key?.id ?? null };
    setPendingSecret(null);
    if (currentModel?.provider !== nextProvider) {
      const first = models.find((m) => m.provider === nextProvider && m.selectable);
      // A function secret is chosen through its model's provider, so it needs one.
      if (!first && !key) return setPendingSecret(nextProvider);
      if (first) patch.model = first.model;
    }
    update(patch);
  };

  return (
    <div className="glass !rounded-2xl p-4 space-y-3">
      <div className="flex items-start gap-4">
        <div className="flex-1">
          <p className="font-bold">{feature.label}</p>
          <p className="text-white/50 text-sm mt-1">{feature.description}</p>
        </div>
        <Switch on={feature.enabled} label={feature.label} disabled={busy} onClick={() => update({ enabled: !feature.enabled })} />
      </div>
      <div className="grid sm:grid-cols-2 gap-2">
        <label className="block">
          <span className="label">Key</span>
          <select
            className="field !text-sm !py-2.5"
            value={selectedKey?.id ?? (secretProvider ? `secret:${secretProvider}` : "")}
            disabled={busy}
            onChange={(e) => pickKey(e.target.value)}
          >
            {!selectedKey && !secretProvider && <option value="" disabled>Choose a key…</option>}
            {secretChoices.map((p) => {
              const hint = secrets?.find((s) => s.provider === p)?.key_hint;
              return (
                <option key={p} value={`secret:${p}`}>
                  {PROVIDER_NAME[p]} · Function secret{hint ? ` ${hint}` : secrets ? " (not set)" : ""}
                </option>
              );
            })}
            {keys.map((k) => (
              <option key={k.id} value={k.id}>
                {PROVIDER_NAME[k.provider]} · {k.label} {k.key_hint}{k.enabled ? "" : " (disabled)"}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="label">Model</span>
          <select
            className="field !text-sm !py-2.5"
            value={currentValid ? feature.model : ""}
            disabled={busy}
            onChange={(e) => pickModel(e.target.value)}
          >
            {!currentValid && <option value="">Choose a model…</option>}
            {choices.map((m) => (
              <option key={m.model} value={m.model}>
                {m.label} · {priceText(m)}
              </option>
            ))}
            {extra.length > 0 && (
              <optgroup label="Also available on this key">
                {extra.map((id) => (
                  <option key={id} value={id}>
                    {id}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
        </label>
      </div>
      {currentModel && Number(currentModel.input_usd) === 0 && Number(currentModel.output_usd) === 0 && (
        <p className="text-white/45 text-xs">
          No prices set for {currentModel.label}, so its cost shows as $0. Add them under <b>AI models &amp; prices</b>.
        </p>
      )}
      {currentModel && selectedKey && currentModel.provider !== selectedKey.provider && (
        <p className="text-amber-300 text-xs">
          ! {currentModel.label} is an {PROVIDER_NAME[currentModel.provider]} model but this key is for {PROVIDER_NAME[selectedKey.provider]}, so this feature won&apos;t run until you pick a matching model.
        </p>
      )}
      {pendingSecret && !secretMissing && (
        <p className="text-amber-300 text-xs">Choose a model to finish switching to the {PROVIDER_NAME[pendingSecret]} function secret.</p>
      )}
      {secretMissing && secretProvider && (
        <p className="text-amber-300 text-xs">
          ! No {PROVIDER_NAME[secretProvider]} function secret is set, so this feature can&apos;t make AI calls. Pick another key or add one above.
        </p>
      )}
      {listFailed && (
        <p className="text-amber-300 text-xs">! Couldn&apos;t load this key&apos;s other models. Test the key under AI keys.</p>
      )}
      {selectedKey && !selectedKey.enabled && (
        <p className="text-amber-300 text-xs">! The selected key is disabled, so this feature won&apos;t make AI calls.</p>
      )}
      {error && <p className="text-rose-400 text-xs">{error}</p>}
    </div>
  );
}

function ChallengePanel({
  challenges,
  aiOn,
  models,
  reviewModel,
  onChanged,
}: {
  challenges: Challenge[];
  aiOn: boolean;
  models: AiModel[];
  /** The model picked for reviews under AI features. */
  reviewModel?: string;
  onChanged: () => void;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const today = isoDay(0);
  const tomorrow = isoDay(1);
  const days = [today, tomorrow];
  // Name the model that really did the review. Providers answer with dated
  // names ("gpt-x-2026-01-01"), so match on the longest known prefix.
  const modelName = (id?: string) =>
    (id && [...models].sort((a, b) => b.model.length - a.model.length).find((m) => id.startsWith(m.model))?.label) || id || "AI";

  const invoke = async (date: string, action: "generate" | "review") => {
    setBusy(`${date}:${action}`);
    setError(null);
    const { error } = await getSupabase().functions.invoke("daily-challenge", { body: { date, action } });
    setBusy(null);
    if (error) setError(error.message);
    onChanged();
  };

  const setStatus = async (date: string, status: "approved" | "rejected") => {
    setBusy(`${date}:${status}`);
    const { error } = await getSupabase()
      .from("daily_challenges")
      .update({ status, reviewed_by: "admin" })
      .eq("challenge_date", date);
    setBusy(null);
    if (error) setError(error.message);
    onChanged();
  };

  return (
    <div className="space-y-3">
      <p className="text-white/50 text-sm">
        Drops automatically at 4am Eastern. {aiOn
          ? `${modelName(reviewModel)} reviews 3 letter sets and the most fun clean one goes live. If none is good enough it gets 3 new sets, up to 3 calls.`
          : "AI reviews are off, so the drop publishes the best set by the dictionary checks alone."}{" "}
        The buttons below are manual overrides; each AI review they trigger is an extra, logged call.
      </p>
      {error && <p className="text-rose-400 text-sm">{error}</p>}
      {days.map((date) => {
        const c = challenges.find((x) => x.challenge_date === date);
        const live = c?.status === "approved" && date <= today;
        return (
          <div key={date} className="glass !rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <p className="font-bold">
                {date === today ? "Today" : "Tomorrow"} <span className="text-white/40 font-normal text-sm">· {date}</span>
              </p>
              {c && <StatusChip status={c.status} />}
            </div>

            {c ? (
              <>
                <div className="flex flex-wrap gap-1">
                  {c.letters.slice(0, 7).split("").map((l, i) => (
                    <span key={i} className="ztile w-8 h-8 text-base">{l === "_" ? "★" : l}</span>
                  ))}
                  <span className="self-center text-white/40 text-xs font-mono ml-2 break-all">
                    {c.letters.slice(7, 40)}…
                  </span>
                </div>

                {c.ai_review && (
                  <div className="rounded-xl bg-white/[0.03] border border-white/[0.06] p-3 text-sm space-y-1">
                    {c.ai_review.skipped ? (
                      <p className="text-white/50">No AI review: {c.ai_review.skipped}. Published on the basic checks.</p>
                    ) : c.ai_review.error ? (
                      <p className="text-amber-300">AI review didn&apos;t run: {c.ai_review.error}</p>
                    ) : (
                      <>
                        <p>
                          <span className="font-bold">{modelName(c.ai_review.model)}: {c.ai_review.verdict}</span>
                          {c.ai_review.candidates_reviewed && (
                            <span className="text-white/50"> · picked from {c.ai_review.candidates_reviewed}</span>
                          )}
                          {(c.ai_review.rounds ?? 1) > 1 && (
                            <span className="text-white/50"> · {c.ai_review.rounds} rounds</span>
                          )}
                          {c.ai_review.opening_hand_score != null && (
                            <span className="text-white/50"> · opening hand {c.ai_review.opening_hand_score}/5</span>
                          )}
                        </p>
                        {c.ai_review.fallback === "best-available" && (
                          <p className="text-amber-300 text-xs">None of the sets scored well enough, so this is the best of them.</p>
                        )}
                        {c.ai_review.summary && <p className="text-white/60">{c.ai_review.summary}</p>}
                        {c.ai_review.issues?.map((iss, i) => (
                          <p key={i} className="text-amber-300 text-xs">! {iss.kind}: {iss.detail}</p>
                        ))}
                      </>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap gap-2">
                  {c.status !== "approved" && (
                    <button className="btn-zap py-2.5 px-4 text-sm" disabled={!!busy} onClick={() => setStatus(date, "approved")}>
                      Approve
                    </button>
                  )}
                  {!live && c.status !== "rejected" && (
                    <button className="btn-ghost py-2.5 px-4 text-sm" disabled={!!busy} onClick={() => setStatus(date, "rejected")}>
                      Reject
                    </button>
                  )}
                  {!live && (
                    <button className="btn-ghost py-2.5 px-4 text-sm" disabled={!!busy} onClick={() => invoke(date, "generate")}>
                      {busy === `${date}:generate` ? "Generating…" : "New letters"}
                    </button>
                  )}
                  {aiOn && !live && (
                    <button className="btn-ghost py-2.5 px-4 text-sm" disabled={!!busy} onClick={() => invoke(date, "review")}>
                      {busy === `${date}:review` ? "Reviewing…" : "Review again"}
                    </button>
                  )}
                </div>
              </>
            ) : (
              <button className="btn-grape py-2.5 px-4 text-sm" disabled={!!busy} onClick={() => invoke(date, "generate")}>
                {busy === `${date}:generate` ? "Generating…" : "Generate letters"}
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}

function ModelsPanel({
  models,
  features,
  onChanged,
}: {
  models: AiModel[];
  features: AiFeature[];
  onChanged: () => void;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const inUse = new Set(features.map((f) => f.model));

  const run = async (id: string, fn: () => PromiseLike<{ error: { message: string } | null }>) => {
    setBusy(id);
    setError(null);
    const { error } = await fn();
    setBusy(null);
    if (error) setError(error.message);
    onChanged();
  };

  const setPrice = (m: AiModel, field: "input_usd" | "output_usd" | "cache_read_usd", value: string) => {
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0 || n === Number(m[field])) return;
    run(m.model, () => getSupabase().from("ai_models").update({ [field]: n }).eq("model", m.model));
  };

  return (
    <div className="space-y-3">
      <p className="text-white/50 text-sm">
        Models show up here when you pick them for a feature. Prices are USD per million tokens and only drive the estimated cost column. Providers don&apos;t share prices
        through their API, so copy them from the provider&apos;s pricing page. Exact billed totals are in the provider&apos;s
        dashboard.
      </p>
      {error && <p className="text-rose-400 text-sm">{error}</p>}
      <div className="glass !rounded-2xl p-4 overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-white/40 text-xs">
              <th className="pb-2 font-semibold">Model</th>
              <th className="pb-2 font-semibold">Input</th>
              <th className="pb-2 font-semibold">Output</th>
              <th className="pb-2 font-semibold">Cached</th>
              <th />
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {/* Fallback-only models are priced for logging but not worth showing. */}
            {models.filter((m) => m.selectable).map((m) => (
              <tr key={m.model}>
                <td className="py-2 pr-2">
                  <span className="font-semibold">{m.label}</span>
                  <span className="block text-[11px] text-white/40 font-mono">
                    {PROVIDER_NAME[m.provider]} · {m.model}
                  </span>
                </td>
                {(["input_usd", "output_usd", "cache_read_usd"] as const).map((f) => (
                  <td key={f} className="py-2 pr-2">
                    <input
                      className="field !text-sm !py-1.5 !px-2 w-20 tabular-nums"
                      defaultValue={Number(m[f])}
                      inputMode="decimal"
                      disabled={busy === m.model}
                      onBlur={(e) => setPrice(m, f, e.target.value)}
                      aria-label={`${m.label} ${f}`}
                    />
                  </td>
                ))}
                <td className="py-2 text-right">
                  {!inUse.has(m.model) && (
                    <button
                      className="text-white/30 hover:text-rose-300"
                      disabled={!!busy}
                      onClick={() => run(m.model, () => getSupabase().from("ai_models").delete().eq("model", m.model))}
                      aria-label={`Remove ${m.label}`}
                    >
                      <FiTrash2 size={14} />
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

interface ReportRow {
  user_id: string;
  display_name: string;
  username: string | null;
  icon: string;
  reports: number;
  reasons: string[];
  reported_names: string[];
  details: string[];
  first_at: string;
  banned: boolean;
}

const REASON_LABEL: Record<string, string> = {
  offensive_name: "offensive name",
  harassment: "harassment",
  cheating: "cheating",
  other: "other",
};

/** Open reports, grouped by player. Reset name clears the name and username so the player must pick new ones. */
function ReportsPanel() {
  const [rows, setRows] = useState<ReportRow[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data, error } = await getSupabase().rpc("admin_reports");
    if (error) setError(error.message);
    setRows((data as ReportRow[]) ?? []);
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const act = async (userId: string, action: "dismiss" | "reset_name" | "ban") => {
    setBusy(userId);
    setError(null);
    const { error } = await getSupabase().rpc("admin_moderate", { p_user: userId, p_action: action });
    setBusy(null);
    if (error) setError(error.message);
    load();
  };

  if (rows === null) return <p className="text-white/40 text-sm">Loading…</p>;
  return (
    <div className="space-y-2">
      {error && <p className="text-rose-400 text-sm">{error}</p>}
      {rows.length === 0 && <p className="text-white/40 text-sm">No open reports.</p>}
      {rows.map((r) => (
        <div key={r.user_id} className="glass !rounded-2xl p-4 space-y-2">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8"><PlayerIcon icon={r.icon as never} /></div>
            <div className="flex-1 min-w-0">
              <p className="font-bold truncate">
                {r.display_name} {r.username && <span className="text-white/40 font-normal">@{r.username}</span>}
                {r.banned && <span className="ml-2 text-rose-300 text-xs">banned</span>}
              </p>
              <p className="text-white/45 text-xs">
                {r.reports} report{r.reports === 1 ? "" : "s"} · {r.reasons.map((x) => REASON_LABEL[x] ?? x).join(", ")}
              </p>
            </div>
          </div>
          <p className="text-white/50 text-xs">Reported as: {r.reported_names.join(" · ")}</p>
          {r.details.length > 0 && (
            <ul className="text-white/60 text-xs space-y-1 list-disc pl-4">
              {r.details.slice(0, 5).map((d, i) => (
                <li key={i}>{d}</li>
              ))}
            </ul>
          )}
          <div className="flex gap-2 pt-1">
            <button className="btn-ghost flex-1 py-2 text-xs" disabled={!!busy} onClick={() => act(r.user_id, "dismiss")}>
              Dismiss
            </button>
            <button className="btn-ghost flex-1 py-2 text-xs" disabled={!!busy} onClick={() => act(r.user_id, "reset_name")}>
              Reset name
            </button>
            <button className="btn flex-1 py-2 text-xs bg-rose-500 text-white" disabled={!!busy} onClick={() => act(r.user_id, "ban")}>
              Ban
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
