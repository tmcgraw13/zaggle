import { ago, usd } from "./format";
import type { Dashboard } from "./types";
import { StatusChip } from "./ui";

/** The latest AI calls, newest first. */
export default function AiCallsTable({ calls }: { calls: Dashboard["recent_ai"] }) {
  return (
    <div className="glass !rounded-2xl p-4 overflow-x-auto">
      {calls.length === 0 ? (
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
            {calls.map((r, i) => (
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
  );
}
