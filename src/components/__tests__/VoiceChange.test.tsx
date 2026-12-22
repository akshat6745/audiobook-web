import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import AudioPlayer from "../AudioPlayer";
import TTSService from "../../services/ttsService";

jest.mock("@mui/icons-material", () => new Proxy({}, { get: () => () => <span /> }));
jest.mock("../../services/ttsService", () => ({
  __esModule: true,
  default: { generateDualVoiceTTS: jest.fn(), cleanupAudioUrl: jest.fn() },
}));
jest.mock("../../services/api", () => ({ __esModule: true, default: { get: jest.fn() } }));

const wait = (ms: number) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });

test("a voice picked while a paragraph is being made is the one that plays", async () => {
  let n = 0;
  Object.assign(URL, {
    createObjectURL: (b: any) => `blob:${n++}:${b.voice}`,
    revokeObjectURL: jest.fn(),
  });
  Object.assign(HTMLMediaElement.prototype, {
    // Like a browser: nothing plays without a real source.
    play: async function (this: HTMLMediaElement) {
      if (!this.src.startsWith("blob:")) throw new Error("no supported source");
    },
    pause: jest.fn(), load: jest.fn(),
  });
  (TTSService.generateDualVoiceTTS as jest.Mock).mockImplementation(async (_t: string, voice: string) => {
    await new Promise((r) => setTimeout(r, 200));
    return { success: true, audioBlob: Object.assign(new Blob(["x"]), { voice }) };
  });
  render(
    <AudioPlayer
      paragraphs={["One.", "Two."].map((text, index) => ({ text, index }))}
      currentParagraphIndex={0}
      onParagraphChange={jest.fn()}
      onClose={jest.fn()}
      isVisible
      onChapterComplete={jest.fn()}
      hasNextChapter={false}
    />
  );
  await wait(100);
  fireEvent.click(screen.getByLabelText("Voices"));
  fireEvent.change(screen.getByLabelText(/^Narrator voice/), { target: { value: "en-US-JennyNeural" } });
  await wait(600);
  fireEvent.click(screen.getByTestId("play-button"));
  await wait(200);
  expect(document.querySelector("audio")!.src).toContain("en-US-JennyNeural");
});
