import React from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";
import { Link, MemoryRouter, Route, Routes } from "react-router-dom";
import NovelsPage from "../NovelsPage";
import ChapterContentPage from "../ChapterContentPage";
import { resetAiFeatures } from "../../services/aiFeatures";

jest.mock("@mui/icons-material", () => new Proxy({}, { get: () => () => <span /> }));
const mockApi: Record<string, (...args: any[]) => any> = {};
jest.mock("../../services/api", () => {
  const call = (name: string) => (...args: any[]) =>
    mockApi[name] ? mockApi[name](...args) : Promise.resolve(null);
  return new Proxy(
    { __esModule: true },
    {
      get: (_t, name: string) => {
        if (name === "__esModule") return true;
        if (name === "API_BASE_URL") return "http://test";
        if (name === "default") return { get: () => Promise.reject(new Error("none")) };
        return call(name);
      },
    }
  );
});

const pause = (ms: number) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
let places: string[];

beforeEach(() => {
  localStorage.setItem("audiobook_username", "me");
  localStorage.setItem("audiobook_access_token", "tok");
  Object.assign(window, {
    scrollTo: jest.fn(),
    matchMedia: () => ({ matches: true, addEventListener() {}, removeEventListener() {} }),
    IntersectionObserver: class { observe() {} unobserve() {} disconnect() {} },
    ResizeObserver: class { observe() {} unobserve() {} disconnect() {} },
  });
  Element.prototype.scrollIntoView = jest.fn();
  Object.assign(URL, { createObjectURL: jest.fn(() => "blob:x"), revokeObjectURL: jest.fn() });
  Object.assign(HTMLMediaElement.prototype, { play: jest.fn(async () => {}), pause: jest.fn(), load: jest.fn() });
  places = [];
  for (const k of Object.keys(mockApi)) delete mockApi[k];
  Object.assign(mockApi, {
    fetchAiStatus: async () => ({ features: [], plan: "free", askDailyLimit: null }),
    fetchAiAnalysis: async () => ({}),
    fetchChapterContent: async (_n: string, c: number) => {
      if (c > 10) throw new Error("Chapter not found");
      return { chapterNumber: c, chapterTitle: `Chapter ${c}`, content: ["Para one.", `Para two of ${c}.`, "Para three."] };
    },
    fetchChapters: async () => ({ chapters: [{ chapterNumber: 10, chapterTitle: "x" }], total_pages: 1, current_page: 1 }),
    saveUserProgress: async (_n: string, c: number, p?: number) => { places.push(`${c}/${p}`); return null; },
    generateDualVoiceTts: async () => new Blob(["x"]),
  });
});

const open = (novel: string) =>
  render(
    <MemoryRouter initialEntries={[`/novels/${novel}/chapters/3`]}>
      <Routes>
        <Route path="/novels/:novelName/chapters/:chapterNumber" element={<ChapterContentPage />} />
      </Routes>
    </MemoryRouter>
  );

