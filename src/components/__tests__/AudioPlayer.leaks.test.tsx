import React from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import "@testing-library/jest-dom";
import AudioPlayer from "../AudioPlayer";
import { generateDualVoiceTts } from "../../services/api";

jest.mock("@mui/icons-material", () => new Proxy({}, { get: () => () => <span /> }));
// Only the network is replaced: the real TTS service runs.
jest.mock("../../services/api", () => ({
  __esModule: true,
  default: { get: jest.fn() },
  generateDualVoiceTts: jest.fn(),
}));

const tts = generateDualVoiceTts as jest.Mock;
const pause = (ms: number) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const asked = () => tts.mock.calls.map(([r]) => r.text);
// eslint-disable-next-line testing-library/no-node-access
const audio = () => document.querySelector("audio") as HTMLAudioElement;

let live: Map<string, string>; // blob address -> the text it speaks

beforeEach(() => {
  let n = 0;
  live = new Map();
  Object.assign(URL, {
    createObjectURL: (b: any) => {
      const url = `blob:http://localhost/${n++}`;
      live.set(url, b.text);
      return url;
    },
    revokeObjectURL: (url: string) => live.delete(url),
  });
  Object.assign(HTMLMediaElement.prototype, {
    // Like a browser: only an address that still exists plays.
    play: jest.fn(async function (this: HTMLMediaElement) {
      if (!live.has(this.src)) throw new Error("no supported source");
    }),
    pause: jest.fn(),
    load: jest.fn(),
  });
  tts.mockImplementation(async ({ text }) => Object.assign(new Blob([text], { type: "audio/mpeg" }), { text }));
  jest.spyOn(console, "error").mockImplementation(() => {});
  jest.spyOn(console, "log").mockImplementation(() => {});
});

const lines = (...texts: string[]) => texts.map((text, index) => ({ text, index }));
const long = (name: string) => `${name} ${"x".repeat(1600)}`; // one fills the preload budget
const props = (over: Partial<React.ComponentProps<typeof AudioPlayer>> = {}) => ({
  paragraphs: lines("One.", "Two.", "Three."),
  currentParagraphIndex: 0,
  onParagraphChange: jest.fn(),
  onClose: jest.fn(),
  isVisible: true,
  onChapterComplete: jest.fn(),
  hasNextChapter: true,
  ...over,
});

test("each clip has one address, and closing the player releases them all", async () => {
  const { unmount } = render(<AudioPlayer {...props()} />);
  await waitFor(() => expect(tts).toHaveBeenCalledTimes(3));
  await pause(20);
  expect(Array.from(live.values()).sort()).toEqual(["One.", "Three.", "Two."]);
  unmount();
  expect(live.size).toBe(0);
});

test("closing while a clip is being made drops it and asks for no more", async () => {
  let done: (b: Blob) => void = () => {};
  tts.mockImplementationOnce(() => new Promise((r) => { done = r; }));
  const { unmount } = render(<AudioPlayer {...props()} />);
  await waitFor(() => expect(asked()).toEqual(["One."]));
  unmount();
  done(Object.assign(new Blob(["x"], { type: "audio/mpeg" }), { text: "One." }));
  await pause(150);
  expect(live.size).toBe(0);
  expect(asked()).toEqual(["One."]);
});

test("leaving for the next chapter asks for nothing from the old one", async () => {
  const old = lines(long("Old 0"), long("Old 1"));
  const { rerender, unmount } = render(<AudioPlayer {...props({ paragraphs: old, currentParagraphIndex: 1, currentChapterNumber: 3 })} />);
  await waitFor(() => expect(tts).toHaveBeenCalledTimes(1));
  await pause(150);
  // What the page does: new address and place first, then its loading screen.
  rerender(<AudioPlayer {...props({ paragraphs: old, currentParagraphIndex: 0, currentChapterNumber: 4 })} />);
  unmount();
  await pause(150);
  expect(tts).toHaveBeenCalledTimes(1);
});

test("a new chapter releases the old clips and never plays them", async () => {
  const { rerender } = render(<AudioPlayer {...props({ paragraphs: lines("Old 0.", "Old 1."), currentParagraphIndex: 1 })} />);
  await waitFor(() => expect(live.get(audio().src)).toBe("Old 1."));
  rerender(<AudioPlayer {...props({ paragraphs: lines("New 0.", "New 1.") })} />);
  await waitFor(() => expect(live.get(audio().src)).toBe("New 0."));
  await pause(150);
  expect(live.get(audio().src)).toBe("New 0.");
  expect(Array.from(live.values()).sort()).toEqual(["New 0.", "New 1."]);
  expect(asked()).toEqual(["Old 1.", "New 0.", "New 1."]);
});

test("a new chapter of the same length at the same place still loads", async () => {
  const { rerender } = render(<AudioPlayer {...props({ paragraphs: lines("Old 0.") })} />);
  await waitFor(() => expect(live.get(audio().src)).toBe("Old 0."));
  rerender(<AudioPlayer {...props({ paragraphs: lines("New 0.") })} />);
  await waitFor(() => expect(live.get(audio().src)).toBe("New 0."));
  expect(Array.from(live.values())).toEqual(["New 0."]);
});

test("a refused paragraph is asked for again by itself, and then plays", async () => {
  tts.mockRejectedValueOnce(Object.assign(new Error("busy"), { status: 502 }));
  render(<AudioPlayer {...props({ paragraphs: lines("One.") })} />);
  await waitFor(() => expect(live.get(audio().src)).toBe("One."), { timeout: 3000 });
  expect(asked()).toEqual(["One.", "One."]);
  expect(screen.getByTestId("play-button")).toHaveAccessibleName("Pause");
});

