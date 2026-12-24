import React, { useMemo } from "react";
import { Paragraph } from "../types";
import { parseChapterTitle, parseNovelName } from "../utils/config";
import LoadingSpinner from "./LoadingSpinner";
import { useFx } from "../effects/fx";

interface ChapterContentProps {
  paragraphs: Paragraph[];
  activeParagraphIndex: number | null;
  onParagraphClick: (index: number) => void;
  isLoading?: boolean;
  chapterTitle?: string;
  chapterNumber?: number;
  timestamp?: string;
  isLastChapter?: boolean;
  lastChapterNumber?: number | null;
  novelName?: string;
  /** 0–1 through the narration of the active paragraph (drives the ink). */
  activeProgress?: number;
  /** Names of who speaks, under the paragraphs. */
  showSpeakers?: boolean;
}

const ChapterContent: React.FC<ChapterContentProps> = ({
  paragraphs,
  activeParagraphIndex,
  onParagraphClick,
  isLoading = false,
  chapterTitle,
  chapterNumber,
  isLastChapter = false,
  lastChapterNumber = null,
  novelName,
  activeProgress,
  showSpeakers = true,
}) => {
  const inkOn = useFx("inkReveal");
  const parsedChapterTitle = useMemo(
    () => parseChapterTitle(chapterTitle ?? ""),
    [chapterTitle]
  );
  if (isLoading) {
    return (
      <div className="flex justify-center items-center py-16">
        <LoadingSpinner
          size="lg"
          message="Loading content..."
          variant="pulse"
        />
      </div>
    );
  }

  if (paragraphs.length === 0) {
    return (
      <div className="text-center py-16 px-4">
        <div className="glass-dark p-8 rounded-2xl border border-slate-700/50 max-w-md mx-auto">
          <div className="w-16 h-16 mx-auto mb-6 bg-gradient-to-br from-slate-600 to-slate-700 rounded-full flex items-center justify-center">
            <svg
              className="w-8 h-8 text-slate-400"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
              />
            </svg>
          </div>
          <p className="text-slate-300 text-lg font-medium">
            No content available
          </p>
          <p className="text-slate-400 text-sm mt-2">
            This chapter appears to be empty.
          </p>
        </div>
      </div>
    );
  }

  const titleText = parsedChapterTitle.title || chapterTitle || "";
  const paragraphProps = (index: number, label: string) => ({
    "data-paragraph-index": index,
    onClick: () => onParagraphClick(index),
    role: "button" as const,
    tabIndex: 0,
    "aria-label": label,
    "aria-current": activeParagraphIndex === index ? ("true" as const) : undefined,
    onKeyDown: (e: React.KeyboardEvent) => {
      // With the player open, Space is its play/pause key and Enter picks.
      if (e.key === "Enter" || (e.key === " " && activeProgress === undefined)) {
        e.preventDefault();
        onParagraphClick(index);
      }
    },
  });
  const ink = (text: string, active: boolean) =>
    active && inkOn && activeProgress !== undefined ? (
      <span
        className="ink"
        style={{ ["--ink" as any]: `${Math.round((activeProgress ?? 0) * 1000) / 10}%` }}
      >
        {text}
      </span>
    ) : (
      text
    );

  return (
    <div className="mx-auto max-w-[680px] px-5 py-10 text-lamp-text">
      {/* Chapter header: clip-path reveal on arrival */}
      <header className="mb-14 text-center">
        {chapterNumber && (
          <p
            key={`n-${chapterNumber}`}
            className="clip-reveal mb-4 text-[11px] font-semibold tracking-[0.2em] text-lamp-primary"
          >
            CHAPTER {chapterNumber}
            {lastChapterNumber ? ` OF ${lastChapterNumber}` : ""}
          </p>
        )}
        {titleText && (
          <h1
            key={`t-${chapterNumber}-${titleText}`}
            {...paragraphProps(-1, "Chapter title")}
            className={`clip-reveal clip-reveal-delay cursor-pointer font-serif text-4xl font-semibold leading-tight sm:text-5xl ${
              activeParagraphIndex === -1 ? "text-lamp-primary" : ""
            }`}
          >
            {ink(titleText, activeParagraphIndex === -1)}
          </h1>
        )}
        {novelName && (
          <p className="mt-4 font-serif italic text-lamp-muted">{parseNovelName(novelName)}</p>
        )}
      </header>

      {/* Continuous text, not cards: it should read like a book */}
      <div className="font-serif text-[1.18rem] leading-[1.85]">
        {paragraphs.map((paragraph, index) => {
          const active = activeParagraphIndex === index;
          return (
            <p
              key={index}
              {...paragraphProps(index, `Paragraph ${index + 1}`)}
              className={`paragraph-item relative -mx-4 mb-6 cursor-pointer rounded-lg px-4 py-1 outline-none transition-colors duration-300 focus-visible:ring-2 focus-visible:ring-lamp-primary/50 ${
                paragraph.italic ? "italic " : ""
              }${
                active
                  ? "bg-lamp-primary/[0.06] text-lamp-text"
                  : "text-lamp-text/80 hover:bg-white/[0.03] hover:text-lamp-text"
              }`}
            >
              {active && (
                <span
                  aria-hidden
                  className="absolute -left-1 top-2 bottom-2 w-[3px] rounded-full bg-lamp-primary"
                />
              )}
              {ink(paragraph.text, active)}
              {showSpeakers && paragraph.speaker && (
                <span className="block font-sans text-xs not-italic leading-5 text-lamp-muted/80">
                  {paragraph.speaker}
                </span>
              )}
            </p>
          );
        })}
      </div>

      <footer className="mt-12 border-t border-lamp-outline pt-6 text-center text-sm text-lamp-muted">
        {paragraphs.length} paragraphs
        {activeParagraphIndex !== null && activeParagraphIndex >= 0 && (
          <> · reading paragraph {activeParagraphIndex + 1}</>
        )}
      </footer>

      {/* Congratulations Message for Last Chapter */}
      {isLastChapter && lastChapterNumber === chapterNumber && (
        <div
          className="mt-12 text-center"
        >
          <div className="glass-dark p-8 rounded-2xl border border-gradient-to-r from-amber-400/30 to-amber-600/30 shadow-glow-lg bg-gradient-to-br from-amber-400/5 to-amber-600/5">
            <div className="w-20 h-20 mx-auto mb-6 bg-gradient-to-br from-amber-400 to-amber-600 rounded-full flex items-center justify-center shadow-glow-lg">
              <svg
                className="w-10 h-10 text-white"
                fill="currentColor"
                viewBox="0 0 24 24"
              >
                <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
              </svg>
            </div>

            <h2 className="text-3xl font-bold text-gradient mb-4">
              🎉 Congratulations! 🎉
            </h2>

            <p className="text-xl text-white mb-4">
              You've completed the entire story!
            </p>

            <div className="bg-slate-800/50 rounded-xl p-4 mb-6">
              <p className="text-amber-300 font-semibold text-lg mb-2">
                {novelName ? `"${parseNovelName(novelName)}"` : "This amazing journey"}
              </p>
              <p className="text-slate-300">
                {lastChapterNumber} chapters • Complete
              </p>
            </div>

            <p className="text-slate-400 mb-6 leading-relaxed">
              Thank you for reading along! You've just finished an incredible
              story. Every chapter you read brought you closer to this moment.
            </p>

            <div className="flex flex-col sm:flex-row gap-4 justify-center">
              <div className="flex items-center gap-2 px-4 py-2 bg-emerald-500/20 text-emerald-300 rounded-full text-sm font-medium">
                <svg
                  className="w-4 h-4"
                  fill="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z" />
                </svg>
                <span>Story Complete</span>
              </div>

              <div className="flex items-center gap-2 px-4 py-2 bg-amber-500/20 text-amber-300 rounded-full text-sm font-medium">
                <svg
                  className="w-4 h-4"
                  fill="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
                </svg>
                <span>Final Chapter</span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ChapterContent;
