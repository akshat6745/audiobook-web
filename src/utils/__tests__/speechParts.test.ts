import { speechParts } from "../speechParts";

test("a short first part, then longer ones, nothing lost or cut mid-sentence", () => {
  const text = Array.from({ length: 30 }, (_, i) => `Sentence number ${i} is about this long, give or take.`).join(" ");
  const parts = speechParts(text);
  expect(parts.join(" ")).toBe(text);
  expect(parts[0].length).toBeLessThanOrEqual(160);
  expect(parts.length).toBeGreaterThan(3);
  parts.forEach((p) => {
    expect(p.length).toBeLessThanOrEqual(350);
    expect(p).toMatch(/\.$/);
  });
});

test("titles, initials and numerals don't end a sentence", () => {
  const long = "x".repeat(150);
  const parts = speechParts(`Previously.\n\nII. THE LEAGUE. ${long} met Dr. Watson and J. Clay at St. James. He left.`);
  parts.forEach((p) => expect(p).not.toMatch(/(Dr|St|J|II)\.$/));
});

test("one very long sentence stays whole, and empty text gives nothing", () => {
  expect(speechParts("a ".repeat(400) + "end.")).toHaveLength(1);
  expect(speechParts("  ")).toEqual([]);
});
