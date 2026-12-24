/**
 * One voice at a time: the chapter, the recap and a read-out answer each play
 * their own audio, and whichever starts last silences the one before.
 */
let silence: (() => void) | null = null;

/** Call when starting to speak; `stop` ends this voice when another starts. */
export const speakAlone = (stop: () => void) => {
  const previous = silence;
  silence = stop;
  if (previous !== stop) previous?.();
};
