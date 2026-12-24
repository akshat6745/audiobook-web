import { useEffect, useState } from "react";
import { AiStatus, fetchAiStatus } from "./api";
import { isTransient } from "../utils/retry";

const NOTHING: AiStatus = { features: [], plan: "free", askDailyLimit: null, freeAsksLeft: null };

// One answered /ai/status call per page load.
let statusOnce: Promise<AiStatus> | null = null;
let session = 0; // changes on reset, so nobody asks again for an account that left

/** Asks until the server answers: one failed check must not hide Ask until a reload. */
const load = async (): Promise<AiStatus> => {
  const mine = session;
  for (let wait = 3000; ; wait = Math.min(wait * 2, 300_000)) {
    try {
      return await fetchAiStatus();
    } catch (err) {
      if (!isTransient(err)) return NOTHING; // e.g. a server without AI
      await new Promise((r) => setTimeout(r, wait));
      if (mine !== session) return NOTHING;
    }
  }
};

export const aiStatus = () => (statusOnce ??= load());

export const aiFeatures = () => aiStatus().then((s) => s.features);

/** Exposed for tests. */
export const resetAiFeatures = () => {
  session++;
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
