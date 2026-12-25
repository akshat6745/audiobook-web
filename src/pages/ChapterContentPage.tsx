import React, {
  useState,
  useEffect,
  useCallback,
  useRef,
  useMemo,
} from "react";
import {
  useParams,
  useNavigate,
  useLocation,
  useNavigationType,
} from "react-router-dom";
import ChapterContent from "../components/ChapterContent";
import AudioPlayer from "../components/AudioPlayer";
import SpeakerNamesMenu from "../components/SpeakerNamesMenu";
import RecapCard, { useRecap } from "../components/RecapCard";
import StoryPanel from "../components/StoryPanel";
import { useCast } from "../components/CastPanel";
import { useAiFeature } from "../services/aiFeatures";
import PageSkeleton from "../components/PageSkeleton";
import {
  fetchChapterContent,
  fetchChapters,
  fetchUserProgressForNovel,
  downloadChapterMp3,
} from "../services/api";
import {
  progressSync,
  parseServerTime,
  samePlace,
  Position,
} from "../services/progressSync";
import { ChapterContent as ChapterContentType, Paragraph } from "../types";
import {
  getCurrentUsername,
  getSpeakerNamesOn,
  setSpeakerNamesOn,
  parseChapterTitle,
  parseNovelName,
  DEFAULT_NARRATOR_VOICE,
  DEFAULT_DIALOGUE_VOICE,
  SPEED_OPTIONS,
} from "../utils/config";

interface NavigationState {
  chapterTitle?: string;
  lastChapterNumber?: number;
  isLastChapter?: boolean;
}

