import React, { useState } from "react";
import { API_BASE_URL } from "../services/api";

/** Deterministic warm hue per book so typographic covers differ. */
const hueFor = (key: string) => {
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0;
  return 15 + (h % 40); // 15–55: ember → amber
};

const initials = (title: string) =>
  title
    .split(/\s+/)
    .filter((w) => /^[A-Za-z0-9]/.test(w) && !/^(the|of|a|an|and)$/i.test(w))
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join("") || title.slice(0, 1).toUpperCase();

const WIDTHS = [160, 240, 320, 480];

/**
 * Covers are requested at the size they're shown (`?w=`, served as a small
 * WebP), not the 2000 px originals: a full-size cover costs ~20 MB of RAM
 * once decoded. The typographic cover (same as the app's) shows at once and
 * stays if there's no image; the image fades in over it.
 */
const BookCover: React.FC<{
  id: string;
  title: string;
  className?: string;
  eager?: boolean;
  /** CSS `sizes` for picking a width; default fits the library grid. */
  sizes?: string;
}> = ({
  id,
  title,
  className = "",
  eager,
  sizes = "(min-width: 1024px) 210px, (min-width: 640px) 30vw, 45vw",
}) => {
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const base = `${API_BASE_URL}/novel/${encodeURIComponent(id)}/cover`;
  const hue = hueFor(id);
  return (
    <div
      className={`relative aspect-[2/3] overflow-hidden rounded-md border border-white/10 bg-lamp-card ${className}`}
      style={{
        backgroundImage: `linear-gradient(160deg, hsl(${hue} 45% 26%), hsl(${hue + 10} 35% 12%))`,
      }}
    >
      <div className="absolute inset-0 flex flex-col justify-between p-3">
        <span className="font-serif text-3xl font-semibold text-lamp-text/90">{initials(title)}</span>
        <span className="line-clamp-3 font-serif text-[11px] leading-snug text-lamp-text/70">{title}</span>
      </div>
      {!failed && (
        <img
          src={`${base}?w=240`}
          srcSet={WIDTHS.map((w) => `${base}?w=${w} ${w}w`).join(", ")}
          sizes={sizes}
          alt=""
          loading={eager ? "eager" : "lazy"}
          decoding="async"
          draggable={false}
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(true)}
          className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-500 ${
            loaded ? "opacity-100" : "opacity-0"
          }`}
        />
      )}
    </div>
  );
};

export default BookCover;
