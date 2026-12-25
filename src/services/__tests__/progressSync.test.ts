import { parseServerTime, retryDelayMs } from "../progressSync";

const mockSave = jest.fn();
const mockPlace = jest.fn();
jest.mock("../api", () => ({
  fetchUserProgressForNovel: (...args: any[]) => mockPlace(...args),
  API_BASE_URL: "http://test",
  saveUserProgress: (...args: any[]) => mockSave(...args),
}));

// A fresh singleton per test (module state holds the queues).
const load = () => {
  let mod: typeof import("../progressSync");
  jest.isolateModules(() => {
    mod = require("../progressSync");
  });
  return mod!.progressSync;
};

const flushPromises = () => new Promise((r) => jest.requireActual("timers").setImmediate(r));

beforeEach(() => {
  jest.useFakeTimers();
  mockSave.mockReset();
  mockSave.mockImplementation(async (novel: string, chapter: number, paragraph?: number) => ({
    novelName: novel,
    lastChapterRead: chapter,
    lastParagraphIndex: paragraph ?? null,
    lastReadDate: "2026-11-30 07:00:00",
  }));
});

afterEach(() => jest.useRealTimers());

test("server times without a zone are UTC", () => {
  expect(parseServerTime("2026-11-30 07:13:59")).toBe(Date.UTC(2026, 10, 30, 7, 13, 59));
  expect(parseServerTime("2026-11-30T12:43:59+05:30")).toBe(Date.UTC(2026, 10, 30, 7, 13, 59));
  expect(parseServerTime(null)).toBeNull();
});

test("retry backoff doubles from 15 s, capped at 5 min", () => {
  expect(retryDelayMs(1)).toBe(15_000);
  expect(retryDelayMs(2)).toBe(30_000);
  expect(retryDelayMs(20)).toBe(300_000);
});

test("first write goes out at once, then throttled to the latest", async () => {
  const sync = load();
  sync.recordParagraph("wok", 3, 1);
  await flushPromises();
  expect(mockSave).toHaveBeenCalledTimes(1);
  sync.recordParagraph("wok", 3, 2);
  sync.recordParagraph("wok", 3, 3);
  await flushPromises();
  expect(mockSave).toHaveBeenCalledTimes(1);
  jest.advanceTimersByTime(10_000);
  await flushPromises();
  expect(mockSave).toHaveBeenCalledTimes(2);
  expect(mockSave).toHaveBeenLastCalledWith("wok", 3, 3);
});

test("a chapter change is sent immediately", async () => {
  const sync = load();
  sync.recordParagraph("wok", 3, 1);
  await flushPromises();
  sync.recordParagraph("wok", 4, 0);
  await flushPromises();
  expect(mockSave).toHaveBeenCalledTimes(2);
  expect(mockSave).toHaveBeenLastCalledWith("wok", 4, 0);
});

test("opening the same chapter keeps a queued paragraph", async () => {
  const sync = load();
  sync.recordParagraph("wok", 3, 1);
  await flushPromises();
  sync.recordParagraph("wok", 3, 9); // throttled
  sync.recordChapter("wok", 3);
  await sync.flush();
  expect(mockSave).toHaveBeenLastCalledWith("wok", 3, 9);
});

test("chapter-only write omits the paragraph", async () => {
  const sync = load();
  sync.recordChapter("wok", 5);
  await flushPromises();
  expect(mockSave).toHaveBeenCalledWith("wok", 5, undefined);
});

test("a failed write is retried", async () => {
  const sync = load();
  mockSave.mockRejectedValueOnce(new Error("offline"));
  sync.recordParagraph("wok", 3, 4);
  await flushPromises();
  expect(sync.hasPending("wok")).toBe(true);
  jest.advanceTimersByTime(15_000);
  await flushPromises();
  expect(mockSave).toHaveBeenCalledTimes(2);
  expect(sync.hasPending("wok")).toBe(false);
  expect(sync.lastAcked("wok")).toEqual({ chapter: 3, paragraph: 4 });
});

test("a 4xx is not retried", async () => {
  const sync = load();
  mockSave.mockRejectedValueOnce({ response: { status: 404 } });
  sync.recordParagraph("gone", 1, 1);
  await flushPromises();
  expect(sync.hasPending("gone")).toBe(false);
});

