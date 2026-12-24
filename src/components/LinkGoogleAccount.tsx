import React, { useEffect, useState } from "react";
import { fetchMe, linkGoogleAccount } from "../services/api";
import { getCurrentUsername } from "../utils/config";
import { GOOGLE_CLIENT_ID } from "../services/googleIdentity";
import GoogleButton from "./GoogleButton";
import ModalBox from "./ModalBox";

/**
 * Lets a signed-in password account add Google as a second way in.
 *
 * The request carries the user's access token (proving they own this
 * account) plus a Google ID token (proving they own the Google account);
 * the backend needs both. Linking never changes who is signed in.
 */
// Per signed-in user, for this page load: whether Google is already linked.
// Asked of the server (not stored), so it's right after linking on another
// device too.
const linkedByUser = new Map<string, boolean>();

const LinkGoogleAccount: React.FC = () => {
  const username = getCurrentUsername() ?? "";
  const [linked, setLinked] = useState<boolean | null>(
    linkedByUser.get(username) ?? null
  );
  useEffect(() => {
    if (!username || linkedByUser.has(username)) return;
    let cancelled = false;
    fetchMe()
      .then((me) => {
        linkedByUser.set(username, !!me.googleLinked);
        if (!cancelled) setLinked(!!me.googleLinked);
      })
      // Older backend without /user/me: keep offering the button.
      .catch(() => !cancelled && setLinked(false));
    return () => {
      cancelled = true;
    };
  }, [username]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(
    null
  );

  // No Google client configured for this build: offer nothing to click.
  if (!GOOGLE_CLIENT_ID) return null;
  // Already linked (and not mid-way through the success dialog): no button.
  if (linked && !open) {
    return (
      <p className="flex items-center gap-2 px-2 py-2 text-sm text-lamp-muted">
        <span aria-hidden className="text-lamp-success">✓</span> Google linked
      </p>
    );
  }
  // Still asking the server: don't flash a button that may disappear.
  if (linked === null) return null;

  const handleCredential = async (idToken: string) => {
    setBusy(true);
    setResult(null);
    try {
      const response = await linkGoogleAccount(idToken);
      if (!response?.linked) {
        throw new Error("Couldn't link your Google account");
      }
      linkedByUser.set(username, true);
      setLinked(true);
      setResult({
        ok: true,
        message: response.email
          ? `Linked ${response.email}. You can now sign in with Google.`
          : "Google account linked. You can now sign in with Google.",
      });
    } catch (err) {
      // The api interceptor turns the backend's `detail` (e.g. "That Google
      // account is already linked to another account") into the message.
      setResult({
        ok: false,
        message: err instanceof Error ? err.message : "Couldn't link your Google account",
      });
    } finally {
      setBusy(false);
    }
  };

  const close = () => {
    setOpen(false);
    setResult(null);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="w-full rounded-lg px-2 py-2 text-left text-sm text-lamp-text hover:bg-white/5"
      >
        Link Google
      </button>

      {open && (
        <ModalBox
          onClose={close}
          aria-labelledby="link-google-title"
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-4"
          onClick={close}
        >
          <div
            className="glass-dark w-full max-w-sm rounded-2xl border border-slate-700/50 p-6 space-y-4 shadow-glow-lg"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id="link-google-title" className="text-xl font-bold text-white">
              Link your Google account
            </h2>
            <p className="text-sm text-slate-300">
              Afterwards you can sign in with Google or with your username and
              password — both reach this same library.
            </p>

            {busy ? (
              <p className="text-sm text-slate-300 text-center">Linking…</p>
            ) : (
              !result?.ok && <GoogleButton onCredential={handleCredential} />
            )}

            {result && (
              <p
                role="status"
                className={`text-sm ${result.ok ? "text-emerald-300" : "text-red-300"}`}
              >
                {result.message}
              </p>
            )}

            <div className="text-right">
              <button
                type="button"
                onClick={close}
                className="text-sm text-primary-400 hover:text-primary-300"
              >
                {result?.ok ? "Done" : "Cancel"}
              </button>
            </div>
          </div>
        </ModalBox>
      )}
    </>
  );
};

export default LinkGoogleAccount;
