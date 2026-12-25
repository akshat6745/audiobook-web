import { API_BASE_URL, fetchUserProgressForNovel, saveUserProgress } from "./api";
import { getCurrentUsername, getToken, SESSION_EXPIRED } from "../utils/config";
import { isTransient } from "../utils/retry";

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

/** Unsaved places of an expired session, for the same account's next sign-in. */
const HELD_KEY = "audiobook_unsaved_places";

export const retryDelayMs = (failures: number) =>
  Math.min(15_000 * 2 ** Math.max(0, failures - 1), 300_000);

// A 401 too: the place is sent again once the reader has signed back in.
const isRetryable = (err: any) =>
  isTransient(err) || (err?.response?.status ?? err?.status) === 401;

/**
 * Server-authoritative reading position, same rules as the mobile app:
 *  - writes are serialized per novel and throttled to one per 10 s; a chapter
 *    change goes out at once,
 *  - leaving the tab sends anything pending (keepalive, survives unload),
 *  - a failed write stays queued and retries with backoff,
 *  - a newer write from another device (server clock) beats a stale queued one.
 * Nothing is stored in localStorage; only an expired session leaves its unsaved
 * places in sessionStorage until the next sign-in in this tab.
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
  /** Whose places these are. The session may be gone, or another account's, by
   * the time they are sent: another tab shares it. */
  private owner: string | null = null;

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

  /** Another account signed in since [owner]'s places were recorded. */
  private isForeign(owner: string | null): boolean {
    const now = getCurrentUsername();
    return !!owner && !!now && owner !== now;
  }

  private record(novel: string, pos: Position, sendParagraph: boolean) {
    if (this.isForeign(this.owner)) this.forget();
    const prevChapter =
      this.pending.get(novel)?.pos.chapter ?? this.acked.get(novel)?.chapter;
    this.owner = getCurrentUsername() ?? this.owner;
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

    const owner = this.owner;
    const next = (this.chain.get(novel) ?? Promise.resolve()).then(async () => {
      if (!this.latest.has(novel)) return; // saved by flushOnExit, or signed out
      if (this.isForeign(owner)) return this.settle(novel, item);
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
    if (this.isForeign(this.owner)) this.forget();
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
   * The session expired: the server takes nothing more until the reader signs
   * in again, so the unsaved places wait in this tab and leave the queue.
   */
  holdForSignIn() {
    const username = this.owner;
    if (!username || this.latest.size === 0) return;
    try {
      sessionStorage.setItem(
        HELD_KEY,
        JSON.stringify({ username, places: Array.from(this.latest.entries()) })
      );
    } catch {
      /* storage is blocked: the last few seconds are lost */
    }
    this.forget();
  }

  /** Signed in: save what that account's expired session couldn't, unless
   * another device has moved on since. Another account's places are dropped. */
  async resumeHeld(): Promise<void> {
    // The sign-in screen can open without a reload, the queue still in memory.
    if (this.owner !== getCurrentUsername()) this.forget();
    let held: { username: string; places: [string, Unsaved][] } | null = null;
    try {
      held = JSON.parse(sessionStorage.getItem(HELD_KEY) ?? "null");
      sessionStorage.removeItem(HELD_KEY);
    } catch {
      /* unreadable: nothing to resume */
    }
    if (!held || held.username !== getCurrentUsername()) return;
    await Promise.all(
      held.places.map(async ([novel, item]) => {
        if (this.latest.has(novel)) return;
        this.owner = held!.username;
        this.latest.set(novel, item);
        try {
          const server = await fetchUserProgressForNovel(novel);
          if (this.latest.get(novel) !== item) return; // read on meanwhile
          const place = server && {
            chapter: server.lastChapterRead,
            paragraph: server.lastParagraphIndex ?? null,
          };
          if (place && this.reconcile(novel, place, parseServerTime(server.lastReadDate))) return;
        } catch (err: any) {
          if (this.latest.get(novel) !== item) return;
          // Without knowing what the server has, an old place must not replace it.
          if ((err?.response?.status ?? err?.status) !== 404) {
            this.clearPending(novel);
            return;
          }
        }
        this.pending.set(novel, item);
        await this.send(novel);
      })
    );
  }

  /**
   * Signing out (call it before the token is cleared): send the last place
   * under this account, then forget everything, so nothing is written to the
   * account that signs in next.
   */
  endSession() {
    this.flushOnExit();
    this.forget();
  }

  private forget() {
    this.owner = null;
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
  window.addEventListener(SESSION_EXPIRED, () => progressSync.holdForSignIn());
  window.addEventListener("pagehide", () => progressSync.flushOnExit());
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") progressSync.flushOnExit();
  });
}
