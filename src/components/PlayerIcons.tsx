import React from "react";

// The player's six Material icons, drawn here: importing them brought the whole
// MUI styling engine (26 kB gzipped) into the first load of every page.
const icon = (testId: string, d: string) => () => (
  <svg
    data-testid={testId}
    className="h-6 w-6 shrink-0"
    viewBox="0 0 24 24"
    fill="currentColor"
    aria-hidden
  >
    <path d={d} />
  </svg>
);

export const SkipPrevious = icon("skip-previous-icon", "M6 6h2v12H6zm3.5 6 8.5 6V6z");
export const SkipNext = icon("skip-next-icon", "m6 18 8.5-6L6 6zM16 6v12h2V6z");
export const PlayArrow = icon("play-arrow-icon", "M8 5v14l11-7z");
export const Pause = icon("pause-icon", "M6 19h4V5H6zm8-14v14h4V5z");
export const Close = icon(
  "close-icon",
  "M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"
);
export const Replay = icon(
  "replay-icon",
  "M12 5V1L7 6l5 5V7c3.31 0 6 2.69 6 6s-2.69 6-6 6-6-2.69-6-6H4c0 4.42 3.58 8 8 8s8-3.58 8-8-3.58-8-8-8"
);
