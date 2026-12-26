"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { MessageCircle, Send } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import type { ChatMessageDTO, PublicUser } from "@/lib/types";

interface ChatPanelProps {
  matchId: string;
  messages: ChatMessageDTO[];
  user: PublicUser | null;
  token: string | null;
  onRequestAuth: () => void;
}

export function ChatPanel({
  matchId,
  messages,
  user,
  token,
  onRequestAuth,
}: ChatPanelProps) {
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [messages.length]);

  const handleSend = async (e: FormEvent) => {
    e.preventDefault();
    if (!token) {
      onRequestAuth();
      return;
    }
    const trimmed = text.trim();
    if (!trimmed) return;

    setError(null);
    setSending(true);
    try {
      await api.sendChat(matchId, trimmed, token);
      setText("");
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 429) {
          setError(
            `Slow down! Max 5 messages every 10 seconds. Try again in ${err.retryAfterSec ?? 2}s.`
          );
        } else if (err.status === 422) {
          setError(err.reason ?? "Your message was blocked by moderation.");
        } else {
          setError(err.message);
        }
      } else {
        setError("Failed to send message");
      }
    } finally {
      setSending(false);
    }
  };

  return (
    <section
      aria-labelledby="chat-heading"
      className="flex h-full flex-col rounded-2xl border border-slate-200 bg-white shadow-sm"
    >
      <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
        <h2 id="chat-heading" className="flex items-center gap-2 text-sm font-bold text-slate-900 sm:text-base">
          <MessageCircle className="h-4 w-4 text-emerald-600" aria-hidden="true" />
          Fan Chat
        </h2>
        <span className="text-[11px] font-medium text-slate-500">5 msgs / 10s</span>
      </div>

      <div
        className="flex-1 space-y-2.5 overflow-y-auto px-4 py-3"
        style={{ maxHeight: "18rem", minHeight: "12rem" }}
        aria-live="polite"
        aria-label="Live fan chat messages"
      >
        {messages.length === 0 ? (
          <p className="py-10 text-center text-xs text-slate-500">
            Be the first fan to cheer in chat!
          </p>
        ) : (
          messages.map((msg) => {
            const mine = msg.userId === user?.id;
            return (
              <div
                key={msg.id}
                className={`rounded-xl px-3 py-2 text-xs ${
                  mine
                    ? "ml-6 bg-emerald-600 text-white"
                    : "mr-6 bg-slate-100 text-slate-800"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className={`font-bold ${mine ? "text-emerald-100" : "text-slate-900"}`}>
                    {msg.userName}
                  </span>
                  <time
                    dateTime={msg.createdAt}
                    className={`tabular-nums text-[10px] ${mine ? "text-emerald-100/80" : "text-slate-400"}`}
                  >
                    {new Date(msg.createdAt).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </time>
                </div>
                <p className="mt-0.5 break-words text-sm leading-snug">{msg.text}</p>
              </div>
            );
          })
        )}
        <div ref={endRef} />
      </div>

      <form onSubmit={handleSend} className="border-t border-slate-100 p-3">
        {error && (
          <p role="alert" className="mb-2 rounded-lg bg-rose-50 px-2.5 py-1.5 text-xs font-medium text-rose-700">
            {error}
          </p>
        )}
        <div className="flex items-center gap-2">
          <label htmlFor="chat-input" className="sr-only">
            Chat message
          </label>
          <input
            id="chat-input"
            type="text"
            maxLength={280}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={user ? "Say something to the crowd..." : "Sign in to chat"}
            className="min-w-0 flex-1 rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400"
          />
          <button
            type="submit"
            disabled={sending || (Boolean(user) && text.trim().length === 0)}
            aria-label={user ? "Send chat message" : "Sign in to send chat message"}
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-700 text-white transition hover:bg-emerald-800 disabled:opacity-50"
          >
            <Send className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </form>
    </section>
  );
}
