import {
  STUDENT_AUDIO_PREFIX,
  studentAudioAvailable,
  studentAudioSlug,
  studentObjectKey,
  studentParagraphQuery,
} from "../studentAudio";

describe("student audio prefix", () => {
  it("maps Eye of the World onto the student prefix", () => {
    expect(studentAudioSlug("the-eye-of-the-world")).toBe(
      "the-eye-of-the-world"
    );
    expect(studentAudioSlug("The Eye of the World")).toBe(
      "the-eye-of-the-world"
    );
    expect(studentAudioAvailable("The%20Eye%20of%20the%20World")).toBe(true);

    expect(
      studentObjectKey("the-eye-of-the-world", 3, "title.opus")
    ).toBe(`${STUDENT_AUDIO_PREFIX}/the-eye-of-the-world/chapter_3/title.opus`);
    expect(
      studentObjectKey("the-eye-of-the-world", 3, "0.opus")
    ).toBe(`${STUDENT_AUDIO_PREFIX}/the-eye-of-the-world/chapter_3/0.opus`);
    expect(
      studentObjectKey("the-eye-of-the-world", 3, "chapter.opus")
    ).toBe(
      `${STUDENT_AUDIO_PREFIX}/the-eye-of-the-world/chapter_3/chapter.opus`
    );
  });

  it("does not build a student key for other novels", () => {
    expect(studentAudioAvailable("Space Chronicles")).toBe(false);
    expect(studentAudioSlug("mystery-of-the-lost-city")).toBeNull();
    expect(() =>
      studentObjectKey("space-chronicles", 1, "0.opus")
    ).toThrow(/not recorded/i);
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
    expect(() =>
      studentParagraphQuery({ paragraphNumber: 1 })
    ).toThrow(/no recorded audio/i);
  });

  it("rejects file names outside the chapter contract", () => {
    expect(() =>
      studentObjectKey("the-eye-of-the-world", 1, "../audio/higgs/0.opus")
    ).toThrow(/unexpected/i);
  });
});
