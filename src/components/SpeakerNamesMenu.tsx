import React, { useEffect, useRef, useState } from "react";

interface SpeakerNamesMenuProps {
  on: boolean;
  onChange: (on: boolean) => void;
}

/** Header button with the switch for the names under paragraphs, and what to
    know about them (kept out of the book's own text). */
const SpeakerNamesMenu: React.FC<SpeakerNamesMenuProps> = ({ on, onChange }) => {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      root.current?.querySelector("button")?.focus();
    };
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className="sm:relative" ref={root}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="Speaker names"
        aria-expanded={open}
        title="Speaker names"
        className={`flex rounded-lg border border-lamp-outline p-2 sm:p-2.5 transition-colors focus-ring hover:border-lamp-primary/60 ${
          on ? "text-lamp-text" : "text-lamp-muted"
        }`}
      >
        <svg className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z"
          />
        </svg>
      </button>
      {open && (
        <div className="absolute inset-x-4 top-full z-50 mt-2 sm:left-auto sm:right-0 sm:w-72 rounded-xl border border-lamp-outline bg-lamp-surface p-4 shadow-xl">
          <label className="flex cursor-pointer items-center justify-between gap-3 text-sm font-medium text-lamp-text">
            Speaker names
            <input
              type="checkbox"
              role="switch"
              checked={on}
              onChange={(e) => onChange(e.target.checked)}
              className="peer sr-only"
            />
            <span
              aria-hidden="true"
              className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${
                on ? "bg-lamp-primary" : "bg-lamp-outline"
              } after:absolute after:left-0.5 after:top-0.5 after:h-4 after:w-4 after:rounded-full after:bg-lamp-text after:transition-transform ${
                on ? "after:translate-x-4" : ""
              } peer-focus-visible:ring-2 peer-focus-visible:ring-lamp-primary/60`}
            />
          </label>
          <p className="mt-2 text-xs leading-5 text-lamp-muted">
            Shows who is speaking under a paragraph. The names come from AI and can be wrong. They
            may also give away someone in disguise, or a full name the book has not revealed yet.
          </p>
        </div>
      )}
    </div>
  );
};

export default SpeakerNamesMenu;
