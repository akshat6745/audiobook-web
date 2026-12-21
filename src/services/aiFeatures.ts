import { useEffect, useState } from "react";
import { AiStatus, fetchAiStatus } from "./api";

// One /ai/status call per page load.
let statusOnce: Promise<AiStatus> | null = null;

export const aiStatus = () => (statusOnce ??= fetchAiStatus());

export const aiFeatures = () => aiStatus().then((s) => s.features);

/** Exposed for tests. */
export const resetAiFeatures = () => {
  statusOnce = null;
};

/** Whether the server has switched an AI feature on (false until known). */
export const useAiFeature = (feature: string): boolean => {
  const [on, setOn] = useState(false);
  useEffect(() => {
    let live = true;
    aiFeatures().then((f) => live && setOn(f.includes(feature)));
    return () => {
      live = false;
    };
  }, [feature]);
  return on;
};

export interface AskAllowance {
  needsPro: boolean; // no questions left on this plan: Ask is shown as a Pro feature
  freeLeft: number | null; // free accounts: free questions left today; null on Pro
}

/** This account's questions: Pro-only plans and spent free questions both need Pro. */
export const useAskAllowance = (): AskAllowance => {
  const [allowance, setAllowance] = useState<AskAllowance>({ needsPro: false, freeLeft: null });
  useEffect(() => {
    let live = true;
    aiStatus().then((s) => {
      const freeLeft = s.plan === "pro" || s.askDailyLimit === 0 ? null : s.freeAsksLeft ?? null;
      live && setAllowance({ needsPro: s.askDailyLimit === 0 || freeLeft === 0, freeLeft });
    });
    return () => {
      live = false;
    };
  }, []);
  return allowance;
};
