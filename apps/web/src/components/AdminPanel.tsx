"use client";

import { useCallback, useEffect, useState } from "react";
import { Activity, Pause, Play, Shield, Zap } from "lucide-react";
import { api, ApiError } from "@/lib/api";

interface AdminPanelProps {
  matchId: string;
  token: string;
}

interface AdminStats {
  connectedFans: number;
  avgDeliveryLatencyMs: number;
  maxDeliveryLatencyMs: number;
  lastSeq: number;
  isSimPaused: boolean;
  simulator: { running: boolean; paused: boolean; intervalMs: number };
}

export function AdminPanel({ matchId, token }: AdminPanelProps) {
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadStats = useCallback(async () => {
    try {
      const res = await api.getAdminStats(matchId, token);
      setStats(res);
      setError(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load admin metrics");
    }
  }, [matchId, token]);

  useEffect(() => {
    void loadStats();
    const timer = setInterval(() => void loadStats(), 5000);
    return () => clearInterval(timer);
  }, [loadStats]);

  const runAction = async (action: "pause" | "resume" | "wicket") => {
    setBusy(true);
    setError(null);
    try {
      await api.simulateAction(matchId, action, token);
      await loadStats();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Action failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section
      aria-labelledby="admin-panel-heading"
      className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4 shadow-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="admin-panel-heading" className="flex items-center gap-2 text-sm font-bold text-amber-950">
          <Shield className="h-4 w-4 text-amber-700" aria-hidden="true" />
          Admin Dashboard
        </h2>
        <span className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-0.5 text-[11px] font-semibold text-amber-900 ring-1 ring-amber-200">
          <Activity className="h-3 w-3 text-emerald-600" aria-hidden="true" />
          {stats?.simulator.paused || stats?.isSimPaused ? "Paused" : "Running"}
        </span>
      </div>

      <div className="mt-3 grid grid-cols-3 gap-2 text-center">
        <div className="rounded-xl bg-white p-2.5 shadow-sm">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
            Connected
          </p>
          <p className="mt-0.5 tabular-nums text-lg font-extrabold text-slate-900">
            {stats?.connectedFans ?? "—"}
          </p>
        </div>
        <div className="rounded-xl bg-white p-2.5 shadow-sm">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
            Avg Latency
          </p>
          <p className="mt-0.5 tabular-nums text-lg font-extrabold text-slate-900">
            {stats ? `${stats.avgDeliveryLatencyMs}ms` : "—"}
          </p>
        </div>
        <div className="rounded-xl bg-white p-2.5 shadow-sm">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
            Max Latency
          </p>
          <p className="mt-0.5 tabular-nums text-lg font-extrabold text-slate-900">
            {stats ? `${stats.maxDeliveryLatencyMs}ms` : "—"}
          </p>
        </div>
      </div>

      {error && (
        <p role="alert" className="mt-2 rounded-lg bg-rose-50 px-2.5 py-1.5 text-xs font-medium text-rose-700">
          {error}
        </p>
      )}

      <div className="mt-3 flex flex-wrap gap-2">
        {stats?.simulator.paused || stats?.isSimPaused ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => void runAction("resume")}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
          >
            <Play className="h-3.5 w-3.5" aria-hidden="true" />
            Resume
          </button>
        ) : (
          <button
            type="button"
            disabled={busy}
            onClick={() => void runAction("pause")}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-900 disabled:opacity-50"
          >
            <Pause className="h-3.5 w-3.5" aria-hidden="true" />
            Pause
          </button>
        )}
        <button
          type="button"
          disabled={busy}
          onClick={() => void runAction("wicket")}
          className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
        >
          <Zap className="h-3.5 w-3.5" aria-hidden="true" />
          Trigger Wicket
        </button>
      </div>
    </section>
  );
}
