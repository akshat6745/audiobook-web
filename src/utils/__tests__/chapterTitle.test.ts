import { parseChapterTitle } from "../config";

test.each([
  ["The Red-Headed League", "The Red-Headed League"],
  ["Catch-22", "Catch-22"],
  ["Chapter 21: Twenty-One Guns", "Twenty-One Guns"],
  ["Shadow Slave - Nightmare Begins", "Nightmare Begins"],
  ["16\nChapter 16 Half-Blood\n3 years ago", "Half-Blood"],
])("%j shows as %j", (raw, shown) => {
  expect(parseChapterTitle(raw).title).toBe(shown);
});
