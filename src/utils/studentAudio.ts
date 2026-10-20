import api from "../services/api";

/**
 * Pre-rendered StyleTTS student audio.
 * Objects live at audio-student/styletts2-eye-v1/<slug>/chapter_<n>/
 * with manifest.json, title.opus, <index>.opus, and chapter.opus.
 * Silent watermark paragraphs keep their source index. Production Higgs
 * audio uses a different prefix and is never requested from here.
 */
export const STUDENT_AUDIO_PREFIX = "audio-student/styletts2-eye-v1";
export const STYLETTS_ENGINE = "styletts";
export const DEFAULT_ENGINE = "default";
export const STYLETTS_LABEL = "StyleTTS — emotional voice";
export const DEFAULT_VOICE_LABEL = "Standard voices";
export const STYLETTS_UNAVAILABLE =
  "Not recorded for this book";

export type NarrationEngine = typeof STYLETTS_ENGINE | typeof DEFAULT_ENGINE;

export interface StudentManifest {
  title: { file: string };
  paragraphs: { index: number; file: string; silent?: boolean }[];
  chapter_file: { file: string };
}

const STUDENT_AUDIO_SLUGS = new Set(["the-eye-of-the-world"]);

const TITLE_TO_SLUG: Record<string, string> = {
  "the eye of the world": "the-eye-of-the-world",
  "the-eye-of-the-world": "the-eye-of-the-world",
};

const FILE_NAME = /^(?:title\.opus|chapter\.opus|manifest\.json|\d+\.opus)$/;

const manifestCache = new Map<string, Promise<StudentManifest>>();

export function clearStudentManifestCache(): void {
  manifestCache.clear();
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

export function studentAudioPath(key: string): string {
  return `/student-audio/${key}`;
}

async function readStudent(key: string): Promise<Blob> {
  const response = await api.get(studentAudioPath(key), {
    responseType: "blob",
  });
  const blob = response.data as Blob;
  if (!blob || blob.size === 0) {
    throw new Error("Recorded audio was empty");
  }
  return blob;
}

export async function getStudentManifest(
  slug: string,
  chapterNumber: number
): Promise<StudentManifest> {
  const key = studentObjectKey(slug, chapterNumber, "manifest.json");
  let pending = manifestCache.get(key);
  if (!pending) {
    pending = api
      .get<StudentManifest>(studentAudioPath(key))
      .then((response) => response.data)
      .catch((error) => {
        manifestCache.delete(key);
        throw error;
      });
    manifestCache.set(key, pending);
  }
  return pending;
}

export function fileForParagraph(
  manifest: StudentManifest,
  paragraph: { paragraphNumber: number; sourceIndex?: number }
): string {
  if (paragraph.paragraphNumber === 0) {
    return manifest.title.file;
  }
  const entry = manifest.paragraphs.find(
    (item) => item.index === paragraph.sourceIndex
  );
  if (!entry) {
    throw new Error("No recorded audio for this paragraph");
  }
  return entry.file;
}

export async function fetchStudentAudioBlob(key: string): Promise<Blob> {
  return readStudent(key);
}
