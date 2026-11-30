import React, { createContext, useContext, useEffect, useState } from "react";

/**
 * Motion effects under test. Each can be switched off from the dev panel
 * (local `npm start` only) to compare with and without. All of them fall back
 * to a static layout when the OS asks for reduced motion.
 */
export type FxName = "liquidReveal" | "cylinder" | "flip" | "inkReveal";

export const FX_LABELS: Record<FxName, string> = {
  liquidReveal: "Liquid cursor reveal (library header)",
  cylinder: "Cylinder carousel (continue listening)",
  flip: "3D cover flip (library grid)",
  inkReveal: "Clip/ink reveal (narrated paragraph)",
};

type FxState = Record<FxName, boolean>;
const ALL_ON: FxState = { liquidReveal: true, cylinder: true, flip: true, inkReveal: true };
const STORAGE_KEY = "fx_lab";

const FxContext = createContext<{
  fx: FxState;
  reducedMotion: boolean;
  set: (name: FxName, on: boolean) => void;
}>({ fx: ALL_ON, reducedMotion: false, set: () => undefined });

export const useReducedMotion = () => {
  const query = "(prefers-reduced-motion: reduce)";
  const [reduced, setReduced] = useState(
    () => typeof window !== "undefined" && window.matchMedia?.(query).matches
  );
  useEffect(() => {
    const mq = window.matchMedia?.(query);
    if (!mq) return;
    const onChange = () => setReduced(mq.matches);
    mq.addEventListener?.("change", onChange);
    return () => mq.removeEventListener?.("change", onChange);
  }, []);
  return !!reduced;
};

export const FxProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const reducedMotion = useReducedMotion();
  const [fx, setFx] = useState<FxState>(() => {
    try {
      return { ...ALL_ON, ...JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}") };
    } catch {
      return ALL_ON;
    }
  });
  const set = (name: FxName, on: boolean) =>
    setFx((prev) => {
      const next = { ...prev, [name]: on };
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        /* private mode */
      }
      return next;
    });
  return (
    <FxContext.Provider value={{ fx, reducedMotion, set }}>
      {children}
      {process.env.NODE_ENV === "development" && <FxPanel />}
    </FxContext.Provider>
  );
};

/** Is this effect on (and is motion allowed)? */
export const useFx = (name: FxName) => {
  const { fx, reducedMotion } = useContext(FxContext);
  return fx[name] && !reducedMotion;
};

const FxPanel: React.FC = () => {
  const { fx, set, reducedMotion } = useContext(FxContext);
  const [open, setOpen] = useState(false);
  return (
    <div className="fixed bottom-4 left-4 z-[100] text-sm">
      {open && (
        <div className="mb-2 w-72 rounded-xl border border-lamp-outline bg-lamp-surface/95 p-3 shadow-2xl backdrop-blur">
          <p className="mb-2 text-[11px] font-semibold tracking-[0.14em] text-lamp-muted">
            EFFECTS LAB · LOCAL ONLY
          </p>
          {(Object.keys(FX_LABELS) as FxName[]).map((name) => (
            <label key={name} className="flex cursor-pointer items-center gap-2 py-1 text-lamp-text">
              <input
                type="checkbox"
                className="accent-[#E8B66B]"
                checked={fx[name]}
                onChange={(e) => set(name, e.target.checked)}
              />
              {FX_LABELS[name]}
            </label>
          ))}
          {reducedMotion && (
            <p className="mt-2 text-xs text-lamp-accent">
              Your OS has “reduce motion” on, so every effect shows its static version.
            </p>
          )}
        </div>
      )}
      <button
        onClick={() => setOpen((o) => !o)}
        className="rounded-full border border-lamp-outline bg-lamp-surface px-3 py-1.5 text-lamp-muted hover:text-lamp-text"
      >
        ✦ Effects
      </button>
    </div>
  );
};