test("a newer write from another device drops the stale queued one", async () => {
  const sync = load();
  mockSave.mockRejectedValueOnce(new Error("offline"));
  sync.recordParagraph("wok", 3, 4);
  await flushPromises();
  const later = Date.now() + 5_000;
  expect(sync.reconcile("wok", { chapter: 9, paragraph: 2 }, later)).toBe(true);
  expect(sync.hasPending("wok")).toBe(false);
  jest.advanceTimersByTime(300_000);
  await flushPromises();
  expect(mockSave).toHaveBeenCalledTimes(1);
});

test("an older server value doesn't beat the queued position", async () => {
  const sync = load();
  mockSave.mockRejectedValueOnce(new Error("offline"));
  sync.recordParagraph("wok", 3, 4);
  await flushPromises();
  expect(sync.reconcile("wok", { chapter: 1, paragraph: 0 }, Date.now() - 60_000)).toBe(false);
  expect(sync.hasPending("wok")).toBe(true);
});

test("leaving the tab sends pending writes with keepalive", async () => {
  const sync = load();
  const fetchMock = jest.fn().mockResolvedValue({});
  (global as any).fetch = fetchMock;
  sync.recordParagraph("wok", 3, 1);
  await flushPromises();
  sync.recordParagraph("wok", 3, 7); // throttled
  sync.flushOnExit();
  expect(fetchMock).toHaveBeenCalledTimes(1);
  const [, init] = fetchMock.mock.calls[0];
  expect(init.keepalive).toBe(true);
  expect(JSON.parse(init.body)).toEqual({ novelName: "wok", lastChapterRead: 3, paragraphIndex: 7 });
  expect(sync.hasPending("wok")).toBe(false);
});

test("a chapter-only write never claims another device's paragraph as ours", async () => {
  const sync = load();
  // The phone saved paragraph 20 just before this tab's chapter-only write.
  mockSave.mockResolvedValueOnce({
    novelName: "wok",
    lastChapterRead: 3,
    lastParagraphIndex: 20,
    lastReadDate: "2026-11-30 07:00:00",
  });
  sync.recordChapter("wok", 3);
  await flushPromises();
  expect(sync.lastAcked("wok")).toEqual({ chapter: 3, paragraph: null });
});

test("a chapter the server refuses is dropped, not retried", async () => {
  const sync = load();
  mockSave.mockRejectedValue(Object.assign(new Error("Chapter not found"), { status: 404 }));
  sync.recordParagraph("wok", 999, 1);
  await flushPromises();
  await flushPromises();
  expect(sync.hasPending("wok")).toBe(false);
  jest.advanceTimersByTime(600_000);
  await flushPromises();
  expect(mockSave).toHaveBeenCalledTimes(1);
});

const gate = () => {
  let resolve!: (v?: any) => void;
  let reject!: (e: any) => void;
  const promise = new Promise<any>((a, b) => { resolve = a; reject = b; });
  return { promise, resolve, reject };
};

test("a failed write isn't retried over a newer saved one", async () => {
  const sync = load();
  const first = gate();
  mockSave.mockReturnValueOnce(first.promise);
  sync.recordParagraph("wok", 3, 4);
  sync.recordParagraph("wok", 4, 0); // chapter change: queued behind the first
  await flushPromises();
  first.reject(new Error("offline"));
  await flushPromises();
  expect(mockSave).toHaveBeenLastCalledWith("wok", 4, 0);
  jest.advanceTimersByTime(600_000);
  await flushPromises();
  expect(mockSave).toHaveBeenCalledTimes(2);
  expect(sync.unsaved("wok")).toBeUndefined();
});

test("opening the chapter again keeps a paragraph whose write then fails", async () => {
  const sync = load();
  const first = gate();
  mockSave.mockReturnValueOnce(first.promise);
  sync.recordParagraph("wok", 3, 9);
  await flushPromises();
  sync.recordChapter("wok", 3);
  first.reject(new Error("offline"));
  await flushPromises();
  jest.advanceTimersByTime(15_000);
  await flushPromises();
  expect(mockSave).toHaveBeenLastCalledWith("wok", 3, 9);
});

test("the server's older place doesn't beat a write still on its way", async () => {
  const sync = load();
  const first = gate();
  mockSave.mockReturnValueOnce(first.promise);
  sync.recordParagraph("wok", 3, 9);
  await flushPromises();
  const before = sync.unsaved("wok");
  const old = Date.now() - 60_000;
  expect(sync.reconcile("wok", { chapter: 3, paragraph: 5 }, old)).toBe(false);
  first.resolve(null);
  await flushPromises();
  expect(sync.reconcile("wok", { chapter: 3, paragraph: 5 }, old, before)).toBe(false);
  expect(sync.reconcile("wok", { chapter: 3, paragraph: 5 }, old)).toBe(true);
});