test("a paragraph refused three times stops at Play and says what to do", async () => {
  const refuse = Object.assign(new Error("Request failed with status code 502"), { isAxiosError: true, response: { status: 502 } });
  tts.mockRejectedValue(refuse);
  render(<AudioPlayer {...props({ paragraphs: lines("One.") })} />);
  expect(await screen.findByText(/Couldn't make the audio.*Press play to try again/, {}, { timeout: 6000 })).toBeInTheDocument();
  expect(asked()).toEqual(["One.", "One.", "One."]);
  expect(screen.getByTestId("play-button")).toHaveAccessibleName("Play");
  expect(screen.getByTestId("play-button")).toBeEnabled();
}, 10000);

test("closing the player ends the retries", async () => {
  tts.mockRejectedValue(new Error("offline"));
  const { unmount } = render(<AudioPlayer {...props({ paragraphs: lines("One.") })} />);
  await waitFor(() => expect(asked()).toEqual(["One."]));
  unmount();
  await pause(1300);
  expect(asked()).toEqual(["One."]);
});

test("a request that can't work stops at Play, and one press tries again and plays", async () => {
  tts.mockRejectedValueOnce(Object.assign(new Error("The voice service is busy"), { status: 400 }));
  render(<AudioPlayer {...props({ paragraphs: lines("One.") })} />);
  expect(await screen.findByText("The voice service is busy")).toBeInTheDocument();
  await waitFor(() => expect(screen.getByTestId("play-button")).toHaveAccessibleName("Play"));

  fireEvent.click(screen.getByTestId("play-button"));
  await waitFor(() => expect(live.get(audio().src)).toBe("One."));
  await waitFor(() => expect(screen.getByTestId("play-button")).toHaveAccessibleName("Pause"));
  expect(screen.queryByText("The voice service is busy")).not.toBeInTheDocument();
  expect(asked()).toEqual(["One.", "One."]);
});

test("a failure further on doesn't stop the paragraph that is playing", async () => {
  tts.mockImplementation(async ({ text }) => {
    if (text === "Two.") throw new Error("busy");
    return Object.assign(new Blob([text], { type: "audio/mpeg" }), { text });
  });
  render(<AudioPlayer {...props()} />);
  await waitFor(() => expect(asked()).toEqual(["One.", "Two.", "Three."]));
  await pause(50);
  expect(live.get(audio().src)).toBe("One.");
  expect(screen.getByTestId("play-button")).toHaveAccessibleName("Pause");
});

test("the message goes away once a blocked clip plays", async () => {
  // Browsers refuse sound until the reader clicks something.
  let clicked = false;
  (HTMLMediaElement.prototype.play as jest.Mock).mockImplementation(async () => {
    if (!clicked) throw new DOMException("blocked", "NotAllowedError");
  });
  render(<AudioPlayer {...props({ paragraphs: lines("One.") })} />);
  expect(await screen.findByText(/Failed to play audio/)).toBeInTheDocument();
  await waitFor(() => expect(screen.getByTestId("play-button")).toHaveAccessibleName("Play"));
  clicked = true;
  fireEvent.click(screen.getByTestId("play-button"));
  await waitFor(() => expect(screen.getByTestId("play-button")).toHaveAccessibleName("Pause"));
  await waitFor(() => expect(screen.queryByText(/Failed to play audio/)).not.toBeInTheDocument());
});

test("pausing while the next paragraph is being made keeps it silent", async () => {
  let done: (b: Blob) => void = () => {};
  const speak = tts.getMockImplementation()!;
  tts.mockImplementation((r) => (r.text === "Two." ? new Promise((res) => { done = res; }) : speak(r)));
  // The page keeps one list of paragraphs; props() would make a new one each time.
  const paragraphs = lines("One.", "Two.");
  const Page = () => {
    const [at, setAt] = React.useState(0);
    return <AudioPlayer {...props({ paragraphs, currentParagraphIndex: at, onParagraphChange: setAt })} />;
  };
  render(<Page />);
  await waitFor(() => expect(asked()).toEqual(["One.", "Two."]));
  await waitFor(() => expect(screen.getByTestId("play-button")).toHaveAccessibleName("Pause"));
  const play = HTMLMediaElement.prototype.play as jest.Mock;
  fireEvent.click(screen.getByLabelText("Next paragraph"));
  await waitFor(() => expect(screen.getByTestId("play-button")).toHaveAccessibleName("Pause"));
  play.mockClear();
  fireEvent.keyDown(document.body, { code: "Space" });
  await act(async () => done(Object.assign(new Blob(["x"], { type: "audio/mpeg" }), { text: "Two." })));
  await pause(150);
  expect(play).not.toHaveBeenCalled();
  expect(screen.getByTestId("play-button")).toHaveAccessibleName("Play");
});

test("each voice is listed once, in the group its label names", async () => {
  render(<AudioPlayer {...props()} />);
  fireEvent.click(screen.getByRole("button", { name: "Voices" }));
  for (const select of screen.getAllByRole("combobox")) {
    const values = within(select).getAllByRole("option").map((o) => (o as HTMLOptionElement).value);
    expect(new Set(values).size).toBe(values.length);
    expect(values).toHaveLength(7);
    for (const kind of ["Male", "Female"]) {
      const names = within(within(select).getByRole("group", { name: `${kind} voices` }))
        .getAllByRole("option")
        .map((o) => o.textContent);
      expect(names.filter((n) => !n!.includes(`(${kind}`))).toEqual([]);
    }
  }
  await pause(150);
});
