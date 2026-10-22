/**
 * Pre-rendered StyleTTS student audio.
 * Objects live at audio-student/styletts2-eye-v1/<slug>/chapter_<n>/
 * with manifest.json, title.opus, <index>.opus, and chapter.opus.
 * Playback asks for novel, chapter, and paragraph. The chapter title is
 * "title", paragraph i is the index i (silent watermarks keep their source
 * index), and the whole-chapter file is "chapter". Production Higgs audio
 * uses a different prefix and is never requested from here.
 */
export const STUDENT_AUDIO_PREFIX = "audio-student/styletts2-eye-v1";
export const STYLETTS_ENGINE = "styletts";
export const DEFAULT_ENGINE = "default";
export const STYLETTS_LABEL = "StyleTTS — emotional voice";
export const DEFAULT_VOICE_LABEL = "Standard voices";
export const STYLETTS_UNAVAILABLE =
  "Not recorded for this book";

export type NarrationEngine = typeof STYLETTS_ENGINE | typeof DEFAULT_ENGINE;

const STUDENT_AUDIO_SLUGS = new Set(["the-eye-of-the-world"]);

const TITLE_TO_SLUG: Record<string, string> = {
  "the eye of the world": "the-eye-of-the-world",
  "the-eye-of-the-world": "the-eye-of-the-world",
};

const FILE_NAME = /^(?:title\.opus|chapter\.opus|manifest\.json|\d+\.opus)$/;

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
  const slug = TITLE_TO_SLUG[decoded.toLowerCase()];
  return slug && STUDENT_AUDIO_SLUGS.has(slug) ? slug : null;
}

export function studentAudioAvailable(
  novelName: string | null | undefined
): boolean {
  return studentAudioSlug(novelName) !== null;
}

export function studentObjectKey(
  slug: string,
  chapterNumber: number,
  file: string
): string {
  if (!STUDENT_AUDIO_SLUGS.has(slug)) {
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
