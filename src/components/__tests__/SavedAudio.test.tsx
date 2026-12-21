import React from "react";
import { render, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";
import AudioPlayer from "../AudioPlayer";
import TTSService from "../../services/ttsService";
import { chapterIsComplete } from "../../services/savedAudio";
import api from "../../services/api";

jest.mock("../../services/ttsService", () => ({
  __esModule: true,
  default: { generateDualVoiceTTS: jest.fn(), cleanupAudioUrl: jest.fn() },
}));
jest.mock("@mui/icons-material", () => {
  const Icon = () => <span />;
  return new Proxy({}, { get: () => Icon });
});
jest.mock("../../services/api", () => ({
  __esModule: true,
  default: { get: jest.fn() },
}));

const mockGet = (api as unknown as { get: jest.Mock }).get;
const mockTts = TTSService as jest.Mocked<typeof TTSService>;

const manifest = (n: number, silent: number[] = []) => ({
  title: { file: "title.opus" },
  chapter_file: { file: "chapter.opus" },
  paragraphs: Array.from({ length: n }, (_, i) => ({
    index: i,
    file: `${i}.opus`,
    silent: silent.includes(i),
  })),
});

describe("chapterIsComplete", () => {
  test("every playable line has a file", () => {
    expect(chapterIsComplete(manifest(3), ["a", "b", "c"])).toBe(true);
  });
  test("a missing line file means not complete", () => {
    expect(chapterIsComplete(manifest(2), ["a", "b", "c"])).toBe(false);
  });
  test("no title or chapter file means not complete", () => {
    const m = manifest(2) as Record<string, unknown>;
    delete m.title;
    expect(chapterIsComplete(m, ["a", "b"])).toBe(false);
  });
  test("blank and image lines may be absent from the audio", () => {
    expect(chapterIsComplete(manifest(3), ["a", "", "[IMAGE: map.png]"])).toBe(true);
  });
  test("a gap in the numbering means not complete", () => {
    const m = manifest(3);
    m.paragraphs.splice(1, 1);
    expect(chapterIsComplete(m, ["a", "", "c"])).toBe(false);
  });
});

describe("AudioPlayer with saved audio", () => {
  const ogg = new Uint8Array([0x4f, 0x67, 0x67, 0x53, 1, 2]).buffer; // "OggS"
  const lines = ["First line.", "Second line."];
  const props = {
    paragraphs: lines.map((text, index) => ({ text, index })),
    currentParagraphIndex: 0,
    onParagraphChange: jest.fn(),
    onClose: jest.fn(),
    isVisible: true,
    onChapterComplete: jest.fn(),
    hasNextChapter: true,
    chapterName: "Prologue",
    currentChapterNumber: 3,
    novelSlug: "the-final-empire",
    chapterLines: lines,
  };

  beforeEach(() => {
    jest.clearAllMocks();
    global.URL.createObjectURL = jest.fn(() => "blob:x");
    global.URL.revokeObjectURL = jest.fn();
  });

  test("plays the stored files and never calls live TTS", async () => {
    mockGet.mockImplementation((url: string) =>
      Promise.resolve({ data: url.endsWith("manifest.json") ? manifest(2) : ogg }),
    );
    render(<AudioPlayer {...props} />);
    await waitFor(() =>
      expect(mockGet).toHaveBeenCalledWith(
        "/student-audio/paragraph",
        expect.objectContaining({
          params: { novel: "the-final-empire", chapter: "3", paragraph: "title" },
        }),
      ),
    );
    await waitFor(() =>
      expect(mockGet).toHaveBeenCalledWith(
        "/student-audio/paragraph",
        expect.objectContaining({
          params: { novel: "the-final-empire", chapter: "3", paragraph: "0" },
        }),
      ),
    );
    expect(mockTts.generateDualVoiceTTS).not.toHaveBeenCalled();
  });

  test("falls back to live TTS when the chapter has no saved audio", async () => {
    mockGet.mockRejectedValue(new Error("404"));
    mockTts.generateDualVoiceTTS.mockResolvedValue({
      success: true,
      audioBlob: new Blob(["x"], { type: "audio/mpeg" }),
      audioUrl: "blob:tts",
    });
    render(<AudioPlayer {...props} />);
    await waitFor(() => expect(mockTts.generateDualVoiceTTS).toHaveBeenCalled());
    expect(mockGet).not.toHaveBeenCalledWith("/student-audio/paragraph", expect.anything());
  });
});
