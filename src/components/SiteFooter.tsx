import React from "react";
import { Link } from "react-router-dom";
import { API_BASE_URL } from "../services/api";

const link = "underline-offset-4 hover:text-lamp-primary hover:underline";

const SiteFooter: React.FC = () => (
  <footer className="mt-16 border-t border-lamp-outline pt-6 text-center text-xs leading-relaxed text-lamp-muted">
    <p>
      Beta. Voices, recaps and answers are AI-generated and can be wrong. Full-cast voices are
      available on selected titles only.
    </p>
    <p className="mt-3 flex flex-wrap justify-center gap-x-5 gap-y-2">
      <Link to="/about" className={link}>
        About the beta
      </Link>
      <a href={`${API_BASE_URL}/privacy`} target="_blank" rel="noreferrer" className={link}>
        Privacy
      </a>
      <a href="https://fish.audio" target="_blank" rel="noreferrer" className={link}>
        Built with Fish Audio
      </a>
    </p>
  </footer>
);

export default SiteFooter;
