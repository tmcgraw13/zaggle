"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { FiRefreshCw, FiTrash2 } from "react-icons/fi";
import { useAuth } from "@/components/auth/AuthProvider";
import { getSupabase } from "@/lib/supabase";
import BarChart from "@/components/admin/BarChart";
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
  const [dailyStats, setDailyStats] = useState<DailyStat[]>([]);
  const [keys, setKeys] = useState<AiKey[]>([]);
  const [features, setFeatures] = useState<AiFeature[]>([]);
  const [models, setModels] = useState<AiModel[]>([]);
  const [keyUsage, setKeyUsage] = useState<Record<string, { calls: number; cost: number }>>({});
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const supabase = getSupabase();
    const [dash, fl, ch, ks, fs, ku, ds, ms] = await Promise.all([
      supabase.rpc("admin_dashboard", { days: 30 }),
      supabase.from("feature_flags").select("key, enabled, description, updated_at").order("key"),
      // Letters are hidden from players at the column level; admins read them here.
      supabase.rpc("admin_challenges", { p_since: isoDay(-1) }),
      supabase
        .from("ai_keys")
        .select("id, label, provider, key_hint, enabled, last_checked_at, last_check_ok, last_check_note, created_at")
        .order("created_at"),
      supabase.from("ai_features").select("feature, label, description, enabled, key_id, model").order("feature", { ascending: false }),
      supabase.rpc("admin_ai_key_usage"),
      supabase.rpc("admin_daily_stats", { days: 14 }),
      supabase.from("ai_models").select("*").order("provider").order("label"),
    ]);
    const firstError = [dash, fl, ch, ks, fs, ku, ds, ms].find((r) => r.error)?.error;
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
    setDailyStats((ds.data as DailyStat[]) ?? []);
    setModels((ms.data as AiModel[]) ?? []);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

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

        {/* Feature flags */}
        <section className="space-y-3">
          <h2 className="label">Feature flags</h2>
          {flags.map((f) => (
            <FlagRow key={f.key} flag={f} onChange={(next) => setFlags((all) => all.map((x) => (x.key === next.key ? next : x)))} />
          ))}
        </section>

        {/* AI keys + features */}
        <section className="space-y-3">
          <h2 className="label">AI keys</h2>
          <KeysPanel keys={keys} usage={keyUsage} onChanged={load} />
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
              models={models}
              onModelsChanged={load}
              onChange={(next) => setFeatures((all) => all.map((x) => (x.feature === next.feature ? next : x)))}
            />
          ))}
        </section>

        <section className="space-y-3">
          <h2 className="label">AI models &amp; prices</h2>
          <ModelsPanel models={models} features={features} keys={keys} onChanged={load} />
        </section>

        {/* Daily challenge */}
        <section className="space-y-3">
          <h2 className="label">Daily challenge</h2>
          <ChallengePanel challenges={challenges} aiOn={aiOn} onChanged={load} />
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

