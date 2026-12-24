import { API_BASE_URL, saveUserProgress } from "./api";
import { getToken } from "../utils/config";

/**
 * Where the reader is in one novel. `paragraph` is the backend index: 0-based
 * into the chapter's `content` list, chapter title not counted (the title
 * line maps to 0, same as the mobile app). Null = start of chapter / unknown.
 */
export interface Position {
  chapter: number;
  paragraph: number | null;
}

export interface Unsaved {
  pos: Position;
  /** False when only the chapter is known: the server then keeps its stored
   * paragraph for the same chapter instead of being overwritten. */
  sendParagraph: boolean;
  recordedAt: number;
}

export const samePlace = (a?: Position | null, b?: Position | null) =>
  !!a && !!b && a.chapter === b.chapter && a.paragraph === b.paragraph;

/** D1 timestamps carry no zone but are UTC. */
export const parseServerTime = (raw?: string | null): number | null => {
  if (!raw) return null;
  const s = /(Z|[+-]\d\d:?\d\d)$/.test(raw.trim())
    ? raw.trim()
    : `${raw.trim().replace(" ", "T")}Z`;
  const t = Date.parse(s);
  return Number.isNaN(t) ? null : t;
};

const WRITE_INTERVAL_MS = 10_000;

export const retryDelayMs = (failures: number) =>
  Math.min(15_000 * 2 ** Math.max(0, failures - 1), 300_000);

const isRetryable = (err: any) => {
  // The API client turns a reply with a reason into an Error with `status`.
  const code = err?.response?.status ?? err?.status;
  if (code == null) return true; // network / timeout
  return code >= 500 || code === 408 || code === 429 || code === 401;
};

/**
 * Server-authoritative reading position, same rules as the mobile app:
 *  - writes are serialized per novel and throttled to one per 10 s; a chapter
 *    change goes out at once,
 *  - leaving the tab sends anything pending (keepalive, survives unload),
 *  - a failed write stays queued and retries with backoff,
 *  - a newer write from another device (server clock) beats a stale queued one.
 * Nothing is stored in localStorage.
 */
class ProgressSync {
  /** Waiting for its turn to be sent. */
  private pending = new Map<string, Unsaved>();
  /** The newest recorded place until the server has answered for it: covers
   * the time a write is on its way and no longer in `pending`. */
  private latest = new Map<string, Unsaved>();
  private timers = new Map<string, ReturnType<typeof setTimeout>>();
  private lastSentAt = new Map<string, number>();
  private chain = new Map<string, Promise<void>>();
  private failures = new Map<string, number>();
  private acked = new Map<string, Position>();

  /** Last position the server confirmed from this tab. */
  lastAcked(novel: string): Position | undefined {
    return this.acked.get(novel);
  }

  hasPending(novel: string): boolean {
    return this.pending.has(novel);
  }

  /** The newest place from this tab that the server hasn't confirmed. */
  unsaved(novel: string): Unsaved | undefined {
    return this.latest.get(novel);
  }

  /** Listening/reading at an exact paragraph. */
  recordParagraph(novel: string, chapter: number, paragraph: number) {
    this.record(novel, { chapter, paragraph }, true);
  }

  /** Opened a chapter with no paragraph known yet. */
  recordChapter(novel: string, chapter: number) {
    const p = this.latest.get(novel);
    if (p && p.pos.chapter === chapter && p.sendParagraph) return; // keep it
    this.record(novel, { chapter, paragraph: null }, false);
  }

  private record(novel: string, pos: Position, sendParagraph: boolean) {
    const prevChapter =
      this.pending.get(novel)?.pos.chapter ?? this.acked.get(novel)?.chapter;
    const item = { pos, sendParagraph, recordedAt: Date.now() };
    this.pending.set(novel, item);
    this.latest.set(novel, item);

    const last = this.lastSentAt.get(novel);
    const due = last == null || Date.now() - last >= WRITE_INTERVAL_MS;
    if (prevChapter !== pos.chapter || due) {
      void this.send(novel);
      return;
    }
    if (!this.timers.has(novel)) {
      this.timers.set(
        novel,
        setTimeout(() => void this.send(novel), WRITE_INTERVAL_MS - (Date.now() - last!))
      );
    }
  }

  /**
   * The server reports [server] (stamped [serverTime]). If another device
   * wrote after our queued position was recorded, drop ours. Returns true
   * when the server's value should be shown. [before] is what was unsaved when
   * the request started: it may have been saved since, after the server
   * answered with the older place.
   */
  reconcile(
    novel: string,
    server: Position,
    serverTime: number | null,
    before?: Unsaved
  ): boolean {
    const p = this.latest.get(novel) ?? before;
    if (!p) return true;
    if (serverTime != null && serverTime > p.recordedAt) {
      this.clearPending(novel);
      return true;
    }
    return false;
  }

