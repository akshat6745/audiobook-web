import { parseServerTime, retryDelayMs } from "../progressSync";

const mockSave = jest.fn();
jest.mock("../api", () => ({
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
