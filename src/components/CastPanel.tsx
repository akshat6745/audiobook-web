import React, { useEffect, useMemo, useState } from "react";
import { CastMember, fetchCast } from "../services/api";

/** Loads the cast known before the reader's chapter; refetches when it changes. */
export const useCast = (novelName: string | undefined, chapter: number | undefined, on: boolean) => {
  const [cast, setCast] = useState<CastMember[] | null>(null);
  useEffect(() => {
    let live = true;
    setCast(null);
    if (novelName && on) fetchCast(novelName).then((c) => live && setCast(c));
    return () => {
      live = false;
    };
  }, [novelName, chapter, on]);
  return cast;
};

const SEARCH_FROM = 10;

interface CastPanelProps {
  cast: CastMember[];
}

/**
 * "Characters so far": who the reader has met before this chapter and what
 * the story has said about them. Tap a name for the details.
 */
const CastPanel: React.FC<CastPanelProps> = ({ cast }) => {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<string | null>(null);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return cast;
    return cast.filter((c) =>
      [c.name, c.role, ...c.aliases].some((s) => s.toLowerCase().includes(q))
    );
  }, [cast, query]);

  return (
    <section
      aria-label="Characters so far"
      className="flex h-full min-h-0 flex-col rounded-2xl border border-lamp-outline bg-lamp-surface/80 text-left"
    >
      <header className="px-5 pb-3 pt-4">
        <p className="text-[11px] font-semibold tracking-[0.18em] text-lamp-muted">CHARACTERS</p>
        <p className="mt-1 font-serif text-lg font-semibold text-lamp-primary">Who you've met</p>
        <p className="mt-0.5 text-xs text-lamp-muted">Up to the start of this chapter. No spoilers.</p>
        {cast.length >= SEARCH_FROM && (
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Find a character"
            aria-label="Find a character"
            className="mt-3 w-full rounded-full border border-lamp-outline bg-lamp-bg px-4 py-1.5 text-sm text-lamp-text placeholder:text-lamp-muted focus:border-lamp-primary/60 focus:outline-none"
          />
        )}
      </header>

      <ul className="min-h-0 flex-1 overflow-y-auto border-t border-lamp-outline px-3 py-2">
        {shown.map((c) => {
          const expanded = open === c.name;
          const details = c.facts.length > 0 || c.aliases.length > 0 || !!c.firstChapterLabel;
          return (
            <li key={c.name} className="border-b border-lamp-outline/50 last:border-b-0">
              <button
                onClick={() => setOpen(expanded ? null : c.name)}
                aria-expanded={expanded}
                disabled={!details}
                className="flex w-full items-baseline justify-between gap-3 rounded-lg px-2 py-2.5 text-left hover:bg-lamp-card/60 disabled:cursor-default disabled:hover:bg-transparent"
              >
                <span className="min-w-0">
                  <span className="block font-serif text-[15px] font-semibold text-lamp-text">{c.name}</span>
                  {c.role && <span className="block text-xs text-lamp-muted">{c.role}</span>}
                </span>
                {details && (
                  <span aria-hidden className="shrink-0 text-xs text-lamp-muted">
                    {expanded ? "▴" : "▾"}
                  </span>
                )}
              </button>
              {expanded && (
                <div className="space-y-2 px-2 pb-3">
                  {c.aliases.length > 0 && (
                    <p className="text-xs text-lamp-muted">Also called {c.aliases.join(", ")}</p>
                  )}
                  {c.facts.length > 0 && (
                    <ul className="space-y-1">
                      {c.facts.map((f, i) => (
                        <li key={i} className="font-serif text-sm leading-relaxed text-lamp-text/85">
                          {f}
                        </li>
                      ))}
                    </ul>
                  )}
                  {c.firstChapterLabel && (
                    <p className="text-[11px] text-lamp-primary/80">First met in {c.firstChapterLabel}</p>
                  )}
                </div>
              )}
            </li>
          );
        })}
        {shown.length === 0 && (
          <li className="px-2 py-4 text-sm text-lamp-muted">No one by that name yet.</li>
        )}
      </ul>
    </section>
  );
};

export default CastPanel;
