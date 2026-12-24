import "@testing-library/jest-dom";
import React from "react";
import { act, render, screen, fireEvent } from "@testing-library/react";
import AskPanel from "../AskPanel";
import { resetAiFeatures } from "../../services/aiFeatures";
import * as api from "../../services/api";

jest.mock("../../services/api", () => ({
  fetchAiStatus: jest.fn(),
  askBook: jest.fn(),
  generateTts: jest.fn(),
}));

const mocked = api as jest.Mocked<typeof api>;

beforeEach(() => {
  jest.resetAllMocks();
  resetAiFeatures();
  Element.prototype.scrollIntoView = jest.fn();
});

test("asks, shows the answer with its chapters, and sends history on follow-ups", async () => {
  mocked.fetchAiStatus.mockResolvedValue({ features: ["recap", "ask"], plan: "pro", askDailyLimit: 10 });
  mocked.askBook
    .mockResolvedValueOnce({ answer: "Kelsier is a thief.", source: "model", chapters: [7, 9],
                             chapterLabels: ["Chapter 3", "Chapter 5"],
                             position: { chapter: 10, paragraph: 13 } })
    .mockResolvedValueOnce({ answer: "He escaped the Pits.", source: "cache", chapters: [9],
                             position: { chapter: 10, paragraph: 13 } });
  render(<AskPanel novelName="the-final-empire" />);
  const input = await screen.findByLabelText("Your question");
  fireEvent.change(input, { target: { value: "Who is Kelsier?" } });
  fireEvent.click(screen.getByText("Ask"));
  expect(await screen.findByText("Kelsier is a thief.")).toBeInTheDocument();
  expect(screen.getByText("Based on chapters 3 and 5")).toBeInTheDocument();
  expect(mocked.askBook).toHaveBeenCalledWith("the-final-empire", "Who is Kelsier?", [], false);

  fireEvent.change(input, { target: { value: "Where was he before?" } });
  fireEvent.click(screen.getByText("Ask"));
  expect(await screen.findByText("He escaped the Pits.")).toBeInTheDocument();
  expect(mocked.askBook).toHaveBeenLastCalledWith("the-final-empire", "Where was he before?", [
    { question: "Who is Kelsier?", answer: "Kelsier is a thief." },
  ], false);
});

test("spoilers toggle: sent with the question, marked on the answer, never leaked as history", async () => {
  mocked.fetchAiStatus.mockResolvedValue({ features: ["ask"], plan: "pro", askDailyLimit: 10 });
  const pos = { chapter: 10, paragraph: 0 };
  mocked.askBook
    .mockResolvedValueOnce({ answer: "He dies at the end.", source: "model", chapters: [38], position: pos, spoilers: true })
    .mockResolvedValueOnce({ answer: "He leads the crew.", source: "model", chapters: [9], position: pos });
  render(<AskPanel novelName="the-final-empire" />);
  const toggle = await screen.findByRole("switch", { name: "Allow spoilers" });
  expect(toggle).not.toBeChecked();
  expect(screen.getByText("Knows only what you've heard. No spoilers.")).toBeInTheDocument();

  fireEvent.click(toggle);
  expect(screen.getByText("Spoilers on: answers can reveal what happens later.")).toBeInTheDocument();
  const input = screen.getByLabelText("Your question");
  fireEvent.change(input, { target: { value: "When does Kelsier die?" } });
  fireEvent.click(screen.getByText("Ask"));
  expect(await screen.findByText("He dies at the end.")).toBeInTheDocument();
  expect(mocked.askBook).toHaveBeenCalledWith("the-final-empire", "When does Kelsier die?", [], true);
  expect(screen.getByText("Spoilers")).toBeInTheDocument();

  fireEvent.click(toggle);  // off again: the spoiler answer isn't sent back
  fireEvent.change(input, { target: { value: "What is he doing now?" } });
  fireEvent.click(screen.getByText("Ask"));
  expect(await screen.findByText("He leads the crew.")).toBeInTheDocument();
  expect(mocked.askBook).toHaveBeenLastCalledWith("the-final-empire", "What is he doing now?", [], false);
});

test("shows the server's reason when it can't answer", async () => {
  mocked.fetchAiStatus.mockResolvedValue({ features: ["ask"], plan: "pro", askDailyLimit: 10 });
  mocked.askBook.mockRejectedValue(new Error("The story model isn't running right now."));
  render(<AskPanel novelName="book" />);
  fireEvent.click(await screen.findByText("What just happened?"));
  expect(await screen.findByText("The story model isn't running right now.")).toBeInTheDocument();
});

test("hidden when the server has Ask off", async () => {
  mocked.fetchAiStatus.mockResolvedValue({ features: ["recap"], plan: "pro", askDailyLimit: 10 });
  const { container } = render(<AskPanel novelName="book" />);
  await Promise.resolve();
  expect(container).toBeEmptyDOMElement();
});

describe("when the first check fails", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());
  const later = (ms: number) => act(async () => { jest.advanceTimersByTime(ms); });
  const on = { features: ["ask"], plan: "pro" as const, askDailyLimit: 10 };

  test("Ask appears once the server answers", async () => {
    mocked.fetchAiStatus
      .mockRejectedValueOnce(new Error("Network Error"))
      .mockRejectedValueOnce(Object.assign(new Error("restarting"), { status: 503 }))
      .mockResolvedValue(on);
    render(<AskPanel novelName="book" />);
    await later(0);
    await later(3000);
    expect(screen.queryByLabelText("Your question")).not.toBeInTheDocument();
    await later(6000);
    expect(screen.getByLabelText("Your question")).toBeInTheDocument();
    expect(mocked.fetchAiStatus).toHaveBeenCalledTimes(3);
  });

  test("a server without AI is asked once", async () => {
    mocked.fetchAiStatus.mockRejectedValue(Object.assign(new Error("Not Found"), { status: 404 }));
    const { container } = render(<AskPanel novelName="book" />);
    await later(0);
    await later(60_000);
    expect(mocked.fetchAiStatus).toHaveBeenCalledTimes(1);
    expect(container).toBeEmptyDOMElement();
  });

  test("logging out ends the checks", async () => {
    mocked.fetchAiStatus.mockRejectedValue(new Error("Network Error"));
    render(<AskPanel novelName="book" />);
    await later(0);
    resetAiFeatures();
    await later(60_000);
    expect(mocked.fetchAiStatus).toHaveBeenCalledTimes(1);
  });
});

