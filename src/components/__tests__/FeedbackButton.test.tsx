import React from "react";
import "@testing-library/jest-dom";
import { fireEvent, render, screen } from "@testing-library/react";
import FeedbackButton from "../FeedbackButton";
import { sendFeedback } from "../../services/api";

jest.mock("../../services/api", () => ({ sendFeedback: jest.fn() }));
const send = sendFeedback as jest.MockedFunction<typeof sendFeedback>;

const write = (text: string) => {
  fireEvent.click(screen.getByRole("button", { name: "Feedback" }));
  fireEvent.change(screen.getByLabelText("Your feedback"), { target: { value: text } });
};

test("sends the kind, the message and the page, then says thank you", async () => {
  send.mockResolvedValueOnce(undefined);
  render(<FeedbackButton />);
  write("  Love it ");
  fireEvent.click(screen.getByLabelText("Idea"));
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  expect(await screen.findByText("Thank you")).toBeInTheDocument();
  expect(send).toHaveBeenCalledWith("idea", "Love it", "/");
});

test("an empty message can't be sent, and a failure keeps the text", async () => {
  send.mockRejectedValueOnce(new Error("Too many requests. Please try again later."));
  render(<FeedbackButton />);
  write("   ");
  expect(screen.getByRole("button", { name: "Send" })).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Your feedback"), { target: { value: "It broke" } });
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Too many requests");
  expect(screen.getByLabelText("Your feedback")).toHaveValue("It broke");
});
