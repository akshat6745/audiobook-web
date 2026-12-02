import React, { useEffect, useRef, useState } from "react";
import { fetchAiFeatures, fetchRecap, generateTts, Recap } from "../services/api";
import { parseServerTime } from "../services/progressSync";
import { getAudioSettings } from "../utils/config";

// One /ai/status call per page load.
let featuresOnce: Promise<string[]> | null = null;
const aiFeatures = () => (featuresOnce ??= fetchAiFeatures());

/** Exposed for tests. */
export const resetAiFeatures = () => {
  featuresOnce = null;
};

/** What gets narrated: a short lead-in, then each chapter's summary. */
export const recapScript = (recap: Recap): string =>
  ["Previously."]
    .concat(
      recap.chapters.map(
        (c) => `Chapter ${c.chapterNumber}${c.title ? `, ${c.title}` : ""}. ${c.summary}`
      )
    )
    .join("\n\n");

const sinceText = (raw?: string | null): string | null => {
  const t = parseServerTime(raw);
  if (t == null) return null;
  const days = Math.floor((Date.now() - t) / 86_400_000);
  if (days < 1) return "earlier today";
  return days === 1 ? "yesterday" : `${days} days ago`;
};

interface RecapCardProps {
  novelName: string;
  /** Keyed on it so a new position refetches. */
  chapter: number;
  onResume: () => void;
}

/**
 * "Previously…" for a book in progress: summaries of the chapters before the
 * current one, readable or narrated, then straight back into the book.
 * Renders nothing when recaps are off or there's nothing to recap.
 */
const RecapCard: React.FC<RecapCardProps> = ({ novelName, chapter, onResume }) => {
  const [recap, setRecap] = useState<Recap | null>(null);
  const [open, setOpen] = useState(false);
  const [audio, setAudio] = useState<"idle" | "loading" | "playing">("idle");
  const [error, setError] = useState<string | null>(null);
  const player = useRef<HTMLAudioElement | null>(null);

  const stop = () => {
    const a = player.current;
    if (a) {
      a.onended = null;
      a.pause();
      URL.revokeObjectURL(a.src);
      player.current = null;
    }
    setAudio("idle");
  };

  useEffect(() => {
    let live = true;
    setRecap(null);
    setOpen(false);
    setError(null);
    stop();
    aiFeatures()
      .then((f) => (f.includes("recap") ? fetchRecap(novelName) : null))
      .then((r) => live && setRecap(r));
    return () => {
      live = false;
      stop();
    };
  }, [novelName, chapter]);

  if (!recap) return null;

  const first = recap.chapters[0].chapterNumber;
  const last = recap.chapters[recap.chapters.length - 1].chapterNumber;
  const range = first === last ? `chapter ${first}` : `chapters ${first}–${last}`;
  const since = sinceText(recap.lastReadDate);

  const listen = async () => {
    setError(null);
    setAudio("loading");
    try {
      const blob = await generateTts({ text: recapScript(recap), voice: getAudioSettings().voice });
      const a = new Audio(URL.createObjectURL(blob));
      player.current = a;
      a.onended = () => {
        stop();
        onResume();
      };
      await a.play();
      setAudio("playing");
    } catch (e) {
      stop();
      setError("Couldn't play the recap. You can still read it here.");
    }
  };

  return (
    <div className="mx-auto mt-5 max-w-md rounded-2xl border border-lamp-outline bg-lamp-bg/60 text-left">
      <button
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-sm"
      >
        <span>
          <span className="font-serif text-base font-semibold text-lamp-primary">Previously…</span>
          <span className="ml-2 text-lamp-muted">
            {range}
            {since ? ` · last listened ${since}` : ""}
          </span>
        </span>
        <span aria-hidden className="text-lamp-muted">{open ? "▴" : "▾"}</span>
      </button>
      {open && (
        <div className="border-t border-lamp-outline px-4 pb-4 pt-3">
          <ol className="space-y-3">
            {recap.chapters.map((c) => (
              <li key={c.chapterNumber}>
                <p className="text-[11px] font-semibold tracking-[0.12em] text-lamp-muted">
                  CHAPTER {c.chapterNumber}
                  {c.title ? ` · ${c.title.toUpperCase()}` : ""}
                </p>
                <p className="mt-1 text-sm leading-relaxed text-lamp-text/85">{c.summary}</p>
              </li>
            ))}
          </ol>
          {error && <p className="mt-3 text-xs text-red-300">{error}</p>}
          <div className="mt-4 flex flex-wrap gap-2">
            {audio === "playing" ? (
              <button
                onClick={stop}
                className="rounded-full border border-lamp-outline px-4 py-2 text-sm hover:border-lamp-primary/60"
              >
                ■ Stop recap
              </button>
            ) : (
              <button
                onClick={listen}
                disabled={audio === "loading"}
                className="rounded-full border border-lamp-primary/60 px-4 py-2 text-sm text-lamp-primary disabled:opacity-60"
              >
                {audio === "loading" ? "Preparing audio…" : "▶ Listen to recap"}
              </button>
            )}
            <button
              onClick={() => {
                stop();
                onResume();
              }}
              className="rounded-full px-4 py-2 text-sm text-lamp-muted hover:text-lamp-text"
            >
              Skip to chapter {recap.currentChapter}
            </button>
          </div>
          <p className="mt-3 text-[11px] text-lamp-muted">
            AI summary of earlier chapters only. Nothing from where you are now or later.
          </p>
        </div>
      )}
    </div>
  );
};

export default RecapCard;
