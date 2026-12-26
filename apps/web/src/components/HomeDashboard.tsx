"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarClock, ChevronRight, LogOut, Radio, Trophy, User } from "lucide-react";
import { api } from "@/lib/api";
import type { MatchDTO, PublicUser } from "@/lib/types";

function formatScheduledDate(value?: string | null): string {
  if (!value) return "Date to be announced";
  return new Intl.DateTimeFormat(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(value));
}

function MatchCard({ match }: { match: MatchDTO }) {
  const router = useRouter();
  const live = match.status === "live";
  const scheduled = match.status === "upcoming";
  const score = match.score;
  const externalScore = match.externalScore?.[0];

  return (
    <button
      type="button"
      onClick={() =>
        router.push(
          match.status === "completed"
            ? `/match/${encodeURIComponent(match.id)}?view=result`
            : `/match/${encodeURIComponent(match.id)}`
        )
      }
      className="match-panel-enter group w-full overflow-hidden rounded-3xl border border-slate-200/80 bg-white/95 text-left shadow-lg shadow-slate-200/60 transition-all duration-300 hover:-translate-y-1 hover:border-emerald-300 hover:shadow-xl hover:shadow-emerald-100/70"
    >
      <div className={`h-1.5 ${live ? "bg-rose-500" : scheduled ? "bg-indigo-500" : "bg-slate-400"}`} />
      <div className="p-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              {match.venue}
            </p>
            <h2 className="mt-1 text-lg font-extrabold text-slate-900">{match.title}</h2>
          </div>
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold uppercase ${
              live
                ? "bg-rose-50 text-rose-700"
                : scheduled
                  ? "bg-indigo-50 text-indigo-700"
                  : "bg-slate-100 text-slate-600"
            }`}
          >
            {live ? <Radio className="h-3 w-3 animate-pulse" aria-hidden="true" /> : scheduled ? <CalendarClock className="h-3 w-3" aria-hidden="true" /> : <Trophy className="h-3 w-3" aria-hidden="true" />}
            {live ? "Live" : scheduled ? "Scheduled" : "Completed"}
          </span>
        </div>

        {live ? (
          <div className="mt-4 rounded-xl bg-pitch-950 p-4 text-white">
            {externalScore ? (
              <div className="flex items-end justify-between">
                <div>
                  <p className="text-xs text-emerald-200/70">{match.teamA} vs {match.teamB}</p>
                  <p className="mt-1 text-2xl font-extrabold">{String(externalScore.r ?? "--")}/{String(externalScore.w ?? "--")}</p>
                </div>
                <p className="text-xs text-emerald-100/80">{String(externalScore.o ?? "--")} overs</p>
              </div>
            ) : score ? (
              <div className="flex items-end justify-between">
                <div>
                  <p className="text-xs text-emerald-200/70">{score.battingTeam}</p>
                  <p className="mt-1 text-2xl font-extrabold">{score.runs}/{score.wickets}</p>
                </div>
                <p className="text-xs text-emerald-100/80">{score.overs} overs</p>
              </div>
            ) : (
              <p className="text-sm text-emerald-100">Live score is updating...</p>
            )}
          </div>
        ) : scheduled ? (
          <div className="mt-4 flex items-center gap-3 rounded-xl bg-indigo-50 p-4">
            <CalendarClock className="h-5 w-5 text-indigo-700" aria-hidden="true" />
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-indigo-600">Starts</p>
              <p className="text-sm font-bold text-indigo-950">{formatScheduledDate(match.scheduledAt)}</p>
            </div>
          </div>
        ) : (
          <div className="mt-4 rounded-xl bg-slate-50 p-4 text-sm text-slate-600">
            Match completed · Open for full details
          </div>
        )}

        <div className="mt-4 flex items-center justify-between text-sm font-semibold text-emerald-700">
          <span>{live ? "Follow live match" : scheduled ? "View match details" : "View result"}</span>
          <ChevronRight className="h-4 w-4 transition group-hover:translate-x-1" aria-hidden="true" />
        </div>
      </div>
    </button>
  );
}

export function HomeDashboard({
  user,
  onLogout,
}: {
  user: PublicUser;
  onLogout: () => void;
}) {
  const [matches, setMatches] = useState<MatchDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const load = () => {
      void api
        .getMatches()
        .then((res) => {
          if (active) setMatches(res.matches);
        })
        .catch((err) => {
          if (active) setError(err instanceof Error ? err.message : "Unable to load matches");
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    };
    load();
    const timer = setInterval(load, 30_000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  return (
    <div className="min-h-screen bg-[radial-gradient(circle_at_top_left,_rgba(16,185,129,0.12),_transparent_32%),radial-gradient(circle_at_top_right,_rgba(99,102,241,0.10),_transparent_28%),#f8fafc]">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-4">
          <div className="flex items-center gap-2">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-pitch-900 text-xs font-extrabold text-emerald-300">KL</span>
            <h1 className="text-lg font-extrabold text-slate-900">Krikbuzz <span className="text-emerald-700">Live</span></h1>
          </div>
          <div className="flex items-center gap-2">
            <span className="hidden items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700 sm:inline-flex"><User className="h-3.5 w-3.5" aria-hidden="true" />{user.name}</span>
            <button type="button" onClick={onLogout} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"><LogOut className="h-3.5 w-3.5" aria-hidden="true" />Log out</button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-8">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-emerald-700">Match centre</p>
          <h2 className="mt-1 text-3xl font-extrabold text-slate-950">Choose a match to follow</h2>
          <p className="mt-2 max-w-2xl text-sm text-slate-600">Live matches show their current score. Upcoming matches display the scheduled date and time.</p>
        </div>

        {loading ? (
          <div className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-3">{[1, 2, 3].map((i) => <div key={i} className="h-64 animate-pulse rounded-2xl bg-slate-200" />)}</div>
        ) : error ? (
          <div role="alert" className="mt-6 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">{error}</div>
        ) : matches.length === 0 ? (
          <div className="mt-6 rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">No matches are available yet.</div>
        ) : (
          <div className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-3">{matches.map((match) => <MatchCard key={match.id} match={match} />)}</div>
        )}
      </main>
    </div>
  );
}
