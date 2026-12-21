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

/** True when Ask is on but this account's plan has no questions (Pro-only). */
export const useAskNeedsPro = (): boolean => {
  const [needs, setNeeds] = useState(false);
  useEffect(() => {
    let live = true;
    aiStatus().then((s) => live && setNeeds(s.askDailyLimit === 0));
    return () => {
      live = false;
    };
  }, []);
  return needs;
};
