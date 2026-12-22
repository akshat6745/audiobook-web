import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { FeedbackKind, sendFeedback } from "../services/api";

const KINDS: { value: FeedbackKind; label: string }[] = [
  { value: "bug", label: "Something's broken" },
  { value: "idea", label: "Idea" },
  { value: "other", label: "Other" },
];

/** "Feedback" in the top bar: a short message to the owner, sent with the current page. */
const FeedbackButton: React.FC = () => {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<FeedbackKind>("bug");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const close = () => {
    setOpen(false);
    setSent(false);
    setError(null);
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await sendFeedback(kind, message.trim(), window.location.pathname);
      setSent(true);
      setMessage("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't send your feedback");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="rounded-full border border-lamp-outline bg-lamp-surface px-4 py-2 text-sm text-lamp-text hover:border-lamp-primary/60 hover:text-lamp-primary"
      >
        Feedback
      </button>
      {/* On the body: the top bar's blur would otherwise hold a fixed box inside it. */}
      {open && createPortal(
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="feedback-title"
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-4"
          onClick={close}
        >
          <form
            onSubmit={submit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md space-y-4 rounded-2xl border border-lamp-outline bg-lamp-surface p-6 text-left shadow-2xl"
          >
            <h2 id="feedback-title" className="font-serif text-2xl font-semibold text-lamp-text">
              {sent ? "Thank you" : "Send feedback"}
            </h2>
            {sent ? (
              <p role="status" className="text-sm text-lamp-text/85">
                Your message was sent.
              </p>
            ) : (
              <>
                <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="What is it about?">
                  {KINDS.map((k) => (
                    <label
                      key={k.value}
                      className={`cursor-pointer rounded-full border px-3 py-1.5 text-xs focus-within:ring-2 focus-within:ring-lamp-primary/60 ${
                        kind === k.value
                          ? "border-lamp-primary text-lamp-primary"
                          : "border-lamp-outline text-lamp-text/85"
                      }`}
                    >
                      <input
                        type="radio"
                        name="feedback-kind"
                        checked={kind === k.value}
                        onChange={() => setKind(k.value)}
                        className="sr-only"
                      />
                      {k.label}
                    </label>
                  ))}
                </div>
                <textarea
                  autoFocus
                  aria-label="Your feedback"
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  maxLength={2000}
                  rows={5}
                  placeholder="What happened, or what would you like to see?"
                  className="w-full resize-none rounded-xl border border-lamp-outline bg-lamp-bg px-4 py-3 text-sm text-lamp-text placeholder:text-lamp-muted focus:border-lamp-primary/60 focus:outline-none"
                />
                <p className="text-xs text-lamp-muted">
                  Sent with your username and the page you're on.
                </p>
              </>
            )}
            {error && <p role="alert" className="text-sm text-lamp-error">{error}</p>}
            <div className="flex justify-end gap-3">
              <button
                type="button"
                onClick={close}
                className="rounded-full border border-lamp-outline px-4 py-2 text-sm text-lamp-text"
              >
                {sent ? "Close" : "Cancel"}
              </button>
              {!sent && (
                <button
                  type="submit"
                  disabled={busy || !message.trim()}
                  className="rounded-full bg-lamp-primary px-4 py-2 text-sm font-semibold text-lamp-onPrimary disabled:opacity-50"
                >
                  {busy ? "Sending…" : "Send"}
                </button>
              )}
            </div>
          </form>
        </div>,
        document.body
      )}
    </>
  );
};

export default FeedbackButton;
