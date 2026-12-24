import React, { useEffect, useRef, useState } from "react";
import { fetchRecap, generateTts, Recap } from "../services/api";
import { aiFeatures } from "../services/aiFeatures";
import { speakAlone } from "../services/oneVoice";
import { parseServerTime } from "../services/progressSync";
import { getAudioSettings } from "../utils/config";
import { chapterLabel } from "../utils/chapterLabel";
import { speechParts } from "../utils/speechParts";

export { resetAiFeatures } from "../services/aiFeatures";

/** What gets narrated: a short lead-in, then each chapter's summary. */
export const recapScript = (recap: Recap): string =>
  ["Previously."]
    .concat(
      recap.chapters.map(
        (c) => `${chapterLabel(c.chapterNumber, c.title)}. ${c.summary}`
      ),
      recap.soFar?.sections.length
        ? [`So far in this chapter. ${recap.soFar.sections.join(" ")}`]
        : []
    )
    .join("\n\n");

const sinceText = (raw?: string | null): string | null => {
  const t = parseServerTime(raw);
  if (t == null) return null;
  const days = Math.floor((Date.now() - t) / 86_400_000);
  if (days < 1) return "earlier today";
  return days === 1 ? "yesterday" : `${days} days ago`;
};

/** Parts of the narration prepared beyond the one playing. */
const PARTS_AHEAD = 2;

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * The reader's recap for a book, plus narration. With `forChapter`, only a
 * recap for that chapter counts: the page may open before its progress save
 * reaches the server, so a recap for another chapter is retried briefly and
 * then dropped.
 */
export const useRecap = (novelName: string | undefined, forChapter?: number) => {
  const [recap, setRecap] = useState<Recap | null>(null);
  const [audio, setAudio] = useState<"idle" | "loading" | "playing">("idle");
  const [error, setError] = useState<string | null>(null);
  const player = useRef<HTMLAudioElement | null>(null);
  // Changes on every stop, so parts still being voiced for an earlier listen are dropped.
  const run = useRef(0);

  const stop = () => {
    run.current++;
    const a = player.current;
    if (a) {
      a.onended = null;
      a.onerror = null;
      a.pause();
      URL.revokeObjectURL(a.src);
      player.current = null;
    }
    setAudio("idle");
  };

  useEffect(() => {
    let live = true;
    setRecap(null);
    setError(null);
    stop();
    if (!novelName) return;
    (async () => {
      if (!(await aiFeatures()).includes("recap")) return;
      for (let attempt = 0; attempt < 3 && live; attempt++) {
        if (attempt) await wait(1500);
        const r = await fetchRecap(novelName);
        if (!live) return;
        if (!r) return setRecap(null);
        if (forChapter == null || r.currentChapter === forChapter) return setRecap(r);
      }
    })();
    return () => {
      live = false;
      stop();
    };
  }, [novelName, forChapter]);

  /** Narrate the recap; `then` runs when it finishes playing. */
  const listen = async (then?: () => void) => {
    if (!recap) return;
    stop();
    speakAlone(stop);
    setError(null);
    setAudio("loading");
    const id = run.current;
    const voice = getAudioSettings().voice;
    const parts = speechParts(recapScript(recap));
    const voiced: Promise<Blob>[] = [];
    const voicePart = (i: number) => {
      if (i < parts.length && !voiced[i]) {
        const once = () => generateTts({ text: parts[i], voice });
        voiced[i] = once().catch(once); // one retry
        voiced[i].catch(() => {}); // reported when its turn comes
      }
      return voiced[i];
    };
    // One element for all parts: browsers let it go on after the first click.
    const a = new Audio();
    player.current = a;
    const fail = () => {
      if (run.current !== id) return;
      stop();
      setError("Couldn't play the recap. You can still read it here.");
    };
    const playPart = async (i: number) => {
      try {
        const first = voicePart(i);
        for (let n = 1; n <= PARTS_AHEAD; n++) voicePart(i + n);
        const blob = await first;
        if (run.current !== id) return;
        if (a.src) URL.revokeObjectURL(a.src);
        a.onended = () => {
          if (i + 1 < parts.length) {
            playPart(i + 1);
          } else {
            stop();
            then?.();
          }
        };
        a.onerror = fail;
        a.src = URL.createObjectURL(blob);
        await a.play();
        if (run.current === id) setAudio("playing");
      } catch {
        fail();
      }
    };
    await playPart(0);
  };

  return { recap, audio, error, listen, stop };
};

type RecapState = ReturnType<typeof useRecap>;

interface RecapCardProps {
  state: RecapState;
  /** Called by "continue" and after narration ends. */
  onContinue: () => void;
  /** Label of the continue button; omitted = no button. */
  continueLabel?: string;
  /**
   * inline: a card in the page flow, collapsible.
   * panel: the chapter page's side column (always open, compact).
   */
  variant?: "inline" | "panel";
  defaultOpen?: boolean;
}

