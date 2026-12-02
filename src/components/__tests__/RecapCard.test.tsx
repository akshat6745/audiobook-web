import "@testing-library/jest-dom";
import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import RecapCard, { recapScript, resetAiFeatures } from "../RecapCard";
import * as api from "../../services/api";

jest.mock("../../services/api", () => ({
  fetchAiFeatures: jest.fn(),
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

beforeEach(() => {
  jest.resetAllMocks();
  resetAiFeatures();
});

test("shows the chapters before the current one and resumes", async () => {
  mocked.fetchAiFeatures.mockResolvedValue(["recap"]);
  mocked.fetchRecap.mockResolvedValue(RECAP);
  const onResume = jest.fn();
  render(<RecapCard novelName="book" chapter={12} onResume={onResume} />);
  fireEvent.click(await screen.findByText("Previously…"));
  expect(screen.getByText(/chapters 9–11/)).toBeInTheDocument();
  expect(screen.getByText("Kaladin is sold.")).toBeInTheDocument();
  fireEvent.click(screen.getByText("Skip to chapter 12"));
  expect(onResume).toHaveBeenCalled();
  expect(mocked.fetchRecap).toHaveBeenCalledWith("book");
});

test("renders nothing when recap is off or empty", async () => {
  mocked.fetchAiFeatures.mockResolvedValue([]);
  const { container } = render(<RecapCard novelName="book" chapter={3} onResume={() => {}} />);
  await waitFor(() => expect(mocked.fetchAiFeatures).toHaveBeenCalled());
  expect(mocked.fetchRecap).not.toHaveBeenCalled();
  expect(container).toBeEmptyDOMElement();
});

test("narration script reads each chapter's title and summary", () => {
  expect(recapScript(RECAP)).toBe(
    "Previously.\n\nChapter 9, Ruin. Kaladin is sold.\n\nChapter 11. The bridge crew runs."
  );
});
