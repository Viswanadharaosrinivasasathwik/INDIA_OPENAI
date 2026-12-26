import { Sparkles, Trophy } from "lucide-react";
import type { MatchStatsDTO } from "@/lib/types";

export function MatchWinPrediction({
  stats,
  loading,
}: {
  stats: MatchStatsDTO | null;
  loading: boolean;
}) {
  if (loading && !stats) {
    return <div className="h-56 animate-pulse rounded-2xl bg-slate-200" />;
  }
  if (!stats) {
    return (
      <section className="rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-500">
        Match win prediction is unavailable.
      </section>
    );
  }

  const prediction = stats.winPrediction;
  const teamA = stats.teams[0];
  const teamB = stats.teams[1];
  const teamAWidth = prediction.teamAProbability;

  return (
    <section
      aria-labelledby="win-prediction-heading"
      className="rounded-2xl border border-indigo-200 bg-gradient-to-br from-indigo-50 to-white p-5 shadow-sm"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 id="win-prediction-heading" className="flex items-center gap-2 text-base font-bold text-slate-900">
            <Sparkles className="h-4 w-4 text-indigo-600" aria-hidden="true" />
            Match Win Prediction
          </h2>
          <p className="mt-1 text-xs text-slate-500">Live projection from current score and chase equation</p>
        </div>
        <span className="rounded-full bg-indigo-100 px-2.5 py-1 text-xs font-bold text-indigo-700">
          {prediction.confidence.toFixed(0)}% confidence
        </span>
      </div>

      <div className="mt-5 flex items-center justify-center gap-3 rounded-xl bg-white p-4 shadow-sm ring-1 ring-indigo-100">
        <Trophy className="h-7 w-7 text-amber-500" aria-hidden="true" />
        <div className="text-center">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Projected winner</p>
          <p className="mt-1 text-2xl font-extrabold text-slate-900">{prediction.predictedTeam}</p>
        </div>
      </div>

      <div className="mt-5">
        <div className="mb-2 flex justify-between text-xs font-bold text-slate-700">
          <span>{teamA.team} {prediction.teamAProbability.toFixed(1)}%</span>
          <span>{teamB.team} {prediction.teamBProbability.toFixed(1)}%</span>
        </div>
        <div
          className="flex h-3 overflow-hidden rounded-full bg-slate-200"
          role="img"
          aria-label={`${teamA.team} ${prediction.teamAProbability.toFixed(1)} percent, ${teamB.team} ${prediction.teamBProbability.toFixed(1)} percent`}
        >
          <span className="bg-indigo-600" style={{ width: `${teamAWidth}%` }} />
          <span className="bg-emerald-600" style={{ width: `${100 - teamAWidth}%` }} />
        </div>
      </div>

      <p className="mt-4 rounded-xl bg-indigo-50 p-3 text-sm leading-relaxed text-indigo-950">
        {prediction.summary}
      </p>
      <p className="mt-2 text-[11px] leading-relaxed text-slate-500">
        Projection is informational and updates as the current match progresses.
      </p>
    </section>
  );
}
