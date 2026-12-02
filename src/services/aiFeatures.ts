import { useEffect, useState } from "react";
import { fetchAiFeatures } from "./api";

// One /ai/status call per page load.
let featuresOnce: Promise<string[]> | null = null;

export const aiFeatures = () => (featuresOnce ??= fetchAiFeatures());

/** Exposed for tests. */
export const resetAiFeatures = () => {
  featuresOnce = null;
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
