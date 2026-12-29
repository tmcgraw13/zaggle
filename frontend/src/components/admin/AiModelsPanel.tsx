"use client";

import { useState } from "react";
import { FiTrash2 } from "react-icons/fi";
import { getSupabase } from "@/lib/supabase";
import { PROVIDER_NAME, type AiFeature, type AiModel } from "./types";

export default function AiModelsPanel({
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
