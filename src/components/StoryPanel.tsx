import React, { useState } from "react";
import AskPanel from "./AskPanel";
import CastPanel from "./CastPanel";
import ModalBox from "./ModalBox";
import { CastMember } from "../services/api";

type Tab = "ask" | "cast";

interface StoryPanelProps {
  novelName: string;
  askOn: boolean;
  cast: CastMember[] | null;
  /** panel: the chapter page's right column. sheet: a button + bottom sheet. */
  variant?: "panel" | "sheet";
  /** Extra classes for the sheet's floating button (position above the player). */
  buttonClassName?: string;
}

/**
 * The reader's companion: "Ask the book" and "Characters so far", as tabs
 * when both are available. Both stay mounted so a conversation survives a
 * look at the cast.
 */
const StoryPanel: React.FC<StoryPanelProps> = ({
  novelName,
  askOn,
  cast,
  variant = "panel",
  buttonClassName = "",
}) => {
  const tabs: Tab[] = [...(askOn ? ["ask" as Tab] : []), ...(cast ? ["cast" as Tab] : [])];
  const [picked, setPicked] = useState<Tab>("ask");
  const [open, setOpen] = useState(false);
  if (tabs.length === 0) return null;
  const tab = tabs.includes(picked) ? picked : tabs[0];

  const body = (
    <div className="flex h-full min-h-0 w-full flex-col gap-2">
      {(tabs.length > 1 || variant === "sheet") && (
        <div className="flex items-center gap-2">
          {tabs.length > 1 && (
            <div role="tablist" className="flex flex-1 rounded-full border border-lamp-outline bg-lamp-surface/80 p-1">
              {tabs.map((t) => (
                <button
                  key={t}
                  role="tab"
                  aria-selected={tab === t}
                  onClick={() => setPicked(t)}
                  className={`flex-1 rounded-full px-3 py-1.5 text-sm font-medium transition-colors ${
                    tab === t ? "bg-lamp-primary text-lamp-onPrimary" : "text-lamp-muted hover:text-lamp-text"
                  }`}
                >
                  {t === "ask" ? "Ask" : "Characters"}
                </button>
              ))}
            </div>
          )}
          {variant === "sheet" && (
            <button
              aria-label="Close"
              onClick={() => setOpen(false)}
              className="ml-auto rounded-full px-3 py-1.5 text-lamp-muted hover:text-lamp-text"
            >
              ✕
            </button>
          )}
        </div>
      )}
      {askOn && (
        <div className={`min-h-0 flex-1 ${tab === "ask" ? "flex flex-col" : "hidden"}`}>
          <AskPanel novelName={novelName} />
        </div>
      )}
      {cast && (
        <div className={`min-h-0 flex-1 ${tab === "cast" ? "flex flex-col" : "hidden"}`}>
          <CastPanel cast={cast} />
        </div>
      )}
    </div>
  );

  if (variant === "panel") return body;

  return (
    <>
      {/* Kept while the sheet is open, so that closing gives it focus back */}
      <button
        onClick={() => setOpen(true)}
        className={`${open ? "invisible " : ""}fixed right-5 z-40 rounded-full bg-lamp-primary px-5 py-3 text-sm font-semibold text-lamp-onPrimary shadow-[0_12px_30px_-8px_rgba(232,182,107,0.45)] ${buttonClassName}`}
      >
        {askOn ? "Ask the book" : "Characters"}
      </button>
      {open && (
        <div className="fixed inset-0 z-[60] flex items-end justify-center">
          <div className="absolute inset-0 bg-black/60" onClick={() => setOpen(false)} />
          <ModalBox
            onClose={() => setOpen(false)}
            aria-label={askOn ? "Ask the book" : "Characters"}
            className="relative flex h-[75vh] w-full max-w-lg flex-col p-3"
          >
            {body}
          </ModalBox>
        </div>
      )}
    </>
  );
};

export default StoryPanel;
