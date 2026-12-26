"use client";

import { AlertCircle, Sparkles } from "lucide-react";
import { formatDeliveryPill } from "@/lib/api";
import type { BallDTO } from "@/lib/types";

interface BallFeedProps {
  balls: BallDTO[];
  loading: boolean;
  error: string | null;
  onRetry: () => void;
}

export function BallFeed({ balls, loading, error, onRetry }: BallFeedProps) {
  const ordered = [...balls].reverse();

  return (
    <section
      aria-labelledby="ball-feed-heading"
      className="rounded-2xl border border-slate-200 bg-white shadow-sm"
    >
      <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
        <h2 id="ball-feed-heading" className="text-sm font-bold text-slate-900 sm:text-base">
          Ball-by-Ball Commentary
        </h2>
        <span className="tabular-nums text-xs font-medium text-slate-500">
          {ordered.length} ball{ordered.length === 1 ? "" : "s"}
        </span>
      </div>

      {error && ordered.length === 0 ? (
        <div role="alert" className="flex flex-col items-center gap-3 px-4 py-10 text-center">
          <AlertCircle className="h-7 w-7 text-rose-500" aria-hidden="true" />
          <p className="text-sm text-slate-700">{error}</p>
          <button
            type="button"
            onClick={onRetry}
            className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
          >
            Retry connection
          </button>
        </div>
      ) : loading && ordered.length === 0 ? (
        <div className="space-y-3 p-4" aria-label="Loading ball feed">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="flex animate-pulse items-start gap-3">
              <div className="h-9 w-9 shrink-0 rounded-full bg-slate-200" />
              <div className="flex-1 space-y-2">
                <div className="h-3.5 w-32 rounded bg-slate-200" />
                <div className="h-3 w-full rounded bg-slate-100" />
              </div>
            </div>
          ))}
        </div>
      ) : ordered.length === 0 ? (
        <div className="px-4 py-12 text-center">
          <p className="text-sm font-medium text-slate-700">No deliveries yet</p>
          <p className="mt-1 text-xs text-slate-500">
            Live balls will appear here as soon as the simulator bowls.
          </p>
        </div>
      ) : (
        <ol className="max-h-[34rem] divide-y divide-slate-100 overflow-y-auto" aria-label="Recent deliveries">
          {ordered.map((ball) => {
            const pill = formatDeliveryPill(ball);
            const overLabel = `${ball.over - 1}.${ball.isLegal ? ball.ballInOver : Math.max(0, ball.ballInOver - 1)}`;
            return (
              <li
                key={ball.seq}
                className={`flex items-start gap-3 px-4 py-3 transition-colors ${
                  ball.isWicket ? "bg-rose-50/70" : "hover:bg-slate-50/80"
                }`}
              >
                <div className="flex w-10 shrink-0 flex-col items-center gap-1 pt-0.5">
                  <span
                    className={`inline-flex h-8 min-w-8 items-center justify-center rounded-full border px-1.5 tabular-nums text-xs font-bold ${pill.className}`}
                    aria-label={pill.ariaLabel}
                  >
                    {pill.label}
                  </span>
                  <span className="tabular-nums text-[11px] font-medium text-slate-500">
                    {overLabel}
                  </span>
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-slate-900">
                      {ball.bowler} to {ball.batter}
                    </p>
                    <span className="tabular-nums text-[11px] text-slate-400">#{ball.seq}</span>
                  </div>

                  {ball.commentary ? (
                    <p className="mt-1 flex items-start gap-1.5 text-sm leading-relaxed text-slate-700">
                      <Sparkles
                        className="mt-1 h-3.5 w-3.5 shrink-0 text-emerald-600"
                        aria-hidden="true"
                      />
                      <span>{ball.commentary}</span>
                    </p>
                  ) : (
                    <p className="mt-1 text-xs italic text-slate-400">
                      Generating commentary...
                    </p>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
