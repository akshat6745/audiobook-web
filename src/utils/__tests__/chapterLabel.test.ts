import { chapterLabel } from "../chapterLabel";

test("a bare number, Arabic or Roman, reads as a chapter", () => {
  expect(chapterLabel(9, "7")).toBe("Chapter 7");
  expect(chapterLabel(5, "III.")).toBe("Chapter III");
  expect(chapterLabel(2, "I")).toBe("Chapter I");
});

test("real titles stay as the book has them", () => {
  expect(chapterLabel(7, "III. A CASE OF IDENTITY")).toBe("III. A CASE OF IDENTITY");
  expect(chapterLabel(1, "Prologue")).toBe("Prologue");
  expect(chapterLabel(4, "")).toBe("Chapter 4");
});
