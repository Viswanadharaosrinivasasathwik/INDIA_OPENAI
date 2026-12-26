"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, CalendarClock, LogOut, Radio, Trophy, User } from "lucide-react";
import { api } from "@/lib/api";
import type { MatchDTO, PublicUser } from "@/lib/types";
import { CompletedMatchResults } from "./CompletedMatchResults";

function formatDate(value?: string | null): string {
  if (!value) return "Date to be announced";
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "full",
    timeStyle: "short",
  }).format(new Date(value));
}

export function ExternalMatchDetail({
  matchId,
  user,
  onLogout,
}: {
  matchId: string;
  user: PublicUser;
  onLogout: () => void;
}) {
  const router = useRouter();
  const [match, setMatch] = useState<MatchDTO | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const load = () => {
      void api
        .getMatch(matchId)
        .then((res) => {
          if (active) {
            setMatch(res.match);
            setError(null);
          }
        })
        .catch((err) => {
          if (active) setError(err instanceof Error ? err.message : "Unable to load match");
        });
    };
    load();
    const timer = setInterval(load, 30_000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [matchId]);

  const live = match?.status === "live";
  const scheduled = match?.status === "upcoming";

  if (match?.status === "completed") {
    return (
      <div className="min-h-screen bg-slate-50">
        <header className="border-b border-slate-200 bg-white">
          <div className="mx-auto flex max-w-6xl items-center justify-end px-4 py-3">
            <div className="flex items-center gap-2">
              <span className="hidden items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700 sm:inline-flex"><User className="h-3.5 w-3.5" aria-hidden="true" />{user.name}</span>
              <button type="button" onClick={onLogout} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700"><LogOut className="h-3.5 w-3.5" aria-hidden="true" />Log out</button>
            </div>
          </div>
        </header>
        <CompletedMatchResults match={match} onBack={() => router.push("/")} />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-4">
          <button type="button" onClick={() => router.push("/")} className="inline-flex items-center gap-2 text-sm font-semibold text-slate-700 hover:text-emerald-700">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Match list
          </button>
          <div className="flex items-center gap-2">
            <span className="hidden items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700 sm:inline-flex"><User className="h-3.5 w-3.5" aria-hidden="true" />{user.name}</span>
            <button type="button" onClick={onLogout} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700"><LogOut className="h-3.5 w-3.5" aria-hidden="true" />Log out</button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-8">
        {error ? (
          <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">{error}</div>
        ) : !match ? (
          <div className="h-72 animate-pulse rounded-2xl bg-slate-200" />
        ) : (
          <>
            <section className="overflow-hidden rounded-3xl bg-gradient-to-br from-pitch-950 via-pitch-900 to-pitch-800 p-6 text-white shadow-lg">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-xs uppercase tracking-wide text-emerald-200/70">{match.venue}</p>
                  <h1 className="mt-2 text-3xl font-extrabold">{match.title}</h1>
                  <p className="mt-2 text-sm text-emerald-100/80">{match.externalStatus ?? match.status}</p>
                </div>
                <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold uppercase ${live ? "bg-rose-500/20 text-rose-100" : scheduled ? "bg-indigo-500/20 text-indigo-100" : "bg-white/10 text-slate-100"}`}>
                  {live ? <Radio className="h-3.5 w-3.5 animate-pulse" aria-hidden="true" /> : scheduled ? <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" /> : <Trophy className="h-3.5 w-3.5" aria-hidden="true" />}
                  {live ? "Live" : scheduled ? "Scheduled" : "Completed"}
                </span>
              </div>

              {live && match.externalScore?.length ? (
                <div className="mt-8 grid gap-3 sm:grid-cols-2">
                  {match.externalScore.map((score, index) => (
                    <div key={index} className="rounded-2xl bg-white/10 p-4">
                      <p className="text-sm font-semibold text-emerald-100">{String(score.inning ?? `Innings ${index + 1}`)}</p>
                      <p className="mt-2 text-3xl font-extrabold">{String(score.r ?? "--")}/{String(score.w ?? "--")}</p>
                      <p className="mt-1 text-xs text-emerald-100/80">{String(score.o ?? "--")} overs</p>
                    </div>
                  ))}
                </div>
              ) : scheduled ? (
                <div className="mt-8 flex items-center gap-3 rounded-2xl bg-white/10 p-5">
                  <CalendarClock className="h-6 w-6 text-indigo-200" aria-hidden="true" />
                  <div><p className="text-xs uppercase text-indigo-200/70">Scheduled start</p><p className="mt-1 text-lg font-bold">{formatDate(match.scheduledAt)}</p></div>
                </div>
              ) : (
                <div className="mt-8 rounded-2xl bg-white/10 p-5 text-sm text-emerald-100">Match result and final score are available from the live cricket provider.</div>
              )}
            </section>

            <section className="mt-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="text-base font-bold text-slate-900">Match information</h2>
              <dl className="mt-4 grid gap-3 sm:grid-cols-2">
                <div><dt className="text-xs text-slate-500">Teams</dt><dd className="mt-1 font-semibold text-slate-900">{match.teamA} vs {match.teamB}</dd></div>
                <div><dt className="text-xs text-slate-500">Venue</dt><dd className="mt-1 font-semibold text-slate-900">{match.venue}</dd></div>
                <div><dt className="text-xs text-slate-500">Status</dt><dd className="mt-1 font-semibold text-slate-900">{match.externalStatus ?? match.status}</dd></div>
                <div><dt className="text-xs text-slate-500">Provider update</dt><dd className="mt-1 font-semibold text-slate-900">{match.lastSyncedAt ? formatDate(match.lastSyncedAt) : "Not synced"}</dd></div>
              </dl>
            </section>
          </>
        )}
      </main>
    </div>
  );
}