test("a library that can't load says so and shows no books", async () => {
  mockApi.fetchNovels = async () => { throw new Error("500"); };
  render(<MemoryRouter><NovelsPage /></MemoryRouter>);
  expect(await screen.findByText(/Couldn't load your library/)).toBeInTheDocument();
  expect(document.body.textContent).not.toMatch(/The Great Adventure/);
});

test("a chapter that doesn't exist is never saved as the place", async () => {
  open("book-a");
  fireEvent.click(await screen.findByText("Para two of 3."));
  await waitFor(() => expect(places).toContain("3/1"));
  fireEvent.change(document.querySelector('input[type="number"]')!, { target: { value: "999" } });
  fireEvent.click(screen.getByTitle("Go to chapter"));
  await screen.findByText(/Unable to Load/);
  await pause(200);
  expect(places.filter((p) => !p.startsWith("3/"))).toEqual([]);
});

test("a chapter that exists is saved once it has loaded", async () => {
  open("book-b");
  fireEvent.click(await screen.findByText("Para two of 3."));
  await waitFor(() => expect(places).toContain("3/1"));
  fireEvent.change(document.querySelector('input[type="number"]')!, { target: { value: "7" } });
  fireEvent.click(screen.getByTitle("Go to chapter"));
  await waitFor(() => expect(places.some((p) => p.startsWith("7/"))).toBe(true));
});

test("Download asks for the chapter with the chosen voices, and says when it fails", async () => {
  const asked: any[] = [];
  mockApi.downloadChapterMp3 = async (...args: any[]) => { asked.push(args); throw new Error("503"); };
  open("book-c");
  await screen.findByText("Para two of 3.");
  fireEvent.click(screen.getByTitle("Download Chapter as MP3"));
  expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't download this chapter");
  expect(asked[0].slice(0, 2)).toEqual(["book-c", 3]);
  expect(asked[0][2]).toMatch(/Neural$/);
});

test("the speaker's name is under a spoken paragraph only", async () => {
  mockApi.fetchChapterContent = async () => ({
    chapterNumber: 3,
    chapterTitle: "Chapter 3",
    // The blank paragraph is dropped on screen; names must not shift with it.
    content: ["Rain fell.", " ", "\u201cHello,\u201d said she."],
    speakers: { "2": "Elizabeth Bennet" },
  });
  open("book-d");
  const name = await screen.findByText("Elizabeth Bennet");
  expect(name.closest("p")).toHaveTextContent(/Hello/);
  expect(screen.getByText("Rain fell.").closest("p")).toHaveTextContent(/^Rain fell\.$/);

  fireEvent.click(screen.getByRole("button", { name: "Speaker names" }));
  expect(screen.getByText(/someone in disguise/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("switch", { name: "Speaker names" }));
  expect(screen.queryByText("Elizabeth Bennet")).toBeNull();
  expect(screen.getByText(/Hello/)).toBeInTheDocument();
  expect(localStorage.getItem("audiobook_speaker_names")).toBe("off");
  fireEvent.click(screen.getByRole("switch", { name: "Speaker names" }));
  expect(screen.getByText("Elizabeth Bennet")).toBeInTheDocument();
});

const gate = () => {
  let resolve!: (v?: any) => void;
  const promise = new Promise<any>((r) => { resolve = r; });
  return { promise, resolve };
};

test("a saved place that arrives late doesn't move a reader who picked a paragraph", async () => {
  const saved = gate();
  mockApi.fetchUserProgressForNovel = () => saved.promise;
  open("book-e");
  fireEvent.click(await screen.findByText("Para two of 3."));
  await waitFor(() => expect(places).toContain("3/1"));
  await act(async () => saved.resolve({ lastChapterRead: 3, lastParagraphIndex: 2 }));
  await pause(400);
  expect(places).not.toContain("3/2");
  expect(Element.prototype.scrollIntoView).not.toHaveBeenCalled();
});

test("a slow earlier chapter doesn't replace the one now open", async () => {
  const slow = gate();
  const load = mockApi.fetchChapterContent;
  mockApi.fetchChapterContent = (n: string, c: number) =>
    c === 5 ? slow.promise.then(() => load(n, c)) : load(n, c);
  render(
    <MemoryRouter initialEntries={["/novels/book-f/chapters/5"]}>
      <Link to="/novels/book-f/chapters/7">jump</Link>
      <Routes>
        <Route path="/novels/:novelName/chapters/:chapterNumber" element={<ChapterContentPage />} />
      </Routes>
    </MemoryRouter>
  );
  fireEvent.click(screen.getByText("jump"));
  await screen.findByText("Para two of 7.");
  await act(async () => slow.resolve());
  await pause(50);
  expect(screen.getByText("Para two of 7.")).toBeInTheDocument();
});

test("coming back to the tab doesn't move a reader who picked a paragraph meanwhile", async () => {
  open("book-g");
  await screen.findByText("Para two of 3.");
  await waitFor(() => expect(places).toContain("3/undefined"));
  const saved = gate();
  mockApi.fetchUserProgressForNovel = () => saved.promise;
  fireEvent(document, new Event("visibilitychange"));
  fireEvent.click(screen.getByText("Para two of 3."));
  await act(async () => saved.resolve({ lastChapterRead: 3, lastParagraphIndex: 2, lastReadDate: "2099-01-01 00:00:00" }));
  await pause(400);
  expect(places).not.toContain("3/2");
  expect(Element.prototype.scrollIntoView).not.toHaveBeenCalled();
});

test("opening a chapter again resumes at a place still on its way to the server", async () => {
  mockApi.fetchUserProgressForNovel = async () => ({ lastChapterRead: 3, lastParagraphIndex: 1, lastReadDate: "2020-01-01 00:00:00" });
  mockApi.saveUserProgress = () => new Promise(() => {});
  const first = open("book-h");
  fireEvent.click(await screen.findByText("Para three."));
  await pause(50);
  first.unmount();
  (Element.prototype.scrollIntoView as jest.Mock).mockClear();
  open("book-h");
  await waitFor(() => expect(Element.prototype.scrollIntoView).toHaveBeenCalled());
  const el = (Element.prototype.scrollIntoView as jest.Mock).mock.instances[0] as HTMLElement;
  expect(el.getAttribute("data-paragraph-index")).toBe("2");
});

test("the chapter bar's icon buttons and number box have names", async () => {
  open("book-i");
  await screen.findByText("Para two of 3.");
  // "Previous" is a bare arrow on narrow screens, where its text is hidden.
  for (const name of ["Back to chapters", "Previous chapter", "Go to chapter"]) {
    expect(screen.getByRole("button", { name })).toBeInTheDocument();
  }
  expect(screen.getByRole("spinbutton", { name: "Chapter number" })).toHaveValue(3);
  screen.getAllByRole("button").forEach((b) => expect(b).toHaveAccessibleName());
});

test("coming back to the tab leaves a reader who scrolled on where they are, but follows the phone", async () => {
  let paragraph = 1;
  mockApi.fetchUserProgressForNovel = async () => ({ lastChapterRead: 3, lastParagraphIndex: paragraph, lastReadDate: "2020-01-01 00:00:00" });
  const scrolled = Element.prototype.scrollIntoView as jest.Mock;
  open("book-j");
  await waitFor(() => expect(scrolled).toHaveBeenCalledTimes(1)); // resumed there
  await waitFor(() => expect(places).toContain("3/undefined"));
  await pause(20);
  fireEvent(document, new Event("visibilitychange"));
  await pause(400);
  expect(scrolled).toHaveBeenCalledTimes(1);

  paragraph = 2; // moved on the phone
  fireEvent(document, new Event("visibilitychange"));
  await waitFor(() => expect(scrolled).toHaveBeenCalledTimes(2));
  fireEvent(document, new Event("visibilitychange"));
  await pause(400);
  expect(scrolled).toHaveBeenCalledTimes(2);
});

test("picking a paragraph stops the recap, which would otherwise restart the chapter when it ends", async () => {
  resetAiFeatures();
  mockApi.fetchAiStatus = async () => ({ features: ["recap"], plan: "free", askDailyLimit: null });
  mockApi.fetchRecap = async () => ({ novel: "book-k", currentChapter: 3, chapters: [{ chapterNumber: 2, title: null, summary: "They left." }] });
  mockApi.generateTts = async () => new Blob(["x"]);
  open("book-k");
  fireEvent.click((await screen.findAllByRole("button", { name: /Listen$/ }))[0]);
  const play = HTMLMediaElement.prototype.play as jest.Mock;
  await waitFor(() => expect(play).toHaveBeenCalled());
  const recapAudio = play.mock.instances[0] as unknown as HTMLAudioElement;
  fireEvent.click(screen.getByText("Para three."));
  act(() => { recapAudio.dispatchEvent(new Event("ended")); });
  await pause(50);
  expect(screen.getByText("Para three.").closest("p")).toHaveAttribute("aria-current", "true");
  resetAiFeatures();
});

test("after a click on a paragraph, Space pauses and arrows move, wherever the reading has got to", async () => {
  open("book-n");
  const clicked = await screen.findByText("Para one.");
  fireEvent.click(clicked);
  const button = await screen.findByTestId("play-button");
  await pause(50);
  clicked.focus(); // a click focuses it, and focus stays there as reading moves on
  fireEvent.keyDown(clicked, { key: "ArrowRight" });
  await waitFor(() => expect(screen.getByText("Para two of 3.").closest("p")).toHaveAttribute("aria-current", "true"));
  await waitFor(() => expect(button).toHaveAccessibleName("Pause"));
  fireEvent.keyDown(clicked, { key: " ", code: "Space" });
  await waitFor(() => expect(button).toHaveAccessibleName("Play"));
  expect(screen.getByText("Para two of 3.").closest("p")).toHaveAttribute("aria-current", "true");
  fireEvent.keyDown(clicked, { key: "Enter", code: "Enter" });
  await waitFor(() => expect(clicked).toHaveAttribute("aria-current", "true"));
});

test("closing the player gives focus to the button that opens it again", async () => {
  open("book-o");
  fireEvent.click(await screen.findByText("Para one."));
  fireEvent.click(await screen.findByRole("button", { name: "Close player" }));
  expect(screen.getByRole("button", { name: /Start Audio Playback|Resume listening here/ })).toHaveFocus();
});

test("closing the player with the mouse leaves Space for scrolling, not for starting the chapter over", async () => {
  open("book-p");
  fireEvent.click(await screen.findByText("Para one."));
  const close = await screen.findByRole("button", { name: "Close player" });
  close.focus();
  fireEvent.click(close, { detail: 1 }); // the keyboard's click has detail 0
  expect(screen.getByRole("button", { name: /Start Audio Playback|Resume listening here/ })).not.toHaveFocus();
});

test("jumping to the last chapter doesn't offer a next one", async () => {
  open("book-l");
  await screen.findByText(/Chapter 3 of 10/);
  fireEvent.change(screen.getByRole("spinbutton", { name: "Chapter number" }), { target: { value: "10" } });
  fireEvent.click(screen.getByRole("button", { name: "Go to chapter" }));
  await screen.findByText("Para two of 10.");
  expect(screen.queryByTitle("Go to next chapter")).toBeNull();
  expect(screen.getByTitle("You've reached the last chapter")).toBeDisabled();
});

test("only one voice at a time: recap, chapter and answer silence each other", async () => {
  resetAiFeatures();
  mockApi.fetchAiStatus = async () => ({ features: ["recap", "ask"], plan: "pro", askDailyLimit: null });
  mockApi.fetchRecap = async () => ({ novel: "book-m", currentChapter: 3, chapters: [{ chapterNumber: 2, title: null, summary: "They left." }] });
  mockApi.askBook = async () => ({ answer: "A sailor.", source: "model", chapters: [2] });
  mockApi.generateTts = async () => new Blob(["x"]);
  const speaking = new Set<HTMLMediaElement>();
  Object.assign(HTMLMediaElement.prototype, {
    play: async function (this: HTMLMediaElement) { speaking.add(this); },
    pause: function (this: HTMLMediaElement) { speaking.delete(this); },
  });
  open("book-m");
  fireEvent.click(await screen.findByText("Para three."));
  await waitFor(() => expect(speaking.size).toBe(1));
  const [chapter] = Array.from(speaking);
  await pause(50); // play() has settled, as it has in a browser by the time sound is heard

  fireEvent.click(screen.getAllByRole("button", { name: /Listen$/ })[0]);
  await waitFor(() => expect(speaking.size === 1 && !speaking.has(chapter)).toBe(true));
  const [recap] = Array.from(speaking);
  expect(screen.getByTestId("play-button")).toHaveAccessibleName("Play");

  fireEvent.click(screen.getByText("What just happened?"));
  fireEvent.click(await screen.findByRole("button", { name: "Read aloud" }));
  await waitFor(() => expect(speaking.size === 1 && !speaking.has(chapter) && !speaking.has(recap)).toBe(true));

  fireEvent.click(screen.getByTestId("play-button"));
  await waitFor(() => expect(speaking.has(chapter)).toBe(true));
  await waitFor(() => expect(speaking.size).toBe(1));
  expect(screen.getByRole("button", { name: "Read aloud" })).toBeInTheDocument();
  resetAiFeatures();
});
