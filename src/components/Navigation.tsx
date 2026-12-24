import React, { useState, useEffect, useRef } from "react";
import { Link, useNavigate } from "react-router-dom";
import { getCurrentUsername, clearUserSession } from "../utils/config";
import { forgetGoogleSelection } from "../services/googleIdentity";
import { progressSync } from "../services/progressSync";
import { resetAiFeatures } from "../services/aiFeatures";
import FeedbackButton from "./FeedbackButton";
import LinkGoogleAccount from "./LinkGoogleAccount";

const Navigation: React.FC = () => {
  const navigate = useNavigate();
  const username = getCurrentUsername();
  const [isScrolled, setIsScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 20);
    };

    window.addEventListener("scroll", handleScroll);
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  const accountButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setMenuOpen(false);
      accountButton.current?.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [menuOpen]);

  const handleLogout = () => {
    progressSync.endSession();
    resetAiFeatures(); // the plan and free questions belong to this account
    clearUserSession();
    // Otherwise Google may silently pick the same account on the next sign-in.
    forgetGoogleSelection();
    navigate("/login");
  };


  return (
    <nav
      className={`fixed inset-x-0 top-0 z-50 transition-colors duration-300 ${
        isScrolled ? "border-b border-lamp-outline bg-lamp-bg/85 backdrop-blur" : "bg-transparent"
      }`}
    >
      <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-4 sm:px-8">
        <Link to="/novels" className="group flex items-center gap-2.5">
          <span
            aria-hidden
            className="h-2.5 w-2.5 rounded-full bg-lamp-primary shadow-[0_0_14px_3px_rgba(232,182,107,0.45)] transition-shadow group-hover:shadow-[0_0_20px_6px_rgba(232,182,107,0.55)]"
          />
          <span className="font-serif text-lg font-semibold tracking-tight text-lamp-text">
            Speaking Books
          </span>
        </Link>

        {username && (
          <div className="flex items-center gap-3">
          <FeedbackButton />
          <div className="relative">
            <button
              ref={accountButton}
              onClick={() => setMenuOpen((o) => !o)}
              aria-expanded={menuOpen}
              aria-haspopup="menu"
              aria-label="Account"
              className="flex h-9 w-9 items-center justify-center rounded-full border border-lamp-outline bg-lamp-surface font-semibold text-lamp-primary hover:border-lamp-primary/60"
            >
              {username.charAt(0).toUpperCase()}
            </button>
            {menuOpen && (
              <>
                <div className="fixed inset-0" onClick={() => setMenuOpen(false)} />
                <div
                  role="menu"
                  className="absolute right-0 mt-2 w-64 rounded-xl border border-lamp-outline bg-lamp-surface p-2 shadow-2xl"
                >
                  <p className="px-3 pb-2 pt-1 text-[11px] font-semibold tracking-[0.14em] text-lamp-muted">
                    SIGNED IN AS
                  </p>
                  <p className="truncate px-3 pb-3 text-sm text-lamp-text">{username}</p>
                  <div className="border-t border-lamp-outline px-1 pt-2">
                    <LinkGoogleAccount />
                  </div>
                  <button
                    role="menuitem"
                    onClick={handleLogout}
                    className="mt-1 w-full rounded-lg px-3 py-2 text-left text-sm text-lamp-text hover:bg-white/5"
                  >
                    Log out
                  </button>
                </div>
              </>
            )}
          </div>
          </div>
        )}
      </div>
    </nav>
  );
};

export default Navigation;