  private clearPending(novel: string) {
    const t = this.timers.get(novel);
    if (t) clearTimeout(t);
    this.timers.delete(novel);
    this.pending.delete(novel);
    this.latest.delete(novel);
    this.failures.delete(novel);
  }

  /** The server answered for [item]. */
  private settle(novel: string, item: Unsaved) {
    if (this.latest.get(novel) === item) this.latest.delete(novel);
  }

  /** Queue a failed write again, unless a newer place was recorded since. */
  private retry(novel: string, item: Unsaved) {
    if (this.latest.get(novel) !== item) return;
    this.pending.set(novel, item);
    const n = (this.failures.get(novel) ?? 0) + 1;
    this.failures.set(novel, n);
    const old = this.timers.get(novel);
    if (old) clearTimeout(old);
    this.timers.set(novel, setTimeout(() => void this.send(novel), retryDelayMs(n)));
  }

  send(novel: string): Promise<void> {
    const t = this.timers.get(novel);
    if (t) clearTimeout(t);
    this.timers.delete(novel);
    const item = this.pending.get(novel);
    this.pending.delete(novel);
    if (!item) return this.chain.get(novel) ?? Promise.resolve();
    this.lastSentAt.set(novel, Date.now());

    const next = (this.chain.get(novel) ?? Promise.resolve()).then(async () => {
      if (!this.latest.has(novel)) return; // saved by flushOnExit, or signed out
      try {
        const echoed: any = await saveUserProgress(
          novel,
          item.pos.chapter,
          item.sendParagraph ? item.pos.paragraph ?? undefined : undefined
        );
        // Record what *this tab* wrote. A chapter-only write's echo carries
        // whatever paragraph the server already had — possibly one another
        // device just saved — and that must not count as ours, or a later
        // move on the phone would look like "nothing changed".
        this.acked.set(novel, {
          chapter: echoed?.lastChapterRead ?? item.pos.chapter,
          paragraph: item.sendParagraph
            ? echoed && "lastParagraphIndex" in echoed
              ? echoed.lastParagraphIndex
              : item.pos.paragraph
            : null,
        });
        this.failures.delete(novel);
        this.settle(novel, item);
      } catch (err) {
        if (isRetryable(err)) this.retry(novel, item);
        else this.settle(novel, item);
      }
    });
    this.chain.set(novel, next);
    return next;
  }

  flush(): Promise<void> {
    return Promise.all(Array.from(this.pending.keys()).map((n) => this.send(n))).then(
      () => undefined
    );
  }

  /**
   * Tab hidden / closing: XHR may be cancelled on unload, so use fetch with
   * keepalive (it carries the Authorization header, unlike sendBeacon). A
   * write already on its way is repeated, since closing the tab cancels it.
   * If the tab was only hidden, a failed one is queued again.
   */
  flushOnExit() {
    const token = getToken();
    this.latest.forEach((item, novel) => {
      const t = this.timers.get(novel);
      if (t) clearTimeout(t);
      this.timers.delete(novel);
      this.pending.delete(novel);
      this.lastSentAt.set(novel, Date.now());
      try {
        void fetch(`${API_BASE_URL}/user/progress`, {
          method: "POST",
          keepalive: true,
          headers: {
            "Content-Type": "application/json",
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({
            novelName: novel,
            lastChapterRead: item.pos.chapter,
            ...(item.sendParagraph && item.pos.paragraph != null
              ? { paragraphIndex: item.pos.paragraph }
              : {}),
          }),
        }).then(
          (res) => {
            if (!res.ok && isRetryable(res)) this.retry(novel, item);
            else {
              if (res.ok && this.latest.get(novel) === item) {
                this.acked.set(novel, item.pos);
              }
              this.settle(novel, item);
            }
          },
          () => this.retry(novel, item)
        );
      } catch {
        /* nothing more we can do while unloading */
      }
    });
  }

  /**
   * Signing out (call it before the token is cleared): send the last place
   * under this account, then forget everything, so nothing is written to the
   * account that signs in next.
   */
  endSession() {
    this.flushOnExit();
    this.timers.forEach((t) => clearTimeout(t));
    [
      this.pending,
      this.latest,
      this.timers,
      this.lastSentAt,
      this.failures,
      this.acked,
    ].forEach((m) => m.clear());
  }
}

export const progressSync = new ProgressSync();

if (typeof window !== "undefined") {
  window.addEventListener("pagehide", () => progressSync.flushOnExit());
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") progressSync.flushOnExit();
  });
}
