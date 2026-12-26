"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api, WS_BASE_URL } from "@/lib/api";
import type {
  BallDTO,
  ChatMessageDTO,
  ConnectionState,
  MatchDTO,
  MatchScoreDTO,
  WsServerMessage,
} from "@/lib/types";

interface CachedSnapshot {
  match: MatchDTO | null;
  score: MatchScoreDTO | null;
  balls: BallDTO[];
  lastSeq: number;
}

const MAX_DISPLAY_BALLS = 60;

function readCache(matchId: string): CachedSnapshot | null {
  try {
    const raw = window.localStorage.getItem(`krikbuzz_snapshot_${matchId}`);
    if (!raw) return null;
    return JSON.parse(raw) as CachedSnapshot;
  } catch {
    return null;
  }
}

function writeCache(matchId: string, snapshot: CachedSnapshot): void {
  try {
    window.localStorage.setItem(
      `krikbuzz_snapshot_${matchId}`,
      JSON.stringify({
        ...snapshot,
        balls: snapshot.balls.slice(-MAX_DISPLAY_BALLS),
      })
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function useLiveMatch(matchId: string) {
  const [match, setMatch] = useState<MatchDTO | null>(null);
  const [score, setScore] = useState<MatchScoreDTO | null>(null);
  const [balls, setBalls] = useState<BallDTO[]>([]);
  const [chatMessages, setChatMessages] = useState<ChatMessageDTO[]>([]);
  const [connection, setConnection] = useState<ConnectionState>("connecting");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [scoreTick, setScoreTick] = useState(0);
  const [lastAnnouncement, setLastAnnouncement] = useState("");
  const [lastSeq, setLastSeq] = useState(0);
  const [retryCount, setRetryCount] = useState(0);
  const [inningsSummary, setInningsSummary] = useState<{
    innings: number;
    summary: string;
    highlights: string[];
  } | null>(null);
  const [catchUpSince, setCatchUpSince] = useState<number | null>(null);
  const [wicketAlertsEnabled, setWicketAlertsEnabled] = useState(false);

  const lastSeqRef = useRef(0);
  const wicketAlertsRef = useRef(false);
  const matchRef = useRef<MatchDTO | null>(null);
  const scoreRef = useRef<MatchScoreDTO | null>(null);
  const ballsRef = useRef<BallDTO[]>([]);

  useEffect(() => {
    wicketAlertsRef.current = wicketAlertsEnabled;
  }, [wicketAlertsEnabled]);

  useEffect(() => {
    matchRef.current = match;
  }, [match]);
  useEffect(() => {
    scoreRef.current = score;
  }, [score]);
  useEffect(() => {
    ballsRef.current = balls;
  }, [balls]);

  const mergeBall = useCallback((incoming: BallDTO, nextScore?: MatchScoreDTO) => {
    setBalls((prev) => {
      const idx = prev.findIndex((b) => b.seq === incoming.seq);
      let next: BallDTO[];
      if (idx !== -1) {
        next = [...prev];
        next[idx] = { ...prev[idx], ...incoming, commentary: incoming.commentary ?? prev[idx]!.commentary };
      } else {
        next = [...prev, incoming].sort((a, b) => a.seq - b.seq);
      }
      if (next.length > MAX_DISPLAY_BALLS) {
        next = next.slice(-MAX_DISPLAY_BALLS);
      }
      ballsRef.current = next;
      return next;
    });

    if (incoming.seq > lastSeqRef.current) {
      lastSeqRef.current = incoming.seq;
      setLastSeq(incoming.seq);
    }

    if (nextScore) {
      setScore(nextScore);
      scoreRef.current = nextScore;
    }

    writeCache(incoming.matchId, {
      match: matchRef.current,
      score: nextScore ?? scoreRef.current,
      balls: ballsRef.current,
      lastSeq: lastSeqRef.current,
    });
  }, []);

  const refreshMatch = useCallback(async () => {
    try {
      const data = await api.getMatch(matchId);
      setMatch(data.match);
      matchRef.current = data.match;
      if (data.match.score) {
        setScore(data.match.score);
        scoreRef.current = data.match.score;
      }
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load match");
    }
  }, [matchId]);

  const retry = useCallback(() => {
    setError(null);
    setLoading(true);
    setRetryCount((c) => c + 1);
  }, []);

  useEffect(() => {
    let active = true;
    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let attempt = 0;

    // Hydrate immediately from local snapshot for instant offline-capable render.
    const cached = readCache(matchId);
    if (cached && active) {
      if (cached.match) setMatch(cached.match);
      if (cached.score) setScore(cached.score);
      if (cached.balls.length > 0) setBalls(cached.balls);
      if (cached.lastSeq > lastSeqRef.current) {
        lastSeqRef.current = cached.lastSeq;
        setLastSeq(cached.lastSeq);
      }
    }

    const loadInitial = async () => {
      try {
        const [matchRes, chatRes] = await Promise.all([
          api.getMatch(matchId),
          api.getChat(matchId),
        ]);
        if (!active) return;
        setMatch(matchRes.match);
        matchRef.current = matchRes.match;
        if (matchRes.match.score) {
          setScore(matchRes.match.score);
          scoreRef.current = matchRes.match.score;
        }
        setChatMessages(chatRes.messages);
        setError(null);
      } catch (err) {
        if (!active) return;
        if (!navigator.onLine) {
          setConnection("offline");
        } else {
          setError(err instanceof Error ? err.message : "Unable to connect to match server");
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    const connectWs = () => {
      if (!active) return;
      if (!navigator.onLine) {
        setConnection("offline");
        return;
      }

      setConnection(attempt === 0 ? "connecting" : "reconnecting");
      const url = `${WS_BASE_URL}?matchId=${encodeURIComponent(matchId)}&since=${lastSeqRef.current}`;
      ws = new WebSocket(url);

      ws.onopen = () => {
        if (!active) return;
        attempt = 0;
      };

      ws.onmessage = (event) => {
        if (!active) return;
        let msg: WsServerMessage;
        try {
          msg = JSON.parse(String(event.data)) as WsServerMessage;
        } catch {
          return;
        }

        if (msg.type === "ready") {
          setConnection("live");
          setError(null);
          if (msg.replayedCount > 0 && lastSeqRef.current >= msg.replayedCount) {
            setCatchUpSince(Math.max(0, msg.lastSeq - msg.replayedCount));
          }
          if (msg.lastSeq > lastSeqRef.current) {
            lastSeqRef.current = msg.lastSeq;
            setLastSeq(msg.lastSeq);
          }
          if (msg.score) {
            setScore(msg.score);
            scoreRef.current = msg.score;
          }
          return;
        }

        if (msg.type === "ball") {
          mergeBall(msg.ball, msg.score);
          if (!msg.replayed) {
            const label = msg.ball.isWicket
              ? `Wicket! ${msg.ball.dismissedBatter ?? msg.ball.batter} is out.`
              : `${msg.ball.batter} scores ${msg.ball.totalRuns} run${msg.ball.totalRuns === 1 ? "" : "s"}.`;
            setLastAnnouncement(label);

            if (
              msg.ball.isWicket &&
              wicketAlertsRef.current &&
              typeof Notification !== "undefined" &&
              Notification.permission === "granted"
            ) {
              const title = `WICKET! ${msg.ball.battingTeam}`;
              const body = `${msg.ball.dismissedBatter ?? msg.ball.batter} (${msg.ball.wicketType ?? "out"}) — b ${msg.ball.bowler}`;
              if ("serviceWorker" in navigator) {
                void navigator.serviceWorker.ready
                  .then((reg) => reg.showNotification(title, { body, tag: `wicket-${msg.seq}` }))
                  .catch(() => new Notification(title, { body }));
              } else {
                new Notification(title, { body });
              }
            }

            // Refresh match metadata smoothly on innings switch / new cycle
            if (msg.score && matchRef.current && msg.score.cycleId !== matchRef.current.currentCycleId) {
              void refreshMatch();
            }
          }
          return;
        }

        if (msg.type === "innings_summary") {
          setInningsSummary({
            innings: msg.innings,
            summary: msg.summary,
            highlights: msg.highlights,
          });
          setLastAnnouncement(`Innings ${msg.innings} summary ready.`);
          return;
        }

        if (msg.type === "commentary") {
          setBalls((prev) =>
            prev.map((b) =>
              b.seq === msg.seq ? { ...b, commentary: msg.commentary } : b
            )
          );
          return;
        }

        if (msg.type === "chat") {
          setChatMessages((prev) => {
            if (prev.some((m) => m.id === msg.message.id)) return prev;
            return [...prev, msg.message].slice(-100);
          });
          return;
        }

        if (msg.type === "prediction_scored") {
          setScoreTick((t) => t + 1);
          setLastAnnouncement(
            `Over ${msg.over} finished with ${msg.actualRuns} runs. Prediction leaderboard updated.`
          );
          return;
        }
      };

      ws.onclose = () => {
        if (!active) return;
        if (!navigator.onLine) {
          setConnection("offline");
          return;
        }
        setConnection("reconnecting");
        const delayMs = Math.min(8000, 750 * Math.pow(1.6, attempt));
        attempt += 1;
        reconnectTimer = setTimeout(connectWs, delayMs);
      };

      ws.onerror = () => {
        ws?.close();
      };
    };

    const handleOnline = () => {
      if (!active) return;
      attempt = 0;
      void refreshMatch();
      connectWs();
    };

    const handleOffline = () => {
      if (!active) return;
      setConnection("offline");
      ws?.close();
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    void loadInitial();
    connectWs();

    return () => {
      active = false;
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      ws?.close();
    };
  }, [matchId, mergeBall, refreshMatch, retryCount]);

  return {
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
    dismissCatchUp: () => setCatchUpSince(null),
    wicketAlertsEnabled,
    setWicketAlertsEnabled,
    retry,
    refreshMatch,
  };
}
