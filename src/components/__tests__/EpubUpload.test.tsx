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
  Object.defineProperty(file, "size", { value: 61 * 1024 * 1024 });
  fireEvent.change(screen.getByLabelText("Select EPUB File"), { target: { files: [file] } });
  expect(screen.getByText("This EPUB is too large. The limit is 60 MB.")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Upload" })).toBeDisabled();
  expect(uploadEpub).not.toHaveBeenCalled();
});

test("its close and uploading buttons say what they are", async () => {
  (uploadEpub as jest.Mock).mockReturnValue(new Promise(() => {}));
  const onClose = jest.fn();
  render(<EpubUpload onClose={onClose} onSuccess={jest.fn()} />);
  fireEvent.click(screen.getByRole("button", { name: "Close" }));
  expect(onClose).toHaveBeenCalledTimes(1);
  fireEvent.change(screen.getByLabelText("Select EPUB File"), {
    target: { files: [new File(["x"], "a.epub")] },
  });
  fireEvent.click(screen.getByRole("button", { name: "Upload" }));
  expect(await screen.findByRole("button", { name: "Uploading" })).toBeDisabled();
});
