import "@testing-library/jest-dom";
import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import StoryPanel from "../StoryPanel";
import { resetAiFeatures } from "../../services/aiFeatures";
import * as api from "../../services/api";
import { CastMember } from "../../services/api";

jest.mock("../../services/api", () => ({
  fetchAiStatus: jest.fn(),
  askBook: jest.fn(),
  generateTts: jest.fn(),
  fetchCast: jest.fn(),
}));

const mocked = api as jest.Mocked<typeof api>;

const member = (name: string, extra: Partial<CastMember> = {}): CastMember => ({
  name, role: "", aliases: [], facts: [], appearances: 1, ...extra,
});

const CAST = [
  member("Vin", { role: "street thief", facts: ["Hears a voice she calls Reen"], appearances: 3 }),
  member("Kelsier", { role: "crew leader", aliases: ["the Survivor"],
                      facts: ["Survived the Pits of Hathsin"], firstChapterLabel: "Chapter 2" }),
];

beforeEach(() => {
  jest.resetAllMocks();
  resetAiFeatures();
  Element.prototype.scrollIntoView = jest.fn();
  mocked.fetchAiStatus.mockResolvedValue({ features: ["recap", "ask"], plan: "pro", askDailyLimit: 10 });
});

test("switches between Ask and Characters, keeping the conversation", async () => {
  mocked.askBook.mockResolvedValue({ answer: "Kelsier is a thief.", source: "model", chapters: [2],
                                     position: { chapter: 3, paragraph: 0 } });
  render(<StoryPanel novelName="book" askOn cast={CAST} />);
  const input = await screen.findByLabelText("Your question");
  fireEvent.change(input, { target: { value: "Who is Kelsier?" } });
  fireEvent.click(screen.getByText("Ask", { selector: "button[type=submit]" }));
  expect(await screen.findByText("Kelsier is a thief.")).toBeInTheDocument();

  fireEvent.click(screen.getByRole("tab", { name: "Characters" }));
  fireEvent.click(screen.getByText("Kelsier"));
  expect(screen.getByText("Survived the Pits of Hathsin")).toBeInTheDocument();
  expect(screen.getByText("Also called the Survivor")).toBeInTheDocument();
  expect(screen.getByText("First met in Chapter 2")).toBeInTheDocument();

  fireEvent.click(screen.getByRole("tab", { name: "Ask" }));
  expect(screen.getByText("Kelsier is a thief.")).toBeVisible();
});

test("shows only the cast, without tabs, when Ask is off", () => {
  render(<StoryPanel novelName="book" askOn={false} cast={CAST} />);
  expect(screen.queryByRole("tablist")).not.toBeInTheDocument();
  expect(screen.getByText("Who you've met")).toBeInTheDocument();
});

test("renders nothing when neither is available", () => {
  const { container } = render(<StoryPanel novelName="book" askOn={false} cast={null} />);
  expect(container).toBeEmptyDOMElement();
});

test("filters a long cast by name, role or alias", () => {
  const many = Array.from({ length: 12 }, (_, i) => member(`Extra ${i}`));
  render(<StoryPanel novelName="book" askOn={false} cast={[...CAST, ...many]} />);
  fireEvent.change(screen.getByLabelText("Find a character"), { target: { value: "survivor" } });
  expect(screen.getByText("Kelsier")).toBeInTheDocument();
  expect(screen.queryByText("Vin")).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Find a character"), { target: { value: "zzz" } });
  expect(screen.getByText("No one by that name yet.")).toBeInTheDocument();
});
