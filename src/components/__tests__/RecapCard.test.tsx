import "@testing-library/jest-dom";
import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import RecapCard, { recapScript, resetAiFeatures, useRecap } from "../RecapCard";
import * as api from "../../services/api";

jest.mock("../../services/api", () => ({
  fetchAiStatus: jest.fn(),
  fetchRecap: jest.fn(),
  generateTts: jest.fn(),
}));

const mocked = api as jest.Mocked<typeof api>;

const RECAP: api.Recap = {
  novel: "book",
  currentChapter: 12,
  lastReadDate: "2026-01-01T10:00:00",
  chapters: [
    { chapterNumber: 9, title: "Ruin", summary: "Kaladin is sold." },
    { chapterNumber: 11, title: null, summary: "The bridge crew runs." },
  ],
};

const Harness = ({ chapter, onContinue }: { chapter?: number; onContinue: () => void }) => {
  const state = useRecap("book", chapter);
  return <RecapCard state={state} onContinue={onContinue} continueLabel="Continue chapter 12" />;
};

beforeEach(() => {
  jest.resetAllMocks();
  resetAiFeatures();
});

test("shows the chapters before the current one and continues", async () => {
  mocked.fetchAiStatus.mockResolvedValue({ features: ["recap"], plan: "pro", askDailyLimit: 10 });
  mocked.fetchRecap.mockResolvedValue(RECAP);
  const onContinue = jest.fn();
  render(<Harness chapter={12} onContinue={onContinue} />);
  expect(await screen.findByText("Ruin – Chapter 11")).toBeInTheDocument();
  expect(screen.getByText("Kaladin is sold.")).toBeInTheDocument();
  fireEvent.click(screen.getByText("Continue chapter 12"));
  expect(onContinue).toHaveBeenCalled();
  expect(mocked.fetchRecap).toHaveBeenCalledWith("book");
});

test("a recap for another chapter is not shown", async () => {
  mocked.fetchAiStatus.mockResolvedValue({ features: ["recap"], plan: "pro", askDailyLimit: 10 });
  mocked.fetchRecap.mockResolvedValue(RECAP);
  jest.useFakeTimers();
  const { container } = render(<Harness chapter={5} onContinue={() => {}} />);
  await waitFor(() => expect(mocked.fetchRecap).toHaveBeenCalledTimes(1));
  jest.useRealTimers();
  expect(container).toBeEmptyDOMElement();
});

test("renders nothing when recap is off", async () => {
  mocked.fetchAiStatus.mockResolvedValue({ features: [], plan: "pro", askDailyLimit: 10 });
  const { container } = render(<Harness onContinue={() => {}} />);
  await waitFor(() => expect(mocked.fetchAiStatus).toHaveBeenCalled());
  expect(mocked.fetchRecap).not.toHaveBeenCalled();
  expect(container).toBeEmptyDOMElement();
});

test("narration script reads each chapter's title and summary", () => {
  expect(recapScript(RECAP)).toBe(
    "Previously.\n\nRuin. Kaladin is sold.\n\nChapter 11. The bridge crew runs."
  );
});

test("shows what has happened so far in the current chapter", async () => {
  mocked.fetchAiStatus.mockResolvedValue({ features: ["recap"], plan: "pro", askDailyLimit: 10 });
  mocked.fetchRecap.mockResolvedValue({
    ...RECAP,
    soFar: { chapterNumber: 12, title: "Bridge Four", paragraphIndex: 40,
             sections: ["Kaladin woke in the barracks."] },
  });
  render(<Harness chapter={12} onContinue={() => {}} />);
  expect(await screen.findByText("Ruin – Chapter 11 & so far")).toBeInTheDocument();
  expect(screen.getByText(/SO FAR IN BRIDGE FOUR/)).toBeInTheDocument();
  expect(screen.getByText("Kaladin woke in the barracks.")).toBeInTheDocument();
});

test("uses the book's numbering, not the app's position", async () => {
  mocked.fetchAiStatus.mockResolvedValue({ features: ["recap"], plan: "pro", askDailyLimit: 10 });
  mocked.fetchRecap.mockResolvedValue({
    novel: "fe", currentChapter: 10, chapters: [
      { chapterNumber: 7, title: "3", summary: "a" },
      { chapterNumber: 9, title: "5", summary: "b" }],
  });
  render(<Harness chapter={10} onContinue={() => {}} />);
  expect(await screen.findByText("Chapters 3–5")).toBeInTheDocument();
  expect(screen.getByText("CHAPTER 3")).toBeInTheDocument();
});

describe("listening", () => {
  const LONG = { ...RECAP, chapters: [{ chapterNumber: 9, title: "Ruin", summary: "Kaladin walks a long way over the plain. ".repeat(40).trim() }] };
  let players: any[];
  beforeEach(() => {
    players = [];
    mocked.fetchAiStatus.mockResolvedValue({ features: ["recap"], plan: "pro", askDailyLimit: 10 });
    mocked.fetchRecap.mockResolvedValue(LONG);
    mocked.generateTts.mockImplementation(async ({ text }) => new Blob([text]));
    (window as any).Audio = function () {
      const a: any = { src: "", play: jest.fn().mockResolvedValue(undefined), pause: jest.fn() };
      players.push(a);
      return a;
    };
    URL.createObjectURL = jest.fn(() => "blob:part");
    URL.revokeObjectURL = jest.fn();
  });
  const start = async (onContinue = jest.fn()) => {
    render(<Harness chapter={12} onContinue={onContinue} />);
    fireEvent.click(await screen.findByText("▶ Listen"));
    await screen.findByText("■ Stop");
    return onContinue;
  };

  test("plays after the first part, preparing only two more, then all in order", async () => {
    const onContinue = await start();
    expect(mocked.generateTts).toHaveBeenCalledTimes(3);
    const all = recapScript(LONG).split(/\s+/).join(" ");
    for (let i = 0; i < 20 && !onContinue.mock.calls.length; i++) {
      const plays = players[0].play.mock.calls.length;
      players[0].onended();
      await waitFor(() => expect(onContinue.mock.calls.length || players[0].play.mock.calls.length > plays).toBeTruthy());
    }
    expect(onContinue).toHaveBeenCalledTimes(1);
    expect(mocked.generateTts.mock.calls.map((c) => c[0].text).join(" ")).toBe(all);
    expect(players).toHaveLength(1);
  });

  test("Stop ends it: a part still being voiced never plays", async () => {
    let release: (b: Blob) => void = () => {};
    mocked.generateTts.mockImplementation(({ text }) =>
      text.startsWith("Previously") ? Promise.resolve(new Blob(["a"])) : new Promise((r) => { release = r; }));
    await start();
    players[0].onended();
    fireEvent.click(screen.getByText("■ Stop"));
    release(new Blob(["b"]));
    await waitFor(() => expect(screen.getByText("▶ Listen")).toBeInTheDocument());
    expect(players[0].play).toHaveBeenCalledTimes(1);
  });

  test("a part that fails once is tried again; twice shows the message", async () => {
    mocked.generateTts.mockRejectedValueOnce(new Error("x"));
    await start();
    fireEvent.click(screen.getByText("■ Stop"));
    mocked.generateTts.mockRejectedValue(new Error("x"));
    fireEvent.click(screen.getByText("▶ Listen"));
    expect(await screen.findByText(/Couldn't play the recap/)).toBeInTheDocument();
  });
});
