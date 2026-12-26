"use client";

import { useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Users } from "lucide-react";
import type { MatchStatsDTO } from "@/lib/types";

export function PlayingXI({
  stats,
  loading,
}: {
  stats: MatchStatsDTO | null;
  loading: boolean;
}) {
  const [teamIndex, setTeamIndex] = useState(0);
  const touchStart = useRef<number | null>(null);

  if (loading && !stats) {
    return <div className="h-80 animate-pulse rounded-2xl bg-slate-200" />;
  }
  if (!stats) {
    return <section className="rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-500">Playing XI unavailable.</section>;
  }

  const team = stats.teams[teamIndex]!;
  const switchTeam = (next: number) => setTeamIndex((next + 2) % 2);

  return (
    <section
      aria-labelledby="playing-xi-heading"
      className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
      onTouchStart={(e) => {
        touchStart.current = e.changedTouches[0]?.clientX ?? null;
      }}
      onTouchEnd={(e) => {
        if (touchStart.current === null) return;
        const delta = (e.changedTouches[0]?.clientX ?? touchStart.current) - touchStart.current;
        if (Math.abs(delta) > 55) switchTeam(teamIndex + (delta < 0 ? 1 : -1));
        touchStart.current = null;
      }}
    >
      <div className="flex items-center justify-between border-b border-slate-200 p-4">
        <div>
          <h2 id="playing-xi-heading" className="flex items-center gap-2 text-base font-bold text-slate-900">
            <Users className="h-4 w-4 text-emerald-700" aria-hidden="true" />
            Playing XI
          </h2>
          <p className="mt-1 text-xs text-slate-500">Swipe or use arrows to switch teams</p>
        </div>
        <div className="flex gap-1">
          <button type="button" onClick={() => switchTeam(teamIndex - 1)} aria-label="Previous team" className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50">
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </button>
          <button type="button" onClick={() => switchTeam(teamIndex + 1)} aria-label="Next team" className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50">
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-1 bg-slate-100 p-1">
        {stats.teams.map((entry, index) => (
          <button
            key={entry.team}
            type="button"
            onClick={() => setTeamIndex(index)}
            className={`rounded-lg py-2 text-sm font-bold transition ${teamIndex === index ? "bg-pitch-900 text-white shadow-sm" : "text-slate-600"}`}
          >
            {entry.team}
          </button>
        ))}
      </div>

      <div className="p-4">
        <div className="mb-3 flex items-end justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Selected team</p>
            <p className="text-xl font-extrabold text-slate-900">{team.team}</p>
          </div>
          <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-700">XI players</span>
        </div>
        <ol className="grid gap-2 sm:grid-cols-2">
          {team.playingXI.map((player, index) => {
            const isBowler = team.bowlers.includes(player);
            return (
              <li key={player} className="flex items-center gap-3 rounded-xl border border-slate-200 p-3">
                <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs font-bold text-slate-700">{index + 1}</span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-slate-900">{player}</p>
                  <p className="text-[11px] text-slate-500">{isBowler ? "Bowling all-rounder" : "Batter"}</p>
                </div>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
