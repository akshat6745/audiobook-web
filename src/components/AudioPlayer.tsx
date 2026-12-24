import React, { useState, useEffect, useRef, useCallback } from "react";
import { Paragraph, EnhancedParagraph, VoiceOption } from "../types";
import {
  SPEED_OPTIONS,
  DEFAULT_NARRATOR_VOICE,
  DEFAULT_DIALOGUE_VOICE,
  VOICE_OPTIONS,
  FEMALE_VOICES,
  MALE_VOICES,
  parseNovelName,
} from "../utils/config";
import {
  initializeEnhancedParagraphs,
  initializeEnhancedParagraphsWithChapter,
  cleanupAudioUrls,
  clearAudioDataForVoiceChange,
  calculateNextSpeed,
  generateAudioForParagraph,
  updateParagraphInList,
  getParagraphsToLoad,
} from "../utils/audioPlayerUtils";
import { hasSavedChapter, fetchSavedParagraph } from "../services/savedAudio";
import { speakAlone } from "../services/oneVoice";
import {
  SkipPrevious,
  PlayArrow,
  Pause,
  SkipNext,
  Close,
  Replay,
} from "@mui/icons-material";

/** Waits before a refused paragraph is asked for again; then the reader is told. */
const RETRY_DELAYS_MS = [1000, 3000];
/** No new try after this long: a slow failure has already kept them waiting. */
const RETRY_WINDOW_MS = 60_000;

interface AudioPlayerProps {
  paragraphs: Paragraph[];
  currentParagraphIndex: number;
  onParagraphChange: (index: number) => void;
  onClose: () => void;
  isVisible: boolean;
  onChapterComplete: () => void; // Callback when chapter is finished
  hasNextChapter: boolean; // Whether there's a next chapter available
  initialPlaybackSpeed?: number; // Initial playback speed
  initialNarratorVoice?: string; // Initial narrator voice
  initialDialogueVoice?: string; // Initial dialogue voice
  onSettingsChange?: (settings: {
    playbackSpeed: number;
    narratorVoice: string;
    dialogueVoice: string;
  }) => void; // Callback when settings change
  chapterName?: string; // Chapter name to be played as first audio
  currentChapterNumber?: number; // Current chapter number for validation
  lastChapterNumber?: number | null; // Last chapter number for validation
  novelName?: string; // Novel name for Media Session metadata
  /** 0–1 through the current paragraph's audio (drives the reader's ink). */
  onProgress?: (fraction: number) => void;
  /** Novel slug and the chapter's lines as the API returns them: when the
   * chapter has complete saved full-cast audio in R2, that is played instead
   * of live TTS. */
  novelSlug?: string;
  chapterLines?: string[];
}