test("a Pro-only plan shows Ask as a Pro feature, with no question box", async () => {
  mocked.fetchAiStatus.mockResolvedValue({ features: ["recap", "ask"], plan: "free", askDailyLimit: 0, freeAsksLeft: 0 });
  render(<AskPanel novelName="book" />);
  expect(await screen.findByText("Part of Pro, coming soon. Stay tuned!")).toBeInTheDocument();
  expect(screen.queryByLabelText("Your question")).not.toBeInTheDocument();
  expect(mocked.askBook).not.toHaveBeenCalled();
});

test("free accounts see today's free questions left, then Pro once they run out", async () => {
  mocked.fetchAiStatus.mockResolvedValue({ features: ["ask"], plan: "free", askDailyLimit: 10, freeAsksLeft: 2 });
  mocked.askBook
    .mockResolvedValueOnce({ answer: "Kelsier is a thief.", source: "model", chapters: [7],
                             position: { chapter: 10, paragraph: 13 } })
    .mockRejectedValueOnce(Object.assign(new Error("You've used your 2 free questions."), { status: 402 }));
  render(<AskPanel novelName="book" />);
  expect(await screen.findByText("2 free questions left today")).toBeInTheDocument();
  const box = screen.getByLabelText("Your question");
  fireEvent.change(box, { target: { value: "Who is Kelsier?" } });
  fireEvent.submit(box.closest("form")!);
  expect(await screen.findByText("1 free question left today")).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Your question"), { target: { value: "Who is Vin?" } });
  fireEvent.submit(screen.getByLabelText("Your question").closest("form")!);
  expect(await screen.findByText(/used today's free questions.*Stay tuned!/)).toBeInTheDocument();
  expect(screen.queryByLabelText("Your question")).not.toBeInTheDocument();
});

test("free accounts with no free questions left see Pro straight away", async () => {
  mocked.fetchAiStatus.mockResolvedValue({ features: ["ask"], plan: "free", askDailyLimit: 10, freeAsksLeft: 0 });
  render(<AskPanel novelName="book" />);
  expect(await screen.findByText(/used today's free questions.*Stay tuned!/)).toBeInTheDocument();
});

describe("reading an answer aloud", () => {
  const played: string[] = [];
  let released: string[];
  let voices: Array<(b: Blob) => void>;

  const askTwice = async () => {
    mocked.fetchAiStatus.mockResolvedValue({ features: ["ask"], plan: "pro", askDailyLimit: 10 });
    const reply = { source: "model" as const, chapters: [7], position: { chapter: 10, paragraph: 13 } };
    mocked.askBook
      .mockResolvedValueOnce({ answer: "First answer.", ...reply })
      .mockResolvedValueOnce({ answer: "Second answer.", ...reply });
    const view = render(<AskPanel novelName="book" />);
    for (const [q, a] of [["one?", "First answer."], ["two?", "Second answer."]]) {
      fireEvent.change(await screen.findByLabelText("Your question"), { target: { value: q } });
      fireEvent.click(screen.getByText("Ask"));
      await screen.findByText(a);
    }
    return view;
  };

  beforeEach(() => {
    played.length = 0;
    released = [];
    voices = [];
    mocked.generateTts.mockImplementation(({ text }) =>
      new Promise((resolve) => voices.push(() => resolve(Object.assign(new Blob([text]), { text }))))
    );
    Object.assign(URL, {
      createObjectURL: (b: any) => `blob:http://localhost/${encodeURIComponent(b.text)}`,
      revokeObjectURL: (u: string) => released.push(u),
    });
    Object.assign(HTMLMediaElement.prototype, {
      play: async function (this: HTMLMediaElement) { played.push(decodeURIComponent(this.src.split("/").pop()!)); },
      pause: jest.fn(),
      load: jest.fn(),
    });
  });
  const arrive = (i: number) => act(async () => voices[i](new Blob()));

  test("stopped before the voice arrives, it stays silent", async () => {
    await askTwice();
    fireEvent.click(screen.getAllByRole("button", { name: "Read aloud" })[0]);
    fireEvent.click(screen.getByRole("button", { name: "Stop reading" }));
    await arrive(0);
    expect(played).toEqual([]);
  });

  test("closed before the voice arrives, it stays silent", async () => {
    const { unmount } = await askTwice();
    fireEvent.click(screen.getAllByRole("button", { name: "Read aloud" })[0]);
    unmount();
    await arrive(0);
    expect(played).toEqual([]);
  });

  test("only the answer chosen last is read, and its clip is released", async () => {
    await askTwice();
    fireEvent.click(screen.getAllByRole("button", { name: "Read aloud" })[0]);
    fireEvent.click(screen.getByRole("button", { name: "Read aloud" })); // the second one
    await arrive(1);
    await arrive(0);
    expect(played).toEqual(["Second answer."]);
    fireEvent.click(screen.getByRole("button", { name: "Stop reading" }));
    expect(released).toHaveLength(1);
  });
});
