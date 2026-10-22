import {
  STUDENT_AUDIO_PREFIX,
  buildChapterParagraphs,
  isImageParagraph,
  isStudentChapterComplete,
  studentAudioSlug,
  studentObjectKey,
  studentParagraphQuery,
} from "../studentAudio";

function manifest(paragraphCount: number, dropIndex?: number, silentIndices: number[] = []) {
  const silentSet = new Set(silentIndices);
  const paragraphs = [];
  for (let index = 0; index < paragraphCount; index += 1) {
    if (index === dropIndex) continue;
    const isSilent = silentSet.has(index);
    paragraphs.push({
      index,
      app_index: index + 1,
      file: `${index}.opus`,
      duration_s: isSilent ? 0.3 : 12.5,
      text_sha256: "deadbeef",
      silent: isSilent,
      voices: isSilent ? [] : ["narrator"],
      tags: {
        paragraph: index,
        emotion: "neutral",
        style: "none",
        sfx: "none",
        confidence: 0.85,
      },
      styles: isSilent
        ? []
        : [{ voice: "narrator", emotion: "neutral", style_index: 88, fallback: false }],
      bytes: isSilent ? 227 : 24000,
      sha256: "cafebabe",
    });
  }
  return {
    novel: "the-eye-of-the-world",
    chapter: 2,
    tts: "styletts2-student-eye-v1",
    variant: "student",
    sample_rate: 24000,
    title: {
      text: "Chapter 2: CHAPTER 1 An Empty Road",
      app_index: 0,
      file: "title.opus",
      duration_s: 3.448,
      bytes: 30233,
      sha256: "6fcb08da7aaa8561ed149c1b99a08052c21a04e9aebc78457b561cd2c54fb8bc",
    },
    paragraphs,
    chapter_file: {
      file: "chapter.opus",
      bytes: 20848659,
      sha256: "9e9d35d5a94cb39fc4bbdfc0003dcf06ab9a64279fdecd165c1471cebb85b0a3",
      duration_s: 2317.2,
    },
    qa: {
      whisper: "not_run",
      format: "opus 64k",
      loudness: "volume=3.12dB,alimiter=limit=0.84:level=false",
    },
    prefix: "audio-student/styletts2-eye-v1/the-eye-of-the-world/chapter_2",
  };
}

function lines(count: number) {
  return Array.from({ length: count }, (_, index) => ({
    text: `Paragraph ${index}`,
    index,
  }));
}

describe("student audio prefix", () => {
  it("maps a novel title onto a safe slug and object key", () => {
    expect(studentAudioSlug("the-eye-of-the-world")).toBe(
      "the-eye-of-the-world"
    );
    expect(studentAudioSlug("The Eye of the World")).toBe(
      "the-eye-of-the-world"
    );
    expect(studentAudioSlug("The%20Eye%20of%20the%20World")).toBe(
      "the-eye-of-the-world"
    );
    expect(studentAudioSlug("Space Chronicles")).toBe("space-chronicles");

    expect(studentObjectKey("the-eye-of-the-world", 3, "title.opus")).toBe(
      `${STUDENT_AUDIO_PREFIX}/the-eye-of-the-world/chapter_3/title.opus`
    );
    expect(studentObjectKey("the-eye-of-the-world", 3, "0.opus")).toBe(
      `${STUDENT_AUDIO_PREFIX}/the-eye-of-the-world/chapter_3/0.opus`
    );
    expect(studentObjectKey("the-eye-of-the-world", 3, "chapter.opus")).toBe(
      `${STUDENT_AUDIO_PREFIX}/the-eye-of-the-world/chapter_3/chapter.opus`
    );
    expect(studentObjectKey("space-chronicles", 1, "manifest.json")).toBe(
      `${STUDENT_AUDIO_PREFIX}/space-chronicles/chapter_1/manifest.json`
    );
  });

  it("sends the title separately from paragraph index 0", () => {
    expect(studentParagraphQuery({ paragraphNumber: 0 })).toBe("title");
    expect(
      studentParagraphQuery({ paragraphNumber: 0, sourceIndex: 0 })
    ).toBe("title");
    expect(
      studentParagraphQuery({ paragraphNumber: 1, sourceIndex: 0 })
    ).toBe(0);
    expect(
      studentParagraphQuery({ paragraphNumber: 6, sourceIndex: 5 })
    ).toBe(5);
    expect(() => studentParagraphQuery({ paragraphNumber: 1 })).toThrow(
      /no recorded audio/i
    );
  });

  it("rejects file names outside the chapter contract", () => {
    expect(() =>
      studentObjectKey("the-eye-of-the-world", 1, "../audio/higgs/0.opus")
    ).toThrow(/unexpected/i);
    expect(() => studentObjectKey("Not/a slug", 1, "0.opus")).toThrow(
      /not recorded/i
    );
  });
});

describe("chapter manifest completeness", () => {
  it("accepts a manifest that covers every playable paragraph", () => {
    expect(isStudentChapterComplete(manifest(3), lines(3))).toBe(true);
  });

  it("rejects a missing manifest", () => {
    expect(isStudentChapterComplete(null, lines(1))).toBe(false);
    expect(isStudentChapterComplete(undefined, lines(1))).toBe(false);
  });

  it("rejects a missing paragraph file", () => {
    expect(isStudentChapterComplete(manifest(3, 1), lines(3))).toBe(false);
  });

  it("rejects a paragraph count that does not match the chapter", () => {
    expect(isStudentChapterComplete(manifest(2), lines(1))).toBe(false);
    expect(isStudentChapterComplete(manifest(1), lines(2))).toBe(false);
    expect(
      isStudentChapterComplete(manifest(2), [
        { text: "First", index: 0 },
        { text: "Third", index: 2 },
      ])
    ).toBe(false);
  });

  it("rejects a chapter that is missing the title or whole-chapter file", () => {
    const body = manifest(1);
    expect(
      isStudentChapterComplete({ ...body, title: { file: "other.opus" } }, lines(1))
    ).toBe(false);
    expect(
      isStudentChapterComplete({ ...body, chapter_file: {} }, lines(1))
    ).toBe(false);
  });

  it("removes [IMAGE: ...] placeholders while preserving R2 source indices and passing completeness", () => {
    const rawChapter2 = [
      "[IMAGE: Image - ID: f5523086-02b6-42fe-9d32-afddc3dad196]",
      "An Empty Road",
      "The Wheel of Time turns, and Ages come and pass, leaving memories that become legend.",
      "[IMAGE: Image - ID: bbaaed20-da7e-43df-8abe-32269205e835]",
    ];

    expect(isImageParagraph(rawChapter2[0])).toBe(true);
    expect(isImageParagraph(rawChapter2[1])).toBe(false);

    const paragraphs = buildChapterParagraphs(rawChapter2);
    expect(paragraphs).toEqual([
      { text: "An Empty Road", index: 1 },
      {
        text: "The Wheel of Time turns, and Ages come and pass, leaving memories that become legend.",
        index: 2,
      },
    ]);

    // Real R2 manifest has 0.opus..3.opus with 0 and 3 marked silent: true
    const r2Manifest = manifest(4, undefined, [0, 3]);
    expect(isStudentChapterComplete(r2Manifest, paragraphs)).toBe(true);

    // Also works if raw paragraphs (with [IMAGE: ...]) are passed directly
    const rawRefs = rawChapter2.map((text, index) => ({ text, index }));
    expect(isStudentChapterComplete(r2Manifest, rawRefs)).toBe(true);
  });
});
