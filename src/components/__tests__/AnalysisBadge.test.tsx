import React from "react";
import { render, screen } from "@testing-library/react";
import AnalysisBadge, { analysisState } from "../AnalysisBadge";

describe("analysisState", () => {
  it("tells done, running, partial and not started apart", () => {
    expect(analysisState(undefined, 40)).toBe("none");
    expect(analysisState({ analysed: 0, active: 0 }, 40)).toBe("none");
    expect(analysisState({ analysed: 12, active: 0 }, 40)).toBe("partial");
    expect(analysisState({ analysed: 94, active: 0 }, 95)).toBe("done"); // a blank page left out
    expect(analysisState({ analysed: 12, active: 28 }, 40)).toBe("running");
    expect(analysisState({ analysed: 3, active: 0 }, null)).toBe("done");
  });
});

describe("AnalysisBadge", () => {
  it("shows progress while a book is being analysed", () => {
    render(<AnalysisBadge entry={{ analysed: 85, active: 62 }} chapterCount={147} />);
    expect(screen.getByTestId("analysis-badge").textContent).toContain("Analysing · 85/147");
  });

  it("says when a book has no analysis", () => {
    render(<AnalysisBadge chapterCount={27} />);
    expect(screen.getByTestId("analysis-badge").textContent).toContain("Not analysed");
  });
});