test("closing the tab repeats a write that was still on its way", async () => {
  const sync = load();
  const fetchMock = jest.fn().mockResolvedValue({ ok: true });
  (global as any).fetch = fetchMock;
  mockSave.mockReturnValueOnce(gate().promise);
  sync.recordParagraph("wok", 3, 1);
  sync.recordParagraph("wok", 4, 0);
  await flushPromises();
  sync.flushOnExit();
  expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ novelName: "wok", lastChapterRead: 4, paragraphIndex: 0 });
});

test("a write that fails while the tab is hidden is queued again", async () => {
  const sync = load();
  (global as any).fetch = jest.fn().mockRejectedValue(new Error("offline"));
  sync.recordParagraph("wok", 3, 1);
  await flushPromises();
  sync.recordParagraph("wok", 3, 7); // throttled
  sync.flushOnExit();
  await flushPromises();
  jest.advanceTimersByTime(15_000);
  await flushPromises();
  expect(mockSave).toHaveBeenLastCalledWith("wok", 3, 7);
});

test("a place saved while hiding the tab counts as this tab's own", async () => {
  const sync = load();
  (global as any).fetch = jest.fn().mockResolvedValue({ ok: true });
  sync.recordParagraph("wok", 3, 1);
  await flushPromises();
  sync.recordParagraph("wok", 3, 7); // throttled
  sync.flushOnExit();
  await flushPromises();
  expect(sync.lastAcked("wok")).toEqual({ chapter: 3, paragraph: 7 });
});

test("signing out sends the last place under the old account and leaves nothing for the next", async () => {
  const sync = load();
  localStorage.setItem("audiobook_access_token", "first-user");
  const fetchMock = jest.fn().mockRejectedValue(new Error("offline"));
  (global as any).fetch = fetchMock;
  const slow = gate();
  mockSave.mockReturnValueOnce(slow.promise);
  sync.recordParagraph("wok", 3, 1);
  sync.recordParagraph("wok", 4, 0); // queued behind the first
  await flushPromises();
  sync.endSession();
  localStorage.setItem("audiobook_access_token", "second-user");
  expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe("Bearer first-user");
  expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ novelName: "wok", lastChapterRead: 4, paragraphIndex: 0 });
  slow.resolve(null);
  await flushPromises();
  jest.advanceTimersByTime(600_000);
  await flushPromises();
  expect(mockSave).toHaveBeenCalledTimes(1);
  expect(sync.unsaved("wok")).toBeUndefined();
});

test.each([["a place queued behind a slow save", false], ["a place closing the tab would send", true]])(
  "%s never goes out under the account that signed in since",
  async (_what, closing) => {
    const signIn = (name: string) => {
      localStorage.setItem("audiobook_username", name);
      localStorage.setItem("audiobook_access_token", `${name}-token`);
    };
    signIn("Ann");
    const sync = load();
    const fetchMock = jest.fn().mockResolvedValue({ ok: true, status: 200 });
    (global as any).fetch = fetchMock;
    const slow = gate();
    mockSave.mockReturnValueOnce(slow.promise);
    sync.recordParagraph("wok", 3, 1);
    sync.recordParagraph("wok", 4, 7); // Ann's, queued behind the first
    await flushPromises();
    if (closing) {
      signIn("Bob"); // in another tab
      sync.flushOnExit();
      expect(fetchMock).not.toHaveBeenCalled();
    } else {
      sync.endSession();
      signIn("Bob");
      sync.recordChapter("wok", 4); // Bob opens the same book
    }
    slow.resolve(null);
    await flushPromises();
    jest.advanceTimersByTime(600_000);
    await flushPromises();
    expect(mockSave.mock.calls).not.toContainEqual(["wok", 4, 7]);
    if (!closing) expect(mockSave).toHaveBeenLastCalledWith("wok", 4, undefined);
    localStorage.clear();
  }
);

