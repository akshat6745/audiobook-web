import React from "react";
import "@testing-library/jest-dom";
import { fireEvent, render, screen } from "@testing-library/react";
import ChapterList from "../ChapterList";

test("the page box says what it is for, and goes to that page", () => {
  const onPageChange = jest.fn();
  render(
    <ChapterList
      chapters={[{ chapterNumber: 1, chapterTitle: "One" } as any]}
      currentPage={1}
      totalPages={9}
      userProgress={null}
      onChapterClick={jest.fn()}
      onPageChange={onPageChange}
    />
  );
  fireEvent.change(screen.getByRole("spinbutton", { name: "Page number" }), { target: { value: "7" } });
  fireEvent.click(screen.getByRole("button", { name: "Go" }));
  expect(onPageChange).toHaveBeenCalledWith(7);
});

test("every chapter can be reached and opened with the keyboard", () => {
  const onChapterClick = jest.fn();
  const chapters = [1, 2, 3].map((n) => ({ chapterNumber: n, chapterTitle: `Chapter ${n}: Part ${n}`, id: `${n}` }));
  render(
    <ChapterList chapters={chapters} currentPage={1} totalPages={1} userProgress={2}
      onChapterClick={onChapterClick} onPageChange={jest.fn()} />
  );
  const row = screen.getByRole("button", { name: /Part 3/ });
  expect(row).toHaveAttribute("tabindex", "0");
  fireEvent.keyDown(row, { key: "Enter" });
  fireEvent.keyDown(row, { key: " " });
  expect(onChapterClick.mock.calls).toEqual([[chapters[2]], [chapters[2]]]);
});
