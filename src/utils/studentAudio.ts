/**
 * Pre-rendered StyleTTS student audio.
 * Objects live at audio-student/styletts2-eye-v1/<slug>/chapter_<n>/
 * with manifest.json, title.opus, <index>.opus, and chapter.opus.
 * A chapter is offered only when its manifest lists title.opus, chapter.opus,
 * and a contiguous 0.opus..(N-1).opus for every playable paragraph.
 * Playback asks for novel, chapter, and paragraph. The chapter title is
 * "title", paragraph i is source index i, and the whole-chapter file is "chapter".
 * Production Higgs audio uses a different prefix and is never requested from here.
 */
export const STUDENT_AUDIO_PREFIX = "audio-student/styletts2-eye-v1";
export const STYLETTS_ENGINE = "styletts";
export const DEFAULT_ENGINE = "default";
export const STYLETTS_LABEL = "Play StyleTTS audio";
export const DEFAULT_VOICE_LABEL = "Standard voices";
export const STYLETTS_UNAVAILABLE = "Not recorded for this book";

export type NarrationEngine = typeof STYLETTS_ENGINE | typeof DEFAULT_ENGINE;

export interface StudentParagraphRef {
  text: string;
  index?: number;
}

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const FILE_NAME = /^(?:title\.opus|chapter\.opus|manifest\.json|\d+\.opus)$/;
const OPUS_FILE = /^(?:title\.opus|chapter\.opus|\d+\.opus)$/;
const NUMBERED_OPUS = /^(\d+)\.opus$/;
const IMAGE_PARAGRAPH = /^\[IMAGE:.*\]$/i;

/** True when a chapter paragraph is an epub image placeholder rather than prose. */
export function isImageParagraph(text: string | null | undefined): boolean {
  if (!text) return false;
  return IMAGE_PARAGRAPH.test(text.trim());
}

/**
 * Convert raw chapter lines into playable paragraphs while preserving each
 * paragraph's original source index in the chapter so stored <index>.opus
 * files still line up after image placeholders are removed.
 */
export function buildChapterParagraphs(
  lines: string[]
): { text: string; index: number }[] {
  return lines
    .map((text, index) => ({
      text: text.trim(),
      index,
    }))
    .filter((p) => p.text.length > 0 && !isImageParagraph(p.text));
}

export function studentAudioSlug(
  novelName: string | null | undefined
): string | null {
  if (!novelName) return null;
  let decoded = novelName.trim();
  try {
    decoded = decodeURIComponent(decoded);
  } catch {
    // The name was not encoded.
  }
  const slug = decoded
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return SLUG.test(slug) ? slug : null;
}

export function studentObjectKey(
  slug: string,
  chapterNumber: number,
  file: string
): string {
  if (!SLUG.test(slug)) {
    throw new Error(STYLETTS_UNAVAILABLE);
  }
  if (!Number.isInteger(chapterNumber) || chapterNumber < 1) {
    throw new Error("Invalid chapter");
  }
  if (!FILE_NAME.test(file)) {
    throw new Error("Unexpected student audio file");
  }
  return `${STUDENT_AUDIO_PREFIX}/${slug}/chapter_${chapterNumber}/${file}`;
}

/**
 * Chapter title is a separate request from paragraph 0.
 * paragraphNumber 0 is the title; a body paragraph uses its source index,
 * so the first body paragraph is 0 and a silent watermark stays on its index.
 */
export function studentParagraphQuery(paragraph: {
  paragraphNumber: number;
  sourceIndex?: number;
}): number | "title" {
  if (paragraph.paragraphNumber === 0) {
    return "title";
  }
  const index = paragraph.sourceIndex;
  if (index === undefined || !Number.isInteger(index) || index < 0) {
    throw new Error("No recorded audio for this paragraph");
  }
  return index;
}

/**
 * Source indexes the player will request. The chapter title is not included.
 * An empty paragraph is not playable. A missing index uses that paragraph's
 * position, matching initializeEnhancedParagraphsWithChapter.
 */
export function playableSourceIndexes(
  paragraphs: StudentParagraphRef[]
): number[] | null {
  const indexes: number[] = [];
  for (let position = 0; position < paragraphs.length; position += 1) {
    const paragraph = paragraphs[position];
    if (
      !paragraph.text ||
      paragraph.text.trim().length === 0 ||
      isImageParagraph(paragraph.text)
    ) {
      continue;
    }
    const index = paragraph.index ?? position;
    if (!Number.isInteger(index) || index < 0) return null;
    indexes.push(index);
  }
  return indexes;
}