const ChapterContentPage: React.FC = () => {
  const { novelName, chapterNumber } = useParams<{
    novelName: string;
    chapterNumber: string;
  }>();
  const navigate = useNavigate();
  const location = useLocation();
  const navigationType = useNavigationType();
  const navigationState = location.state as NavigationState;

  const [chapterContent, setChapterContent] =
    useState<ChapterContentType | null>(null);
  const [paragraphs, setParagraphs] = useState<Paragraph[]>([]);
  // The chapter `paragraphs` belongs to. The address changes first, so until
  // these match, nothing may be saved as the reader's place.
  const [loadedChapter, setLoadedChapter] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeParagraphIndex, setActiveParagraphIndex] = useState<
    number | null
  >(null);
  const [showAudioPlayer, setShowAudioPlayer] = useState(false);
  // Closing it removes the focused Close button: the button that opens it again takes focus.
  const [playerClosed, setPlayerClosed] = useState(false);
  const startButtonRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!playerClosed) return;
    startButtonRef.current?.focus({ preventScroll: true });
    setPlayerClosed(false);
  }, [playerClosed]);
  const [isDownloading, setIsDownloading] = useState(false);
  const [speakerNames, setSpeakerNames] = useState(getSpeakerNamesOn);
  const [downloadError, setDownloadError] = useState(false);
  const [, setIsAutoScrolling] = useState(false);
  // Set when we restored the reader to the server's saved paragraph.
  const [resumedHere, setResumedHere] = useState(false);
  // How far the narration is through the active paragraph (0–1).
  const [paragraphProgress, setParagraphProgress] = useState(0);
  // The bookmark moved on another device while this tab was in the background.
  const [movedElsewhere, setMovedElsewhere] = useState<Position | null>(null);

  // Store last chapter information from navigation state
  const [lastChapterNumber, setLastChapterNumber] = useState<number | null>(
    navigationState?.lastChapterNumber || null
  );

  // Audio player settings state
  const [audioSettings, setAudioSettings] = useState({
    playbackSpeed: SPEED_OPTIONS[2].value,
    narratorVoice: DEFAULT_NARRATOR_VOICE,
    dialogueVoice: DEFAULT_DIALOGUE_VOICE,
  });

  // Track if we're auto-advancing to continue playing
  // const [isAutoAdvancing, setIsAutoAdvancing] = useState(false);

  // Ref for auto-scrolling functionality
  const contentContainerRef = useRef<HTMLDivElement>(null);
  // Only the newest chapter request may fill the page.
  const chapterLoadRef = useRef(0);
  // The reader chose a place in this chapter: a saved one that arrives later
  // must not move them.
  const placePickedRef = useRef(false);
  // The server's place this page last moved to. Seeing it again means no other
  // device has moved, and a reader who scrolled on stays where they are.
  const shownPlaceRef = useRef<Position | null>(null);



  const currentChapterNumber = parseInt(chapterNumber || "1", 10);
  const isLastChapter = lastChapterNumber === currentChapterNumber;
  const username = getCurrentUsername();
  const [chapterInputValue, setChapterInputValue] = useState(
    currentChapterNumber.toString()
  );

  const loadChapterContent = useCallback(async () => {
    if (!novelName || !chapterNumber) return;
    const load = ++chapterLoadRef.current;
    placePickedRef.current = false;

    try {
      setLoading(true);
      setError(null);

      const content = await fetchChapterContent(
        novelName,
        currentChapterNumber
      );
      if (load !== chapterLoadRef.current) return;
      setChapterContent(content);

      // Convert content array to paragraph objects
      const italic = new Set(content.italic ?? []);
      const paragraphObjects: Paragraph[] = content.content
        .map((text, index) => ({
          text: text.trim(),
          index,
          italic: italic.has(index),
          speaker: content.speakers?.[index],
        }))
        .filter((p) => p.text.length > 0); // Filter out empty paragraphs

      setParagraphs(paragraphObjects);
      setLoadedChapter(currentChapterNumber);
    } catch (err) {
      if (load !== chapterLoadRef.current) return;
      console.error("Error loading chapter content:", err);
      setError(
        err instanceof Error ? err.message : "Failed to load chapter content"
      );
    } finally {
      if (load === chapterLoadRef.current) setLoading(false);
    }
  }, [novelName, chapterNumber, currentChapterNumber]);

  useEffect(() => {
    if (!novelName || !chapterNumber) {
      setError("Invalid chapter parameters");
      setLoading(false);
      return;
    }

    // Browser Back/Forward: the old chapter's paragraph means nothing here.
    if (navigationType === "POP") {
      setActiveParagraphIndex((index) => (index === null ? null : 0));
    }
    loadChapterContent();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [novelName, chapterNumber, loadChapterContent]);

  // Fetch last chapter number if not provided (coming from Novels page)
  const fetchLastChapterNumber = useCallback(async () => {
    if (!novelName || lastChapterNumber) return; // Already have it or no novel name
    
    try {
      // Fetch the first page to get total pages, then fetch last page to get highest chapter number
      const firstPageData = await fetchChapters(decodeURIComponent(novelName), 1);
      const lastPageData = await fetchChapters(decodeURIComponent(novelName), firstPageData.total_pages);
      const maxChapterNumber = Math.max(...lastPageData.chapters.map(ch => ch.chapterNumber));
      
      setLastChapterNumber(maxChapterNumber);
    } catch (error) {
      console.error("Failed to fetch last chapter number:", error);
    }
  }, [novelName, lastChapterNumber]);

  // Update last chapter information when navigation state changes or fetch if needed
  useEffect(() => {
    if (navigationState) {
      if (navigationState.lastChapterNumber) {
        setLastChapterNumber(navigationState.lastChapterNumber);
      }
    } else {
      // No navigation state means we came from Novels page, fetch last chapter number
      fetchLastChapterNumber();
    }
  }, [navigationState, fetchLastChapterNumber]);

  const novelKey = novelName ? decodeURIComponent(novelName) : "";

  // Display index (-1 = title, k = paragraphs[k]) <-> backend index (0-based
  // into content, title not counted; the title line maps to 0 like the app).
  const toBackendIndex = useCallback(
    (displayIndex: number): number =>
      displayIndex < 0 ? 0 : paragraphs[displayIndex]?.index ?? displayIndex,
    [paragraphs]
  );
  const toDisplayIndex = useCallback(
    (backendIndex: number): number => {
      const k = paragraphs.findIndex((p, i) => (p.index ?? i) >= backendIndex);
      return k === -1 ? Math.max(0, paragraphs.length - 1) : k;
    },
    [paragraphs]
  );

  const scrollTimerRef = useRef<number>();
  const scrollToParagraph = useCallback((displayIndex: number) => {
    window.clearTimeout(scrollTimerRef.current);
    scrollTimerRef.current = window.setTimeout(() => {
      const el = document.querySelector(
        `[data-paragraph-index="${displayIndex}"]`
      ) as HTMLElement | null;
      el?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 300);
  }, []);
  // A scroll meant for one chapter must not run in the next.
  useEffect(
    () => () => window.clearTimeout(scrollTimerRef.current),
    [currentChapterNumber]
  );

  // Opening a chapter records the chapter (the server keeps its paragraph if
  // it's the same chapter), then restores the exact paragraph saved by any
  // device, the app included.
  useEffect(() => {
    if (!username || !novelKey || !chapterContent || paragraphs.length === 0) {
      return;
    }
    if (loadedChapter !== currentChapterNumber) return;
    let cancelled = false;
    shownPlaceRef.current = null;
    setResumedHere(false);
    setMovedElsewhere(null);
    const unsaved = progressSync.unsaved(novelKey);
    fetchUserProgressForNovel(novelKey)
      .catch(() => null)
      .then((server) => {
        // Already listening counts as having picked a place.
        if (cancelled || placePickedRef.current || showAudioPlayer) return;
        const saved: Position | null = server && {
          chapter: server.lastChapterRead,
          paragraph: server.lastParagraphIndex ?? null,
        };
        // This tab's own place may still be on its way to the server.
        const own = unsaved?.sendParagraph ? unsaved : undefined;
        const place =
          own &&
          (!saved ||
            !progressSync.reconcile(
              novelKey,
              saved,
              parseServerTime(server?.lastReadDate),
              own
            ))
            ? own.pos
            : saved;
        if (
          place?.chapter === currentChapterNumber &&
          place.paragraph != null
        ) {
          shownPlaceRef.current = place;
          const k = toDisplayIndex(place.paragraph);
          if (k > 0) {
            setActiveParagraphIndex(k);
            setResumedHere(true);
            scrollToParagraph(k);
          }
        }
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) progressSync.recordChapter(novelKey, currentChapterNumber);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [username, novelKey, currentChapterNumber, loadedChapter, chapterContent, paragraphs]);

  // While listening, every paragraph change is the new bookmark.
  useEffect(() => {
    if (!username || !novelKey || !showAudioPlayer) return;
    if (activeParagraphIndex === null || paragraphs.length === 0) return;
    if (loadedChapter !== currentChapterNumber) return;
    shownPlaceRef.current = null; // from here on, this tab's own place counts
    progressSync.recordParagraph(
      novelKey,
      currentChapterNumber,
      toBackendIndex(activeParagraphIndex)
    );
  }, [
    username,
    novelKey,
    showAudioPlayer,
    activeParagraphIndex,
    currentChapterNumber,
    loadedChapter,
    paragraphs,
    toBackendIndex,
  ]);

  // Back on this tab: if another device (the phone) moved the bookmark,
  // follow it, unless this tab is mid-listen.
  useEffect(() => {
    if (!username || !novelKey) return;
    let cancelled = false;
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      const unsaved = progressSync.unsaved(novelKey);
      fetchUserProgressForNovel(novelKey)
        .then((server) => {
          // The chapter changed or listening began while we waited.
          if (!server || cancelled) return;
          const pos: Position = {
            chapter: server.lastChapterRead,
            paragraph: server.lastParagraphIndex ?? null,
          };
          const takeServer = progressSync.reconcile(
            novelKey,
            pos,
            parseServerTime(server.lastReadDate),
            unsaved
          );
          if (!takeServer || showAudioPlayer) return;
          if (samePlace(pos, progressSync.lastAcked(novelKey))) return;
          if (samePlace(pos, shownPlaceRef.current)) return;
          if (pos.chapter === currentChapterNumber) {
            if (pos.paragraph != null) {
              shownPlaceRef.current = pos;
              const k = toDisplayIndex(pos.paragraph);
              setActiveParagraphIndex(k);
              setResumedHere(true);
              scrollToParagraph(k);
            }
          } else {
            setMovedElsewhere(pos);
          }
        })
        .catch(() => undefined);
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [
    username,
    novelKey,
    currentChapterNumber,
    showAudioPlayer,
    toDisplayIndex,
    scrollToParagraph,
  ]);

  // Update chapter input value when chapter changes
  useEffect(() => {
    setChapterInputValue(currentChapterNumber.toString());
  }, [currentChapterNumber]);

  // Auto-scroll to active paragraph when it changes
  useEffect(() => {
    if (activeParagraphIndex !== null && showAudioPlayer) {
      const scrollToActiveParagraph = () => {
        setIsAutoScrolling(true);

        // Use querySelector to find the paragraph element
        const paragraphElement = document.querySelector(
          `[data-paragraph-index="${activeParagraphIndex}"]`
        ) as HTMLElement;

        if (paragraphElement) {
          // Calculate the offset to center the paragraph in the viewport
          const rect = paragraphElement.getBoundingClientRect();
          const windowHeight = window.innerHeight;
          const elementHeight = rect.height;

          // Calculate the desired scroll position to center the element
          const offsetTop = paragraphElement.offsetTop;
          const centerOffset = windowHeight / 2 - elementHeight / 2;
          const scrollToPosition = offsetTop - centerOffset;

          // Smooth scroll to the paragraph
          window.scrollTo({
            top: Math.max(0, scrollToPosition), // Ensure we don't scroll above the page
            behavior: "smooth",
          });

          // Reset auto-scrolling state after animation completes
          setTimeout(() => setIsAutoScrolling(false), 1000);
        } else {
          setIsAutoScrolling(false);
        }
      };

      // Add a small delay to ensure the paragraph is rendered and styled
      const timeoutId = setTimeout(scrollToActiveParagraph, 300);

      return () => {
        clearTimeout(timeoutId);
        setIsAutoScrolling(false);
      };
    }
  }, [activeParagraphIndex, showAudioPlayer]);

  const handleParagraphClick = (index: number) => {
    placePickedRef.current = true;
    recap.stop(); // or it talks over the chapter, then restarts it when it ends
    window.clearTimeout(scrollTimerRef.current);
    setActiveParagraphIndex(index);
    setShowAudioPlayer(true);
  };

  // A new paragraph starts un-inked.
  useEffect(() => setParagraphProgress(0), [activeParagraphIndex]);

  const handleParagraphChange = (index: number) => {
    // Map audio player index back to display index
    // Index 0 maps to chapter title (-1), index 1+ maps to paragraph index - 1
    const displayIndex = chapterContent?.chapterTitle 
      ? (index === 0 ? -1 : index - 1)
      : index;
    
    setActiveParagraphIndex(displayIndex);
  };

  // Convert display index to audio player index
  const getAudioPlayerIndex = (displayIndex: number) => {
    if (chapterContent?.chapterTitle) {
      return displayIndex === -1 ? 0 : displayIndex + 1;
    }
    return displayIndex;
  };

  const handlePreviousChapter = () => {
    if (currentChapterNumber > 1) {
      const newChapterNumber = currentChapterNumber - 1;
      setActiveParagraphIndex(0);
      navigate(
        `/novels/${encodeURIComponent(novelName!)}/chapters/${newChapterNumber}`,
        {
          state: {
            lastChapterNumber,
            isLastChapter: lastChapterNumber
              ? newChapterNumber === lastChapterNumber
              : false,
          },
        }
      );
    }
  };

  const handleNextChapter = () => {
    const newChapterNumber = currentChapterNumber + 1;
    setActiveParagraphIndex(0);
    navigate(
      `/novels/${encodeURIComponent(novelName!)}/chapters/${newChapterNumber}`,
      {
        state: {
          lastChapterNumber,
          isLastChapter: lastChapterNumber
            ? newChapterNumber === lastChapterNumber
            : false,
        },
      }
    );
  };

  const handleBackToChapters = () => {
    navigate(`/novels/${encodeURIComponent(novelName!)}/chapters`);
  };

  const handleChapterComplete = () => {
    // When chapter is complete, automatically go to next chapter
    // The audio player should continue playing from the first paragraph of the next chapter
    handleNextChapter();

    // Reset to first paragraph
    setActiveParagraphIndex(-1);
  };

  const handleAudioSettingsChange = (settings: {
    playbackSpeed: number;
    narratorVoice: string;
    dialogueVoice: string;
  }) => {
    setAudioSettings(settings);
  };

  const hasNextChapter = () => {
    // If we have last chapter information, use it to determine if there's a next chapter
    if (lastChapterNumber) {
      return currentChapterNumber < lastChapterNumber;
    }

    // Fallback: assume there could be a next chapter if we don't have the information
    // This maintains the existing behavior when navigation state is not available
    return true;
  };

  const handleChapterNavigation = () => {
    const targetChapter = parseInt(chapterInputValue, 10);
    if (!isNaN(targetChapter) && targetChapter > 0) {
      setActiveParagraphIndex(0);
      navigate(
        `/novels/${encodeURIComponent(novelName!)}/chapters/${targetChapter}`
      );
    }
  };

  const handleChapterInputChange = (value: string) => {
    setChapterInputValue(value);
  };

  const handleChapterInputKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") {
      handleChapterNavigation();
    }
  };



  const handleDownloadChapter = async () => {
    if (!novelName || !currentChapterNumber) {
      console.error("Novel name or chapter number not provided");
      return;
    }

    setIsDownloading(true);
    setDownloadError(false);
    try {
      const blob = await downloadChapterMp3(
        novelKey,
        currentChapterNumber,
        audioSettings.narratorVoice,
        audioSettings.dialogueVoice
      );
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${novelName.replace(/[^a-z0-9]/gi, "_")}_chapter_${currentChapterNumber}.mp3`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);
    } catch (error) {
      console.error("Failed to download chapter:", error);
      setDownloadError(true);
    } finally {
      setIsDownloading(false);
    }
  };

  const parsedChapterTitle = useMemo(() => {
    return parseChapterTitle(
      chapterContent?.chapterTitle ?? `Chapter ${currentChapterNumber}`
    );
  }, [chapterContent, currentChapterNumber]);

  // "Previously…" for this chapter (only when it's the reader's current one).
  const recap = useRecap(
    novelName ? decodeURIComponent(novelName) : undefined,
    currentChapterNumber
  );

  // The right-hand companion: "Ask the book" and "Characters so far". The
  // cast reloads once the recap confirms the server has this chapter saved.
  const askOn = useAiFeature("ask");
  const recapOn = useAiFeature("recap");
  const cast = useCast(
    novelName ? decodeURIComponent(novelName) : undefined,
    recap.recap?.currentChapter ?? currentChapterNumber,
    recapOn
  );
  const sideOn = askOn || !!cast;

  const startPlayback = () => {
    // Resume at the restored paragraph; otherwise start from the
    // chapter title if it exists, else the first paragraph.
    const startIndex =
      resumedHere && activeParagraphIndex !== null
        ? activeParagraphIndex
        : chapterContent?.chapterTitle
          ? -1
          : 0;
    placePickedRef.current = true;
    recap.stop();
    setActiveParagraphIndex(startIndex);
    setShowAudioPlayer(true);
  };

  if (loading) {
    return <PageSkeleton variant="reader" />;
  }

  if (error) {
    return (
      <div className="min-h-screen bg-lamp-bg pt-24 px-4">
        <div className="max-w-2xl mx-auto">
          <div className="glass-dark p-8 rounded-2xl border border-red-500/20 shadow-glow-lg">
            <div className="w-16 h-16 mx-auto mb-6 bg-gradient-to-br from-red-400 to-red-600 rounded-full flex items-center justify-center">
              <svg
                className="w-8 h-8 text-white"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
                />
              </svg>
            </div>
            <h2 className="text-2xl font-bold text-white mb-4 text-center">
              Unable to Load Chapter
            </h2>
            <p className="text-red-300 mb-8 text-center leading-relaxed">
              {error}
            </p>
            <div className="flex gap-4 justify-center">
              <button
                onClick={loadChapterContent}
                className="btn-modern px-6 py-3 bg-gradient-to-r from-primary-500 to-primary-600 hover:from-primary-600 hover:to-primary-700 text-white rounded-xl font-semibold shadow-glow hover:shadow-glow-lg transition-all duration-300 focus-ring"
              >
                <span className="flex items-center space-x-2">
                  <svg
                    className="w-4 h-4"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
                    />
                  </svg>
                  <span>Try Again</span>
                </span>
              </button>
              <button
                onClick={handleBackToChapters}
                className="btn-modern px-6 py-3 glass border border-slate-600 text-slate-300 hover:text-white hover:border-primary-500/50 rounded-xl font-semibold transition-all duration-300 focus-ring"
              >
                <span className="flex items-center space-x-2">
                  <svg
                    className="w-4 h-4"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M10 19l-7-7m0 0l7-7m-7 7h18"
                    />
                  </svg>
                  <span>Back to Chapters</span>
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-lamp-bg relative">
      {/* Background effects */}
      

      {/* Chapter Header - Modern floating design */}
      <div className="fixed top-20 left-0 right-0 z-40 px-4">
        <div className="max-w-6xl mx-auto">
          <div className="glass-dark rounded-2xl border border-slate-700/50 shadow-glow-lg p-4 animate-fade-in-down">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex w-full min-w-0 items-center gap-4 sm:w-auto sm:flex-1">
                <button
                  onClick={handleBackToChapters}
                  aria-label="Back to chapters"
                  className="p-3 glass rounded-xl hover:bg-primary-500/20 text-slate-400 hover:text-white transition-all duration-300 focus-ring"
                >
                  <svg
                    className="w-5 h-5"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M15 19l-7-7 7-7"
                    />
                  </svg>
                </button>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-3 mb-1">
                    <h1 className="text-xl font-bold text-white truncate">
                      {parsedChapterTitle.title}
                    </h1>
                    {isLastChapter &&
                      lastChapterNumber === currentChapterNumber && (
                        <div className="flex items-center gap-2 px-3 py-1 bg-gradient-to-r from-amber-400/20 to-amber-600/20 border border-amber-400/30 rounded-full">
                          <svg
                            className="w-4 h-4 text-amber-400"
                            fill="currentColor"
                            viewBox="0 0 24 24"
                          >
                            <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
                          </svg>
                          <span className="text-amber-300 text-sm font-medium">
                            Final Chapter
                          </span>
                        </div>
                      )}
                  </div>
                  <p className="text-sm text-slate-400 truncate">
                    {parseNovelName(novelName ?? "")} • {paragraphs.length}{" "}
                    paragraphs
                    {lastChapterNumber && (
                      <span>
                        {" "}
                        • Chapter {currentChapterNumber} of {lastChapterNumber}
                      </span>
                    )}
                  </p>
                </div>
              </div>

              {/* Chapter Navigation */}
              <div className="flex shrink-0 items-center justify-end gap-1.5 sm:gap-2 lg:gap-3">
                <button
                  onClick={handlePreviousChapter}
                  disabled={currentChapterNumber <= 1}
                  aria-label="Previous chapter"
                  className="btn-modern px-2 sm:px-4 py-2 glass border border-slate-600 text-slate-300 hover:text-white hover:border-primary-500/50 rounded-lg font-medium transition-all duration-300 focus-ring disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <span className="flex items-center space-x-2">
                    <svg
                      className="w-4 h-4 shrink-0"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M15 19l-7-7 7-7"
                      />
                    </svg>
                    <span className="hidden lg:inline">Previous</span>
                  </span>
                </button>

                <div className="flex items-center gap-2 px-2 sm:px-3 py-2 glass rounded-lg border border-primary-500/30">
                  <span className="hidden text-sm font-medium text-primary-300 whitespace-nowrap lg:inline">
                    Ch.
                  </span>
                  <input
                    type="number"
                    aria-label="Chapter number"
                    value={chapterInputValue}
                    onChange={(e) => handleChapterInputChange(e.target.value)}
                    onKeyPress={handleChapterInputKeyPress}
                    className="w-12 lg:w-16 bg-transparent text-sm font-medium text-primary-300 border-none outline-none focus:text-white text-center"
                    min="1"
                  />
                  <button
                    onClick={handleChapterNavigation}
                    className="ml-1 p-1 hover:bg-primary-500/20 rounded text-primary-400 hover:text-white transition-colors duration-200"
                    title="Go to chapter"
                  >
                    <svg
                      className="w-3 h-3 shrink-0"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M13 7l5 5m0 0l-5 5m5-5H6"
                      />
                    </svg>
                  </button>
                </div>

                <button
                  onClick={handleNextChapter}
                  disabled={
                    isLastChapter && lastChapterNumber === currentChapterNumber
                  }
                  className={`btn-modern px-2 sm:px-4 py-2 glass border rounded-lg font-medium transition-all duration-300 focus-ring ${
                    isLastChapter && lastChapterNumber === currentChapterNumber
                      ? "border-amber-500/50 text-amber-300 opacity-60 cursor-not-allowed"
                      : "border-slate-600 text-slate-300 hover:text-white hover:border-primary-500/50"
                  }`}
                  title={
                    isLastChapter && lastChapterNumber === currentChapterNumber
                      ? "You've reached the last chapter"
                      : "Go to next chapter"
                  }
                >
                  <span className="flex items-center space-x-2">
                    <span className="hidden lg:inline">
                      {isLastChapter &&
                      lastChapterNumber === currentChapterNumber
                        ? "Final Chapter"
                        : "Next"}
                    </span>
                    <svg
                      className="w-4 h-4 shrink-0"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d={
                          isLastChapter &&
                          lastChapterNumber === currentChapterNumber
                            ? "M5 13l4 4L19 7"
                            : "M9 5l7 7-7 7"
                        }
                      />
                    </svg>
                  </span>
                </button>

                {paragraphs.some((p) => p.speaker) && (
                  <SpeakerNamesMenu
                    on={speakerNames}
                    onChange={(on) => {
                      setSpeakerNames(on);
                      setSpeakerNamesOn(on);
                    }}
                  />
                )}

                <button
                  onClick={handleDownloadChapter}
                  disabled={isDownloading}
                  className="btn-modern px-2 sm:px-4 py-2 border border-lamp-outline text-lamp-text hover:border-lamp-primary/60 rounded-lg font-medium transition-all duration-300 focus-ring disabled:opacity-50 disabled:cursor-not-allowed shadow-lg hover:shadow-xl"
                  title="Download Chapter as MP3"
                >
                  <span className="flex items-center space-x-2">
                    {isDownloading ? (
                      <div className="animate-spin rounded-full h-4 w-4 border-2 border-white border-t-transparent"></div>
                    ) : (
                      <svg
                        className="w-4 h-4 shrink-0"
                        fill="none"
                        stroke="currentColor"
                        viewBox="0 0 24 24"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={2}
                          d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
                        />
                      </svg>
                    )}
                    <span className="hidden lg:inline">Download</span>
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {downloadError && (
        <div
          role="alert"
          className="fixed top-24 left-1/2 -translate-x-1/2 z-40 flex items-center gap-3 rounded-full bg-dark-900/95 border border-white/10 px-4 py-2 text-sm shadow-lg"
        >
          <span>Couldn't download this chapter. Please try again.</span>
          <button
            onClick={() => setDownloadError(false)}
            className="font-semibold text-primary-300 hover:text-primary-200"
          >
            Dismiss
          </button>
        </div>
      )}

      {movedElsewhere && (
        <div className="fixed top-24 left-1/2 -translate-x-1/2 z-40 flex items-center gap-3 rounded-full bg-dark-900/95 border border-white/10 px-4 py-2 text-sm shadow-lg">
          <span>
            You moved to chapter {movedElsewhere.chapter} on another device.
          </span>
          <button
            className="font-semibold text-amber-300 hover:text-amber-200"
            onClick={() => {
              const target = movedElsewhere.chapter;
              setMovedElsewhere(null);
              navigate(
                `/novels/${encodeURIComponent(novelName!)}/chapters/${target}`,
                { state: { lastChapterNumber } }
              );
            }}
          >
            Go there
          </button>
          <button
            aria-label="Dismiss"
            className="text-dark-400 hover:text-white"
            onClick={() => setMovedElsewhere(null)}
          >
            ✕
          </button>
        </div>
      )}

      {/* "Previously…" in the empty left margin on wide screens (the text
          column is 680px); the right margin is kept for "Ask the book". */}
      {recap.recap && (
        <aside
          className={`fixed left-0 top-44 z-30 hidden w-[calc((100vw-680px)/2)] justify-end pl-6 pr-8 xl:flex ${
            showAudioPlayer ? "bottom-52" : "bottom-6"
          }`}
        >
          <div className="flex max-h-full w-full max-w-[340px] flex-col 2xl:max-w-[420px]">
            <RecapCard
              state={recap}
              variant="panel"
              onContinue={showAudioPlayer ? () => {} : startPlayback}
              continueLabel={showAudioPlayer ? undefined : "Play chapter"}
            />
          </div>
        </aside>
      )}

      {/* The companion in the right margin: a fixed 360px column on laptops
          (the text shifts left to make room), the whole margin on wide
          screens; a button and a bottom sheet on narrow ones. */}
      {novelName && sideOn && (
        <>
          <aside
            className={`fixed right-0 top-44 z-30 hidden w-[360px] justify-start pl-2 pr-6 lg:flex xl:w-[calc((100vw-680px)/2)] xl:pl-8 ${
              showAudioPlayer ? "bottom-52" : "bottom-6"
            }`}
          >
            <div className="flex h-full w-full max-w-[400px] flex-col 2xl:max-w-[460px]">
              <StoryPanel novelName={decodeURIComponent(novelName)} askOn={askOn} cast={cast} />
            </div>
          </aside>
          <div className="lg:hidden">
            <StoryPanel
              novelName={decodeURIComponent(novelName)}
              askOn={askOn}
              cast={cast}
              variant="sheet"
              buttonClassName={showAudioPlayer ? "bottom-52" : "bottom-6"}
            />
          </div>
        </>
      )}

      {/* Chapter Content */}
      <div
        className={`pt-56 sm:pt-40 ${showAudioPlayer ? "pb-48" : "pb-8"} ${sideOn ? "lg:pr-[360px] xl:pr-0" : ""}`}
        ref={contentContainerRef}
      >
        {recap.recap && (
          <div className="mx-auto max-w-[680px] px-5 pt-6 xl:hidden">
            <RecapCard
              state={recap}
              defaultOpen={false}
              onContinue={startPlayback}
              continueLabel="Play chapter"
            />
          </div>
        )}
        <ChapterContent
          paragraphs={paragraphs}
          activeParagraphIndex={activeParagraphIndex}
          onParagraphClick={handleParagraphClick}
          isLoading={loading}
          chapterTitle={chapterContent?.chapterTitle}
          chapterNumber={chapterContent?.chapterNumber || currentChapterNumber}
          timestamp={chapterContent?.timestamp || "3 years ago"}
          isLastChapter={isLastChapter}
          lastChapterNumber={lastChapterNumber}
          novelName={novelName ? decodeURIComponent(novelName) : undefined}
          activeProgress={showAudioPlayer ? paragraphProgress : undefined}
          showSpeakers={speakerNames}
        />
      </div>

      {/* Audio Player */}
      {showAudioPlayer &&
        paragraphs.length > 0 &&
        activeParagraphIndex !== null && (
          <AudioPlayer
            paragraphs={paragraphs}
            currentParagraphIndex={getAudioPlayerIndex(activeParagraphIndex)}
            onParagraphChange={handleParagraphChange}
            onClose={(e) => {
              setShowAudioPlayer(false);
              // Only for the keyboard (detail 0): after a mouse click Space scrolls
              // the page, and must not start the chapter from the top.
              if (e?.detail === 0) setPlayerClosed(true);
            }}
            isVisible={showAudioPlayer}
            onChapterComplete={handleChapterComplete}
            hasNextChapter={hasNextChapter()}
            initialPlaybackSpeed={audioSettings.playbackSpeed}
            initialNarratorVoice={audioSettings.narratorVoice}
            initialDialogueVoice={audioSettings.dialogueVoice}
            // initialIsPlaying={isAutoAdvancing}
            onSettingsChange={handleAudioSettingsChange}
            chapterName={chapterContent?.chapterTitle}
            currentChapterNumber={currentChapterNumber}
            lastChapterNumber={lastChapterNumber}
            novelName={novelName ? decodeURIComponent(novelName) : undefined}
            novelSlug={novelName ? decodeURIComponent(novelName) : undefined}
            chapterLines={chapterContent?.content}
            onProgress={setParagraphProgress}
          />
        )}

      {/* Show Audio Player Button */}
      {!showAudioPlayer && paragraphs.length > 0 && (
        <div className={`px-4 pb-8 ${sideOn ? "lg:pr-[376px] xl:pr-4" : ""}`}>
          <button
            ref={startButtonRef}
            onClick={startPlayback}
            className="mx-auto block w-full max-w-[680px] rounded-full bg-lamp-primary p-4 font-semibold text-lamp-onPrimary transition-transform hover:scale-[1.01] active:scale-[0.99]"
          >
            <div className="flex items-center justify-center gap-3">
              <svg className="w-6 h-6" fill="currentColor" viewBox="0 0 20 20">
                <path d="M9.383 3.076A1 1 0 0110 4v12a1 1 0 01-1.617.816L4.29 13.5A1 1 0 014 12.5v-5a1 1 0 01.29-.707l4.093-3.316zM15.657 5.343a1 1 0 011.414 0 7 7 0 010 9.9 1 1 0 11-1.414-1.414 5 5 0 000-7.072 1 1 0 010-1.414z" />
                <path d="M13.243 7.757a1 1 0 011.414 0 3 3 0 010 4.243 1 1 0 11-1.414-1.414 1 1 0 000-1.414 1 1 0 010-1.415z" />
              </svg>
              {resumedHere ? "Resume listening here" : "Start Audio Playback"}
            </div>
          </button>
        </div>
      )}
    </div>
  );
};

export default ChapterContentPage;
