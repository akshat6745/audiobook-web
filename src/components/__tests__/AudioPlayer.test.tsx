import React, { useState } from "react";
import { render, screen, fireEvent, waitFor, act } from "@testing-library/react";
import "@testing-library/jest-dom";
import AudioPlayer from "../AudioPlayer";
import { Paragraph } from "../../types";
import TTSService from "../../services/ttsService";

// Mock the TTS service since that's what actually gets called
jest.mock("../../services/ttsService", () => ({
  __esModule: true,
  default: {
    generateDualVoiceTTS: jest.fn(),
    cleanupAudioUrl: jest.fn(),
  },
}));

// No test may reach the real backend.
jest.mock("../../services/api", () => ({
  __esModule: true,
  default: { get: jest.fn() },
}));

// Mocking icons used in the component
jest.mock("@mui/icons-material", () => ({
  PlayArrow: () => <div data-testid="play-arrow-icon" />,
  Pause: () => <div data-testid="pause-icon" />,
  SkipNext: () => <div data-testid="skip-next-icon" />,
  SkipPrevious: () => <div data-testid="skip-previous-icon" />,
  Close: () => <div data-testid="close-icon" />,
  Replay: () => <div data-testid="replay-icon" />,
  default: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
}));

// Mock react-draggable
jest.mock("react-draggable", () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
}));

// Import the mocked TTS service
const mockTTSService = TTSService as jest.Mocked<typeof TTSService>;

const createMockParagraphs = (count: number): Paragraph[] => {
  return Array.from({ length: count }, (_, i) => ({
    id: i + 1,
    text: `This is a much longer paragraph number ${i + 1}. It contains multiple sentences to better simulate real-world content. The purpose of this is to test the preloading logic of the audio player and ensure that it correctly fetches audio for the current paragraph and preloads for the upcoming ones based on character count, without overwhelming the network with unnecessary requests.`,
    isDialogue: false,
  }));
};

const createShortMockParagraphs = (count: number): Paragraph[] => {
  return Array.from({ length: count }, (_, i) => ({
    id: i + 1,
    text: `Short paragraph ${i + 1}.`,
    isDialogue: i % 2 === 1, // Alternate between dialogue and narrative
  }));
};

