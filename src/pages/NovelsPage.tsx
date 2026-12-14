import React, { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import {
  AiAnalysisEntry,
  fetchAiAnalysis,
  fetchAllUserProgress,
  fetchNovels,
  getNovelIdentifier,
} from "../services/api";
import AnalysisBadge from "../components/AnalysisBadge";
import { getCurrentUsername } from "../utils/config";
import { Novel, ReadingProgress } from "../types";
import LoadingSpinner from "../components/LoadingSpinner";
import EpubUpload from "../components/EpubUpload";
import BookCover from "../effects/BookCover";
import CylinderCarousel from "../effects/CylinderCarousel";
import FlipCard from "../effects/FlipCard";
import LiquidReveal from "../effects/LiquidReveal";
import { parseServerTime } from "../services/progressSync";

/** EPUB descriptions often carry markup. */
const plain = (raw?: string | null) =>
  (raw ?? "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();

const NovelsPage: React.FC = () => {
  const [novels, setNovels] = useState<Novel[]>([]);
  const [progress, setProgress] = useState<ReadingProgress[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showUpload, setShowUpload] = useState(false);
  const [frontIndex, setFrontIndex] = useState(0);
  const [analysis, setAnalysis] = useState<Record<string, AiAnalysisEntry>>({});
  const username = getCurrentUsername();
  const navigate = useNavigate();

  const loadNovels = async () => {
    try {
      setLoading(true);

      try {
        // The backend scopes the library to our access token.
        const username = getCurrentUsername();
        const novelsData = await fetchNovels();

        setNovels(novelsData);
        setError(null);

        if (username) {
          try {
            const progressData = await fetchAllUserProgress();
            setProgress(progressData.progress || []);
          } catch (err) {
            console.error("Failed to load progress:", err);
            setProgress([]);
          }
        }
      } catch (apiError) {
        // If API fails, use mock data for demo purposes
        console.log("API not available, using mock data");
        const mockNovels: Novel[] = [
          {
            id: "1",
            slug: "the-great-adventure",
            title: "The Great Adventure",
            author: "John Smith",
            chapterCount: 25,
            source: "cloudflare_d1",
            status: "Completed",
            genres: ["Fantasy", "Adventure"],
            description: "An epic journey through uncharted lands.",
          },
          {
            id: "2",
            slug: null,
            title: "Mystery of the Lost City",
            author: "Jane Doe",
            chapterCount: 18,
            source: "epub_upload",
            status: null,
            genres: null,
            description: null,
          },
          {
            id: "3",
            slug: "space-chronicles",
            title: "Space Chronicles",
            author: "Alex Johnson",
            chapterCount: 32,
            source: "cloudflare_d1",
            status: "Ongoing",
            genres: ["Sci-Fi", "Action"],
            description: "Adventures across the galaxy.",
          },
          {
            id: "4",
            slug: null,
            title: "Tales from the Forest",
            author: "Emily Brown",
            chapterCount: 22,
            source: "epub_upload",
            status: null,
            genres: null,
            description: null,
          },
        ];
        setNovels(mockNovels);
        setError(null);
        setProgress([]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load novels");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadNovels();
    // Analysis status is extra: the library shows without it.
    fetchAiAnalysis().then(setAnalysis);
  }, []);

  const handleUploadSuccess = (uploadedNovel: any) => {
    // Refresh the novels list after successful upload
    loadNovels();
    setShowUpload(false);
  };

  const getLastReadChapter = (novelIdentifier: string): number | undefined => {
    const entry = progress.find((p) => p.novelName === novelIdentifier);
    return entry?.lastChapterRead;
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-lamp-bg">
        <LoadingSpinner
          size="xl"
          message="Loading your library..."
          variant="wave"
        />
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-lamp-bg">
        <div className="text-center glass-dark p-8 rounded-2xl border border-red-500/20 max-w-md">
          <div className="w-16 h-16 mx-auto mb-4 bg-gradient-to-br from-red-400 to-red-600 rounded-full flex items-center justify-center">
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
          <h3 className="text-xl font-bold text-white mb-2">
            Something went wrong
          </h3>
          <p className="text-red-300 mb-6">{error}</p>
          <button
            onClick={loadNovels}
            className="btn-modern bg-gradient-to-r from-primary-500 to-primary-600 hover:from-primary-600 hover:to-primary-700 text-white px-6 py-3 rounded-xl font-semibold shadow-glow hover:shadow-glow-lg transition-all duration-300 focus-ring"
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
        </div>
      </div>
    );
  }

  const byId = new Map(novels.map((n) => [getNovelIdentifier(n), n]));
  const inProgress = progress
    .filter((p) => byId.has(p.novelName))
    .sort(
      (a, b) =>
        (parseServerTime(b.lastReadDate) ?? 0) -
        (parseServerTime(a.lastReadDate) ?? 0)
    );
  const frontEntry = inProgress[frontIndex] ?? inProgress[0];
  const frontNovel = frontEntry ? byId.get(frontEntry.novelName) : undefined;

  const openChapter = (id: string, chapter: number) =>
    navigate(`/novels/${encodeURIComponent(id)}/chapters/${chapter}`);
  const openBook = (id: string) =>
    navigate(`/novels/${encodeURIComponent(id)}/chapters`);

  const hour = new Date().getHours();
  const greeting =
    hour < 5 ? "Late night" : hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";

  return (
    <div className="min-h-screen bg-lamp-bg px-5 pb-24 pt-28 text-lamp-text sm:px-8">
      <div className="mx-auto max-w-6xl">
        {/* Header */}
        <header className="mb-14 flex flex-wrap items-end justify-between gap-6">
          <div>
            <p className="mb-3 text-[11px] font-semibold tracking-[0.18em] text-lamp-muted">
              {greeting.toUpperCase()}
              {username ? `, ${username.toUpperCase()}` : ""}
            </p>
            <LiquidReveal
              as="h1"
              className="font-serif text-6xl font-semibold leading-none tracking-tight sm:text-8xl"
            >
              Library
            </LiquidReveal>
            <p className="mt-4 text-lamp-muted">
              {novels.length} book{novels.length !== 1 ? "s" : ""}
              {inProgress.length > 0 && ` · ${inProgress.length} in progress`}
            </p>
          </div>
          <button
            onClick={() => setShowUpload(true)}
            className="rounded-full border border-lamp-outline px-5 py-2.5 text-sm font-medium text-lamp-text transition-colors hover:border-lamp-primary/60 hover:text-lamp-primary"
          >
            + Add an EPUB
          </button>
        </header>

        {/* Continue listening */}
        {inProgress.length > 0 && (
          <section className="mb-20" aria-labelledby="continue-heading">
            <h2
              id="continue-heading"
              className="mb-6 text-[11px] font-semibold tracking-[0.18em] text-lamp-muted"
            >
              CONTINUE LISTENING
            </h2>
            <CylinderCarousel
              items={inProgress.map((p) => {
                const novel = byId.get(p.novelName)!;
                return {
                  key: p.novelName,
                  render: (isFront) => (
                    <BookCover
                      id={p.novelName}
                      title={novel.title}
                      eager
                      sizes="168px"
                      className={isFront ? "shadow-[0_24px_60px_-12px_rgba(232,182,107,0.35)]" : ""}
                    />
                  ),
                };
              })}
              onFrontChange={setFrontIndex}
              onOpenFront={() =>
                frontEntry && openChapter(frontEntry.novelName, frontEntry.lastChapterRead)
              }
            />
            {frontNovel && frontEntry && (
              <div className="mx-auto mt-6 max-w-md text-center" aria-live="polite">
                <h3 className="font-serif text-2xl font-semibold">{frontNovel.title}</h3>
                {frontNovel.author && (
                  <p className="mt-1 text-sm text-lamp-muted">{frontNovel.author}</p>
                )}
                <p className="mt-3 text-sm text-lamp-muted">
                  Chapter {frontEntry.lastChapterRead}
                  {frontNovel.chapterCount ? ` of ${frontNovel.chapterCount}` : ""}
                </p>
                {frontNovel.chapterCount ? (
                  <div className="mx-auto mt-2 h-1 w-48 overflow-hidden rounded-full bg-lamp-outline">
                    <div
                      className="h-full rounded-full bg-lamp-primary"
                      style={{
                        width: `${Math.min(100, (frontEntry.lastChapterRead / frontNovel.chapterCount) * 100)}%`,
                      }}
                    />
                  </div>
                ) : null}
                <button
                  onClick={() => openChapter(frontEntry.novelName, frontEntry.lastChapterRead)}
                  className="mt-5 inline-flex items-center gap-2 rounded-full bg-lamp-primary px-6 py-3 font-semibold text-lamp-onPrimary transition-transform hover:scale-[1.03] active:scale-[0.98]"
                >
                  <svg className="h-4 w-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
                    <path d="M8 5v14l11-7z" />
                  </svg>
                  Resume listening
                </button>
              </div>
            )}
          </section>
        )}

        {/* Upload Modal */}
        {showUpload && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <div
              className="absolute inset-0 bg-black/70 backdrop-blur-sm"
              onClick={() => setShowUpload(false)}
            />
            <div className="relative w-full max-w-2xl">
              <EpubUpload
                onClose={() => setShowUpload(false)}
                onSuccess={handleUploadSuccess}
              />
            </div>
          </div>
        )}

        {/* All books */}
        <section aria-labelledby="all-heading">
          <h2
            id="all-heading"
            className="mb-6 text-[11px] font-semibold tracking-[0.18em] text-lamp-muted"
          >
            ALL BOOKS
          </h2>
          {novels.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-lamp-outline px-6 py-20 text-center">
              <p className="font-serif text-2xl">Your shelf is empty</p>
              <p className="mx-auto mt-2 max-w-sm text-lamp-muted">
                Add an EPUB and it becomes an audiobook you can read along with.
              </p>
              <button
                onClick={() => setShowUpload(true)}
                className="mt-6 rounded-full bg-lamp-primary px-6 py-3 font-semibold text-lamp-onPrimary"
              >
                Add your first book
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-x-6 gap-y-10 sm:grid-cols-3 lg:grid-cols-5">
              {novels.map((novel) => {
                const id = getNovelIdentifier(novel);
                const last = getLastReadChapter(id);
                const pct =
                  last && novel.chapterCount
                    ? Math.min(100, Math.round((last / novel.chapterCount) * 100))
                    : null;
                const actions = (
                  <div className="flex flex-col gap-2">
                    {last ? (
                      <button
                        onClick={() => openChapter(id, last)}
                        className="rounded-full bg-lamp-primary px-3 py-2 text-sm font-semibold text-lamp-onPrimary"
                      >
                        Resume · Ch {last}
                      </button>
                    ) : null}
                    <button
                      onClick={() => openBook(id)}
                      className="rounded-full border border-lamp-outline px-3 py-2 text-sm text-lamp-text hover:border-lamp-primary/60"
                    >
                      {last ? "Chapters" : "Start listening"}
                    </button>
                  </div>
                );
                return (
                  <article key={id}>
                    <FlipCard
                      label={novel.title}
                      front={<BookCover id={id} title={novel.title} />}
                      back={
                        <div className="flex h-full flex-col p-4">
                          <p className="font-serif text-base font-semibold leading-snug line-clamp-2">
                            {novel.title}
                          </p>
                          {novel.author && (
                            <p className="mt-1 text-xs text-lamp-muted line-clamp-1">{novel.author}</p>
                          )}
                          <p className="mt-3 flex-1 overflow-hidden text-xs leading-relaxed text-lamp-text/75 line-clamp-6">
                            {plain(novel.description) || `${novel.chapterCount ?? "?"} chapters.`}
                          </p>
                          {pct != null && (
                            <div className="mb-3 mt-2">
                              <div className="h-1 overflow-hidden rounded-full bg-lamp-outline">
                                <div className="h-full bg-lamp-primary" style={{ width: `${pct}%` }} />
                              </div>
                              <p className="mt-1 text-[11px] text-lamp-muted">{pct}% · chapter {last}</p>
                            </div>
                          )}
                          {actions}
                        </div>
                      }
                      fallback={actions}
                    />
                    <h3 className="mt-3 font-serif text-[15px] font-semibold leading-snug line-clamp-2">
                      {novel.title}
                    </h3>
                    <p className="mt-0.5 text-xs text-lamp-muted line-clamp-1">
                      {novel.author ?? `${novel.chapterCount ?? "?"} chapters`}
                    </p>
                    {Object.keys(analysis).length > 0 && (
                      <AnalysisBadge
                        entry={analysis[novel.id ?? ""] ?? analysis[id]}
                        chapterCount={novel.chapterCount}
                      />
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};

export default NovelsPage;
