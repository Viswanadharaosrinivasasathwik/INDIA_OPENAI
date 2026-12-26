"use client";

import { useState } from "react";
import { ArrowLeft, Trophy } from "lucide-react";
import type { MatchDTO } from "@/lib/types";

interface BattingEntry {
  batsman?: { name?: string };
  dismissal_text?: string;
  "dismissal-text"?: string;
  dismissalText?: string;
  r?: number;
  b?: number;
  "4s"?: number;
  "6s"?: number;
  sr?: number;
}

interface BowlingEntry {
  bowler?: { name?: string };
  o?: number;
  r?: number;
  w?: number;
  eco?: number;
}

interface Inning {
  inning?: string;
  batting?: BattingEntry[];
  bowling?: BowlingEntry[];
}

function parseWinner(match: MatchDTO): {
  winner: string;
  margin: string;
  label: string;
} {
  const status = match.externalStatus ?? "";
  const winnerFromStatus = status.match(/^(.+?) won by /i)?.[1];
  const winner = winnerFromStatus ?? match.teamA;
  const wicketMatch = status.match(/won by (\d+) wkts?/i);
  const runMatch = status.match(/won by (\d+) runs?/i);
  if (wicketMatch) {
    return {
      winner,
      margin: `${wicketMatch[1]} wickets`,
      label: `${winner} won by ${wicketMatch[1]} wickets`,
    };
  }
  if (runMatch) {
    return {
      winner,
      margin: `${runMatch[1]} runs`,
      label: `${winner} won by ${runMatch[1]} runs`,
    };
  }
  return {
    winner,
    margin: "Match completed",
    label: status || `${winner} won`,
  };
}

export function CompletedMatchResults({
  match,
  onBack,
}: {
  match: MatchDTO;
  onBack: () => void;
}) {
  const innings = (match.externalScorecard ?? []) as Inning[];
  const [teamIndex, setTeamIndex] = useState(0);
  const winner = parseWinner(match);
  const selected = innings[teamIndex] ?? innings[0];

  return (
    <main className="mx-auto max-w-6xl px-4 py-8">
      <button type="button" onClick={onBack} className="mb-4 inline-flex items-center gap-2 text-sm font-semibold text-slate-600 hover:text-emerald-700">
        <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Match list
      </button>

      <section className="overflow-hidden rounded-3xl bg-gradient-to-br from-pitch-950 via-pitch-900 to-pitch-800 p-6 text-white shadow-lg">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-emerald-200/70">Match result</p>
        <h1 className="mt-2 text-2xl font-extrabold sm:text-3xl">{match.title}</h1>
        <div className="mt-6 flex items-center gap-4 rounded-2xl bg-white/10 p-5">
          <span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-400 text-pitch-950"><Trophy className="h-7 w-7" aria-hidden="true" /></span>
          <div>
            <p className="text-xs uppercase tracking-wide text-emerald-200/70">Winner</p>
            <p className="mt-1 text-2xl font-extrabold">{winner.label}</p>
          </div>
        </div>
      </section>

      <section className="mt-4 grid gap-3 sm:grid-cols-2">
        {(match.externalScore ?? []).map((score, index) => (
          <div key={index} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{String(score.inning ?? `Innings ${index + 1}`)}</p>
            <p className="mt-2 text-3xl font-extrabold text-slate-900">{String(score.r ?? "--")}/{String(score.w ?? "--")}</p>
            <p className="mt-1 text-sm text-slate-500">{String(score.o ?? "--")} overs</p>
          </div>
        ))}
      </section>

      {innings.length > 0 ? (
        <section className="mt-4 rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-200 p-4">
            <h2 className="text-base font-bold text-slate-900">Batting & bowling figures</h2>
            <p className="mt-1 text-xs text-slate-500">Select an innings to view player contributions.</p>
          </div>
          <div className="grid grid-cols-2 gap-1 bg-slate-100 p-1">
            {innings.map((inning, index) => (
              <button key={index} type="button" onClick={() => setTeamIndex(index)} className={`rounded-lg py-2 text-xs font-bold ${teamIndex === index ? "bg-pitch-900 text-white" : "text-slate-600"}`}>
                {inning.inning ?? `Innings ${index + 1}`}
              </button>
            ))}
          </div>
          {selected && (
            <div className="p-4">
              <h3 className="text-sm font-bold text-slate-900">{selected.inning ?? "Selected innings"}</h3>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead><tr className="text-slate-500"><th className="py-2">Batter</th><th>R</th><th>B</th><th>4s</th><th>6s</th><th>SR</th><th>Dismissal</th></tr></thead>
                  <tbody>{(selected.batting ?? []).map((entry, index) => (
                    <tr key={`${entry.batsman?.name ?? "batter"}-${index}`} className="border-t border-slate-100">
                      <td className="py-2 font-semibold text-slate-800">{entry.batsman?.name ?? "Unknown"}</td>
                      <td>{entry.r ?? 0}</td><td>{entry.b ?? 0}</td><td>{entry["4s"] ?? 0}</td><td>{entry["6s"] ?? 0}</td><td>{entry.sr ?? 0}</td><td className="text-slate-500">{entry["dismissal-text"] ?? entry.dismissal_text ?? entry.dismissalText ?? "not out"}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
              <div className="mt-5 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead><tr className="text-slate-500"><th className="py-2">Bowler</th><th>O</th><th>R</th><th>W</th><th>Econ</th></tr></thead>
                  <tbody>{(selected.bowling ?? []).map((entry, index) => (
                    <tr key={`${entry.bowler?.name ?? "bowler"}-${index}`} className="border-t border-slate-100">
                      <td className="py-2 font-semibold text-slate-800">{entry.bowler?.name ?? "Unknown"}</td><td>{entry.o ?? 0}</td><td>{entry.r ?? 0}</td><td>{entry.w ?? 0}</td><td>{entry.eco ?? 0}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            </div>
          )}
        </section>
      ) : (
        <section className="mt-4 rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-500">Detailed batting and bowling figures are not available from the provider for this match.</section>
      )}
    </main>
  );
}
