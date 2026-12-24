import React from "react";
import "@testing-library/jest-dom";
import { fireEvent, render, screen } from "@testing-library/react";
import FlipCard from "../FlipCard";

const card = () => screen.getByRole("button", { name: "Book: show details" });
// eslint-disable-next-line testing-library/no-node-access
const turned = () => card().parentElement!.style.transform === "rotateY(180deg)";

/** What Chrome on a phone sends for one tap. */
const tap = (el: HTMLElement) => {
  fireEvent.pointerDown(el, { pointerType: "touch" });
  fireEvent.pointerUp(el, { pointerType: "touch" });
  fireEvent.pointerLeave(el, { pointerType: "touch" });
  fireEvent.mouseDown(el);
  el.focus();
  fireEvent.mouseUp(el);
  fireEvent.click(el);
};

test("a tap turns the book over, so its buttons can be reached on a phone", () => {
  render(<FlipCard label="Book" front="cover" back={<button>Start listening</button>} />);
  expect(turned()).toBe(false);
  tap(card());
  expect(turned()).toBe(true);
  tap(screen.getByText("Start listening"));
  expect(turned()).toBe(true);
});

test("keyboard focus turns it over, and Enter turns it back", () => {
  render(<FlipCard label="Book" front="cover" back="details" />);
  fireEvent.focus(card());
  expect(turned()).toBe(true);
  fireEvent.click(card()); // what Enter sends
  expect(turned()).toBe(false);
});
