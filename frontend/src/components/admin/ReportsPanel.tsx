"use client";

import { useCallback, useEffect, useState } from "react";
import PlayerIcon from "@/app/room/(game-components)/PlayerIcon";
import { getSupabase } from "@/lib/supabase";
import type { QueueProps } from "./types";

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
export default function ReportsPanel({ refreshes, onCount }: QueueProps) {
  const [rows, setRows] = useState<ReportRow[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data, error } = await getSupabase().rpc("admin_reports");
    if (error) {
      setError(error.message);
      return setRows((shown) => shown ?? []);
    }
    const next = (data as ReportRow[]) ?? [];
    setRows(next);
    onCount(next.length);
  }, [onCount]);
  useEffect(() => {
    setError(null);
    load();
  }, [load, refreshes]);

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
