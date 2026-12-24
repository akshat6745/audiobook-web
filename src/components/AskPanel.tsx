import React, { useEffect, useRef, useState } from "react";
import { askBook, AskAnswer, generateTts } from "../services/api";
import { resetAiFeatures, useAiFeature, useAskAllowance } from "../services/aiFeatures";
import { speakAlone } from "../services/oneVoice";
import { getAudioSettings } from "../utils/config";
import { joinChapterLabels } from "../utils/chapterLabel";

interface Turn {
  question: string;
  reply?: AskAnswer;
  error?: string;
  /** Asked with spoilers on: never sent as history once they're off. */
  spoilers?: boolean;
}

const SUGGESTIONS = ["What just happened?", "Remind me who's who so far", "Why does this matter?"];

const sourceNote = (r: AskAnswer): string => {
  const labels = r.chapterLabels?.length ? r.chapterLabels : r.chapters.map((n) => `Chapter ${n}`);
  const from = joinChapterLabels(labels);
  if (r.source === "glossary") return `From the character notes${from ? ` · ${from}` : ""}`;
  return from ? `Based on ${from}` : "Based on the story so far";
};

interface AskPanelProps {
  novelName: string;
  /** panel: the chapter page's right column. sheet: a button + bottom sheet. */
  variant?: "panel" | "sheet";
  /** Extra classes for the sheet's floating button (position above the player). */
  buttonClassName?: string;
}

/**
 * "Ask the book": questions answered only from the story before the
 * listener's saved position (the server enforces it), unless the listener
 * switches spoilers on. Hidden unless the server has the "ask" feature on.
 */
