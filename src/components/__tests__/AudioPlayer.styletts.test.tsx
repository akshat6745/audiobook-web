import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";
import AudioPlayer from "../AudioPlayer";
import TTSService from "../../services/ttsService";
import {
  fetchStudentChapterManifest,
  fetchStudentParagraphAudio,
} from "../../services/api";
import {
  STYLETTS_LABEL,
  buildChapterParagraphs,
} from "../../utils/studentAudio";

jest.mock("../../services/ttsService", () => ({
  __esModule: true,
  default: {
    generateDualVoiceTTS: jest.fn(),
    cleanupAudioUrl: jest.fn(),
  },
}));

jest.mock("../../services/api", () => ({
  __esModule: true,
  default: { get: jest.fn() },
  API_BASE_URL: "http://localhost",
  fetchStudentParagraphAudio: jest.fn(),
  fetchStudentChapterManifest: jest.fn(),
}));

const mockTTS = TTSService as jest.Mocked<typeof TTSService>;
const mockStudentAudio = fetchStudentParagraphAudio as jest.Mock;
const mockManifest = fetchStudentChapterManifest as jest.Mock;

function chapterManifest(count: number, silentIndices: number[] = []) {
  const silentSet = new Set(silentIndices);
  return {
    novel: "the-eye-of-the-world",
    chapter: 1,
    tts: "styletts2-student-eye-v1",
    variant: "student",
    sample_rate: 24000,
    title: {
      text: "Chapter 1: PROLOGUE Dragonmount",
      app_index: 0,
      file: "title.opus",
      duration_s: 2.833,
      bytes: 24772,
      sha256: "15de360d79197b719972833371402c3de1777968e86f5121942165fb9e98bd60",
    },
    paragraphs: Array.from({ length: count }, (_, index) => ({
      index,
      app_index: index + 1,
      file: `${index}.opus`,
      duration_s: silentSet.has(index) ? 0.3 : 10.5,
      silent: silentSet.has(index),
      bytes: silentSet.has(index) ? 227 : 20000,
    })),
    chapter_file: {
      file: "chapter.opus",
      bytes: 7962746,
      duration_s: 892.8,
    },
    prefix: "audio-student/styletts2-eye-v1/the-eye-of-the-world/chapter_1",
  };
}

function renderPlayer({
  novelName = "The Eye of the World",
  chapter = 1,
  paragraphs = [{ text: "A recorded line.", index: 0 }],
  engine = "default" as "default" | "styletts",
  preferStandardVoices = false,
} = {}) {
  return render(
    <AudioPlayer
      paragraphs={paragraphs}
      currentParagraphIndex={0}
      onParagraphChange={jest.fn()}
      onClose={jest.fn()}
      onChapterComplete={jest.fn()}
      hasNextChapter={true}
      isVisible={true}
      chapterName="Dragonmount"
      novelName={novelName}
      currentChapterNumber={chapter}
      initialNarrationEngine={engine}
      preferStandardVoices={preferStandardVoices}
    />
  );
}

async function openVoices() {
  fireEvent.click(screen.getByTestId("player-settings-toggle"));
  expect(await screen.findByTestId("reading-voice")).toBeInTheDocument();
}

async function waitForStyletts(status: "ready" | "hidden") {
  await waitFor(() => {
    expect(screen.getByTestId("audio-player")).toHaveAttribute(
      "data-styletts-status",
      status
    );
  });
}

