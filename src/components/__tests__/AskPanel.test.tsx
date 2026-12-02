import "@testing-library/jest-dom";
import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import AskPanel from "../AskPanel";
import { resetAiFeatures } from "../../services/aiFeatures";
import * as api from "../../services/api";

jest.mock("../../services/api", () => ({
  fetchAiFeatures: jest.fn(),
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
  mocked.fetchAiFeatures.mockResolvedValue(["recap", "ask"]);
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
  expect(mocked.askBook).toHaveBeenCalledWith("the-final-empire", "Who is Kelsier?", []);

  fireEvent.change(input, { target: { value: "Where was he before?" } });
  fireEvent.click(screen.getByText("Ask"));
  expect(await screen.findByText("He escaped the Pits.")).toBeInTheDocument();
  expect(mocked.askBook).toHaveBeenLastCalledWith("the-final-empire", "Where was he before?", [
    { question: "Who is Kelsier?", answer: "Kelsier is a thief." },
  ]);
});

test("shows the server's reason when it can't answer", async () => {
  mocked.fetchAiFeatures.mockResolvedValue(["ask"]);
  mocked.askBook.mockRejectedValue(new Error("The story model isn't running right now."));
  render(<AskPanel novelName="book" />);
  fireEvent.click(await screen.findByText("What just happened?"));
  expect(await screen.findByText("The story model isn't running right now.")).toBeInTheDocument();
});

test("hidden when the server has Ask off", async () => {
  mocked.fetchAiFeatures.mockResolvedValue(["recap"]);
  const { container } = render(<AskPanel novelName="book" />);
  await Promise.resolve();
  expect(container).toBeEmptyDOMElement();
});