const AudioPlayer: React.FC<AudioPlayerProps> = ({
  paragraphs,
  currentParagraphIndex,
  onParagraphChange,
  onClose,
  isVisible,
  onChapterComplete,
  hasNextChapter,
  initialPlaybackSpeed = SPEED_OPTIONS[2].value,
  initialNarratorVoice = DEFAULT_NARRATOR_VOICE,
  initialDialogueVoice = DEFAULT_DIALOGUE_VOICE,
  onSettingsChange,
  chapterName,
  currentChapterNumber,
  lastChapterNumber,
  novelName,
  onProgress,
  novelSlug,
  chapterLines,
}) => {
  const onProgressRef = useRef(onProgress);
  onProgressRef.current = onProgress;
  const currentIndexRef = useRef(currentParagraphIndex);
  currentIndexRef.current = currentParagraphIndex;
  const [isPlaying, setIsPlaying] = useState(false);
  const [selectedVoice, setSelectedVoice] = useState(initialNarratorVoice);
  const [dialogueVoice, setDialogueVoice] = useState(initialDialogueVoice);
  const [playbackSpeed, setPlaybackSpeed] = useState(initialPlaybackSpeed);

  const [enhancedParagraphs, setEnhancedParagraphs] = useState<
    EnhancedParagraph[]
  >([]);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [isExpanded, setIsExpanded] = useState(false);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  // Saved full-cast audio for this chapter: checked before any paragraph
  // loads, so live TTS never runs for a chapter that has it.
  const [saved, setSaved] = useState<"checking" | "yes" | "no">(
    novelSlug && chapterLines ? "checking" : "no",
  );
  useEffect(() => {
    if (!novelSlug || !chapterLines || !currentChapterNumber) {
      setSaved("no");
      return;
    }
    let live = true;
    setSaved("checking");
    hasSavedChapter(novelSlug, currentChapterNumber, chapterLines).then(
      (ok) => live && setSaved(ok ? "yes" : "no"),
    );
    return () => {
      live = false;
    };
  }, [novelSlug, currentChapterNumber, chapterLines]);
  // Which paragraphs are loading. A new voice or chapter gets a new set, so a
  // load that finds its set replaced knows its audio is out of date.
  const loadingRef = useRef<Set<number>>(new Set());

  const enhancedParagraphsRef = useRef(enhancedParagraphs);
  useEffect(() => {
    enhancedParagraphsRef.current = enhancedParagraphs;
  }, [enhancedParagraphs]);

  // Initialize enhanced paragraphs from basic paragraphs
  useEffect(() => {
    loadingRef.current = new Set();
    cleanupAudioUrls(enhancedParagraphsRef.current);
    const next = chapterName
      ? initializeEnhancedParagraphsWithChapter(paragraphs, chapterName)
      : initializeEnhancedParagraphs(paragraphs);
    // Set at once: the effects below run before the new state arrives, and
    // must not load or play the old chapter.
    enhancedParagraphsRef.current = next;
    setEnhancedParagraphs(next);
  }, [paragraphs, chapterName]);

  // Clean up audio URLs when component unmounts
  useEffect(() => {
    return () => {
      // Clips still being made are dropped when they arrive
      loadingRef.current = new Set();
      // Clean up all stored blob URLs using the ref to get latest value
      cleanupAudioUrls(enhancedParagraphsRef.current);
    };
  }, []); // Empty dependency array - only run on mount/unmount

  // Helper function to update a specific paragraph
  const updateParagraph = useCallback(
    (index: number, updates: Partial<EnhancedParagraph>) => {
      setEnhancedParagraphs((prev) =>
        updateParagraphInList(prev, index, updates),
      );
    },
    [],
  );

  // Aggressive audio preloading for seamless paragraph changes
  const preloadAudioRange = useCallback(
    async (centerIndex: number) => {
      if (saved === "checking") return;
      const loading = loadingRef.current;
      const paragraphsToLoad = getParagraphsToLoad(
        enhancedParagraphsRef.current,
        centerIndex,
      );

      const fail = (index: number, message = "Failed to generate audio") => {
        updateParagraph(index, { errors: message, isLoading: false });
        // Nothing to play here: offer "play", which tries again.
        if (index === currentIndexRef.current) setIsPlaying(false);
      };

      // One request. False: it failed, but asking again may work.
      const attempt = async (index: number, last: boolean): Promise<boolean> => {
        const paragraph = enhancedParagraphsRef.current[index];
        try {
          const stored =
            saved === "yes" && novelSlug && currentChapterNumber
              ? await fetchSavedParagraph(
                  novelSlug,
                  currentChapterNumber,
                  paragraph.paragraphNumber === 0
                    ? "title"
                    : String(paragraph.sourceIndex ?? -1),
                )
              : null;
          const result = stored
            ? {
                success: true,
                audioBlob: stored,
                audioUrl: URL.createObjectURL(stored),
                error: undefined,
                retryable: false,
              }
            : await generateAudioForParagraph(
                paragraph,
                selectedVoice,
                dialogueVoice,
              );

          if (loading !== loadingRef.current) {
            if (result.audioUrl) URL.revokeObjectURL(result.audioUrl);
          } else if (result.success && result.audioBlob && result.audioUrl) {
            updateParagraph(index, {
              audioData: null,
              audioBlob: result.audioBlob,
              audioUrl: result.audioUrl, // Store the URL for immediate use
              isLoading: false,
              errors: null,
            });
          } else if (result.retryable && !last) {
            return false;
          } else {
            fail(index, result.error);
          }
        } catch (error) {
          if (loading === loadingRef.current) fail(index);
        }
        return true;
      };

      const retry = async (index: number, started: number) => {
        for (let n = 0; n < RETRY_DELAYS_MS.length; n++) {
          await new Promise((r) => setTimeout(r, RETRY_DELAYS_MS[n]));
          if (loading !== loadingRef.current) return;
          const last =
            n === RETRY_DELAYS_MS.length - 1 ||
            Date.now() - started > RETRY_WINDOW_MS;
          if (await attempt(index, last)) break;
        }
        loading.delete(index);
      };

      // Load paragraphs in priority order (current first, then next ones until MIN_CHARACTERS)
      for (const index of paragraphsToLoad) {
        if (loading.has(index)) {
          continue; // Skip if already loading
        }

        const currentParagraph = enhancedParagraphsRef.current[index];
        if (!currentParagraph || currentParagraph.audioBlob) {
          continue; // Skip if doesn't exist or already loaded
        }

        // Mark as loading to prevent duplicates
        loading.add(index);
        updateParagraph(index, { isLoading: true, errors: null });

        const started = Date.now();
        const done = await attempt(index, false);
        if (loading !== loadingRef.current) return;
        if (done) loading.delete(index);
        else void retry(index, started); // the ones after it need not wait
      }
    },
    [selectedVoice, dialogueVoice, updateParagraph, saved, novelSlug, currentChapterNumber],
  );

  // Preload audio for current paragraph and adjacent ones
  useEffect(() => {
    if (enhancedParagraphs.length > 0 && currentParagraphIndex >= 0) {
      // Reset audio element when paragraph changes
      if (audioRef.current) {
        audioRef.current.pause();
        // Don't revoke URLs here as we'll reuse them
        audioRef.current.src = "";
      }

      // Reset progress tracking
      setCurrentTime(0);
      setDuration(0);

      // Start aggressive preloading centered on current paragraph
      // Use a small delay to ensure audio element is properly reset before cleanup
      const timeoutId = setTimeout(() => {
        preloadAudioRange(currentParagraphIndex);
      }, 100);

      return () => clearTimeout(timeoutId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    currentParagraphIndex,
    enhancedParagraphs.length,
    preloadAudioRange,
    paragraphs,
    chapterName,
  ]);

  // Update playback speed when changed
  useEffect(() => {
    if (audioRef.current) {
      try {
        // Only update playback rate if audio is in a valid state
        if (audioRef.current.readyState >= 1) {
          // HAVE_METADATA or better
          audioRef.current.playbackRate = playbackSpeed;
        }
      } catch (error) {
        console.warn("Failed to update playback speed:", error);
        // Don't throw error, just log warning as this is not critical
      }
    }
  }, [playbackSpeed]);

  // ── Media Session API: "Now Playing" OS/browser notifications ──
  useEffect(() => {
    if (!("mediaSession" in navigator)) return;

    const title =
      chapterName ||
      (currentChapterNumber ? `Chapter ${currentChapterNumber}` : "Audiobook");
    const artist = novelName || "Audiobook";
    const currentParagraph = enhancedParagraphs[currentParagraphIndex];
    const paragraphSnippet = currentParagraph?.text?.slice(0, 60) || "";

    navigator.mediaSession.metadata = new MediaMetadata({
      title,
      artist,
      album: novelName || "Audiobook",
      ...(paragraphSnippet && { artwork: [] }),
    });
  }, [
    chapterName,
    novelName,
    currentChapterNumber,
    currentParagraphIndex,
    enhancedParagraphs,
  ]);

  // Update Media Session playback state
  useEffect(() => {
    if (!("mediaSession" in navigator)) return;
    navigator.mediaSession.playbackState = isPlaying ? "playing" : "paused";
  }, [isPlaying]);

  // Register Media Session action handlers
  useEffect(() => {
    if (!("mediaSession" in navigator)) return;

    const handlers: Array<[MediaSessionAction, MediaSessionActionHandler]> = [
      ["play", () => handlePlay()],
      ["pause", () => handlePause()],
      ["previoustrack", () => handlePrevious()],
      ["nexttrack", () => handleNext()],
      [
        "seekbackward",
        (details) => {
          if (audioRef.current) {
            audioRef.current.currentTime = Math.max(
              0,
              audioRef.current.currentTime - (details.seekOffset ?? 10),
            );
          }
        },
      ],
      [
        "seekforward",
        (details) => {
          if (audioRef.current) {
            audioRef.current.currentTime = Math.min(
              audioRef.current.duration || 0,
              audioRef.current.currentTime + (details.seekOffset ?? 10),
            );
          }
        },
      ],
    ];

    for (const [action, handler] of handlers) {
      try {
        navigator.mediaSession.setActionHandler(action, handler);
      } catch (_) {
        /* unsupported action */
      }
    }

    return () => {
      for (const [action] of handlers) {
        try {
          navigator.mediaSession.setActionHandler(action, null);
        } catch (_) {
          /* ignore */
        }
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentParagraphIndex, enhancedParagraphs, isPlaying, playbackSpeed]);

  // Add event listeners for progress tracking
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const handleTimeUpdate = () => {
      setCurrentTime(audio.currentTime);
      if (audio.duration > 0 && Number.isFinite(audio.duration)) {
        onProgressRef.current?.(
          Math.min(1, audio.currentTime / audio.duration),
        );
      }
    };

    const handleLoadedMetadata = () => {
      setDuration(audio.duration);
    };

    const handleDurationChange = () => {
      setDuration(audio.duration);
    };

    audio.addEventListener("timeupdate", handleTimeUpdate);
    audio.addEventListener("loadedmetadata", handleLoadedMetadata);
    audio.addEventListener("durationchange", handleDurationChange);

    return () => {
      audio.removeEventListener("timeupdate", handleTimeUpdate);
      audio.removeEventListener("loadedmetadata", handleLoadedMetadata);
      audio.removeEventListener("durationchange", handleDurationChange);
    };
  }, []);

  // Auto-play when audio becomes available after loading
  useEffect(() => {
    const currentParagraph =
      enhancedParagraphsRef.current[currentParagraphIndex];
    if (currentParagraph?.audioBlob && !currentParagraph.isLoading) {
      // Play was asked for while the audio was loading, and not paused since
      if (isPlaying) {
        handlePlay();
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enhancedParagraphs, currentParagraphIndex]);

  // Handle initialIsPlaying prop to continue playback after chapter changes
  useEffect(() => {
    if (enhancedParagraphs.length > 0 && currentParagraphIndex >= 0) {
      // Set playing state and trigger audio loading/playing
      setIsPlaying(true);
      const currentParagraph =
        enhancedParagraphsRef.current[currentParagraphIndex];
      if (currentParagraph?.audioBlob) {
        // Audio is already loaded, start playing immediately
        loadAndPlayAudio(currentParagraph);
      }
      // Otherwise the preload effect above loads it, and it auto-plays when
      // ready due to isPlaying=true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enhancedParagraphs.length, currentParagraphIndex]);

  const loadAndPlayAudio = useCallback(
    async (paragraph: EnhancedParagraph) => {
      if (!audioRef.current) {
        return;
      }

      const audio = audioRef.current;

      try {
        // Use the stored URL if available, otherwise create a new one
        let audioUrl = paragraph.audioUrl;

        // If URL exists but blob is gone, recreate the URL
        if (!audioUrl && paragraph.audioBlob) {
          audioUrl = URL.createObjectURL(paragraph.audioBlob);
          // Update the paragraph with the new URL for future use
          const paragraphIndex = enhancedParagraphs.findIndex(
            (p) => p.paragraphNumber === paragraph.paragraphNumber,
          );
          if (paragraphIndex >= 0) {
            updateParagraph(paragraphIndex, { audioUrl });
          }
        }

        // If we have a URL but no blob, the URL might have been revoked
        if (audioUrl && !paragraph.audioBlob) {
          console.warn(
            "Audio URL exists but blob is missing, may have been cleaned up",
          );
          // Try to regenerate the audio for this paragraph
          preloadAudioRange(currentParagraphIndex);
          return;
        }

        if (!audioUrl) {
          throw new Error("No audio available");
        }

        // Only change source if it's different to avoid unnecessary loading
        if (audio.src !== audioUrl) {
          audio.src = audioUrl;
          audio.load();
        }

        audio.playbackRate = playbackSpeed;
        await audio.play();
        setIsPlaying(true);
        if (paragraph.errors) {
          updateParagraph(currentParagraphIndex, { errors: null });
        }
      } catch (err) {
        // Check if it's an AbortError due to interrupted play request
        if (err instanceof DOMException && err.name === "AbortError") {
          // This is expected when paragraph changes interrupt play requests, just return silently
          return;
        }

        console.error("Failed to play audio:", err);

        // If it's a network error (likely revoked blob), try to regenerate
        if (err instanceof Error && err.message.includes("Failed to load")) {
          console.log("Attempting to regenerate audio due to load failure");
          preloadAudioRange(currentParagraphIndex);
          return;
        }

        updateParagraph(currentParagraphIndex, {
          errors: "Failed to play audio. Please try again.",
        });
        setIsPlaying(false);
      }
    },
    [
      playbackSpeed,
      currentParagraphIndex,
      updateParagraph,
      enhancedParagraphs,
      preloadAudioRange,
    ],
  );

  const handlePlay = async () => {
    const currentParagraph = enhancedParagraphs[currentParagraphIndex];
    if (!currentParagraph || !audioRef.current) {
      return;
    }

    // If audio is loaded and paused, just resume playing
    // (a cleared source reads back as the page's address, not as empty)
    if (
      audioRef.current.src.startsWith("blob:") &&
      audioRef.current.paused &&
      !isPlaying
    ) {
      try {
        await audioRef.current.play();
        setIsPlaying(true);
        if (currentParagraph.errors) {
          updateParagraph(currentParagraphIndex, { errors: null });
        }
        return;
      } catch (error) {
        // Check if it's an AbortError due to interrupted play request
        if (error instanceof DOMException && error.name === "AbortError") {
          // This is expected when paragraph changes interrupt play requests, just continue silently
        } else {
          console.error(
            "Failed to resume playbook, will try reloading.",
            error,
          );
        }
        // Clear the source and fallback to reloading
        audioRef.current.src = "";
      }
    }

    if (currentParagraph.audioBlob && currentParagraph.audioUrl) {
      loadAndPlayAudio(currentParagraph);
    } else {
      // Audio is not loaded yet: load it, and it plays when ready
      setIsPlaying(true);
      preloadAudioRange(currentParagraphIndex);
    }
  };

  const handlePause = () => {
    audioRef.current?.pause();
    setIsPlaying(false);
  };

  // A recap or an answer being read out stops, and pauses this when it starts.
  const pauseRef = useRef(handlePause);
  useEffect(() => {
    if (isPlaying) speakAlone(pauseRef.current);
  }, [isPlaying]);

  const handlePrevious = () => {
    if (currentParagraphIndex > 0) {
      if (audioRef.current) {
        // Pause and reset position, but keep the source for potential reuse
        audioRef.current.pause();
        audioRef.current.currentTime = 0;
        audioRef.current.playbackRate = playbackSpeed;
      }
      setIsPlaying(false);
      setCurrentTime(0);
      setDuration(0);
      onParagraphChange(currentParagraphIndex - 1);
    }
  };

  const handleNext = () => {
    if (currentParagraphIndex < enhancedParagraphs.length - 1) {
      if (audioRef.current) {
        // Pause and reset position, but keep the source for potential reuse
        audioRef.current.pause();
        audioRef.current.currentTime = 0;
        audioRef.current.playbackRate = playbackSpeed;
      }
      setIsPlaying(false);
      setCurrentTime(0);
      setDuration(0);
      onParagraphChange(currentParagraphIndex + 1);
    }
  };

  const handleReplay = () => {
    if (audioRef.current) {
      audioRef.current.currentTime = 0;
      setCurrentTime(0);

      if (!isPlaying) {
        handlePlay();
      }
    }
  };

  const handleVoiceChange = (voice: string) => {
    setSelectedVoice(voice);
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.src = ""; // Clear source to prevent stale audio
    }
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(0);
    // Clear loading tracking and audio data for all paragraphs so they regenerate with new voice
    loadingRef.current = new Set();
    setEnhancedParagraphs((prev) => clearAudioDataForVoiceChange(prev));

    // Notify parent of settings change
    if (onSettingsChange) {
      onSettingsChange({
        playbackSpeed,
        narratorVoice: voice,
        dialogueVoice,
      });
    }
  };

  const handleDialogueVoiceChange = (voice: string) => {
    setDialogueVoice(voice);
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.src = ""; // Clear source to prevent stale audio
    }
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(0);
    // Clear loading tracking and audio data for all paragraphs so they regenerate with new voice
    loadingRef.current = new Set();
    setEnhancedParagraphs((prev) => clearAudioDataForVoiceChange(prev));

    // Notify parent of settings change
    if (onSettingsChange) {
      onSettingsChange({
        playbackSpeed,
        narratorVoice: selectedVoice,
        dialogueVoice: voice,
      });
    }
  };

  const handleSpeedClick = () => {
    const newSpeed = calculateNextSpeed(playbackSpeed);
    setPlaybackSpeed(newSpeed);

    // Notify parent of settings change
    if (onSettingsChange) {
      onSettingsChange({
        playbackSpeed: newSpeed,
        narratorVoice: selectedVoice,
        dialogueVoice,
      });
    }
  };

  const handleSeek = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!audioRef.current || !duration) return;

    const rect = e.currentTarget.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const percentage = clickX / rect.width;
    const newTime = percentage * duration;

    audioRef.current.currentTime = newTime;
    setCurrentTime(newTime);
  };

  const formatTime = (time: number) => {
    if (!time || !isFinite(time)) return "0:00";
    const minutes = Math.floor(time / 60);
    const seconds = Math.floor(time % 60);
    return `${minutes}:${seconds.toString().padStart(2, "0")}`;
  };

  // Keyboard: space = play/pause, ←/→ = paragraph. Only when nothing
  // interactive has focus, so typing and focused buttons behave normally.
  // The paragraphs don't count: a click leaves focus on the one it picked.
  const keyHandlers = useRef({ handlePlay, handlePause, handlePrevious, handleNext, isPlaying });
  keyHandlers.current = { handlePlay, handlePause, handlePrevious, handleNext, isPlaying };
  useEffect(() => {
    if (!isVisible) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && t !== document.body && !t.closest("[data-paragraph-index]") && t.closest("input, select, textarea, button, a, [role=button], [contenteditable]")) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const h = keyHandlers.current;
      if (e.code === "Space") {
        e.preventDefault();
        h.isPlaying ? h.handlePause() : h.handlePlay();
      } else if (e.key === "ArrowRight") {
        h.handleNext();
      } else if (e.key === "ArrowLeft") {
        h.handlePrevious();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isVisible]);

  // Memory: keep audio only around where we are. Paragraphs more than 3
  // behind are released (re-fetched if the user goes back), so a long
  // chapter doesn't accumulate every clip it has played.
  useEffect(() => {
    const keepFrom = currentParagraphIndex - 3;
    if (keepFrom <= 0) return;
    const stale = enhancedParagraphsRef.current.some(
      (p, i) => i < keepFrom && (p.audioBlob || p.audioUrl)
    );
    if (!stale) return;
    setEnhancedParagraphs((prev) =>
      prev.map((p, i) => {
        if (i >= keepFrom || (!p.audioBlob && !p.audioUrl)) return p;
        if (p.audioUrl && audioRef.current?.src !== p.audioUrl) {
          URL.revokeObjectURL(p.audioUrl);
        }
        return { ...p, audioBlob: null, audioUrl: undefined, audioData: null };
      })
    );
  }, [currentParagraphIndex]);

  if (!isVisible) return null;

  const currentParagraph = enhancedParagraphs[currentParagraphIndex];
  const isCurrentLoading = currentParagraph?.isLoading || false;
  const currentError = currentParagraph?.errors || null;

  const total = chapterName
    ? enhancedParagraphs.length - 1
    : enhancedParagraphs.length;
  const position = chapterName
    ? currentParagraphIndex
    : currentParagraphIndex + 1;
  const paragraphPct = duration > 0 ? (currentTime / duration) * 100 : 0;
  const chapterPct =
    total > 0 ? Math.min(100, (Math.max(0, position) / total) * 100) : 0;
  const voiceLabel = (v: string) =>
    VOICE_OPTIONS.find((o) => o.value === v)?.label ?? v;
  const iconBtn =
    "flex h-10 w-10 items-center justify-center rounded-full text-lamp-text/80 transition-colors hover:bg-white/[0.06] hover:text-lamp-text disabled:cursor-not-allowed disabled:opacity-30";

  return (
    <div
      className="fixed inset-x-0 bottom-0 z-50 px-3 pb-3 sm:px-6 sm:pb-5"
      role="region"
      aria-label="Audio player"
    >
      <div className="relative mx-auto max-w-3xl overflow-hidden rounded-2xl border border-lamp-outline bg-lamp-surface/95 shadow-[0_20px_60px_-15px_rgba(0,0,0,0.8)] backdrop-blur-xl">
        {/* Seekable progress line: the paragraph, over a faint chapter line */}
        <div
          className="progress-bar group relative h-1.5 cursor-pointer bg-lamp-outline/60"
          onClick={handleSeek}
          role="slider"
          aria-label="Position in paragraph"
          aria-valuemin={0}
          aria-valuemax={Math.round(duration) || 0}
          aria-valuenow={Math.round(currentTime)}
          tabIndex={-1}
        >
          <div
            className="absolute inset-y-0 left-0 bg-lamp-primary/25"
            style={{ width: `${chapterPct}%` }}
          />
          <div
            className="absolute inset-y-0 left-0 bg-lamp-primary shadow-[0_0_12px_rgba(232,182,107,0.7)] transition-[width] duration-300 ease-linear"
            style={{ width: `${paragraphPct}%` }}
          />
        </div>

        {/* Below 420px everything only fits closer together, Close included */}
        <div className="flex items-center gap-1 px-2 py-3 min-[420px]:gap-3 min-[420px]:px-4 sm:gap-4 sm:px-5">
          {/* Now playing */}
          <div className="hidden min-w-0 flex-1 sm:block">
            <div className="flex items-center gap-2">
              <span
                aria-hidden
                className={`eq flex h-3 items-end gap-[2px] ${isPlaying ? "eq-on" : ""}`}
              >
                <i /> <i /> <i /> <i />
              </span>
              <p className="truncate font-serif text-[15px] font-semibold text-lamp-text">
                {chapterName ??
                  (currentChapterNumber
                    ? `Chapter ${currentChapterNumber}`
                    : "Now playing")}
              </p>
            </div>
            <p className="mt-0.5 truncate text-xs text-lamp-muted">
              {novelName ? `${parseNovelName(novelName)} · ` : ""}
              {saved === "yes" && (
                <span className="mr-1.5 rounded-full bg-lamp-primary/15 px-1.5 py-px text-[10px] font-semibold tracking-wide text-lamp-primary">
                  FULL CAST
                </span>
              )}
              {position <= 0 ? "Title" : `¶ ${position} of ${total}`}
              {duration > 0 &&
                ` · ${formatTime(currentTime)} / ${formatTime(duration)}`}
            </p>
          </div>

          {/* Transport */}
          <div className="flex min-w-0 flex-1 items-center justify-center gap-0.5 min-[420px]:gap-1 sm:flex-none">
            <button
              onClick={handlePrevious}
              disabled={currentParagraphIndex === 0}
              className={iconBtn}
              aria-label="Previous paragraph"
              title="Previous paragraph (←)"
            >
              <SkipPrevious className="h-5 w-5" />
            </button>
            <button
              onClick={handleReplay}
              disabled={isCurrentLoading || !currentParagraph?.audioBlob}
              className={iconBtn}
              aria-label="Replay paragraph"
              title="Replay paragraph"
            >
              <Replay className="h-5 w-5" />
            </button>
            <button
              onClick={isPlaying ? handlePause : handlePlay}
              disabled={isCurrentLoading}
              data-testid="play-button"
              aria-label={isPlaying ? "Pause" : "Play"}
              title="Play / pause (space)"
              className="flex h-14 w-14 shrink-0 items-center min-[420px]:mx-1 justify-center rounded-full bg-lamp-primary text-lamp-onPrimary shadow-[0_8px_30px_-6px_rgba(232,182,107,0.6)] transition-transform hover:scale-105 active:scale-95 disabled:opacity-70"
            >
              {isCurrentLoading ? (
                <span className="h-5 w-5 animate-spin rounded-full border-2 border-lamp-onPrimary border-t-transparent" />
              ) : isPlaying ? (
                <Pause className="h-7 w-7" />
              ) : (
                <PlayArrow className="h-7 w-7" />
              )}
            </button>
            <button
              onClick={handleNext}
              disabled={currentParagraphIndex === enhancedParagraphs.length - 1}
              className={iconBtn}
              aria-label="Next paragraph"
              title="Next paragraph (→)"
            >
              <SkipNext className="h-5 w-5" />
            </button>
            <button
              onClick={handleSpeedClick}
              className="h-8 min-w-[3.25rem] min-[420px]:ml-1 rounded-full border border-lamp-outline px-2 text-xs font-semibold tabular-nums text-lamp-text transition-colors hover:border-lamp-primary/60 hover:text-lamp-primary"
              aria-label={`Speed ${playbackSpeed}×, change`}
            >
              {playbackSpeed}×
            </button>
          </div>

          {/* Settings + close */}
          <div className="flex shrink-0 items-center gap-1 sm:flex-1 sm:justify-end">
            <button
              onClick={() => setIsExpanded(!isExpanded)}
              className={`${iconBtn} ${isExpanded ? "bg-white/[0.06] text-lamp-primary" : ""}`}
              aria-expanded={isExpanded}
              aria-label="Voices"
              title="Voices"
            >
              <svg
                className="h-5 w-5"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={1.8}
                aria-hidden
              >
                <path strokeLinecap="round" d="M4 7h10M18 7h2M4 17h4M12 17h8" />
                <circle cx="16" cy="7" r="2" />
                <circle cx="10" cy="17" r="2" />
              </svg>
            </button>
            <button
              onClick={onClose}
              className={iconBtn}
              aria-label="Close player"
              title="Close"
            >
              <Close className="h-5 w-5" />
            </button>
          </div>
        </div>

        {currentError && (
          <p className="mx-4 mb-3 rounded-lg border border-lamp-error/40 bg-lamp-error/10 px-3 py-2 text-xs text-lamp-error">
            {currentError}
          </p>
        )}

        {/* Voices */}
        {isExpanded && saved === "yes" && (
          <p className="border-t border-lamp-outline px-5 py-4 text-sm text-lamp-muted">
            This chapter plays the studio&apos;s full-cast recording: a
            narrator plus a voice for each character. In beta on selected titles,
            and planned for Pro. The voices are AI-generated.
          </p>
        )}
        {isExpanded && saved !== "yes" && (
          <div className="grid grid-cols-1 gap-3 border-t border-lamp-outline px-5 py-4 sm:grid-cols-2">
            {[
              {
                label: "Narrator",
                value: selectedVoice,
                onChange: handleVoiceChange,
                first: MALE_VOICES,
                firstLabel: "Male voices",
                second: FEMALE_VOICES,
                secondLabel: "Female voices",
              },
              {
                label: "Dialogue",
                value: dialogueVoice,
                onChange: handleDialogueVoiceChange,
                first: FEMALE_VOICES,
                firstLabel: "Female voices",
                second: MALE_VOICES,
                secondLabel: "Male voices",
              },
            ].map((v) => (
              <label key={v.label} className="block">
                <span className="mb-1.5 block text-[11px] font-semibold tracking-[0.14em] text-lamp-muted">
                  {v.label.toUpperCase()}
                </span>
                <select
                  value={v.value}
                  onChange={(e) => v.onChange(e.target.value)}
                  className="w-full rounded-lg border border-lamp-outline bg-lamp-card px-3 py-2 text-sm text-lamp-text outline-none transition-colors hover:border-lamp-primary/50 focus:border-lamp-primary"
                  aria-label={`${v.label} voice, currently ${voiceLabel(v.value)}`}
                >
                  <optgroup label={v.firstLabel}>
                    {v.first.map((o: VoiceOption) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label={v.secondLabel}>
                    {v.second.map((o: VoiceOption) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </optgroup>
                </select>
              </label>
            ))}
            <p className="text-xs text-lamp-muted sm:col-span-2">
              Changing a voice regenerates the audio from this paragraph on.
              These are standard AI voices. Full-cast voices are in beta on selected titles.
            </p>
          </div>
        )}

        {/* Hidden audio element with modern event handling */}
        <audio
          ref={audioRef}
          preload="none"
          className="hidden"
          onEnded={() => {
            // setIsPlaying(false);
            setCurrentTime(0);

            // Auto-advance to next paragraph when current one finishes
            if (currentParagraphIndex < enhancedParagraphs.length - 1) {
              // Let handleNext() handle the transition efficiently
              handleNext();
            } else {
              // We're at the last paragraph of the current chapter
              // Clear the audio source but don't revoke the URL (it's managed by our cleanup system)
              if (audioRef.current) {
                audioRef.current.src = "";
              }

              // Check if we're on the last chapter using explicit chapter numbers if available
              const isOnLastChapter =
                lastChapterNumber && currentChapterNumber
                  ? currentChapterNumber >= lastChapterNumber
                  : !hasNextChapter;

              // If there's a next chapter and callback is provided, trigger chapter change
              if (!isOnLastChapter && onChapterComplete) {
                onChapterComplete();
                setIsPlaying(true);
              } else {
                // No more chapters, just stop playback
                setIsPlaying(false);
                console.log("Audiobook finished - no more chapters");
              }
            }
          }}
        />
      </div>
    </div>
  );
};

export default AudioPlayer;
