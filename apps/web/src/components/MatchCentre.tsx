"use client";

import { useEffect, useState, type KeyboardEvent } from "react";
import { ArrowLeft, BarChart3, Bell, BellOff, LogOut, MessageCircle, Radio, Sparkles, Target, Trophy, User, Users, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api";
import { useLiveMatch } from "@/hooks/useLiveMatch";
import type { PublicUser } from "@/lib/types";
import { Scoreboard } from "./Scoreboard";
import { BallFeed } from "./BallFeed";
import { PredictionsPanel } from "./PredictionsPanel";
import { LeaderboardPanel } from "./LeaderboardPanel";
import { ChatPanel } from "./ChatPanel";
import { AskPanel } from "./AskPanel";
import { AuthGate } from "./AuthGate";
import { AdminPanel } from "./AdminPanel";
import { MatchWinPrediction } from "./MatchWinPrediction";
import { PlayingXI } from "./PlayingXI";
import { MatchScorecard } from "./MatchScorecard";
import type { MatchStatsDTO } from "@/lib/types";

type MobileTab = "feed" | "predict" | "chat" | "ask" | "board" | "win" | "xi" | "score";

const MOBILE_TABS: Array<{ id: MobileTab; label: string; icon: typeof Radio }> = [
  { id: "feed", label: "Feed", icon: Radio },
  { id: "predict", label: "Predict", icon: Target },
  { id: "chat", label: "Chat", icon: MessageCircle },
  { id: "ask", label: "Ask", icon: Sparkles },
  { id: "board", label: "Board", icon: Trophy },
  { id: "win", label: "Win", icon: Sparkles },
  { id: "xi", label: "XI", icon: Users },
  { id: "score", label: "Score", icon: BarChart3 },
];

interface AuthenticatedMatchCentreProps {
  matchId: string;
  token: string;
  user: PublicUser;
  onLogout: () => void;
}

function AuthenticatedMatchCentre({
  matchId,
  token,
  user,
  onLogout,
}: AuthenticatedMatchCentreProps) {
  const router = useRouter();
  const {
    match,
    score,
    balls,
    chatMessages,
    connection,
    loading,
    error,
    lastSeq,
    scoreTick,
    lastAnnouncement,
    inningsSummary,
    catchUpSince,
    dismissCatchUp,
    wicketAlertsEnabled,
    setWicketAlertsEnabled,
    retry,
  } = useLiveMatch(matchId);

  const [activeTab, setActiveTab] = useState<MobileTab>("feed");
  const [catchUpSummary, setCatchUpSummary] = useState<string | null>(null);
  const [stats, setStats] = useState<MatchStatsDTO | null>(null);
  const [statsLoading, setStatsLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setStatsLoading(true);
    void api
      .getMatchStats(matchId)
      .then((res) => {
        if (active) setStats(res.stats);
      })
      .finally(() => {
        if (active) setStatsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [matchId, lastSeq]);

  // Register lightweight PWA service worker for offline shell support.
  useEffect(() => {
    if (typeof navigator !== "undefined" && "serviceWorker" in navigator) {
      void navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    }
  }, []);

  // Load "What did I miss?" grounded summary when catching up on missed balls.
  useEffect(() => {
    if (catchUpSince === null || catchUpSince <= 0) return;
    void api
      .getCatchUp(matchId, catchUpSince)
      .then((res) => {
        if (res.ballsCount > 0) setCatchUpSummary(res.summary);
      })
      .catch(() => undefined);
  }, [matchId, catchUpSince]);

  const toggleWicketAlerts = async () => {
    if (wicketAlertsEnabled) {
      setWicketAlertsEnabled(false);
      return;
    }
    if (typeof Notification === "undefined") return;
    const permission =
      Notification.permission === "granted"
        ? "granted"
        : await Notification.requestPermission();
    if (permission === "granted") {
      setWicketAlertsEnabled(true);
    }
  };

  const handleTabKeyDown = (e: KeyboardEvent<HTMLButtonElement>, idx: number) => {
    let nextIdx = idx;
    if (e.key === "ArrowRight") nextIdx = (idx + 1) % MOBILE_TABS.length;
    else if (e.key === "ArrowLeft") nextIdx = (idx - 1 + MOBILE_TABS.length) % MOBILE_TABS.length;
    else if (e.key === "Home") nextIdx = 0;
    else if (e.key === "End") nextIdx = MOBILE_TABS.length - 1;
    else return;

    e.preventDefault();
    const nextTab = MOBILE_TABS[nextIdx]!;
    setActiveTab(nextTab.id);
    document.getElementById(`tab-${nextTab.id}`)?.focus();
  };

  return (
    <div className="min-h-screen bg-[radial-gradient(circle_at_top_left,_rgba(16,185,129,0.10),_transparent_35%),radial-gradient(circle_at_top_right,_rgba(99,102,241,0.08),_transparent_30%),#f8fafc]">
      <header className="sticky top-0 z-30 border-b border-slate-200/70 bg-white/80 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3">
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              onClick={() => router.push("/")}
              className="group inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 shadow-sm transition hover:-translate-y-0.5 hover:border-emerald-300 hover:text-emerald-700 hover:shadow-md"
              aria-label="Back to match list"
            >
              <ArrowLeft className="h-4 w-4 transition group-hover:-translate-x-0.5" aria-hidden="true" />
              <span className="hidden sm:inline">Matches</span>
            </button>
            <div className="hidden items-center gap-2 sm:flex">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-pitch-900 to-emerald-700 text-xs font-extrabold text-emerald-300 shadow-md">
                KL
              </span>
              <h1 className="text-base font-extrabold tracking-tight text-slate-900">
                Krikbuzz <span className="text-emerald-700">Live</span>
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void toggleWicketAlerts()}
              aria-pressed={wicketAlertsEnabled}
              aria-label={wicketAlertsEnabled ? "Disable wicket alerts" : "Enable wicket alerts"}
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                wicketAlertsEnabled
                  ? "border-rose-200 bg-rose-50 text-rose-700"
                  : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
              }`}
            >
              {wicketAlertsEnabled ? (
                <Bell className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <BellOff className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span className="hidden sm:inline">
                {wicketAlertsEnabled ? "Alerts on" : "Alerts"}
              </span>
            </button>
            <>
              <span className="hidden items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-800 sm:inline-flex">
                <User className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                {user.name}
                {user.role === "admin" && (
                  <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-amber-800">
                    Admin
                  </span>
                )}
              </span>
              <button
                type="button"
                onClick={onLogout}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Log out</span>
              </button>
            </>
          </div>
        </div>
      </header>

      {/* Screen-reader live region for key match events */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {lastAnnouncement}
      </div>

      <main id="main-content" className="mx-auto max-w-7xl space-y-5 px-4 py-5 sm:py-8">
        <Scoreboard
          match={match}
          score={score}
          connection={connection}
          loading={loading}
          lastSeq={lastSeq}
        />

        {catchUpSummary && (
          <aside
            aria-label="What did I miss summary"
            className="flex items-start justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs text-emerald-950 shadow-sm"
          >
            <div>
              <p className="font-bold uppercase tracking-wide text-emerald-800">
                What did I miss?
              </p>
              <p className="mt-1 text-sm leading-snug">{catchUpSummary}</p>
            </div>
            <button
              type="button"
              onClick={() => {
                setCatchUpSummary(null);
                dismissCatchUp();
              }}
              aria-label="Dismiss catch-up summary"
              className="rounded-lg p-1 text-emerald-700 hover:bg-emerald-100"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </aside>
        )}

        {inningsSummary && (
          <section
            aria-label={`Innings ${inningsSummary.innings} summary`}
            className="rounded-2xl border border-indigo-200 bg-indigo-50/70 p-4 shadow-sm"
          >
            <h2 className="text-sm font-bold text-indigo-950">
              Innings {inningsSummary.innings} AI Summary
            </h2>
            <p className="mt-1 text-sm text-indigo-900">{inningsSummary.summary}</p>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-indigo-900/90">
              {inningsSummary.highlights.map((h, i) => (
                <li key={i}>{h}</li>
              ))}
            </ul>
          </section>
        )}

        {user?.role === "admin" && token && (
          <AdminPanel matchId={matchId} token={token} />
        )}

        {/* Mobile tab navigation */}
        <nav aria-label="Match centre sections" className="lg:hidden">
          <div
            role="tablist"
            aria-label="Match centre panels"
            className="grid grid-cols-8 gap-1 overflow-x-auto rounded-2xl border border-white/80 bg-white/90 p-1.5 shadow-lg shadow-slate-200/50 backdrop-blur"
          >
            {MOBILE_TABS.map((tab, idx) => {
              const Icon = tab.icon;
              const selected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  id={`tab-${tab.id}`}
                  role="tab"
                  type="button"
                  aria-selected={selected}
                  aria-controls={`panel-${tab.id}`}
                  tabIndex={selected ? 0 : -1}
                  onClick={() => setActiveTab(tab.id)}
                  onKeyDown={(e) => handleTabKeyDown(e, idx)}
                  className={`flex flex-col items-center justify-center gap-0.5 rounded-xl py-2.5 text-[11px] font-semibold transition-all ${
                    selected
                      ? "bg-gradient-to-br from-pitch-900 to-emerald-700 text-white shadow-md"
                      : "text-slate-600 hover:-translate-y-0.5 hover:bg-slate-50"
                  }`}
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </nav>

        {/* Mobile active tabpanel */}
        <div className="lg:hidden">
          <div
            id="panel-feed"
            role="tabpanel"
            aria-labelledby="tab-feed"
            hidden={activeTab !== "feed"}
          >
            <BallFeed balls={balls} loading={loading} error={error} onRetry={retry} />
          </div>
          <div
            id="panel-predict"
            role="tabpanel"
            aria-labelledby="tab-predict"
            hidden={activeTab !== "predict"}
          >
            <PredictionsPanel
              matchId={matchId}
              score={score}
              scoreTick={scoreTick}
              user={user}
              token={token}
              onRequestAuth={() => undefined}
            />
          </div>
          <div
            id="panel-chat"
            role="tabpanel"
            aria-labelledby="tab-chat"
            hidden={activeTab !== "chat"}
          >
            <ChatPanel
              matchId={matchId}
              messages={chatMessages}
              user={user}
              token={token}
              onRequestAuth={() => undefined}
            />
          </div>
          <div
            id="panel-ask"
            role="tabpanel"
            aria-labelledby="tab-ask"
            hidden={activeTab !== "ask"}
          >
            <AskPanel matchId={matchId} />
          </div>
          <div
            id="panel-board"
            role="tabpanel"
            aria-labelledby="tab-board"
            hidden={activeTab !== "board"}
          >
            <LeaderboardPanel
              matchId={matchId}
              scoreTick={scoreTick}
              currentUserId={user?.id}
            />
          </div>
          <div
            id="panel-win"
            role="tabpanel"
            aria-labelledby="tab-win"
            hidden={activeTab !== "win"}
          >
            <MatchWinPrediction stats={stats} loading={statsLoading} />
          </div>
          <div
            id="panel-xi"
            role="tabpanel"
            aria-labelledby="tab-xi"
            hidden={activeTab !== "xi"}
          >
            <PlayingXI stats={stats} loading={statsLoading} />
          </div>
          <div
            id="panel-score"
            role="tabpanel"
            aria-labelledby="tab-score"
            hidden={activeTab !== "score"}
          >
            <MatchScorecard stats={stats} loading={statsLoading} />
          </div>
        </div>

        {/* Desktop command-centre layout */}
        <div className="hidden gap-4 lg:grid lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-7">
            <BallFeed balls={balls} loading={loading} error={error} onRetry={retry} />
            <AskPanel matchId={matchId} />
          </div>
          <div className="space-y-4 lg:col-span-5">
            <PredictionsPanel
              matchId={matchId}
              score={score}
              scoreTick={scoreTick}
              user={user}
              token={token}
              onRequestAuth={() => undefined}
            />
            <LeaderboardPanel
              matchId={matchId}
              scoreTick={scoreTick}
              currentUserId={user?.id}
            />
            <ChatPanel
              matchId={matchId}
              messages={chatMessages}
              user={user}
              token={token}
              onRequestAuth={() => undefined}
            />
          </div>
        </div>

        <div className="hidden gap-4 lg:grid lg:grid-cols-3">
          <MatchWinPrediction stats={stats} loading={statsLoading} />
          <PlayingXI stats={stats} loading={statsLoading} />
          <MatchScorecard stats={stats} loading={statsLoading} />
        </div>
      </main>

    </div>
  );
}

export function MatchCentre({ matchId = "demo" }: { matchId?: string }) {
  return (
    <AuthGate>
      {({ token, user, onLogout }) => (
        <AuthenticatedMatchCentre
          matchId={matchId}
          token={token}
          user={user}
          onLogout={onLogout}
        />
      )}
    </AuthGate>
  );
}