describe("a session that expires mid-listen", () => {
  const signIn = (name: string) => {
    localStorage.setItem("audiobook_username", name);
    localStorage.setItem("audiobook_access_token", "tok");
  };
  // Heard up to 4/7, saved up to 4/1; then the server refuses the token, and
  // the page reloads at the sign-in screen: a new module with empty queues.
  const expire = async () => {
    jest.setSystemTime(Date.UTC(2026, 10, 30, 8, 0, 0));
    signIn("Ann");
    const before = load();
    before.recordParagraph("wok", 4, 1);
    await flushPromises();
    before.recordParagraph("wok", 4, 7);
    window.dispatchEvent(new Event("audiobook:session-expired"));
    localStorage.clear();
    window.dispatchEvent(new Event("audiobook:session-expired")); // a second refused request
    before.endSession();
    mockSave.mockClear();
    return load();
  };
  const serverHas = (paragraph: number, time: string) =>
    mockPlace.mockResolvedValue({ lastChapterRead: 4, lastParagraphIndex: paragraph, lastReadDate: time });

  beforeEach(() => {
    sessionStorage.clear();
    (global as any).fetch = jest.fn().mockResolvedValue({ ok: false, status: 401 });
  });
  afterEach(() => { sessionStorage.clear(); localStorage.clear(); });

  test("the last place is saved after signing in again, once", async () => {
    const sync = await expire();
    serverHas(1, "2026-11-30 07:59:58");
    signIn("Ann");
    await sync.resumeHeld();
    expect(mockSave.mock.calls).toEqual([["wok", 4, 7]]);
    await sync.resumeHeld();
    expect(mockSave).toHaveBeenCalledTimes(1);
  });

  test("nothing goes to another account", async () => {
    const sync = await expire();
    serverHas(1, "2026-11-30 07:59:58");
    signIn("Bob");
    await sync.resumeHeld();
    signIn("Ann");
    await sync.resumeHeld();
    expect(mockSave).not.toHaveBeenCalled();
    expect(sync.unsaved("wok")).toBeUndefined();
  });

  test("a phone that read on meanwhile wins", async () => {
    const sync = await expire();
    serverHas(30, "2026-11-30 08:30:00");
    signIn("Ann");
    await sync.resumeHeld();
    expect(mockSave).not.toHaveBeenCalled();
    expect(sync.unsaved("wok")).toBeUndefined();
  });

  test("without the server's place, the old one isn't written blindly", async () => {
    const sync = await expire();
    mockPlace.mockRejectedValue(Object.assign(new Error("busy"), { status: 503 }));
    signIn("Ann");
    await sync.resumeHeld();
    expect(mockSave).not.toHaveBeenCalled();
    expect(sync.unsaved("wok")).toBeUndefined();
  });

  // Another tab lost the session, so this one is shown the sign-in screen
  // without a reload: its queue is still in memory when Bob signs in.
  test.each([
    ["before the queued write goes out", 0],
    ["after the queued write was refused", 10_000],
  ])("nothing goes to another account signing in on the same page, %s", async (_when, wait) => {
    jest.setSystemTime(Date.UTC(2026, 10, 30, 8, 0, 0));
    signIn("Ann");
    const sync = load();
    sync.recordParagraph("wok", 4, 1);
    await flushPromises();
    sync.recordParagraph("wok", 4, 7);
    localStorage.clear();
    mockSave.mockImplementationOnce(async () => {
      window.dispatchEvent(new Event("audiobook:session-expired"));
      throw Object.assign(new Error("expired"), { status: 401 });
    });
    jest.advanceTimersByTime(wait);
    await flushPromises();
    mockSave.mockReset();

    signIn("Bob");
    await sync.resumeHeld();
    jest.advanceTimersByTime(600_000);
    await flushPromises();
    expect(mockSave).not.toHaveBeenCalled();
    expect(sync.unsaved("wok")).toBeUndefined();
  });

  test("the same reader signing in on the same page keeps the place", async () => {
    jest.setSystemTime(Date.UTC(2026, 10, 30, 8, 0, 0));
    signIn("Ann");
    const sync = load();
    sync.recordParagraph("wok", 4, 1);
    await flushPromises();
    sync.recordParagraph("wok", 4, 7);
    localStorage.clear();
    window.dispatchEvent(new Event("audiobook:session-expired"));
    mockSave.mockClear();
    serverHas(1, "2026-11-30 07:59:58");
    signIn("Ann");
    await sync.resumeHeld();
    jest.advanceTimersByTime(600_000);
    await flushPromises();
    expect(mockSave.mock.calls).toEqual([["wok", 4, 7]]);
  });
});