describe("AudioPlayer comprehensive tests", () => {
  let mockParagraphs: Paragraph[];
  let onParagraphChange: jest.Mock;
  let onClose: jest.Mock;
  let onChapterComplete: jest.Mock;
  let mockPlay: jest.Mock;
  let mockPause: jest.Mock;
  let mockLoad: jest.Mock;

  beforeEach(() => {
    mockParagraphs = createMockParagraphs(15);
    onParagraphChange = jest.fn();
    onClose = jest.fn();
    onChapterComplete = jest.fn();

    // Mock successful audio generation from TTS service
    mockTTSService.generateDualVoiceTTS.mockImplementation(async () => {
      const mockBlob = new Blob(["long audio data"], { type: "audio/mpeg" });
      return {
        success: true,
        audioBlob: mockBlob,
        audioUrl: `blob:http://localhost:3000/${mockBlob.size}`,
      };
    });

    // Mock HTMLMediaElement methods and properties
    mockPlay = jest.fn().mockResolvedValue(undefined);
    mockPause = jest.fn();
    mockLoad = jest.fn();

    window.HTMLMediaElement.prototype.play = mockPlay;
    window.HTMLMediaElement.prototype.pause = mockPause;
    window.HTMLMediaElement.prototype.load = mockLoad;

    // Mock readyState to indicate audio is ready to play
    Object.defineProperty(window.HTMLMediaElement.prototype, "readyState", {
      writable: true,
      value: 4, // HAVE_ENOUGH_DATA
    });

    // Mock other audio properties
    Object.defineProperty(window.HTMLMediaElement.prototype, "duration", {
      writable: true,
      value: 10,
    });

    Object.defineProperty(window.HTMLMediaElement.prototype, "currentTime", {
      writable: true,
      value: 0,
    });

    Object.defineProperty(window.HTMLMediaElement.prototype, "playbackRate", {
      writable: true,
      value: 1,
    });

    // Mock createObjectURL
    global.URL.createObjectURL = jest.fn(
      (blob: Blob | MediaSource) =>
        `blob:http://localhost:3000/${(blob as Blob).size}`
    );
    global.URL.revokeObjectURL = jest.fn();
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  // Helper function to get default AudioPlayer props
  const getDefaultProps = (overrides = {}) => ({
    paragraphs: mockParagraphs,
    currentParagraphIndex: 0,
    onParagraphChange,
    onClose,
    onChapterComplete,
    hasNextChapter: true,
    isVisible: true,
    ...overrides,
  });

  // The page's part: the paragraph the player asks for becomes the current one.
  const Page = (props: Partial<React.ComponentProps<typeof AudioPlayer>>) => {
    const [index, setIndex] = useState(props.currentParagraphIndex ?? 0);
    return (
      <AudioPlayer
        {...getDefaultProps(props)}
        currentParagraphIndex={index}
        onParagraphChange={(next) => {
          onParagraphChange(next);
          setIndex(next);
        }}
      />
    );
  };

  // eslint-disable-next-line testing-library/no-node-access
  const audioElement = () => document.querySelector("audio") as HTMLAudioElement;
  const pause = (ms: number) =>
    act(async () => {
      await new Promise((resolve) => setTimeout(resolve, ms));
    });

  // A different address for every clip, so a test can tell which one plays.
  const numberBlobUrls = () => {
    let n = 0;
    const next = () => `blob:http://localhost/clip-${n++}`;
    global.URL.createObjectURL = jest.fn(next);
    const textOf = new Map<Blob, string>();
    mockTTSService.generateDualVoiceTTS.mockImplementation(async (text) => {
      const audioBlob = new Blob([text], { type: "audio/mpeg" });
      textOf.set(audioBlob, text);
      return { success: true, audioBlob };
    });
    /** The text of the clip in the audio element. */
    return () => {
      const { calls, results } = (URL.createObjectURL as jest.Mock).mock;
      const i = results.findIndex((r) => r.value === audioElement().src);
      return i < 0 ? null : textOf.get(calls[i][0]);
    };
  };

  // Plays every paragraph to its end, pressing the speed button on the way.
  const playThrough = async (paragraphs: Paragraph[], presses: number) => {
    const texts = paragraphs.map((p) => p.text);
    const playing = numberBlobUrls();
    render(<Page paragraphs={paragraphs} />);
    for (let i = 0; i < texts.length; i++) {
      // eslint-disable-next-line no-loop-func
      await waitFor(() => expect(playing()).toBe(texts[i]));
      await waitFor(() =>
        expect(screen.getByTestId("play-button")).not.toBeDisabled()
      );
      expect(
        screen.getByText(new RegExp(`¶ ${i + 1} of ${texts.length}`))
      ).toBeInTheDocument();
      expect(screen.getByTestId("pause-icon")).toBeInTheDocument();
      for (let n = 0; n < presses; n++) {
        fireEvent.click(screen.getByLabelText(/^Speed/));
        expect(`${audioElement().playbackRate}×`).toBe(
          screen.getByLabelText(/^Speed/).textContent
        );
      }
      // A speed change must not restart or replace the clip.
      expect(playing()).toBe(texts[i]);
      if (i < texts.length - 1) {
        fireEvent.ended(audioElement());
        expect(onParagraphChange).toHaveBeenLastCalledWith(i + 1);
      }
    }
    expect(onParagraphChange).toHaveBeenCalledTimes(texts.length - 1);
  };

  test("loads initial and preloads paragraphs, then plays audio", async () => {
    render(<AudioPlayer {...getDefaultProps()} />);

    // Wait for the audio to be "loaded" for the first paragraph.
    await waitFor(() => {
      // The loading spinner should disappear and the play button should be enabled.
      expect(screen.getByTestId("play-button")).not.toBeDisabled();
    });

    // Check that the TTS service was called for audio generation
    await waitFor(() => {
      expect(mockTTSService.generateDualVoiceTTS).toHaveBeenCalled();
    });

    // Opening the player is the reader's "play": it starts by itself
    await waitFor(() => {
      expect(mockPlay).toHaveBeenCalled();
    });

    // Check that we're showing the pause icon after playing
    expect(screen.getByTestId("pause-icon")).toBeInTheDocument();
  });

  test("handles audio completion and auto-advances to next paragraph", async () => {
    render(
      <AudioPlayer {...getDefaultProps()} />
    );

    // Wait for audio to be loaded
    await waitFor(() => {
      expect(screen.getByTestId("play-button")).not.toBeDisabled();
    });

    await waitFor(() => {
      expect(mockPlay).toHaveBeenCalled();
    });

    fireEvent.ended(audioElement());

    expect(onParagraphChange).toHaveBeenCalledWith(1);
  });

  test("handles manual paragraph navigation with next/previous buttons", async () => {
    render(
      <AudioPlayer {...getDefaultProps({ currentParagraphIndex: 5 })} />
    );

    // Wait for audio to be loaded
    await waitFor(() => {
      expect(screen.getByTestId("play-button")).not.toBeDisabled();
    });

    // Test next button
    // eslint-disable-next-line testing-library/no-node-access
    const nextButton = screen.getByTestId("skip-next-icon").closest("button");
    expect(nextButton).not.toBeDisabled();

    fireEvent.click(nextButton!);
    expect(onParagraphChange).toHaveBeenCalledWith(6);

    // Test previous button
    // eslint-disable-next-line testing-library/no-node-access
    const prevButton = screen
      .getByTestId("skip-previous-icon")
      .closest("button");
    expect(prevButton).not.toBeDisabled();

    fireEvent.click(prevButton!);
    expect(onParagraphChange).toHaveBeenCalledWith(4);
  });

  test("disables navigation buttons at boundaries", async () => {
    // Test at first paragraph
    const { rerender } = render(
      <AudioPlayer {...getDefaultProps()} />
    );

    // Previous button should be disabled at first paragraph
    // eslint-disable-next-line testing-library/no-node-access
    const prevButton = screen
      .getByTestId("skip-previous-icon")
      .closest("button");
    expect(prevButton).toBeDisabled();

    // Next button should be enabled
    // eslint-disable-next-line testing-library/no-node-access
    const nextButton = screen.getByTestId("skip-next-icon").closest("button");
    expect(nextButton).not.toBeDisabled();

    // Test at last paragraph
    rerender(
      <AudioPlayer {...getDefaultProps({ currentParagraphIndex: mockParagraphs.length - 1 })} />
    );

    // Next button should be disabled at last paragraph
    await waitFor(() => {
      // eslint-disable-next-line testing-library/no-node-access
      const nextButtonAtEnd = screen
        .getByTestId("skip-next-icon")
        .closest("button");
      expect(nextButtonAtEnd).toBeDisabled();
    });

    // Previous button should be enabled
    // eslint-disable-next-line testing-library/no-node-access
    const prevButtonAtEnd = screen
      .getByTestId("skip-previous-icon")
      .closest("button");
    expect(prevButtonAtEnd).not.toBeDisabled();
  });

  test("handles play/pause toggle correctly", async () => {
    render(
      <AudioPlayer {...getDefaultProps()} />
    );

    // Wait for audio to be loaded
    await waitFor(() => {
      expect(screen.getByTestId("play-button")).not.toBeDisabled();
    });

    // Opening the player starts it, so it offers "pause"
    await waitFor(() => {
      expect(mockPlay).toHaveBeenCalled();
    });
    await waitFor(() => {
      expect(screen.getByTestId("pause-icon")).toBeInTheDocument();
    });

    // Click to pause
    mockPause.mockClear();
    fireEvent.click(screen.getByTestId("play-button"));

    // Should show play icon after pausing
    await waitFor(() => {
      expect(screen.getByTestId("play-arrow-icon")).toBeInTheDocument();
    });

    expect(mockPause).toHaveBeenCalled();

    // Click to play again
    mockPlay.mockClear();
    fireEvent.click(screen.getByTestId("play-button"));
    await waitFor(() => {
      expect(screen.getByTestId("pause-icon")).toBeInTheDocument();
    });
    expect(mockPlay).toHaveBeenCalled();
  });

  test("handles audio generation errors gracefully", async () => {
    // Mock TTS service to return an error
    mockTTSService.generateDualVoiceTTS.mockImplementationOnce(async () => {
      return { success: false, error: "Failed to generate audio" };
    });

    render(
      <AudioPlayer {...getDefaultProps()} />
    );

    // Wait for the error to be displayed
    await waitFor(() => {
      expect(screen.getByText("Failed to generate audio")).toBeInTheDocument();
    });

    // Play button should still be present but audio won't play
    expect(screen.getByTestId("play-button")).toBeInTheDocument();
  });

  test("preloads multiple paragraphs based on character count", async () => {
    const shortParagraphs = createShortMockParagraphs(10);

    render(
      <AudioPlayer {...getDefaultProps({ paragraphs: shortParagraphs })} />
    );

    // Wait for initial loading
    await waitFor(() => {
      expect(mockTTSService.generateDualVoiceTTS).toHaveBeenCalled();
    });

    // Should preload multiple short paragraphs to reach MIN_CHARACTERS
    // Check that it was called more than once (current + preloaded paragraphs)
    await waitFor(
      () => {
        const callCount = mockTTSService.generateDualVoiceTTS.mock.calls.length;
        expect(callCount).toBeGreaterThan(1);
      },
      { timeout: 2000 }
    );
  });

  test("handles speed control correctly", async () => {
    render(
      <AudioPlayer {...getDefaultProps()} />
    );

    // Wait for audio to be loaded
    await waitFor(() => {
      expect(screen.getByTestId("play-button")).not.toBeDisabled();
    });

    // Find speed button (should show "1×" initially)
    const speedButton = screen.getByText("1×");
    expect(speedButton).toBeInTheDocument();

    // Click to change speed
    fireEvent.click(speedButton);

    // Should change to next speed (1.25×)
    await waitFor(() => {
      expect(screen.getByText("1.25×")).toBeInTheDocument();
    });

    // Click again to change speed
    fireEvent.click(screen.getByText("1.25×"));

    // Should change to next speed (1.5×)
    await waitFor(() => {
      expect(screen.getByText("1.5×")).toBeInTheDocument();
    });
  });

  test("displays current paragraph information correctly", async () => {
    render(
      <AudioPlayer {...getDefaultProps({ currentParagraphIndex: 3 })} />
    );

    // Should display correct paragraph number
    expect(screen.getByText(/¶ 4 of 15/)).toBeInTheDocument();

    // The page shows the paragraph's text; the panel holds the voices
    expect(screen.queryByLabelText(/^Narrator voice/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByLabelText("Voices"));
    expect(screen.getByLabelText(/^Narrator voice/)).toBeInTheDocument();
    expect(screen.getByLabelText(/^Dialogue voice/)).toBeInTheDocument();
  });

  test("handles close button correctly", async () => {
    render(
      <AudioPlayer {...getDefaultProps()} />
    );

    // Find and click close button
    // eslint-disable-next-line testing-library/no-node-access
    const closeButton = screen.getByTestId("close-icon").closest("button");
    fireEvent.click(closeButton!);

    // Should call onClose
    expect(onClose).toHaveBeenCalled();
  });

  test("handles audio loading states correctly", async () => {
    // Mock TTS service to simulate loading delay
    let resolvePromise: (value: {
      success: boolean;
      audioBlob: Blob;
      audioUrl: string;
    }) => void;
    const loadingPromise = new Promise<{
      success: boolean;
      audioBlob: Blob;
      audioUrl: string;
    }>((resolve) => {
      resolvePromise = resolve;
    });

    mockTTSService.generateDualVoiceTTS.mockImplementationOnce(
      () => loadingPromise
    );

    render(
      <AudioPlayer {...getDefaultProps()} />
    );

    // Initially should show loading spinner
    await waitFor(() => {
      const playButton = screen.getByTestId("play-button");
      expect(playButton).toBeDisabled();
      // Should show loading spinner
      expect(playButton.querySelector(".animate-spin")).toBeInTheDocument();
    });

    // Resolve the loading
    resolvePromise!({
      success: true,
      audioBlob: new Blob(["audio data"], { type: "audio/mpeg" }),
      audioUrl: "blob:http://localhost:3000/10",
    });

    // Should stop loading and enable play button
    await waitFor(() => {
      const playButton = screen.getByTestId("play-button");
      expect(playButton).not.toBeDisabled();
      expect(playButton.querySelector(".animate-spin")).not.toBeInTheDocument();
    });
  });

  test("maintains audio state when switching paragraphs during playback", async () => {
    render(
      <AudioPlayer {...getDefaultProps()} />
    );

    // Wait for audio to be loaded and start playing
    await waitFor(() => {
      expect(screen.getByTestId("play-button")).not.toBeDisabled();
    });

    await waitFor(() => {
      expect(screen.getByTestId("pause-icon")).toBeInTheDocument();
    });

    // Switch to next paragraph while playing
    // eslint-disable-next-line testing-library/no-node-access
    const nextButton = screen.getByTestId("skip-next-icon").closest("button");
    fireEvent.click(nextButton!);

    // Should pause current audio and switch paragraph
    expect(mockPause).toHaveBeenCalled();
    expect(onParagraphChange).toHaveBeenCalledWith(1);
  });

  test("plays audio through all paragraphs with speed changes and detects loading errors", async () => {
    const consoleErrorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
    const paragraphs = createMockParagraphs(5);
    await playThrough(paragraphs, 3);

    expect(consoleErrorSpy).not.toHaveBeenCalled();
    consoleErrorSpy.mockRestore();
  });

  test("goes on to the next chapter only when there is one", async () => {
    const paragraphs = createMockParagraphs(2);
    const { rerender } = render(
      <AudioPlayer {...getDefaultProps({ paragraphs, currentParagraphIndex: 1 })} />
    );
    await waitFor(() => expect(mockPlay).toHaveBeenCalled());
    fireEvent.ended(audioElement());
    expect(onChapterComplete).toHaveBeenCalledTimes(1);
    expect(onParagraphChange).not.toHaveBeenCalled();

    rerender(
      <AudioPlayer
        {...getDefaultProps({ paragraphs, currentParagraphIndex: 1, hasNextChapter: false })}
      />
    );
    fireEvent.ended(audioElement());
    expect(onChapterComplete).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("play-arrow-icon")).toBeInTheDocument();
  });

  test("handles audio loading errors during paragraph transitions with speed changes", async () => {
    const consoleErrorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
    const consoleWarnSpy = jest.spyOn(console, "warn").mockImplementation(() => {});
    const paragraphs = createShortMockParagraphs(3);
    // All three clips are ready ahead of time here; pressed rapidly.
    await playThrough(paragraphs, 8);

    expect(consoleErrorSpy).not.toHaveBeenCalled();
    expect(consoleWarnSpy).not.toHaveBeenCalled();
    consoleErrorSpy.mockRestore();
    consoleWarnSpy.mockRestore();
  });

  test("rapid speed changes keep the clip loaded and make no new requests", async () => {
    render(<AudioPlayer {...getDefaultProps({ paragraphs: createMockParagraphs(1) })} />);
    await waitFor(() => expect(mockPlay).toHaveBeenCalled());
    const src = audioElement().src;
    expect(src).toMatch(/^blob:/);
    mockLoad.mockClear();

    for (let i = 0; i < 10; i++) {
      fireEvent.click(screen.getByLabelText(/^Speed/));
    }
    await pause(150);

    expect(audioElement().src).toBe(src);
    expect(mockLoad).not.toHaveBeenCalled();
    expect(mockTTSService.generateDualVoiceTTS).toHaveBeenCalledTimes(1);
    expect(URL.revokeObjectURL).not.toHaveBeenCalled();
  });

  test("a clip that can't play says so and stops", async () => {
    const consoleErrorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
    mockPlay.mockRejectedValue(new Error("bad audio"));
    render(<AudioPlayer {...getDefaultProps()} />);

    expect(
      await screen.findByText("Failed to play audio. Please try again.")
    ).toBeInTheDocument();
    expect(screen.getByTestId("play-arrow-icon")).toBeInTheDocument();
    consoleErrorSpy.mockRestore();
  });

  test("a played clip is released once the reader is well past it, not before", async () => {
    const playing = numberBlobUrls();
    const paragraphs = createMockParagraphs(6);
    render(<Page paragraphs={paragraphs} />);
    await waitFor(() => expect(playing()).toBe(paragraphs[0].text));
    const first = audioElement().src;

    for (let i = 1; i <= 3; i++) {
      fireEvent.ended(audioElement());
      // eslint-disable-next-line no-loop-func
      await waitFor(() => expect(playing()).toBe(paragraphs[i].text));
    }
    // Going back a few paragraphs needs no new request.
    expect(URL.revokeObjectURL).not.toHaveBeenCalledWith(first);

    fireEvent.ended(audioElement());
    await waitFor(() => expect(playing()).toBe(paragraphs[4].text));
    expect(URL.revokeObjectURL).toHaveBeenCalledWith(first);
    expect(URL.revokeObjectURL).not.toHaveBeenCalledWith(audioElement().src);
  });

  test("prevents audio loading errors during paragraph changes", async () => {
    const consoleErrorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
    const playing = numberBlobUrls();
    render(<Page />);
    await waitFor(() => expect(playing()).toBe(mockParagraphs[0].text));

    // Faster than the audio can load
    for (let i = 0; i < 3; i++) {
      fireEvent.click(screen.getByLabelText("Next paragraph"));
    }

    await waitFor(() => expect(playing()).toBe(mockParagraphs[3].text));
    await pause(200);
    expect(playing()).toBe(mockParagraphs[3].text);
    expect(screen.getByTestId("pause-icon")).toBeInTheDocument();
    expect(consoleErrorSpy).not.toHaveBeenCalled();
    consoleErrorSpy.mockRestore();
  });

  // Was a call to the production backend that passed whenever it failed.
  test("the last chapter of a book ends the listening", async () => {
    const paragraphs = createShortMockParagraphs(2);
    render(
      <Page
        paragraphs={paragraphs}
        chapterName="Chapter 2555"
        currentChapterNumber={2555}
        lastChapterNumber={2555}
      />
    );
    await waitFor(() => expect(mockPlay).toHaveBeenCalled());
    fireEvent.ended(audioElement()); // the title
    fireEvent.ended(audioElement());
    expect(onParagraphChange.mock.calls).toEqual([[1], [2]]);
    expect(onChapterComplete).not.toHaveBeenCalled();

    // hasNextChapter is true here: the chapter numbers win.
    fireEvent.ended(audioElement());
    expect(onChapterComplete).not.toHaveBeenCalled();
    expect(screen.getByTestId("play-arrow-icon")).toBeInTheDocument();
  });
});