/**
 * "Previously…": summaries of the chapters before the reader's current one
 * (the server limits them by saved progress, so nothing ahead is ever shown),
 * readable or narrated. Renders nothing when there's nothing to recap.
 */
const RecapCard: React.FC<RecapCardProps> = ({
  state,
  onContinue,
  continueLabel,
  variant = "inline",
  defaultOpen = true,
}) => {
  const { recap, audio, error, listen, stop } = state;
  const [open, setOpen] = useState(defaultOpen);
  if (!recap) return null;

  const soFar = recap.soFar?.sections.length ? recap.soFar : null;
  const here = soFar ? chapterLabel(soFar.chapterNumber, soFar.title) : "";
  let range = `So far in ${here}`;
  if (recap.chapters.length) {
    const labels = recap.chapters.map((c) => chapterLabel(c.chapterNumber, c.title));
    const nums = labels.map((l) => /^Chapter (\d+)$/.exec(l)?.[1]);
    const first = labels[0];
    const last = labels[labels.length - 1];
    range =
      labels.length === 1
        ? first
        : nums[0] && nums[nums.length - 1]
          ? `Chapters ${nums[0]}–${nums[nums.length - 1]}`
          : `${first} – ${last}`;
    if (soFar) range += ` & so far`;
  }
  const since = sinceText(recap.lastReadDate);
  const panel = variant === "panel";

  return (
    <section
      aria-label="Previously"
      className={`rounded-2xl border border-lamp-outline bg-lamp-surface/80 text-left ${
        panel ? "flex max-h-full flex-col" : ""
      }`}
    >
      <button
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex w-full items-start justify-between gap-3 px-5 pb-3 pt-4 text-left"
      >
        <span>
          <span className="block text-[11px] font-semibold tracking-[0.18em] text-lamp-muted">
            PREVIOUSLY
          </span>
          <span className="mt-1 block font-serif text-lg font-semibold text-lamp-primary">
            {range}
          </span>
          {since && (
            <span className="mt-0.5 block text-xs text-lamp-muted">Last listened {since}</span>
          )}
        </span>
        <span aria-hidden className="mt-1 text-lamp-muted">{open ? "▴" : "▾"}</span>
      </button>
      {open && (
        <div className={`border-t border-lamp-outline px-5 pb-5 pt-4 ${panel ? "min-h-0 overflow-y-auto" : ""}`}>
          <ol className={`space-y-4 ${panel ? "" : "max-h-[34vh] overflow-y-auto pb-4 pr-2 short:max-h-[20vh] [mask-image:linear-gradient(to_bottom,black_80%,transparent)]"}`}>
            {recap.chapters.map((c) => (
              <li key={c.chapterNumber}>
                <p className="text-[11px] font-semibold tracking-[0.12em] text-lamp-muted">
                  {chapterLabel(c.chapterNumber, c.title).toUpperCase()}
                </p>
                <p className="mt-1 font-serif text-[15px] leading-relaxed text-lamp-text/85">
                  {c.summary}
                </p>
              </li>
            ))}
            {soFar && (
              <li>
                <p className="text-[11px] font-semibold tracking-[0.12em] text-lamp-primary/80">
                  SO FAR IN {here.toUpperCase()}
                </p>
                <ul className="mt-1 space-y-1.5">
                  {soFar.sections.map((t, i) => (
                    <li key={i} className="font-serif text-[15px] leading-relaxed text-lamp-text/85">
                      {t}
                    </li>
                  ))}
                </ul>
              </li>
            )}
          </ol>
          {error && <p className="mt-3 text-xs text-lamp-error">{error}</p>}
          <div className="mt-5 flex flex-wrap gap-2">
            {audio === "playing" ? (
              <button
                onClick={stop}
                className="rounded-full border border-lamp-outline px-4 py-2 text-sm text-lamp-text hover:border-lamp-primary/60"
              >
                ■ Stop
              </button>
            ) : (
              <button
                onClick={() => listen(onContinue)}
                disabled={audio === "loading"}
                className="rounded-full bg-lamp-primary px-4 py-2 text-sm font-semibold text-lamp-onPrimary transition-transform hover:scale-[1.03] disabled:opacity-60"
              >
                {audio === "loading" ? "Preparing…" : "▶ Listen"}
              </button>
            )}
            {continueLabel && (
              <button
                onClick={() => {
                  stop();
                  onContinue();
                }}
                className="rounded-full border border-lamp-outline px-4 py-2 text-sm text-lamp-text hover:border-lamp-primary/60"
              >
                {continueLabel}
              </button>
            )}
          </div>
          <p className="mt-4 text-[11px] leading-snug text-lamp-muted">
            AI summary of what you've already heard. Nothing from here on.
          </p>
        </div>
      )}
    </section>
  );
};

export default RecapCard;
