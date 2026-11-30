import React, { useCallback, useEffect, useRef, useState } from "react";
import { useFx } from "./fx";

export interface CylinderItem {
  key: string;
  render: (isFront: boolean) => React.ReactNode;
}

const CARD_W = 168;
const MIN_SLOTS = 8; // fewer books → an arc instead of a sparse ring

/**
 * Cylinder carousel: items on a ring around the Y axis. Drag (with momentum
 * and snap), horizontal wheel/trackpad, ←/→ keys, or click a side item to
 * bring it to the front. `onFrontChange` reports the front item so the page
 * can show its details flat, outside the 3D scene (readable, accessible).
 * Reduced motion / effect off → a plain horizontal row.
 */
const CylinderCarousel: React.FC<{
  items: CylinderItem[];
  onFrontChange: (index: number) => void;
  onOpenFront: () => void;
}> = ({ items, onFrontChange, onOpenFront }) => {
  const on = useFx("cylinder");
  const n = items.length;
  const slots = Math.max(n, MIN_SLOTS);
  const step = 360 / slots;
  const wraps = n >= MIN_SLOTS;
  const radius = Math.round(CARD_W / 2 / Math.tan(Math.PI / slots)) + 28;

  const ringRef = useRef<HTMLDivElement>(null);
  const cardRefs = useRef<(HTMLDivElement | null)[]>([]);
  const angle = useRef(0); // degrees; item i is at i*step, front when angle = -i*step
  const velocity = useRef(0);
  const target = useRef<number | null>(0);
  const dragging = useRef<{ x: number; a: number; moved: boolean } | null>(null);
  const [front, setFront] = useState(0);
  const frontRef = useRef(0);

  const clamp = useCallback(
    (a: number) => (wraps ? a : Math.min(0, Math.max(-(n - 1) * step, a))),
    [wraps, n, step]
  );
  const indexAt = useCallback(
    (a: number) => {
      const i = Math.round(-a / step);
      return ((i % n) + n) % n;
    },
    [n, step]
  );

  const goTo = useCallback(
    (i: number) => {
      // Shortest way round on a full ring.
      const cur = angle.current;
      let goal = -i * step;
      if (wraps) {
        const full = 360;
        while (goal - cur > full / 2) goal -= full;
        while (cur - goal > full / 2) goal += full;
      }
      target.current = clamp(goal);
      velocity.current = 0;
      wakeRef.current();
    },
    [step, wraps, clamp]
  );

  // The loop sleeps once the ring has settled (or is off screen) and is woken
  // by any interaction, so an idle page costs no CPU.
  const wakeRef = useRef<() => void>(() => undefined);
  const wake = () => wakeRef.current();

  useEffect(() => {
    if (!on || n === 0) return;
    let raf = 0;
    let visible = true;
    let lastWritten = NaN;
    const tick = () => {
      raf = 0;
      if (!dragging.current) {
        if (target.current != null) {
          angle.current += (target.current - angle.current) * 0.14;
          if (Math.abs(target.current - angle.current) < 0.05) {
            angle.current = target.current;
          }
        } else {
          // Momentum, then snap.
          angle.current = clamp(angle.current + velocity.current);
          velocity.current *= 0.92;
          if (Math.abs(velocity.current) < 0.15) {
            target.current = clamp(Math.round(angle.current / step) * step);
          }
        }
      }
      const a = angle.current;
      const settled =
        !dragging.current &&
        target.current != null &&
        angle.current === target.current;
      if (a === lastWritten && settled) return; // sleep
      lastWritten = a;
      if (ringRef.current) {
        ringRef.current.style.transform = `translateZ(${-radius}px) rotateY(${a}deg)`;
      }
      cardRefs.current.forEach((el, i) => {
        if (!el) return;
        let d = (i * step + a) % 360;
        if (d > 180) d -= 360;
        if (d < -180) d += 360;
        const t = Math.min(1, Math.abs(d) / 100);
        el.style.opacity = String(1 - t * 0.8);
        el.style.filter = `brightness(${1 - t * 0.55})`;
        el.style.pointerEvents = Math.abs(d) > 100 ? "none" : "auto";
      });
      const f = indexAt(a);
      if (f !== frontRef.current) {
        frontRef.current = f;
        setFront(f);
      }
      if (visible) raf = requestAnimationFrame(tick);
    };
    wakeRef.current = () => {
      if (!raf && visible) raf = requestAnimationFrame(tick);
    };
    const io = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      wakeRef.current();
    });
    if (ringRef.current?.parentElement) io.observe(ringRef.current.parentElement);
    raf = requestAnimationFrame(tick);
    return () => {
      io.disconnect();
      cancelAnimationFrame(raf);
      wakeRef.current = () => undefined;
    };
  }, [on, n, step, radius, clamp, indexAt]);

  useEffect(() => {
    onFrontChange(front);
  }, [front, onFrontChange]);

  if (n === 0) return null;

  if (!on) {
    return (
      <div className="flex gap-4 overflow-x-auto pb-2" role="list">
        {items.map((it, i) => (
          <button
            key={it.key}
            role="listitem"
            className={`shrink-0 rounded-lg ring-offset-2 ring-offset-lamp-bg ${i === front ? "ring-2 ring-lamp-primary" : ""}`}
            style={{ width: 120 }}
            onClick={() => (i === front ? onOpenFront() : setFront(i))}
          >
            {it.render(i === front)}
          </button>
        ))}
      </div>
    );
  }

  const onPointerDown = (e: React.PointerEvent) => {
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragging.current = { x: e.clientX, a: angle.current, moved: false };
    target.current = null;
    velocity.current = 0;
    wake();
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const d = dragging.current;
    if (!d) return;
    const dx = e.clientX - d.x;
    if (Math.abs(dx) > 4) d.moved = true;
    const next = clamp(d.a + dx * 0.35);
    velocity.current = next - angle.current;
    angle.current = next;
    wake();
  };
  const onPointerUp = (e: React.PointerEvent) => {
    const d = dragging.current;
    dragging.current = null;
    if (d && !d.moved) {
      // A click. Pointer capture retargets events to the ring, so find the
      // card geometrically.
      const hit = document
        .elementFromPoint(e.clientX, e.clientY)
        ?.closest("[data-cyl-idx]") as HTMLElement | null;
      const i = hit ? Number(hit.dataset.cylIdx) : -1;
      if (i === frontRef.current) {
        target.current = clamp(Math.round(angle.current / step) * step);
        onOpenFront();
      } else if (i >= 0) {
        goTo(i);
      } else {
        target.current = clamp(Math.round(angle.current / step) * step);
      }
    } else {
      target.current = null; // momentum → snap
    }
    wake();
  };
  const onWheel = (e: React.WheelEvent) => {
    if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return; // keep page scroll
    target.current = null;
    velocity.current = clamp(angle.current - e.deltaX * 0.08) - angle.current;
    wake();
  };
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowRight") goTo(Math.min(wraps ? front + 1 : n - 1, front + 1) % n);
    else if (e.key === "ArrowLeft") goTo(wraps ? (front - 1 + n) % n : Math.max(0, front - 1));
    else if (e.key === "Enter") onOpenFront();
    else return;
    e.preventDefault();
  };

  return (
    <div
      className="relative mx-auto select-none outline-none focus-visible:ring-2 focus-visible:ring-lamp-primary/60 rounded-2xl"
      style={{ height: CARD_W * 1.5 + 40, perspective: 1100, touchAction: "pan-y" }}
      tabIndex={0}
      role="listbox"
      aria-label="Continue listening — use arrow keys to turn, Enter to open"
      aria-activedescendant={`cyl-${items[front]?.key}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onWheel={onWheel}
      onKeyDown={onKeyDown}
    >
      <div
        ref={ringRef}
        className="absolute left-1/2 top-5"
        style={{
          width: CARD_W,
          marginLeft: -CARD_W / 2,
          transformStyle: "preserve-3d",
          cursor: "grab",
        }}
      >
        {items.map((it, i) => (
          <div
            key={it.key}
            id={`cyl-${it.key}`}
            role="option"
            aria-selected={i === front}
            ref={(el) => {
              cardRefs.current[i] = el;
            }}
            className="absolute left-0 top-0"
            style={{
              width: CARD_W,
              transform: `rotateY(${i * step}deg) translateZ(${radius}px)`,
              backfaceVisibility: "hidden",
            }}
            data-cyl-idx={i}
          >
            {it.render(i === front)}
          </div>
        ))}
      </div>
      {/* Floor reflection of the lamp */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 bottom-0 mx-auto h-10 w-2/3 rounded-[100%] blur-2xl"
        style={{ background: "radial-gradient(closest-side, rgba(232,182,107,0.22), transparent)" }}
      />
    </div>
  );
};

export default CylinderCarousel;
