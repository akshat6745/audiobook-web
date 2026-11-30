import React, { useEffect, useRef } from "react";
import { useFx } from "./fx";

/**
 * Liquid cursor reveal: the text is set twice. The base copy is dim; the
 * lit copy (lamplight) is masked by three radial blobs that chase the cursor
 * on springs of different stiffness, so the light pools and stretches like a
 * liquid. With no pointer (touch, idle) the light drifts slowly on its own.
 * Writes CSS variables from one rAF loop — no React re-renders.
 */
const SPRINGS = [
  { k: 0.16, r: 150 }, // lead
  { k: 0.08, r: 110 },
  { k: 0.045, r: 80 }, // tail
];

const LiquidReveal: React.FC<{
  children: React.ReactNode;
  className?: string;
  as?: keyof JSX.IntrinsicElements;
}> = ({ children, className = "", as: Tag = "div" }) => {
  const on = useFx("liquidReveal");
  const ref = useRef<HTMLElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!on || !el) return;
    let target: { x: number; y: number } | null = null;
    const pts = SPRINGS.map(() => ({ x: -999, y: -999 }));
    let raf = 0;
    let t0 = performance.now();

    let visible = false;
    // The idle sway runs for a while after load / after the cursor leaves,
    // then the light rests and the loop stops (no CPU on an idle page).
    const IDLE_SWAY_MS = 6000;
    let lastActive = performance.now();
    const onMove = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      target = { x: e.clientX - r.left, y: e.clientY - r.top };
      lastActive = performance.now();
      if (visible && !raf) raf = requestAnimationFrame(tick);
    };
    const onLeave = () => {
      target = null;
      lastActive = performance.now();
    };

    const tick = (now: number) => {
      if (!visible || (!target && now - lastActive > IDLE_SWAY_MS)) {
        raf = 0;
        return; // resumed by the observer or the pointer
      }
      const r = el.getBoundingClientRect();
      // Idle: a slow lamp sway across the text.
      const t = (now - t0) / 1000;
      const goal = target ?? {
        x: r.width * (0.5 + 0.38 * Math.sin(t * 0.45)),
        y: r.height * (0.5 + 0.25 * Math.sin(t * 0.8)),
      };
      SPRINGS.forEach((s, i) => {
        const p = pts[i];
        if (p.x < -900) {
          p.x = goal.x;
          p.y = goal.y;
        }
        p.x += (goal.x - p.x) * s.k;
        p.y += (goal.y - p.y) * s.k;
        el.style.setProperty(`--lx${i}`, `${p.x.toFixed(1)}px`);
        el.style.setProperty(`--ly${i}`, `${p.y.toFixed(1)}px`);
      });
      raf = requestAnimationFrame(tick);
    };

    // Only run while the heading is on screen (rAF already stops in
    // background tabs).
    const io = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible && !raf) raf = requestAnimationFrame(tick);
    });
    io.observe(el);
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerleave", onLeave);
    return () => {
      io.disconnect();
      cancelAnimationFrame(raf);
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerleave", onLeave);
      t0 = 0;
    };
  }, [on]);

  const Comp = Tag as any;
  if (!on) {
    return <Comp className={`${className} text-lamp-text`}>{children}</Comp>;
  }
  const mask = SPRINGS.map(
    (s, i) =>
      `radial-gradient(${s.r}px circle at var(--lx${i}) var(--ly${i}), #000 35%, transparent 72%)`
  ).join(", ");
  return (
    <Comp ref={ref} className={`relative ${className}`}>
      <span className="text-lamp-text/25" aria-hidden="false">
        {children}
      </span>
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 text-transparent"
        style={{
          backgroundImage:
            "linear-gradient(100deg, #F6D49A 0%, #E8B66B 45%, #E09A6E 100%)",
          WebkitBackgroundClip: "text",
          backgroundClip: "text",
          WebkitMaskImage: mask,
          maskImage: mask,
          filter: "drop-shadow(0 0 18px rgba(232,182,107,0.35))",
        }}
      >
        {children}
      </span>
    </Comp>
  );
};

export default LiquidReveal;
