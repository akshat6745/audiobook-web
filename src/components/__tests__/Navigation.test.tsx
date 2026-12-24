import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import Navigation from "../Navigation";
import { aiStatus, resetAiFeatures } from "../../services/aiFeatures";
import { progressSync } from "../../services/progressSync";
import { fetchAiStatus } from "../../services/api";

jest.mock("../../services/api", () => ({
  API_BASE_URL: "http://test",
  fetchAiStatus: jest.fn(),
  fetchMe: async () => ({ googleLinked: false }),
  saveUserProgress: () => new Promise(() => {}),
}));

test("logging out leaves no place or plan behind for the next account", async () => {
  localStorage.setItem("audiobook_username", "first");
  localStorage.setItem("audiobook_access_token", "first-token");
  const send = jest.fn().mockResolvedValue({ ok: true });
  (global as any).fetch = send;
  (fetchAiStatus as jest.Mock)
    .mockResolvedValueOnce({ features: ["ask"], plan: "free", askDailyLimit: 3, freeAsksLeft: 0 })
    .mockResolvedValueOnce({ features: ["ask"], plan: "pro", askDailyLimit: 50, freeAsksLeft: null });
  resetAiFeatures();
  await aiStatus();
  progressSync.recordParagraph("wok", 3, 7);

  render(<MemoryRouter><Navigation /></MemoryRouter>);
  fireEvent.click(screen.getByRole("button", { name: "Account" }));
  fireEvent.click(screen.getByRole("menuitem", { name: "Log out" }));

  expect(localStorage.getItem("audiobook_access_token")).toBeNull();
  expect(progressSync.unsaved("wok")).toBeUndefined();
  expect(send.mock.calls[0][1].headers.Authorization).toBe("Bearer first-token");
  expect((await aiStatus()).plan).toBe("pro");
});
