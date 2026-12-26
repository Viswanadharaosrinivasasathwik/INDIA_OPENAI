"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Loader2, Mic, MicOff, Sparkles } from "lucide-react";
import { api, ApiError } from "@/lib/api";

interface AskPanelProps {
  matchId: string;
}

interface QaItem {
  id: number;
  question: string;
  answer: string;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
}

const SUGGESTIONS = [
  "What is the score?",
  "How many fours and sixes?",
  "Who are the top bowlers?",
  "Last over summary",
];

export function AskPanel({ matchId }: AskPanelProps) {
  const [question, setQuestion] = useState("");
  const [asking, setAsking] = useState(false);
  const [listening, setListening] = useState(false);
  const [voiceSupported, setVoiceSupported] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [items, setItems] = useState<QaItem[]>([]);

  useEffect(() => {
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    setVoiceSupported(Boolean(win.SpeechRecognition || win.webkitSpeechRecognition));
  }, []);

  const submitQuestion = async (q: string) => {
    const trimmed = q.trim();
    if (trimmed.length < 2) return;
    setError(null);
    setAsking(true);
    try {
      const res = await api.askMatch(matchId, trimmed);
      setItems((prev) => [
        { id: Date.now(), question: trimmed, answer: res.answer },
        ...prev,
      ]);
      setQuestion("");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Unable to ask the match right now");
    } finally {
      setAsking(false);
    }
  };

  const handleVoiceInput = () => {
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const Ctor = win.SpeechRecognition ?? win.webkitSpeechRecognition;
    if (!Ctor) {
      setError("Voice input is not supported in this browser — please type your question.");
      return;
    }

    const recognition = new Ctor();
    recognition.lang = "en-US";
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    setError(null);
    setListening(true);

    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript?.trim();
      if (transcript) {
        setQuestion(transcript);
        void submitQuestion(transcript);
      }
    };
    recognition.onerror = () => {
      setError("Could not capture voice input. Please try again or type your question.");
      setListening(false);
    };
    recognition.onend = () => {
      setListening(false);
    };

    try {
      recognition.start();
    } catch {
      setListening(false);
      setError("Microphone unavailable. Please type your question instead.");
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void submitQuestion(question);
  };

  return (
    <section
      aria-labelledby="ask-heading"
      className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
    >
      <h2 id="ask-heading" className="flex items-center gap-2 text-sm font-bold text-slate-900 sm:text-base">
        <Sparkles className="h-4 w-4 text-emerald-600" aria-hidden="true" />
        Ask the Match
      </h2>
      <p className="mt-1 text-xs text-slate-500">
        Stats are computed directly from live database queries — no hallucinated numbers.
      </p>

      <div className="mt-2.5 flex flex-wrap gap-1.5" aria-label="Suggested questions">
        {SUGGESTIONS.map((s) => (
          <button
            key={s}
            type="button"
            disabled={asking}
            onClick={() => void submitQuestion(s)}
            className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 transition hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-900 disabled:opacity-50"
          >
            {s}
          </button>
        ))}
      </div>

      <form onSubmit={handleSubmit} className="mt-3 flex items-center gap-2">
        <label htmlFor="ask-input" className="sr-only">
          Ask a question about this match
        </label>
        <input
          id="ask-input"
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Ask about score, wickets, extras, bowlers..."
          className="min-w-0 flex-1 rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400"
        />
        {voiceSupported && (
          <button
            type="button"
            onClick={handleVoiceInput}
            disabled={asking || listening}
            aria-label={listening ? "Listening for voice question" : "Ask with voice input"}
            className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition ${
              listening
                ? "border-rose-300 bg-rose-50 text-rose-600"
                : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
            }`}
          >
            {listening ? (
              <MicOff className="h-4 w-4 animate-pulse" aria-hidden="true" />
            ) : (
              <Mic className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        )}
        <button
          type="submit"
          disabled={asking || question.trim().length < 2}
          className="inline-flex h-10 shrink-0 items-center justify-center rounded-xl bg-slate-900 px-4 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:opacity-50"
        >
          {asking ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : "Ask"}
        </button>
      </form>

      {error && (
        <p role="alert" className="mt-2 rounded-lg bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
          {error}
        </p>
      )}

      {items.length > 0 && (
        <ul className="mt-3 max-h-56 space-y-2 overflow-y-auto" aria-live="polite">
          {items.map((item) => (
            <li key={item.id} className="rounded-xl bg-slate-50 p-3 text-xs">
              <p className="font-semibold text-slate-900">{item.question}</p>
              <p className="mt-1 text-sm leading-relaxed text-slate-700">{item.answer}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
