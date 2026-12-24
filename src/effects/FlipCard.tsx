import React, { useRef, useState } from "react";
import { useFx } from "./fx";

/**
 * 3D product flip for a book: the cover tilts toward the cursor, then turns
 * over on hover / keyboard focus / tap to show details and actions on the
 * back. Effect off → the details sit under the cover, nothing moves.
 */
const FlipCard: React.FC<{
  front: React.ReactNode;
  back: React.ReactNode;
  label: string;
  /** Shown instead of the back when flipping is off (e.g. the actions). */
  fallback?: React.ReactNode;
}> = ({ front, back, label, fallback }) => {
  const on = useFx("flip");
  const [flipped, setFlipped] = useState(false);
  const tiltRef = useRef<HTMLDivElement>(null);
  // Which side was up when a press began: the press itself focuses the cover,
  // which turns it, and the click that follows must not turn it straight back.
  const atPress = useRef<boolean | null>(null);

  if (!on) {
    return (
      <div className="flex flex-col gap-2">
        {front}
        {fallback}
      </div>
    );
  }

  const onMove = (e: React.PointerEvent) => {
    if (e.pointerType !== "mouse" || !tiltRef.current) return;
    const r = tiltRef.current.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5;
    const y = (e.clientY - r.top) / r.height - 0.5;
    tiltRef.current.style.transform = `rotateX(${(-y * 8).toFixed(2)}deg) rotateY(${(x * 10).toFixed(2)}deg)`;
  };
  const resetTilt = () => {
    if (tiltRef.current) tiltRef.current.style.transform = "";
  };

  return (
    <div
      className="group relative"
      style={{ perspective: 1000 }}
      onPointerEnter={(e) => e.pointerType === "mouse" && setFlipped(true)}
      onPointerLeave={(e) => {
        if (e.pointerType === "mouse") setFlipped(false); // a finger always leaves
        resetTilt();
      }}
      onPointerMove={onMove}
      onFocus={() => setFlipped(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setFlipped(false);
      }}
    >
      <div ref={tiltRef} className="transition-transform duration-200 ease-out" style={{ transformStyle: "preserve-3d" }}>
        <div
          className="relative transition-transform duration-[650ms]"
          style={{
            transformStyle: "preserve-3d",
            transform: flipped ? "rotateY(180deg)" : "rotateY(0deg)",
            transitionTimingFunction: "cubic-bezier(.2,.75,.25,1.15)",
          }}
        >
          <button
            type="button"
            aria-label={`${label}: show details`}
            className="block w-full text-left"
            style={{ backfaceVisibility: "hidden" }}
            onPointerDown={() => {
              atPress.current = flipped;
            }}
            onClick={() => {
              setFlipped(!(atPress.current ?? flipped));
              atPress.current = null;
            }}
          >
            {front}
          </button>
          <div
            className="absolute inset-0 overflow-hidden rounded-md border border-lamp-outline bg-lamp-card"
            style={{ backfaceVisibility: "hidden", transform: "rotateY(180deg)" }}
          >
            {back}
          </div>
        </div>
      </div>
      {/* Shadow that stretches as the book turns */}
      <div
        aria-hidden
        className="pointer-events-none mx-auto -mt-1 h-3 rounded-[100%] bg-black/50 blur-md transition-all duration-[650ms]"
        style={{ width: flipped ? "40%" : "85%" }}
      />
    </div>
  );
};

export default FlipCard;
