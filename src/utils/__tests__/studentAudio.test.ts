import {
  STUDENT_AUDIO_PREFIX,
  isStudentChapterComplete,
  studentAudioSlug,
  studentObjectKey,
  studentParagraphQuery,
} from "../studentAudio";

function manifest(paragraphCount: number, dropIndex?: number) {
  const paragraphs = [];
  for (let index = 0; index < paragraphCount; index += 1) {
    if (index === dropIndex) continue;
    paragraphs.push({ index, file: `${index}.opus` });
  }
  return {
    title: { file: "title.opus" },
    paragraphs,
    chapter_file: { file: "chapter.opus" },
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
});
