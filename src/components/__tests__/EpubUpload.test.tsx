import React from "react";
import "@testing-library/jest-dom";
import { fireEvent, render, screen } from "@testing-library/react";
import EpubUpload from "../EpubUpload";
import { uploadEpub } from "../../services/api";

jest.mock("../../services/api", () => ({ uploadEpub: jest.fn() }));

test("says what may be uploaded, and refuses a file over the limit before sending it", () => {
  render(<EpubUpload onClose={jest.fn()} onSuccess={jest.fn()} />);
  expect(screen.getByText(/Only upload books you have the right to use/)).toBeInTheDocument();
  const file = new File(["x"], "big.epub");
  Object.defineProperty(file, "size", { value: 201 * 1024 * 1024 });
  fireEvent.change(screen.getByLabelText("Select EPUB File"), { target: { files: [file] } });
  expect(screen.getByText("This EPUB is too large. The limit is 200 MB.")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Upload" })).toBeDisabled();
  expect(uploadEpub).not.toHaveBeenCalled();
});