const AskPanel: React.FC<AskPanelProps> = ({ novelName, variant = "panel", buttonClassName = "" }) => {
  const enabled = useAiFeature("ask");
  const allowance = useAskAllowance();
  // Free questions used in this visit; a 402 means none are left.
  const [usedHere, setUsedHere] = useState(0);
  const [outOfFree, setOutOfFree] = useState(false);
  const freeLeft = allowance.freeLeft === null ? null : Math.max(allowance.freeLeft - usedHere, 0);
  const needsPro = allowance.needsPro || outOfFree;
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const [speaking, setSpeaking] = useState<number | null>(null);
  // Off by default and for every book opened: spoilers are always a fresh choice.
  const [spoilers, setSpoilers] = useState(false);
  const player = useRef<HTMLAudioElement | null>(null);
  const bottom = useRef<HTMLDivElement | null>(null);

  // Changes on every stop, so a voice that arrives after it stays silent.
  const run = useRef(0);

  const stopAudio = () => {
    run.current++;
    const a = player.current;
    if (a) {
      a.pause();
      URL.revokeObjectURL(a.src);
      player.current = null;
    }
    setSpeaking(null);
  };

  useEffect(() => {
    setTurns([]);
    setSpoilers(false);
    stopAudio();
    return stopAudio;
  }, [novelName]);

  useEffect(() => {
    bottom.current?.scrollIntoView?.({ block: "end", behavior: "smooth" });
  }, [turns, busy]);

  if (!enabled) return null;

  const send = async (question: string) => {
    const q = question.trim();
    if (!q || busy) return;
    setDraft("");
    setBusy(true);
    const history = turns
      .filter((t) => t.reply && (spoilers || !t.spoilers))
      .slice(-3)
      .map((t) => ({ question: t.question, answer: t.reply!.answer }));
    setTurns((ts) => [...ts, { question: q, spoilers }]);
    try {
      const reply = await askBook(novelName, q, history, spoilers);
      setTurns((ts) => ts.map((t, i) => (i === ts.length - 1 ? { ...t, reply } : t)));
      if (reply.source === "model") setUsedHere((n) => n + 1);
    } catch (e) {
      if ((e as { status?: number }).status === 402) {
        setTurns((ts) => ts.slice(0, -1));
        setOutOfFree(true);
        resetAiFeatures(); // the next page load re-reads the allowance
        return;
      }
      const error = e instanceof Error ? e.message : "Couldn't get an answer.";
      setTurns((ts) => ts.map((t, i) => (i === ts.length - 1 ? { ...t, error } : t)));
    } finally {
      setBusy(false);
    }
  };

  const speak = async (i: number, text: string) => {
    stopAudio();
    speakAlone(stopAudio);
    setSpeaking(i);
    const id = run.current;
    try {
      const blob = await generateTts({ text, voice: getAudioSettings().voice });
      if (run.current !== id) return;
      const a = new Audio(URL.createObjectURL(blob));
      player.current = a;
      a.onended = stopAudio;
      await a.play();
    } catch {
      if (run.current === id) stopAudio();
    }
  };

  const proBody = (
    <section
      aria-label="Ask the book"
      className="flex flex-col rounded-2xl border border-lamp-outline bg-lamp-surface/80 px-5 pb-5 pt-4 text-left"
    >
      <div className="flex items-start justify-between gap-3">
        <p className="text-[11px] font-semibold tracking-[0.18em] text-lamp-muted">ASK THE BOOK</p>
        <span className="rounded-full bg-lamp-primary/15 px-2.5 py-0.5 text-[11px] font-semibold tracking-[0.12em] text-lamp-primary">
          PRO
        </span>
      </div>
      <p className="mt-1 font-serif text-lg font-semibold text-lamp-primary">Ask about the story so far</p>
      <p className="mt-2 text-sm leading-relaxed text-lamp-text/85">
        Who is this character? What happened while I was away? Answers come only from what you've
        already heard, with no spoilers unless you ask for them.
      </p>
      <p className="mt-3 text-xs text-lamp-muted">
        {allowance.freeLeft !== null
          ? "You've used today's free questions. More tomorrow, or ask as much as you like with Pro, coming soon. Stay tuned!"
          : "Part of Pro, coming soon. Stay tuned!"}
      </p>
      {variant === "sheet" && (
        <button
          onClick={() => setOpen(false)}
          className="mt-4 self-start rounded-full border border-lamp-outline px-4 py-2 text-sm text-lamp-text"
        >
          Close
        </button>
      )}
    </section>
  );

  const body = needsPro ? proBody : (
    <section
      aria-label="Ask the book"
      className="flex h-full min-h-0 flex-col rounded-2xl border border-lamp-outline bg-lamp-surface/80 text-left"
    >
      <header className="flex items-start justify-between gap-3 px-5 pb-3 pt-4">
        <div>
          <p className="text-[11px] font-semibold tracking-[0.18em] text-lamp-muted">ASK THE BOOK</p>
          <p className="mt-1 font-serif text-lg font-semibold text-lamp-primary">
            {spoilers ? "About the whole book" : "About the story so far"}
          </p>
          <p className="mt-0.5 text-xs text-lamp-muted">
            {spoilers
              ? "Spoilers on: answers can reveal what happens later."
              : "Knows only what you've heard. No spoilers."}
          </p>
          {freeLeft !== null && (
            <p className="mt-0.5 text-xs text-lamp-muted">
              {freeLeft === 1 ? "1 free question left today" : `${freeLeft} free questions left today`}
            </p>
          )}
          <label className="mt-2 inline-flex cursor-pointer items-center gap-2 text-xs text-lamp-text/85">
            <input
              type="checkbox"
              role="switch"
              aria-label="Allow spoilers"
              checked={spoilers}
              onChange={(e) => setSpoilers(e.target.checked)}
              className="peer sr-only"
            />
            <span
              aria-hidden="true"
              className={`relative h-4 w-7 rounded-full transition-colors ${
                spoilers ? "bg-lamp-error" : "bg-lamp-outline"
              } after:absolute after:left-0.5 after:top-0.5 after:h-3 after:w-3 after:rounded-full after:bg-lamp-text after:transition-transform ${
                spoilers ? "after:translate-x-3" : ""
              } peer-focus-visible:ring-2 peer-focus-visible:ring-lamp-primary/60`}
            />
            Allow spoilers
          </label>
        </div>
        {variant === "sheet" && (
          <button
            aria-label="Close"
            onClick={() => setOpen(false)}
            className="rounded-full px-2 text-lamp-muted hover:text-lamp-text"
          >
            ✕
          </button>
        )}
      </header>

      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto border-t border-lamp-outline px-5 py-4">
        {turns.length === 0 && (
          <div className="flex flex-wrap gap-2">
            {SUGGESTIONS.map((s) => (
              <button
                key={s}
                onClick={() => send(s)}
                className="rounded-full border border-lamp-outline px-3 py-1.5 text-xs text-lamp-text/85 hover:border-lamp-primary/60"
              >
                {s}
              </button>
            ))}
          </div>
        )}
        {turns.map((t, i) => (
          <div key={i} className="space-y-2">
            <p className="ml-6 rounded-2xl rounded-br-sm bg-lamp-card px-3 py-2 text-sm text-lamp-text">
              {t.question}
            </p>
            {t.reply && (
              <div>
                <p className="font-serif text-[15px] leading-relaxed text-lamp-text/90">{t.reply.answer}</p>
                <div className="mt-1 flex items-center gap-3 text-[11px] text-lamp-muted">
                  {t.spoilers && <span className="font-semibold text-lamp-error">Spoilers</span>}
                  <span>{sourceNote(t.reply)}</span>
                  <button
                    onClick={() => (speaking === i ? stopAudio() : speak(i, t.reply!.answer))}
                    className="shrink-0 whitespace-nowrap hover:text-lamp-primary"
                    aria-label={speaking === i ? "Stop reading" : "Read aloud"}
                  >
                    {speaking === i ? "■ Stop" : "▶ Listen"}
                  </button>
                </div>
              </div>
            )}
            {t.error && <p className="text-sm text-lamp-error">{t.error}</p>}
          </div>
        ))}
        {busy && <p className="text-sm text-lamp-muted">Thinking…</p>}
        <div ref={bottom} />
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          send(draft);
        }}
        className="flex items-center gap-2 border-t border-lamp-outline p-3"
      >
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          maxLength={300}
          placeholder="Ask about a character, a place, what happened…"
          aria-label="Your question"
          className="min-w-0 flex-1 rounded-full border border-lamp-outline bg-lamp-bg px-4 py-2 text-sm text-lamp-text placeholder:text-lamp-muted focus:border-lamp-primary/60 focus:outline-none"
        />
        <button
          type="submit"
          disabled={busy || !draft.trim()}
          className="rounded-full bg-lamp-primary px-4 py-2 text-sm font-semibold text-lamp-onPrimary disabled:opacity-50"
        >
          Ask
        </button>
      </form>
      <p className="px-5 pb-3 text-[11px] text-lamp-muted">Answers are written by AI and can be wrong.</p>
    </section>
  );

  if (variant === "panel") return body;

  return (
    <>
      {!open && (
        <button
          onClick={() => setOpen(true)}
          className={`fixed right-5 z-40 rounded-full bg-lamp-primary px-5 py-3 text-sm font-semibold text-lamp-onPrimary shadow-[0_12px_30px_-8px_rgba(232,182,107,0.45)] ${buttonClassName}`}
        >
          Ask the book
        </button>
      )}
      {open && (
        <div className="fixed inset-0 z-[60] flex items-end justify-center">
          <div className="absolute inset-0 bg-black/60" onClick={() => setOpen(false)} />
          <div className="relative flex h-[75vh] w-full max-w-lg flex-col p-3">{body}</div>
        </div>
      )}
    </>
  );
};

export default AskPanel;
