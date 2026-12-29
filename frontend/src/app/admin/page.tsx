"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { FiChevronRight, FiRefreshCw } from "react-icons/fi";
import { useAuth } from "@/components/auth/AuthProvider";
import { getSupabase } from "@/lib/supabase";
import AiCallsTable from "@/components/admin/AiCallsTable";
import AiFeatureRow from "@/components/admin/AiFeatureRow";
import AiKeysPanel from "@/components/admin/AiKeysPanel";
import AiModelsPanel from "@/components/admin/AiModelsPanel";
import AvatarRequestsPanel from "@/components/admin/AvatarRequestsPanel";
import BarChart from "@/components/admin/BarChart";
import ChallengePanel from "@/components/admin/ChallengePanel";
import DuelsPanel, { type AdminDuelStats } from "@/components/admin/DuelsPanel";
import FlagsPanel, { FlagGroups } from "@/components/admin/FlagsPanel";
import NotificationsPanel from "@/components/admin/NotificationsPanel";
import ReportsPanel from "@/components/admin/ReportsPanel";
import { ago, isoDay, usd } from "@/components/admin/format";
import {
  PROVIDER_NAME,
  type AiFeature,
  type AiKey,
  type AiModel,
  type AiSecret,
  type Challenge,
  type DailyRetention,
  type DailyStat,
  type Dashboard,
  type Flag,
} from "@/components/admin/types";
import { Section, Tile } from "@/components/admin/ui";
import PlayerIcon from "@/app/room/(game-components)/PlayerIcon";

const TABS = [
  { id: "overview", label: "Overview" },
  { id: "players", label: "Players" },
  { id: "daily", label: "Daily" },
  { id: "duels", label: "Duels" },
  { id: "ai", label: "AI" },
  { id: "alerts", label: "Alerts" },
  { id: "flags", label: "Flags" },
] as const;
type Tab = (typeof TABS)[number]["id"];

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
  return (
    <Suspense fallback={null}>
      <AdminDashboard />
    </Suspense>
  );
}

function Centered({ children }: { children: React.ReactNode }) {
  return <div className="h-full flex flex-col items-center justify-center text-white/60 px-6 text-center">{children}</div>;
}

