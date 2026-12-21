/**
 * Pre-rendered full-cast audio in R2, under
 * `audio-student/styletts2-eye-v1/<slug>/chapter_<n>/`, served read-only by
 * the backend's /student-audio routes. Port of the Flutter app's
 * saved_chapter_audio.dart so both clients agree on when a chapter is ready.
 *
 * A chapter is ready only when its manifest lists `title.opus`,
 * `chapter.opus`, and a contiguous `0.opus`..(N-1).opus that covers every
 * playable line. Line i of the chapter (as the API returns it) is `i.opus`.
 */
import api from "./api";

export const STUDENT_AUDIO_PREFIX = "audio-student/styletts2-eye-v1";

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const IMAGE = /^\[IMAGE:.*\]$/i;
const NUMBERED = /^(\d+)\.opus$/;

const isOpusName = (v: string) =>
  v === "title.opus" || v === "chapter.opus" || NUMBERED.test(v);

const isSkipped = (line: string) => {
  const t = line.trim();
  return t.length === 0 || IMAGE.test(t);
};

/** Opus filenames named anywhere in a chapter manifest. */
export function manifestOpusFiles(manifest: unknown): string[] | null {
  if (!manifest || typeof manifest !== "object" || Array.isArray(manifest)) {
    return null;
  }
  const names = new Set<string>();
  const visit = (value: unknown, depth: number) => {
    if (depth > 6 || value == null) return;
    if (typeof value === "string") {
      if (isOpusName(value)) names.add(value);
      return;
    }
    if (Array.isArray(value)) {
      value.forEach((item) => visit(item, depth + 1));
      return;
    }
    if (typeof value === "object") {
      const m = value as Record<string, unknown>;
      if (typeof m.file === "string" && isOpusName(m.file)) names.add(m.file);
      visit(m.title, depth + 1);
      visit(m.paragraphs, depth + 1);
      visit(m.chapter_file, depth + 1);
      if (Array.isArray(m.files)) {
        m.files.forEach((item) => visit(item, depth + 1));
      } else if (m.files && typeof m.files === "object") {
        Object.keys(m.files).forEach((k) => isOpusName(k) && names.add(k));
      }
    }
  };
  visit(manifest, 0);
  return Array.from(names);
}

function manifestSilentIndexes(manifest: unknown): Set<number> {
  const silent = new Set<number>();
  const paragraphs = (manifest as { paragraphs?: unknown })?.paragraphs;
  if (!Array.isArray(paragraphs)) return silent;
  for (const item of paragraphs) {
    if (!item || typeof item !== "object" || item.silent !== true) continue;
    if (Number.isInteger(item.index) && item.index >= 0) {
      silent.add(item.index);
      continue;
    }
    const match = typeof item.file === "string" && NUMBERED.exec(item.file);
    if (match) silent.add(parseInt(match[1], 10));
  }
  return silent;
}

/** True when `lines` (the chapter's lines from the API) are fully covered. */
export function chapterIsComplete(manifest: unknown, lines: string[]): boolean {
  const files = manifestOpusFiles(manifest);
  if (!files) return false;
  const fileSet = new Set(files);
  if (!fileSet.has("title.opus") || !fileSet.has("chapter.opus")) return false;

  const playable = lines
    .map((line, i) => (isSkipped(line) ? -1 : i))
    .filter((i) => i >= 0);
  if (playable.length === 0) return false;

  const numbered = files
    .map((name) => NUMBERED.exec(name))
    .filter((m): m is RegExpExecArray => m !== null)
    .map((m) => parseInt(m[1], 10))
    .sort((a, b) => a - b);
  if (numbered.length === 0) return false;
  if (numbered.some((n, i) => n !== i)) return false;
  if (playable.some((i) => i >= numbered.length)) return false;

  const playableSet = new Set(playable);
  const silent = manifestSilentIndexes(manifest);
  for (let i = 0; i < numbered.length; i++) {
    const skipped = i < lines.length && isSkipped(lines[i]);
    if (!playableSet.has(i) && !silent.has(i) && !skipped) return false;
  }
  return true;
}

const cleanSlug = (novel: string) => novel.trim().toLowerCase();

/** Whether this chapter has complete saved audio. Never throws. */
export async function hasSavedChapter(
  novel: string,
  chapter: number,
  lines: string[],
): Promise<boolean> {
  const slug = cleanSlug(novel);
  if (!SLUG.test(slug) || chapter < 1) return false;
  try {
    const res = await api.get(
      `/student-audio/${STUDENT_AUDIO_PREFIX}/${slug}/chapter_${chapter}/manifest.json`,
      { timeout: 20000 },
    );
    return chapterIsComplete(res.data, lines);
  } catch {
    return false;
  }
}

/**
 * One stored Opus file: `paragraph` is "title" or a line index. Null when
 * missing or not Ogg, so the caller can fall back to live TTS.
 */
export async function fetchSavedParagraph(
  novel: string,
  chapter: number,
  paragraph: string,
): Promise<Blob | null> {
  const slug = cleanSlug(novel);
  if (!SLUG.test(slug) || chapter < 1) return null;
  try {
    const res = await api.get("/student-audio/paragraph", {
      params: { novel: slug, chapter: String(chapter), paragraph },
      responseType: "arraybuffer",
      timeout: 60000,
      headers: { Accept: "audio/ogg" },
    });
    const bytes = new Uint8Array(res.data as ArrayBuffer);
    if (bytes.length < 4 || String.fromCharCode(...Array.from(bytes.slice(0, 4))) !== "OggS") {
      return null;
    }
    return new Blob([bytes], { type: "audio/ogg" });
  } catch {
    return null;
  }
}
