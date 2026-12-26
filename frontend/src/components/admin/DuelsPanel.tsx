import BarChart from "./BarChart";
import PlayerIcon from "@/app/room/(game-components)/PlayerIcon";

/** What admin_duel_stats returns. */
export interface AdminDuelStats {
  totals: {
    duels: number;
    duels_today: number;
    duels_7d: number;
    players: number;
    players_7d: number;
    avg_score_7d: number;
  };
  daily: { day: string; duels: number }[];
  top_players: {
    user_id: string;
    display_name: string;
    icon: string;
    played: number;
    wins: number;
    losses: number;
    ties: number;
    best_score: number;
  }[];
  /** Newest first; players by score, highest first. */
  recent: { id: string; started_at: string; players: { display_name: string; score: number }[] }[];
}

const when = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

/** Live duels across all players: the most active players and the latest results. */
export default function DuelsPanel({ stats }: { stats: AdminDuelStats }) {
  if (stats.totals.duels === 0) {
    return <p className="glass !rounded-2xl p-4 text-sm text-white/50">No duels yet. They show up here after the first round in a game room.</p>;
  }
  return (
    <>
      <BarChart title="Duels per day" data={stats.daily.map((d) => ({ label: d.day, value: d.duels }))} />

      <div className="glass !rounded-2xl p-4 overflow-x-auto">
        <p className="text-sm font-bold mb-2">Most active duelists</p>
        <table className="w-full text-sm tabular-nums">
          <thead>
            <tr className="text-xs text-white/50">
              <th scope="col" className="py-1 text-left font-semibold">Player</th>
              <th scope="col" className="py-1 pl-3 text-right font-semibold">Duels</th>
              <th scope="col" className="py-1 pl-3 text-right font-semibold">Won</th>
              <th scope="col" className="py-1 pl-3 text-right font-semibold">Lost</th>
              <th scope="col" className="py-1 pl-3 text-right font-semibold">Tied</th>
              <th scope="col" className="py-1 pl-3 text-right font-semibold">Best</th>
            </tr>
          </thead>
          <tbody>
            {stats.top_players.map((p) => (
              <tr key={p.user_id} className="border-t border-white/5">
                <th scope="row" className="py-2 text-left font-semibold">
                  <span className="flex items-center gap-2">
                    <span className="w-6 h-6 flex-shrink-0"><PlayerIcon icon={p.icon} /></span>
                    <span className="max-w-[8rem] truncate sm:max-w-none">{p.display_name}</span>
                  </span>
                </th>
                <td className="py-2 pl-3 text-right font-bold">{p.played}</td>
                <td className="py-2 pl-3 text-right">{p.wins}</td>
                <td className="py-2 pl-3 text-right">{p.losses}</td>
                <td className="py-2 pl-3 text-right">{p.ties}</td>
                <td className="py-2 pl-3 text-right">{p.best_score}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="glass !rounded-2xl p-4">
        <p className="text-sm font-bold mb-2">Recent duels</p>
        <ul className="divide-y divide-white/5">
          {stats.recent.map((d) => (
            <li key={d.id} className="flex items-baseline justify-between gap-3 py-2 text-sm">
              <span className="min-w-0 break-words">
                {d.players.map((p, i) => (
                  <span key={i} className={p.score === d.players[0].score ? "font-bold" : "text-white/60"}>
                    {i > 0 && <span className="font-normal text-white/40"> · </span>}
                    {p.display_name} <span className="tabular-nums">{p.score}</span>
                  </span>
                ))}
              </span>
              <span className="flex-shrink-0 text-xs text-white/45">{when(d.started_at)}</span>
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}