function AdminDashboard() {
  const requested = useSearchParams().get("tab");
  const tab: Tab = TABS.find((t) => t.id === requested)?.id ?? "overview";
  const scroller = useRef<HTMLDivElement>(null);
  const openTab = (id: Tab) => {
    window.history.replaceState(null, "", `?tab=${id}`); // so a reload or a link opens the same tab
    scroller.current?.scrollTo(0, 0);
  };

  const [data, setData] = useState<Dashboard | null>(null);
  const [flags, setFlags] = useState<Flag[]>([]);
  const [challenges, setChallenges] = useState<Challenge[] | null>(null); // null until known
  const [retention, setRetention] = useState<DailyRetention | null>(null);
  const [dailyStats, setDailyStats] = useState<DailyStat[]>([]);
  const [duels, setDuels] = useState<AdminDuelStats | null>(null);
  const [keys, setKeys] = useState<AiKey[]>([]);
  const [secrets, setSecrets] = useState<AiSecret[] | null>(null); // null until known
  const [features, setFeatures] = useState<AiFeature[]>([]);
  const [models, setModels] = useState<AiModel[]>([]);
  const [keyUsage, setKeyUsage] = useState<Record<string, { calls: number; cost: number }>>({});
  // The reports and avatar panels load themselves and say how many are waiting; null until known.
  const [openReports, setOpenReports] = useState<number | null>(null);
  const [openAvatars, setOpenAvatars] = useState<number | null>(null);
  const [refreshes, setRefreshes] = useState(0);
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
    setChallenges(ch.data as Challenge[] | null);
    setRetention(retentionResult.data as DailyRetention | null);
    setDailyStats((ds.data as DailyStat[]) ?? []);
    setDuels(du.data as AdminDuelStats | null);
    setModels((ms.data as AiModel[]) ?? []);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const refresh = () => {
    load();
    setRefreshes((n) => n + 1);
  };

  const reviewFeature = features.find((f) => f.feature === "daily_challenge_review");
  const aiFlag = flags.find((f) => f.key === "ai_enabled");
  const aiOn = aiFlag?.enabled ?? false;
  const changeFlag = (next: Flag) => setFlags((all) => all.map((x) => (x.key === next.key ? next : x)));
  const today = dailyStats[dailyStats.length - 1];

  // What an admin should act on, each with the tab where they can.
  const todo: { tab: Tab; count: number; text: string }[] = [];
  if (openReports) todo.push({ tab: "players", count: openReports, text: `${openReports} reported player${openReports === 1 ? "" : "s"} to review` });
  if (openAvatars) todo.push({ tab: "players", count: openAvatars, text: `${openAvatars} avatar request${openAvatars === 1 ? "" : "s"} waiting` });
  if (challenges && !challenges.some((c) => c.challenge_date === isoDay(0) && c.status === "approved"))
    todo.push({ tab: "daily", count: 1, text: "Today's challenge isn't live" });
  for (const k of keys)
    if (k.enabled && k.last_check_ok === false) todo.push({ tab: "ai", count: 1, text: `AI key "${k.label}" failed its last test` });
  for (const s of secrets ?? [])
    if (s.last_check_ok === false) todo.push({ tab: "ai", count: 1, text: `${PROVIDER_NAME[s.provider]} function secret failed its last test` });
  const todoKnown = openReports !== null && openAvatars !== null && challenges !== null && !error;

  // Every tab stays mounted, so an avatar being drawn or a half-typed key survives a look at another tab.
  const panel = (id: Tab) => ({ id: `admin-${id}`, hidden: tab !== id, className: "space-y-8" });

  return (
    <div ref={scroller} className="h-full overflow-y-auto no-scrollbar">
      <div className="max-w-3xl mx-auto px-4 pb-16 pt-2">
        <header className="flex items-center justify-between">
          <h1 className="text-2xl font-black">Admin</h1>
          <button onClick={refresh} className="icon-btn" aria-label="Refresh" disabled={loading}>
            <FiRefreshCw size={16} className={loading ? "animate-spin" : ""} />
          </button>
        </header>

        <nav aria-label="Admin sections" className="sticky top-0 z-20 pt-3 mb-6">
          <div className="flex gap-0.5 p-1 rounded-2xl bg-ink-700 shadow-lg">
            {TABS.map((t) => {
              const count = todo.reduce((n, item) => (item.tab === t.id ? n + item.count : n), 0);
              return (
                <button
                  key={t.id}
                  aria-pressed={t.id === tab}
                  aria-controls={`admin-${t.id}`}
                  onClick={() => openTab(t.id)}
                  className={`relative flex-auto py-2.5 px-1 rounded-xl text-[13px] sm:text-sm font-bold transition ${
                    t.id === tab ? "bg-zap text-ink" : "text-white/70"
                  }`}
                >
                  {t.label}
                  {count > 0 && (
                    <span className="absolute -top-1.5 right-0 min-w-[1.125rem] px-1 rounded-full bg-amber-300 text-ink text-[11px] leading-[1.125rem] tabular-nums">
                      {count}
                      <span className="sr-only"> to look at</span>
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </nav>
        {error && <p className="text-rose-400 text-sm mb-4">{error}</p>}

        <div {...panel("overview")}>
          {(todo.length > 0 || todoKnown) && (
            <Section title="Needs attention">
              {todo.length === 0 ? (
                <p className="text-white/50 text-sm">Nothing right now.</p>
              ) : (
                <ul className="space-y-2">
                  {todo.map((item) => (
                    <li key={item.text}>
                      <button
                        onClick={() => openTab(item.tab)}
                        className="w-full flex items-center gap-3 rounded-2xl p-4 text-left text-sm font-bold bg-amber-300/10 border border-amber-300/30"
                      >
                        <span className="flex-1 min-w-0 break-words">{item.text}</span>
                        <FiChevronRight className="flex-shrink-0 text-amber-300" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </Section>
          )}
          {data && (
            <Section title="Growth and activity">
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
            </Section>
          )}
        </div>

        <div {...panel("players")}>
          <Section title="Player reports">
            <ReportsPanel refreshes={refreshes} onCount={setOpenReports} />
          </Section>
          <Section title="Custom avatar requests">
            <AvatarRequestsPanel refreshes={refreshes} onCount={setOpenAvatars} />
          </Section>
          {data && data.recent_players.length > 0 && (
            <Section title="Newest players">
              <ul className="glass !rounded-2xl px-4 py-2 divide-y divide-white/5">
                {data.recent_players.map((p, i) => (
                  <li key={i} className="flex items-center gap-3 py-2">
                    <div className="w-7 h-7"><PlayerIcon icon={p.icon} /></div>
                    <span className="flex-1 font-semibold">{p.display_name}</span>
                    <span className="text-xs text-white/40">{ago(p.created_at)}</span>
                  </li>
                ))}
              </ul>
            </Section>
          )}
        </div>

        <div {...panel("daily")}>
          <Section title="Letters">
            <ChallengePanel
              challenges={challenges ?? []}
              aiOn={aiOn && !!reviewFeature?.enabled}
              models={models}
              reviewModel={reviewFeature?.model}
              onChanged={load}
            />
          </Section>
          {today && (
            <Section title="Who played">
              <div className="grid grid-cols-3 gap-2">
                <Tile value={today.players} label="Played today" />
                <Tile value={today.avg_score} label="Avg score today" />
                <Tile value={today.top_score} label="Top score today" />
              </div>
              <BarChart
                title="Players per challenge"
                data={dailyStats.map((d) => ({ label: d.challenge_date, value: d.players }))}
              />
            </Section>
          )}
          {retention && <Retention stats={retention} />}
        </div>

        <div {...panel("duels")}>
          {duels && (
            <Section title="Live duels in game rooms">
              <div className="grid grid-cols-3 gap-2">
                <Tile value={duels.totals.duels_today} label="Duels today" />
                <Tile value={duels.totals.duels_7d} label="Duels · 7 days" />
                <Tile value={duels.totals.duels} label="Duels · all time" />
                <Tile value={duels.totals.players_7d} label="Players · 7 days" />
                <Tile value={duels.totals.players} label="Players · all time" />
                <Tile value={duels.totals.avg_score_7d} label="Avg score · 7 days" />
              </div>
              <DuelsPanel stats={duels} />
            </Section>
          )}
        </div>

        <div {...panel("ai")}>
          <Section title="AI switch">
            {aiFlag && <FlagsPanel flags={[aiFlag]} onChange={changeFlag} />}
            {aiFlag && !aiOn && <p className="text-amber-300 text-sm">No feature will make AI calls until you turn this on.</p>}
          </Section>
          <Section title="AI features">
            {features.map((f) => (
              <AiFeatureRow
                key={f.feature}
                feature={f}
                keys={keys}
                secrets={secrets}
                models={models}
                onModelsChanged={load}
                onChange={(next) => setFeatures((all) => all.map((x) => (x.feature === next.feature ? next : x)))}
              />
            ))}
          </Section>
          <Section title="AI keys">
            <AiKeysPanel keys={keys} secrets={secrets ?? []} usage={keyUsage} onChanged={load} />
          </Section>
          <Section title="AI models & prices">
            <AiModelsPanel models={models} features={features} onChanged={load} />
          </Section>
          {data && (
            <Section title="AI usage">
              <div className="grid grid-cols-2 gap-2">
                <Tile value={data.totals.ai_calls_month} label="Calls this month" />
                <Tile value={usd(Number(data.totals.ai_cost_month))} label="Cost this month" />
              </div>
              <BarChart
                title="AI cost per day"
                data={data.daily.map((d) => ({ label: d.day, value: Number(d.ai_cost) }))}
                format={usd}
              />
              <AiCallsTable calls={data.recent_ai} />
            </Section>
          )}
        </div>

        <div {...panel("alerts")}>
          <NotificationsPanel flags={flags} onFlag={changeFlag} refreshes={refreshes} />
        </div>

        <div {...panel("flags")}>
          <FlagGroups flags={flags} onChange={changeFlag} />
        </div>
      </div>
    </div>
  );
}

function Retention({ stats: s }: { stats: DailyRetention }) {
  const ratio = (count: number, eligible: number) => eligible ? `${count} / ${eligible}` : "Pending";
  return (
    <Section title="Retention · last 30 days">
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
    </Section>
  );
}
