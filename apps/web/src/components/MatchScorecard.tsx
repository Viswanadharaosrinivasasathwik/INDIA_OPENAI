"use client";

import { useState } from "react";
import { BarChart3 } from "lucide-react";
import type { InningsStat, MatchStatsDTO } from "@/lib/types";

function TeamInnings({ innings }: { innings: InningsStat | undefined }) {
  if (!innings) {
    return <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500">Awaiting this team&apos;s innings.</p>;
  }
  return (
    <div className="grid grid-cols-3 gap-2 rounded-xl bg-pitch-950 p-4 text-white">
      <div><p className="text-[10px] uppercase text-emerald-200/70">Score</p><p className="text-2xl font-extrabold">{innings.runs}/{innings.wickets}</p></div>
      <div><p className="text-[10px] uppercase text-emerald-200/70">Overs</p><p className="text-xl font-bold">{innings.overs}</p></div>
      <div><p className="text-[10px] uppercase text-emerald-200/70">Run rate</p><p className="text-xl font-bold">{innings.runRate.toFixed(2)}</p></div>
    </div>
  );
}

export function MatchScorecard({
  stats,
  loading,
}: {
  stats: MatchStatsDTO | null;
  loading: boolean;
}) {
  const [teamIndex, setTeamIndex] = useState(0);
  const [side, setSide] = useState<"batting" | "bowling">("batting");

  if (loading && !stats) {
    return <div className="h-96 animate-pulse rounded-2xl bg-slate-200" />;
  }
  if (!stats) {
    return <section className="rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-500">Scorecard unavailable.</section>;
  }

  const team = stats.teams[teamIndex]!;
  const battingInnings = team.innings[0];
  const bowlingInnings = stats.innings.find((entry) => entry.bowlingTeam === team.team);

  return (
    <section aria-labelledby="scorecard-heading" className="rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="border-b border-slate-200 p-4">
        <h2 id="scorecard-heading" className="flex items-center gap-2 text-base font-bold text-slate-900">
          <BarChart3 className="h-4 w-4 text-emerald-700" aria-hidden="true" />
          Total Match Scorecard
        </h2>
        <p className="mt-1 text-xs text-slate-500">{stats.result}</p>
      </div>

      <div className="grid grid-cols-2 gap-1 bg-slate-100 p-1">
        {stats.teams.map((entry, index) => (
          <button key={entry.team} type="button" onClick={() => setTeamIndex(index)} className={`rounded-lg py-2 text-sm font-bold ${teamIndex === index ? "bg-pitch-900 text-white" : "text-slate-600"}`}>
            {entry.team}
          </button>
        ))}
      </div>

      <div className="p-4">
        <div className="mb-3 grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1">
          <button type="button" onClick={() => setSide("batting")} className={`rounded-lg py-2 text-xs font-bold ${side === "batting" ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"}`}>Batting score</button>
          <button type="button" onClick={() => setSide("bowling")} className={`rounded-lg py-2 text-xs font-bold ${side === "bowling" ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"}`}>Bowling score</button>
        </div>

        <p className="mb-2 text-sm font-bold text-slate-900">{team.team} · {side === "batting" ? "Batting" : "Bowling"}</p>
        {side === "batting" ? (
          <>
            <TeamInnings innings={battingInnings} />
            {battingInnings && (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead><tr className="text-slate-500"><th className="py-2">Batter</th><th>R</th><th>B</th><th>4s</th><th>6s</th><th>Status</th></tr></thead>
                  <tbody>{battingInnings.batting.map((batter) => (
                    <tr key={batter.name} className="border-t border-slate-100"><td className="py-2 font-semibold text-slate-800">{batter.name}</td><td>{batter.runs}</td><td>{batter.balls}</td><td>{batter.fours}</td><td>{batter.sixes}</td><td className="text-slate-500">{batter.dismissed ? batter.dismissal : "not out"}</td></tr>
                  ))}</tbody>
                </table>
              </div>
            )}
          </>
        ) : (
          <>
            {bowlingInnings && (
              <>
                <div className="grid grid-cols-3 gap-2 rounded-xl bg-pitch-950 p-4 text-white">
                  <div><p className="text-[10px] uppercase text-emerald-200/70">Runs conceded</p><p className="text-xl font-bold">{bowlingInnings.bowling.reduce((sum, b) => sum + b.runs, 0)}</p></div>
                  <div><p className="text-[10px] uppercase text-emerald-200/70">Wickets</p><p className="text-xl font-bold">{bowlingInnings.bowling.reduce((sum, b) => sum + b.wickets, 0)}</p></div>
                  <div><p className="text-[10px] uppercase text-emerald-200/70">Overs bowled</p><p className="text-xl font-bold">{bowlingInnings.overs}</p></div>
                </div>
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead><tr className="text-slate-500"><th className="py-2">Bowler</th><th>O</th><th>R</th><th>W</th><th>Econ</th></tr></thead>
                    <tbody>{bowlingInnings.bowling.map((bowler) => (
                      <tr key={bowler.name} className="border-t border-slate-100"><td className="py-2 font-semibold text-slate-800">{bowler.name}</td><td>{bowler.overs}</td><td>{bowler.runs}</td><td>{bowler.wickets}</td><td>{bowler.economy.toFixed(2)}</td></tr>
                    ))}</tbody>
                  </table>
                </div>
              </>
            )}
          </>
        )}
      </div>
    </section>
  );
}
