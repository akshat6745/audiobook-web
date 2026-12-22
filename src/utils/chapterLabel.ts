/**
 * How the book names a chapter. Positions count front matter, so position 10
 * can be the book's "Chapter 6"; prefer the stored title.
 */
export const chapterLabel = (number: number, title?: string | null): string => {
  const t = (title ?? "").trim();
  if (!t) return `Chapter ${number}`;
  // A bare number ("7", "III.") reads as a chapter.
  return /^(\d+|[IVXLC]+\.?)$/.test(t) ? `Chapter ${t.replace(".", "")}` : t;
};

/** "Chapters 3, 5 and 6" when all are numbered chapters, else "Prologue, Chapter 1 and Chapter 2". */
export const joinChapterLabels = (labels: string[]): string => {
  if (!labels.length) return "";
  const nums = labels.map((l) => /^Chapter (\d+)$/i.exec(l)?.[1]);
  if (nums.every(Boolean)) {
    if (nums.length === 1) return `chapter ${nums[0]}`;
    return `chapters ${nums.slice(0, -1).join(", ")} and ${nums[nums.length - 1]}`;
  }
  return labels.length === 1
    ? labels[0]
    : `${labels.slice(0, -1).join(", ")} and ${labels[labels.length - 1]}`;
};
