"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertCircle, Trophy } from "lucide-react";
import { api } from "@/lib/api";
import type { LeaderboardEntryDTO } from "@/lib/types";

interface LeaderboardPanelProps {
  matchId: string;
  scoreTick: number;
  currentUserId?: string;
}

export function LeaderboardPanel({
  matchId,
  scoreTick,
  currentUserId,
}: LeaderboardPanelProps) {
  const [entries, setEntries] = useState<LeaderboardEntryDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await api.getLeaderboard(matchId);
      setEntries(res.leaderboard);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load leaderboard");
    } finally {
      setLoading(false);
    }
  }, [matchId]);

  useEffect(() => {
    void load();
  }, [load, scoreTick]);

  return (
    <section
      aria-labelledby="leaderboard-heading"
      className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
    >
      <div className="flex items-center justify-between">
        <h2 id="leaderboard-heading" className="flex items-center gap-2 text-sm font-bold text-slate-900 sm:text-base">
          <Trophy className="h-4 w-4 text-amber-500" aria-hidden="true" />
          Live Leaderboard
        </h2>
        <span className="text-xs text-slate-500">{entries.length} ranked</span>
      </div>

      {error ? (
        <div role="alert" className="mt-3 flex items-center gap-2 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void load()}
            className="ml-auto font-semibold underline"
          >
            Retry
          </button>
        </div>
      ) : loading ? (
        <div className="mt-3 space-y-2" aria-label="Loading leaderboard">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-9 animate-pulse rounded-lg bg-slate-100" />
          ))}
        </div>
      ) : entries.length === 0 ? (
        <p className="mt-4 rounded-xl bg-slate-50 px-3 py-6 text-center text-xs text-slate-500">
          No scored predictions yet. Make a pick before the next over starts!
        </p>
      ) : (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <caption className="sr-only">Fan prediction leaderboard</caption>
            <thead>
              <tr className="border-b border-slate-100 text-[11px] uppercase tracking-wide text-slate-500">
                <th scope="col" className="pb-2 pr-2">#</th>
                <th scope="col" className="pb-2 pr-2">Fan</th>
                <th scope="col" className="pb-2 text-right">Exact</th>
                <th scope="col" className="pb-2 pl-2 text-right">Pts</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {entries.map((entry) => {
                const isMe = entry.userId === currentUserId;
                return (
                  <tr
                    key={entry.userId}
                    className={isMe ? "bg-emerald-50 font-semibold text-emerald-950" : "text-slate-700"}
                  >
                    <td className="py-2 pr-2 tabular-nums font-bold">{entry.rank}</td>
                    <td className="py-2 pr-2">
                      {entry.name}
                      {isMe && <span className="ml-1 text-[10px] uppercase text-emerald-700">(you)</span>}
                    </td>
                    <td className="py-2 text-right tabular-nums text-slate-500">
                      {entry.correctCount}
                    </td>
                    <td className="py-2 pl-2 text-right tabular-nums font-bold text-slate-900">
                      {entry.points}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
