import React from "react";
import "@testing-library/jest-dom";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import AboutPage from "../AboutPage";

jest.mock("../../services/api", () => ({ API_BASE_URL: "https://api.test" }));

test("states the beta limits, the AI notice and the credits the voice licences require", () => {
  render(<MemoryRouter><AboutPage /></MemoryRouter>);
  expect(screen.getByText(/selected titles only, with up to 10 character/)).toBeInTheDocument();
  expect(screen.getByText(/5 questions a day/)).toBeInTheDocument();
  expect(screen.getByText(/can be wrong\.$/)).toBeInTheDocument();
  expect(screen.getByText(/Only upload books you have the right to use/)).toBeInTheDocument();
  expect(screen.getAllByRole("link", { name: "Built with Fish Audio" })).toHaveLength(2);
  expect(screen.getByRole("link", { name: "CC BY 4.0" })).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "privacy policy" })).toHaveAttribute("href", "https://api.test/privacy");
});
