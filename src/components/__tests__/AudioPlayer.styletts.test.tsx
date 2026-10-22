import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";
import AudioPlayer from "../AudioPlayer";
import TTSService from "../../services/ttsService";
import { fetchStudentParagraphAudio } from "../../services/api";
import { STYLETTS_LABEL } from "../../utils/studentAudio";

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
}));

const mockTTS = TTSService as jest.Mocked<typeof TTSService>;
const mockStudentAudio = fetchStudentParagraphAudio as jest.Mock;

function renderPlayer(novelName: string) {
  return render(
    <AudioPlayer
      paragraphs={[{ text: "A watermark line.", index: 5 }]}
      currentParagraphIndex={0}
      onParagraphChange={jest.fn()}
      onClose={jest.fn()}
      onChapterComplete={jest.fn()}
      hasNextChapter={true}
      isVisible={true}
      chapterName="Dragonmount"
      novelName={novelName}
      currentChapterNumber={1}
    />
  );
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
    window.HTMLMediaElement.prototype.play = jest
      .fn()
      .mockResolvedValue(undefined);
    window.HTMLMediaElement.prototype.pause = jest.fn();
    global.URL.createObjectURL = jest.fn(() => "blob:student");
    global.URL.revokeObjectURL = jest.fn();
  });

  async function openVoices() {
    fireEvent.click(screen.getByTestId("player-settings-toggle"));
    expect(await screen.findByTestId("reading-voice")).toBeInTheDocument();
  }

  it("keeps the default voice, then requests the student prefix for Eye", async () => {
    renderPlayer("The Eye of the World");
    await waitFor(() => {
      expect(mockTTS.generateDualVoiceTTS.mock.calls.length).toBeGreaterThanOrEqual(
        2
      );
    });
    const defaultCalls = mockTTS.generateDualVoiceTTS.mock.calls.length;

    await openVoices();
    const styletts = screen.getByRole("option", { name: STYLETTS_LABEL });
    expect(styletts).toBeEnabled();

    fireEvent.change(screen.getByTestId("reading-voice"), {
      target: { value: "styletts" },
    });

    await waitFor(() => {
      expect(mockStudentAudio).toHaveBeenCalledWith({
        novel: "the-eye-of-the-world",
        chapter: 1,
        paragraph: "title",
      });
      expect(mockStudentAudio).toHaveBeenCalledWith({
        novel: "the-eye-of-the-world",
        chapter: 1,
        paragraph: 5,
      });
    });
    for (const [request] of mockStudentAudio.mock.calls) {
      expect(request).not.toHaveProperty("text");
      expect(["title", 5]).toContain(request.paragraph);
    }
    expect(mockTTS.generateDualVoiceTTS).toHaveBeenCalledTimes(defaultCalls);

    const selects = screen.getAllByRole("combobox");
    expect(selects[1]).toBeDisabled();
    expect(selects[2]).toBeDisabled();

    fireEvent.change(screen.getByTestId("reading-voice"), {
      target: { value: "default" },
    });

    await waitFor(() => {
      expect(mockTTS.generateDualVoiceTTS.mock.calls.length).toBeGreaterThan(
        defaultCalls
      );
    });
    expect(screen.getAllByRole("combobox")[1]).toBeEnabled();
  });

  it("does not offer a student link for a novel without recorded audio", async () => {
    renderPlayer("Space Chronicles");
    await openVoices();

    const styletts = screen.getByRole("option", { name: STYLETTS_LABEL });
    expect(styletts).toBeDisabled();
    expect(screen.getByTestId("styletts-unavailable")).toHaveTextContent(
      /not recorded for this book/i
    );

    fireEvent.change(screen.getByTestId("reading-voice"), {
      target: { value: "styletts" },
    });

    await waitFor(() => {
      expect(mockTTS.generateDualVoiceTTS).toHaveBeenCalled();
    });
    expect(mockStudentAudio).not.toHaveBeenCalled();
    expect(screen.getByTestId("reading-voice")).toHaveValue("default");
  });
});