function skippedSourceIndexes(paragraphs: StudentParagraphRef[]): Set<number> {
  const skipped = new Set<number>();
  for (let position = 0; position < paragraphs.length; position += 1) {
    const paragraph = paragraphs[position];
    if (
      !paragraph.text ||
      paragraph.text.trim().length === 0 ||
      isImageParagraph(paragraph.text)
    ) {
      const index = paragraph.index ?? position;
      if (Number.isInteger(index) && index >= 0) {
        skipped.add(index);
      }
    }
  }
  return skipped;
}

function manifestSilentIndexes(manifest: unknown): Set<number> {
  const silent = new Set<number>();
  if (!manifest || typeof manifest !== "object" || Array.isArray(manifest)) {
    return silent;
  }
  const paragraphs = (manifest as Record<string, unknown>).paragraphs;
  if (!Array.isArray(paragraphs)) return silent;
  for (const item of paragraphs) {
    if (!item || typeof item !== "object") continue;
    const entry = item as Record<string, unknown>;
    if (entry.silent !== true) continue;
    if (typeof entry.index === "number" && Number.isInteger(entry.index) && entry.index >= 0) {
      silent.add(entry.index);
    } else if (typeof entry.file === "string") {
      const match = NUMBERED_OPUS.exec(entry.file);
      if (match) silent.add(Number(match[1]));
    }
  }
  return silent;
}

function addOpusName(names: Set<string>, value: unknown): void {
  if (typeof value === "string" && OPUS_FILE.test(value)) {
    names.add(value);
  }
}

function visitManifestNode(
  names: Set<string>,
  value: unknown,
  depth = 0
): void {
  if (depth > 6) return;
  if (!value || typeof value !== "object") {
    addOpusName(names, value);
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((item) => visitManifestNode(names, item, depth + 1));
    return;
  }
  const record = value as Record<string, unknown>;
  addOpusName(names, record.file);
  if ("title" in record) visitManifestNode(names, record.title, depth + 1);
  if ("paragraphs" in record) {
    visitManifestNode(names, record.paragraphs, depth + 1);
  }
  if ("chapter_file" in record) {
    visitManifestNode(names, record.chapter_file, depth + 1);
  }
  const files = record.files;
  if (Array.isArray(files)) {
    files.forEach((item) => visitManifestNode(names, item, depth + 1));
  } else if (files && typeof files === "object") {
    Object.keys(files as Record<string, unknown>).forEach((key) => {
      addOpusName(names, key);
    });
  }
}

/** Opus names listed by a chapter manifest. */
export function manifestOpusFiles(manifest: unknown): string[] | null {
  if (!manifest || typeof manifest !== "object" || Array.isArray(manifest)) {
    return null;
  }
  const names = new Set<string>();
  visitManifestNode(names, manifest);
  return Array.from(names);
}

/**
 * Complete when the manifest lists title.opus, chapter.opus, and contiguous
 * 0.opus..(M-1).opus covering every playable paragraph's source index, with
 * any non-playable indices accounted for by silent/image entries.
 */
export function isStudentChapterComplete(
  manifest: unknown,
  paragraphs: StudentParagraphRef[]
): boolean {
  const files = manifestOpusFiles(manifest);
  if (!files) return false;
  const fileSet = new Set(files);
  if (!fileSet.has("title.opus") || !fileSet.has("chapter.opus")) return false;

  const indexes = playableSourceIndexes(paragraphs);
  if (!indexes || indexes.length === 0) return false;
  if (new Set(indexes).size !== indexes.length) return false;

  const numbered = Array.from(fileSet)
    .map((name) => {
      const match = NUMBERED_OPUS.exec(name);
      return match ? Number(match[1]) : null;
    })
    .filter((index): index is number => index !== null)
    .sort((left, right) => left - right);

  if (numbered.length === 0) return false;
  for (let i = 0; i < numbered.length; i += 1) {
    if (numbered[i] !== i) return false;
  }
  if (!indexes.every((index) => index >= 0 && index < numbered.length)) {
    return false;
  }

  const playableSet = new Set(indexes);
  const silentSet = manifestSilentIndexes(manifest);
  const skippedSet = skippedSourceIndexes(paragraphs);
  for (let i = 0; i < numbered.length; i += 1) {
    if (!playableSet.has(i) && !silentSet.has(i) && !skippedSet.has(i)) {
      return false;
    }
  }
  return true;
}

export function studentAvailabilityKey(
  novelName: string | null | undefined,
  chapterNumber: number | null | undefined,
  paragraphs: StudentParagraphRef[]
): string {
  const slug = studentAudioSlug(novelName) ?? "";
  const indexes = paragraphs.map((paragraph, position) => {
    if (
      !paragraph.text ||
      paragraph.text.trim().length === 0 ||
      isImageParagraph(paragraph.text)
    ) {
      return "x";
    }
    const index = paragraph.index ?? position;
    return Number.isInteger(index) && index >= 0 ? String(index) : "?";
  });
  return `${slug}:${chapterNumber ?? ""}:${indexes.join(",")}`;
}