describe("StyleTTS voice option", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockTTS.generateDualVoiceTTS.mockResolvedValue({
      success: true,
      audioBlob: new Blob(["default-voice"], { type: "audio/mpeg" }),
      audioUrl: "blob:default",
    });
    mockStudentAudio.mockResolvedValue(
      new Blob(["opus"], { type: "audio/ogg" })
    );
    mockManifest.mockResolvedValue(chapterManifest(1));
    window.HTMLMediaElement.prototype.play = jest
      .fn()
      .mockResolvedValue(undefined);
    window.HTMLMediaElement.prototype.pause = jest.fn();
    window.HTMLMediaElement.prototype.load = jest.fn();
    global.URL.createObjectURL = jest.fn(() => "blob:student");
    global.URL.revokeObjectURL = jest.fn();
  });

  it("shows Play StyleTTS audio when the chapter manifest is complete", async () => {
    renderPlayer();
    await waitForStyletts("ready");
    await openVoices();

    expect(
      screen.getByRole("option", { name: "Play StyleTTS audio" })
    ).toBeEnabled();
    expect(STYLETTS_LABEL).toBe("Play StyleTTS audio");
    expect(
      screen.getByRole("option", { name: "Standard voices" })
    ).toBeEnabled();
    expect(mockManifest).toHaveBeenCalledWith("the-eye-of-the-world", 1);
  });

  it("hides the option when the manifest is missing", async () => {
    mockManifest.mockRejectedValue(new Error("missing"));
    renderPlayer();
    await waitForStyletts("hidden");
    await openVoices();

    expect(
      screen.queryByRole("option", { name: "Play StyleTTS audio" })
    ).not.toBeInTheDocument();
    expect(screen.queryByTestId("styletts-unavailable")).not.toBeInTheDocument();
    expect(
      screen.getByRole("option", { name: "Standard voices" })
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(mockTTS.generateDualVoiceTTS).toHaveBeenCalled();
    });
    expect(mockStudentAudio).not.toHaveBeenCalled();
  });

  it("hides the option when a paragraph file is missing", async () => {
    mockManifest.mockResolvedValue({
      title: { file: "title.opus" },
      paragraphs: [{ index: 0, file: "0.opus" }],
      chapter_file: { file: "chapter.opus" },
    });
    renderPlayer({
      paragraphs: [
        { text: "First line.", index: 0 },
        { text: "Second line.", index: 1 },
      ],
    });
    await waitForStyletts("hidden");
    await openVoices();

    expect(
      screen.queryByRole("option", { name: "Play StyleTTS audio" })
    ).not.toBeInTheDocument();
  });

  it("hides the option when the paragraph count does not match", async () => {
    mockManifest.mockResolvedValue(chapterManifest(2));
    renderPlayer({
      paragraphs: [{ text: "Only one line.", index: 0 }],
    });
    await waitForStyletts("hidden");
    await openVoices();

    expect(
      screen.queryByRole("option", { name: "Play StyleTTS audio" })
    ).not.toBeInTheDocument();
  });

  it("defaults to Play StyleTTS audio and requests /student-audio/paragraph without calling tts-dual-voice", async () => {
    const paragraphs = buildChapterParagraphs([
      "[IMAGE: Image - ID: f5523086-02b6-42fe-9d32-afddc3dad196]",
      "An Empty Road",
      "The Wheel of Time turns, and Ages come and pass.",
      "[IMAGE: Image - ID: bbaaed20-da7e-43df-8abe-32269205e835]",
    ]);
    mockManifest.mockResolvedValue(chapterManifest(4, [0, 3]));

    renderPlayer({ chapter: 2, paragraphs });
    await waitForStyletts("ready");
    await openVoices();

    expect(screen.getByTestId("reading-voice")).toHaveValue("styletts");
    await waitFor(() => {
      expect(mockStudentAudio).toHaveBeenCalledWith({
        novel: "the-eye-of-the-world",
        chapter: 2,
        paragraph: "title",
      });
      expect(mockStudentAudio).toHaveBeenCalledWith({
        novel: "the-eye-of-the-world",
        chapter: 2,
        paragraph: 1,
      });
      expect(mockStudentAudio).toHaveBeenCalledWith({
        novel: "the-eye-of-the-world",
        chapter: 2,
        paragraph: 2,
      });
    });
    for (const [request] of mockStudentAudio.mock.calls) {
      expect(request).not.toHaveProperty("text");
      expect(["title", 1, 2]).toContain(request.paragraph);
    }
    expect(mockTTS.generateDualVoiceTTS).not.toHaveBeenCalled();

    const selects = screen.getAllByRole("combobox");
    expect(selects[1]).toBeDisabled();
    expect(selects[2]).toBeDisabled();

    fireEvent.change(screen.getByTestId("reading-voice"), {
      target: { value: "default" },
    });

    await waitFor(() => {
      expect(mockTTS.generateDualVoiceTTS).toHaveBeenCalled();
    });
    expect(screen.getAllByRole("combobox")[1]).toBeEnabled();
  });

  it("respects an explicit Standard voices choice while still offering Play StyleTTS audio", async () => {
    renderPlayer({ preferStandardVoices: true });
    await waitForStyletts("ready");
    await openVoices();

    expect(screen.getByTestId("reading-voice")).toHaveValue("default");
    expect(
      screen.getByRole("option", { name: "Play StyleTTS audio" })
    ).toBeEnabled();
    await waitFor(() => {
      expect(mockTTS.generateDualVoiceTTS).toHaveBeenCalled();
    });
    expect(mockStudentAudio).not.toHaveBeenCalled();
  });

  it("shows an error instead of falling back to live TTS when a file fails", async () => {
    mockStudentAudio.mockRejectedValue(new Error("missing file"));
    renderPlayer({ engine: "styletts" });
    await waitForStyletts("ready");

    await waitFor(() => {
      expect(screen.getByText(/failed to generate audio/i)).toBeInTheDocument();
    });
    expect(mockStudentAudio).toHaveBeenCalled();
    expect(mockTTS.generateDualVoiceTTS).not.toHaveBeenCalled();
  });

  it("hides the option for another novel whose manifest is missing", async () => {
    mockManifest.mockRejectedValue(new Error("missing"));
    renderPlayer({ novelName: "Space Chronicles", chapter: 4 });
    await waitForStyletts("hidden");
    await openVoices();

    expect(mockManifest).toHaveBeenCalledWith("space-chronicles", 4);
    expect(
      screen.queryByRole("option", { name: "Play StyleTTS audio" })
    ).not.toBeInTheDocument();
    expect(screen.getByTestId("reading-voice")).toHaveValue("default");
    expect(mockStudentAudio).not.toHaveBeenCalled();
  });

  it("clears StyleTTS when the next chapter has no manifest", async () => {
    mockManifest.mockImplementation(async (_novel: string, chapter: number) => {
      if (chapter === 1) return chapterManifest(1);
      throw new Error("missing");
    });
    const view = renderPlayer({ engine: "styletts" });
    await waitForStyletts("ready");
    await waitFor(() => {
      expect(mockStudentAudio).toHaveBeenCalledWith(
        expect.objectContaining({ chapter: 1 })
      );
    });
    const studentCalls = mockStudentAudio.mock.calls.length;

    view.rerender(
      <AudioPlayer
        paragraphs={[{ text: "A recorded line.", index: 0 }]}
        currentParagraphIndex={0}
        onParagraphChange={jest.fn()}
        onClose={jest.fn()}
        onChapterComplete={jest.fn()}
        hasNextChapter={true}
        isVisible={true}
        chapterName="Dragonmount"
        novelName="The Eye of the World"
        currentChapterNumber={2}
        initialNarrationEngine="styletts"
      />
    );

    await waitForStyletts("hidden");
    await openVoices();
    expect(
      screen.queryByRole("option", { name: "Play StyleTTS audio" })
    ).not.toBeInTheDocument();
    expect(screen.getByTestId("reading-voice")).toHaveValue("default");
    expect(mockStudentAudio.mock.calls.length).toBe(studentCalls);
    await waitFor(() => {
      expect(mockTTS.generateDualVoiceTTS).toHaveBeenCalled();
    });
  });
});
