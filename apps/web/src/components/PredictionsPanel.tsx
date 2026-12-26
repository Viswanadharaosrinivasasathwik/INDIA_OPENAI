"use client";

import { useCallback, useEffect, useState } from "react";
import { Lock, Target } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import type { MatchScoreDTO, PredictionBucket, PredictionDTO, PublicUser } from "@/lib/types";

interface PredictionsPanelProps {
  matchId: string;
  score: MatchScoreDTO | null;
  scoreTick: number;
  user: PublicUser | null;
  token: string | null;
  onRequestAuth: () => void;
}

const BUCKETS: Array<{ value: PredictionBucket; label: string; hint: string }> = [
  { value: "0-5", label: "0–5 runs", hint: "Quiet over" },
  { value: "6-10", label: "6–10 runs", hint: "Par over" },
  { value: "11+", label: "11+ runs", hint: "Big over" },
];

export function PredictionsPanel({
  matchId,
  score,
  scoreTick,
  user,
  token,
  onRequestAuth,
}: PredictionsPanelProps) {
  const [predictions, setPredictions] = useState<PredictionDTO[]>([]);
  const [selectedBucket, setSelectedBucket] = useState<PredictionBucket>("6-10");
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "ok" | "error"; text: string } | null>(null);
  const [loading, setLoading] = useState(false);

  const innings = score?.currentInnings ?? 1;
  const oversLimit = score?.oversLimit ?? 20;
  const legalBalls = score?.legalBalls ?? 0;
  // Next over that has NOT started its first delivery yet:
  const currentOverIndex = Math.floor(legalBalls / 6) + 1;
  const currentOverHasStarted = (score?.currentOverBalls.length ?? 0) > 0;
  const targetOver = currentOverHasStarted ? Math.min(oversLimit, currentOverIndex + 1) : currentOverIndex;
  const lockedForCurrentOver = currentOverHasStarted && currentOverIndex >= oversLimit;

  const alreadyPredicted = Boolean(
    score &&
      predictions.some(
        (p) =>
          p.cycleId === score.cycleId && p.innings === innings && p.over === targetOver
      )
  );

  const loadMine = useCallback(async () => {
    if (!token) {
      setPredictions([]);
      return;
    }
    setLoading(true);
    try {
      const res = await api.getMyPredictions(matchId, token);
      setPredictions(res.predictions);
    } catch {
      // Non-fatal
    } finally {
      setLoading(false);
    }
  }, [matchId, token]);

  useEffect(() => {
    void loadMine();
  }, [loadMine, scoreTick]);

  const handleSubmit = async () => {
    if (!token) {
      onRequestAuth();
      return;
    }
    setFeedback(null);
    setSubmitting(true);
    try {
      const res = await api.submitPrediction(
        matchId,
        { innings, over: targetOver, bucket: selectedBucket },
        token
      );
      setPredictions((prev) => [res.prediction, ...prev]);
      setFeedback({
        type: "ok",
        text: `Locked in "${selectedBucket}" for innings ${innings}, over ${targetOver}!`,
      });
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof ApiError ? err.message : "Failed to submit prediction",
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section
      aria-labelledby="predictions-heading"
      className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 id="predictions-heading" className="flex items-center gap-2 text-sm font-bold text-slate-900 sm:text-base">
          <Target className="h-4 w-4 text-emerald-600" aria-hidden="true" />
          Predict Next Over
        </h2>
        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 tabular-nums text-xs font-semibold text-slate-700">
          Inn {innings} · Over {targetOver}
        </span>
      </div>

      <p className="mt-1 text-xs text-slate-500">
        Exact bucket earns <strong className="text-slate-800">10 pts</strong>, neighbouring earns{" "}
        <strong className="text-slate-800">3 pts</strong>. Locks on the first delivery.
      </p>

      {currentOverHasStarted && (
        <p className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800">
          <Lock className="h-3.5 w-3.5" aria-hidden="true" />
          Over {currentOverIndex} is locked — predicting Over {targetOver}
        </p>
      )}

      <fieldset className="mt-3" disabled={submitting || lockedForCurrentOver || alreadyPredicted}>
        <legend className="sr-only">Choose runs bucket for over {targetOver}</legend>
        <div className="grid grid-cols-3 gap-2">
          {BUCKETS.map((bucket) => {
            const active = selectedBucket === bucket.value;
            return (
              <button
                key={bucket.value}
                type="button"
                onClick={() => setSelectedBucket(bucket.value)}
                aria-pressed={active}
                className={`rounded-xl border px-2 py-2.5 text-center transition ${
                  active
                    ? "border-emerald-600 bg-emerald-50 text-emerald-900 ring-1 ring-emerald-600"
                    : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50"
                } disabled:cursor-not-allowed disabled:opacity-60`}
              >
                <span className="block text-sm font-bold">{bucket.label}</span>
                <span className="block text-[11px] text-slate-500">{bucket.hint}</span>
              </button>
            );
          })}
        </div>
      </fieldset>

      {feedback && (
        <p
          role={feedback.type === "error" ? "alert" : "status"}
          className={`mt-3 rounded-lg px-3 py-2 text-xs font-medium ${
            feedback.type === "ok"
              ? "bg-emerald-50 text-emerald-800"
              : "bg-rose-50 text-rose-700"
          }`}
        >
          {feedback.text}
        </p>
      )}

      <button
        type="button"
        onClick={handleSubmit}
        disabled={submitting || lockedForCurrentOver || alreadyPredicted}
        className="mt-3 w-full rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600"
      >
        {!user
          ? "Sign in to predict"
          : lockedForCurrentOver
            ? "Innings final over locked"
            : alreadyPredicted
              ? `Predicted Over ${targetOver}`
              : submitting
                ? "Submitting..."
                : `Lock in ${selectedBucket} for Over ${targetOver}`}
      </button>

      {user && (
        <div className="mt-4 border-t border-slate-100 pt-3">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Your Picks
          </h3>
          {loading && predictions.length === 0 ? (
            <p className="mt-2 text-xs text-slate-400">Loading your predictions...</p>
          ) : predictions.length === 0 ? (
            <p className="mt-2 text-xs text-slate-500">
              No predictions yet. Pick your first over above!
            </p>
          ) : (
            <ul className="mt-2 max-h-40 space-y-1.5 overflow-y-auto">
              {predictions.slice(0, 8).map((pred) => (
                <li
                  key={pred.id}
                  className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-1.5 text-xs"
                >
                  <span className="font-medium text-slate-800">
                    Inn {pred.innings}, Over {pred.over} ·{" "}
                    <span className="font-bold">{pred.bucket}</span>
                  </span>
                  {pred.status === "scored" ? (
                    <span
                      className={`tabular-nums font-bold ${
                        pred.points === 10
                          ? "text-emerald-700"
                          : pred.points === 3
                            ? "text-amber-700"
                            : "text-slate-500"
                      }`}
                    >
                      {pred.actualRuns} runs · +{pred.points}
                    </span>
                  ) : (
                    <span className="text-slate-500">Pending</span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
