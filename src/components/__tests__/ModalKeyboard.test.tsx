import React, { useState } from "react";
import "@testing-library/jest-dom";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import EpubUpload from "../EpubUpload";
import FeedbackButton from "../FeedbackButton";
import Navigation from "../Navigation";
import SpeakerNamesMenu from "../SpeakerNamesMenu";
import StoryPanel from "../StoryPanel";

jest.mock("../../services/api", () => ({
  API_BASE_URL: "http://test",
  uploadEpub: jest.fn(),
  sendFeedback: jest.fn(),
  fetchMe: async () => ({ googleLinked: false }),
}));

const Shelf = () => {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)}>Add</button>
      {open && <EpubUpload onClose={() => setOpen(false)} onSuccess={jest.fn()} />}
    </>
  );
};
const cast = [{ name: "Vin", role: "", aliases: [], facts: [], appearances: 1 }];

test.each([
  ["upload", <Shelf />, "Add"],
  ["feedback", <FeedbackButton />, "Feedback"],
  ["characters sheet", <StoryPanel novelName="b" askOn={false} cast={cast} variant="sheet" />, "Characters"],
])("%s: focus goes in and stays in, Escape closes and gives it back", async (_name, ui, opener) => {
  render(<>{ui}<button>behind</button></>);
  const button = screen.getByRole("button", { name: opener });
  button.focus();
  await userEvent.click(button);
  const dialog = screen.getByRole("dialog");
  expect(dialog).toHaveAccessibleName();
  expect(dialog.contains(document.activeElement)).toBe(true);
  for (let i = 0; i < 8; i++) {
    await userEvent.tab();
    expect(dialog.contains(document.activeElement)).toBe(true);
  }
  fireEvent.keyDown(document.activeElement!, { key: "Escape" });
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(button).toHaveFocus();
});

test("Escape closes the account menu and the speaker-names box, back to their buttons", async () => {
  localStorage.setItem("audiobook_username", "ann");
  localStorage.setItem("audiobook_access_token", "tok");
  render(
    <MemoryRouter>
      <Navigation />
      <SpeakerNamesMenu on onChange={jest.fn()} />
    </MemoryRouter>
  );
  for (const name of ["Account", "Speaker names"]) {
    const button = screen.getByRole("button", { name });
    await userEvent.click(button);
    expect(button).toHaveAttribute("aria-expanded", "true");
    (screen.queryByRole("menuitem") ?? screen.getByRole("switch")).focus();
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(button).toHaveFocus();
  }
  localStorage.clear();
});
