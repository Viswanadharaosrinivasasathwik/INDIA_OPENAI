"use client";

import { Radio, RefreshCw, WifiOff } from "lucide-react";
import { formatDeliveryPill } from "@/lib/api";
import type { ConnectionState, MatchDTO, MatchScoreDTO } from "@/lib/types";

interface ScoreboardProps {
  match: MatchDTO | null;
  score: MatchScoreDTO | null;
  connection: ConnectionState;
  loading: boolean;
  lastSeq: number;
}

function StatusBadge({ connection }: { connection: ConnectionState }) {
  if (connection === "live") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 px-2.5 py-1 text-xs font-semibold uppercase tracking-wide text-emerald-200 ring-1 ring-inset ring-emerald-400/40">
        <Radio className="h-3.5 w-3.5 animate-pulse" aria-hidden="true" />
        Live
      </span>
    );
  }
  if (connection === "offline") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/20 px-2.5 py-1 text-xs font-semibold uppercase tracking-wide text-amber-200 ring-1 ring-inset ring-amber-400/40">
        <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
        Offline
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-500/30 px-2.5 py-1 text-xs font-semibold uppercase tracking-wide text-slate-100 ring-1 ring-inset ring-white/20">
      <RefreshCw className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
      {connection === "reconnecting" ? "Reconnecting" : "Connecting"}
    </span>
  );
}

export function Scoreboard({ match, score, connection, loading, lastSeq }: ScoreboardProps) {
  if (loading && !score) {
    return (
      <section
        aria-label="Live scoreboard loading"
        className="rounded-2xl bg-gradient-to-br from-pitch-950 via-pitch-900 to-pitch-800 p-5 text-white shadow-lg"
      >
        <div className="animate-pulse space-y-4">
          <div className="h-4 w-40 rounded bg-white/15" />
          <div className="h-12 w-56 rounded bg-white/15" />
          <div className="h-6 w-full rounded bg-white/10" />
        </div>
      </section>
    );
  }

  const battingTeam = score?.battingTeam ?? match?.teamA ?? "IND";
  const bowlingTeam = score?.bowlingTeam ?? match?.teamB ?? "AUS";
  const runs = score?.runs ?? 0;
  const wickets = score?.wickets ?? 0;
  const overs = score?.overs ?? "0.0";
  const runRate = score?.runRate ?? 0;
  const currentInnings = score?.currentInnings ?? match?.currentInnings ?? 1;
  const currentOverBalls = score?.currentOverBalls ?? [];

  return (
    <section
      aria-labelledby="scoreboard-heading"
      className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-pitch-950 via-pitch-900 to-emerald-800 p-5 text-white shadow-2xl shadow-emerald-950/20 ring-1 ring-white/10 sm:p-7"
    >
      <div className="pointer-events-none absolute -right-20 -top-24 h-64 w-64 rounded-full bg-emerald-400/15 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-24 left-1/3 h-52 w-52 rounded-full bg-indigo-400/10 blur-3xl" />
      <div className="relative">
        <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 id="scoreboard-heading" className="truncate text-sm font-medium text-emerald-100/90 sm:text-base">
            {match?.title ?? "Live Cricket Match"}
          </h2>
          <p className="truncate text-xs text-emerald-200/70">
            {match?.venue ?? "Match Centre"} · Innings {currentInnings}
          </p>
          </div>
        <StatusBadge connection={connection} />
      </div>

        <div className="mt-4 flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="flex items-baseline gap-2.5">
            <span className="text-lg font-bold tracking-wide text-emerald-300">{battingTeam}</span>
            <span className="tabular-nums text-4xl font-extrabold tracking-tight sm:text-5xl">
              {runs}/{wickets}
            </span>
            </div>
          <p className="mt-1 tabular-nums text-sm text-emerald-100/85">
            Overs <span className="font-semibold text-white">{overs}</span>
            <span className="mx-2 text-white/30">|</span>
            CRR <span className="font-semibold text-white">{runRate.toFixed(2)}</span>
            {score?.target !== null && score?.target !== undefined && (
              <>
                <span className="mx-2 text-white/30">|</span>
                Target <span className="font-semibold text-amber-300">{score.target}</span>
              </>
            )}
          </p>
        </div>

        <div className="text-left text-xs text-emerald-100/80 sm:text-right">
          <p>
            vs <span className="font-semibold text-white">{bowlingTeam}</span>
          </p>
          {score?.recentBatter && (
            <p className="mt-0.5">
              Bat: <span className="font-medium text-white">{score.recentBatter}</span>
            </p>
          )}
          {score?.recentBowler && (
            <p>
              Bowl: <span className="font-medium text-white">{score.recentBowler}</span>
            </p>
          )}
          <p className="mt-1 tabular-nums text-[11px] text-emerald-300/70">seq #{lastSeq}</p>
        </div>
      </div>

        <div className="mt-4 border-t border-white/10 pt-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-emerald-200/80">
            This Over
          </span>
          {currentOverBalls.length === 0 ? (
            <span className="text-xs text-white/60">Waiting for first delivery...</span>
          ) : (
            <ul className="flex flex-wrap items-center gap-1.5" aria-label="Deliveries in current over">
              {currentOverBalls.map((ball) => {
                const pill = formatDeliveryPill(ball);
                return (
                  <li key={ball.seq}>
                    <span
                      className={`inline-flex h-7 min-w-7 items-center justify-center rounded-full border px-1.5 tabular-nums text-xs font-bold shadow-sm ${pill.className}`}
                      aria-label={pill.ariaLabel}
                    >
                      {pill.label}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
          </div>
        </div>
      </div>
    </section>
  );
}
