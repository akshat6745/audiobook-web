import React from "react";
import { AiAnalysisEntry } from "../services/api";

export type AnalysisState = "done" | "running" | "partial" | "none";

// A book counts as analysed when nearly every chapter has analysis: a few
// chapters (a blank title page) can be left out without hurting anything.
const DONE_SHARE = 0.95;

export const analysisState = (
  entry: AiAnalysisEntry | undefined,
  chapterCount: number | null
): AnalysisState => {
  if (entry?.active) return "running";
  const analysed = entry?.analysed ?? 0;
  if (!analysed) return "none";
  if (!chapterCount || analysed >= chapterCount * DONE_SHARE) return "done";
  return "partial";
};

const LOOK: Record<AnalysisState, { dot: string; label: string }> = {
  done: { dot: "bg-emerald-400", label: "Analysed" },
  running: { dot: "bg-amber-400 animate-pulse", label: "Analysing" },
  partial: { dot: "bg-sky-400", label: "Partly analysed" },
  none: { dot: "bg-lamp-outline", label: "Not analysed" },
};

/** Small line under a book card: whether the AI analysis is done, running or missing. */
const AnalysisBadge: React.FC<{ entry?: AiAnalysisEntry; chapterCount: number | null }> = ({
  entry,
  chapterCount,
}) => {
  const state = analysisState(entry, chapterCount);
  const { dot, label } = LOOK[state];
  const count =
    state === "running" || state === "partial"
      ? ` · ${entry?.analysed ?? 0}/${chapterCount ?? "?"}`
      : "";
  return (
    <p
      className="mt-1 flex items-center gap-1.5 text-[11px] text-lamp-muted"
      title={`${entry?.analysed ?? 0} of ${chapterCount ?? "?"} chapters analysed` +
        (entry?.active ? `, ${entry.active} in progress` : "")}
      data-testid="analysis-badge"
    >
      <span className={`inline-block h-1.5 w-1.5 rounded-full ${dot}`} aria-hidden />
      {label}
      {count}
    </p>
  );
};

export default AnalysisBadge;
