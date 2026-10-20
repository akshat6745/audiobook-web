import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";
import AudioPlayer from "../AudioPlayer";
import TTSService from "../../services/ttsService";
import api from "../../services/api";
import {
  STYLETTS_LABEL,
  clearStudentManifestCache,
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
}));

const mockTTS = TTSService as jest.Mocked<typeof TTSService>;
const mockApi = api as jest.Mocked<typeof api>;

const manifest = {
  title: { file: "title.opus" },
  paragraphs: [{ index: 5, file: "5.opus", silent: true }],
  chapter_file: { file: "chapter.opus" },
};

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
    clearStudentManifestCache();
    jest.clearAllMocks();
    mockTTS.generateDualVoiceTTS.mockResolvedValue({
      success: true,
      audioBlob: new Blob(["default-voice"], { type: "audio/mpeg" }),
      audioUrl: "blob:default",
    });
    mockApi.get.mockImplementation(async (path: string) => {
      if (String(path).endsWith("manifest.json")) {
        return { data: manifest };
      }
      return {
        data: new Blob(["opus"], { type: "audio/ogg" }),
      };
    });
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
      const paths = mockApi.get.mock.calls.map((call) => String(call[0]));
      expect(
        paths.some((path) =>
          path.includes(
            "audio-student/styletts2-eye-v1/the-eye-of-the-world/chapter_1/manifest.json"
          )
        )
      ).toBe(true);
      expect(
        paths.some((path) => path.endsWith("/title.opus"))
      ).toBe(true);
      expect(paths.some((path) => path.endsWith("/5.opus"))).toBe(true);
    });
    const paths = mockApi.get.mock.calls.map((call) => String(call[0]));
    expect(paths.some((path) => path.includes("/audio/"))).toBe(false);
    expect(paths.some((path) => path.endsWith("/chapter.opus"))).toBe(false);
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
    expect(mockApi.get).not.toHaveBeenCalled();
    expect(screen.getByTestId("reading-voice")).toHaveValue("default");
  });
});