function FlagRow({ flag, onChange }: { flag: Flag; onChange: (f: Flag) => void }) {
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
    <div className="glass !rounded-2xl p-4 flex items-start gap-4">
      <div className="flex-1">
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

function KeysPanel({
  keys,
  usage,
  onChanged,
}: {
  keys: AiKey[];
  usage: Record<string, { calls: number; cost: number }>;
  onChanged: () => void;
}) {
  const [label, setLabel] = useState("");
  const [secret, setSecret] = useState("");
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
        <input
          className="field !text-base font-mono"
          type="password"
          placeholder={provider === "anthropic" ? "sk-ant-…" : "sk-…"}
          value={secret}
          onChange={(e) => setSecret(e.target.value)}
          autoComplete="off"
          spellCheck={false}
        />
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
  models,
  onChange,
  onModelsChanged,
}: {
  feature: AiFeature;
  keys: AiKey[];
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

  const selectedKey = keys.find((k) => k.id === feature.key_id);
  const currentModel = models.find((m) => m.model === feature.model);
  // With a key picked, only that provider's models make sense.
  const choices = models.filter(
    (m) => (m.selectable || m.model === feature.model) && (!selectedKey || m.provider === selectedKey.provider)
  );

  // Everything the selected key can use, so a model can be picked here directly.
  const [available, setAvailable] = useState<string[]>([]);
  useEffect(() => {
    setAvailable([]);
    if (!selectedKey?.enabled) return;
    getSupabase()
      .functions.invoke("ai-keys", { body: { action: "models", key_id: selectedKey.id } })
      .then(({ data }) => setAvailable((data as { models?: string[] } | null)?.models ?? []));
  }, [selectedKey?.id, selectedKey?.enabled]);
  const extra = available.filter((id) => !models.some((m) => m.model === id));
  const currentValid = choices.some((m) => m.model === feature.model);

  // Picking a model that isn't in AI models & prices yet adds it (prices 0 until set below).
  const pickModel = async (id: string) => {
    if (!id) return;
    if (!models.some((m) => m.model === id) && selectedKey) {
      setBusy(true);
      const { error } = await getSupabase()
        .from("ai_models")
        .insert({ model: id, provider: selectedKey.provider, label: id });
      setBusy(false);
      if (error) return setError(error.message);
      onModelsChanged();
    }
    update({ model: id });
  };

  const pickKey = (keyId: string) => {
    const key = keys.find((k) => k.id === keyId);
    const patch: Partial<AiFeature> = { key_id: keyId || null };
    if (key && currentModel?.provider !== key.provider) {
      const first = models.find((m) => m.provider === key.provider && m.selectable);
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
            value={feature.key_id ?? ""}
            disabled={busy}
            onChange={(e) => pickKey(e.target.value)}
          >
            <option value="">Function secret (ANTHROPIC_API_KEY / OPENAI_API_KEY)</option>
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
  onChanged,
}: {
  challenges: Challenge[];
  aiOn: boolean;
  onChanged: () => void;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const today = isoDay(0);
  const tomorrow = isoDay(1);
  const days = [today, tomorrow];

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
          ? "One Claude call reviews 3 letter sets and the best clean one goes live."
          : "AI is off, so the drop publishes on the basic checks alone."}{" "}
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
                    <span key={i} className="ztile w-8 h-8 text-base">{l === "_" ? "" : l}</span>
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
                          <span className="font-bold">Claude: {c.ai_review.verdict}</span>
                          {c.ai_review.candidates_reviewed && (
                            <span className="text-white/50"> · picked from {c.ai_review.candidates_reviewed}</span>
                          )}
                          {c.ai_review.opening_hand_score != null && (
                            <span className="text-white/50"> · opening hand {c.ai_review.opening_hand_score}/5</span>
                          )}
                        </p>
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
                  {aiOn && (
                    <button className="btn-ghost py-2.5 px-4 text-sm" disabled={!!busy} onClick={() => invoke(date, "review")}>
                      {busy === `${date}:review` ? "Reviewing…" : "Re-run AI review"}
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
  keys,
  onChanged,
}: {
  models: AiModel[];
  features: AiFeature[];
  keys: AiKey[];
  onChanged: () => void;
}) {
  const [form, setForm] = useState({ provider: "openai" as Provider, model: "", label: "", input: "", output: "", cache: "" });
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const inUse = new Set(features.map((f) => f.model));

  // Offer the models the provider's key can actually use, so IDs don't have to be typed.
  const [available, setAvailable] = useState<Record<string, string[]>>({});
  const providerKey = keys.find((k) => k.provider === form.provider && k.enabled);
  useEffect(() => {
    if (!providerKey || available[form.provider]) return;
    getSupabase()
      .functions.invoke("ai-keys", { body: { action: "models", key_id: providerKey.id } })
      .then(({ data }) => {
        const list = (data as { models?: string[] } | null)?.models;
        if (list) setAvailable((a) => ({ ...a, [form.provider]: list }));
      });
  }, [providerKey, form.provider, available]);
  const suggestions = (available[form.provider] ?? []).filter((id) => !models.some((m) => m.model === id));

  const run = async (id: string, fn: () => PromiseLike<{ error: { message: string } | null }>) => {
    setBusy(id);
    setError(null);
    const { error } = await fn();
    setBusy(null);
    if (error) setError(error.message);
    onChanged();
  };

  const add = (e: React.FormEvent) => {
    e.preventDefault();
    run("add", () =>
      getSupabase().from("ai_models").insert({
        provider: form.provider,
        model: form.model.trim(),
        label: form.label.trim() || form.model.trim(),
        input_usd: Number(form.input) || 0,
        output_usd: Number(form.output) || 0,
        cache_read_usd: Number(form.cache) || 0,
      })
    ).then(() => setForm({ ...form, model: "", label: "", input: "", output: "", cache: "" }));
  };

  const setPrice = (m: AiModel, field: "input_usd" | "output_usd" | "cache_read_usd", value: string) => {
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0 || n === Number(m[field])) return;
    run(m.model, () => getSupabase().from("ai_models").update({ [field]: n }).eq("model", m.model));
  };

  return (
    <div className="space-y-3">
      <p className="text-white/50 text-sm">
        Prices are USD per million tokens and only drive the estimated cost column. Providers don&apos;t share prices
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

      <form onSubmit={add} className="glass !rounded-2xl p-4 space-y-3">
        <p className="font-bold text-sm">Add a model</p>
        <div className="grid grid-cols-2 gap-2">
          <select
            className="field !text-sm !py-2.5"
            value={form.provider}
            onChange={(e) => setForm({ ...form, provider: e.target.value as Provider })}
          >
            <option value="openai">OpenAI</option>
            <option value="anthropic">Anthropic</option>
          </select>
          {suggestions.length > 0 ? (
            <select
              className="field !text-sm !py-2.5 font-mono"
              value={form.model}
              onChange={(e) => setForm({ ...form, model: e.target.value })}
            >
              <option value="">Choose a model…</option>
              {suggestions.map((id) => (
                <option key={id} value={id}>
                  {id}
                </option>
              ))}
            </select>
          ) : (
            <input
              className="field !text-sm !py-2.5 font-mono"
              placeholder={providerKey ? "Loading models…" : "Model ID"}
              value={form.model}
              onChange={(e) => setForm({ ...form, model: e.target.value.trim() })}
              spellCheck={false}
              autoCapitalize="none"
            />
          )}
          <input
            className="field !text-sm !py-2.5 col-span-2"
            placeholder="Display name (optional)"
            value={form.label}
            maxLength={40}
            onChange={(e) => setForm({ ...form, label: e.target.value })}
          />
          <input className="field !text-sm !py-2.5" placeholder="Input $/M" inputMode="decimal" value={form.input} onChange={(e) => setForm({ ...form, input: e.target.value })} />
          <input className="field !text-sm !py-2.5" placeholder="Output $/M" inputMode="decimal" value={form.output} onChange={(e) => setForm({ ...form, output: e.target.value })} />
          <input className="field !text-sm !py-2.5 col-span-2" placeholder="Cached input $/M (optional)" inputMode="decimal" value={form.cache} onChange={(e) => setForm({ ...form, cache: e.target.value })} />
        </div>
        <button type="submit" className="btn-zap w-full py-3" disabled={!form.model || !!busy}>
          {busy === "add" ? "Adding…" : "Add model"}
        </button>
      </form>
    </div>
  );
}
