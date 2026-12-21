import React, { useEffect, useState } from "react";

/**
 * Placeholder shaped like the page that is loading, in place of a full-screen
 * spinner. Nothing is drawn for the first `delay` ms, so fast loads go
 * straight to the page without a flash.
 */
const Bar: React.FC<{ className?: string }> = ({ className = "" }) => (
  <div className={`animate-pulse rounded-md bg-lamp-card/80 ${className}`} />
);

const Library = () => (
  <div className="mx-auto max-w-6xl">
    <Bar className="mb-3 h-3 w-40" />
    <Bar className="h-20 w-72" />
    <Bar className="mt-4 h-4 w-44" />
    <div className="mt-12 flex justify-center gap-5">
      {[0, 1, 2, 3, 4].map((i) => (
        <Bar key={i} className={`h-64 w-44 rounded-lg ${i === 2 ? "" : "opacity-50"}`} />
      ))}
    </div>
    <Bar className="mx-auto mt-6 h-6 w-56" />
    <Bar className="mx-auto mt-3 h-4 w-32" />
  </div>
);

const Chapters = () => (
  <div className="mx-auto max-w-6xl space-y-6">
    <Bar className="h-32 w-full rounded-2xl" />
    <Bar className="h-20 w-full rounded-2xl" />
    <Bar className="h-56 w-full rounded-2xl" />
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {Array.from({ length: 6 }, (_, i) => (
        <Bar key={i} className="h-16 rounded-xl" />
      ))}
    </div>
  </div>
);

const Reader = () => (
  <div className="mx-auto max-w-6xl">
    <Bar className="h-24 w-full rounded-2xl" />
    <div className="mt-6 flex gap-8">
      <Bar className="hidden h-96 w-80 shrink-0 rounded-2xl lg:block" />
      <div className="flex-1 space-y-4 pt-8">
        <Bar className="mx-auto h-3 w-32" />
        <Bar className="mx-auto h-12 w-80" />
        {[92, 100, 96, 88, 100, 70].map((w, i) => (
          <Bar key={i} className="h-5" />
        ))}
      </div>
      <Bar className="hidden h-96 w-80 shrink-0 rounded-2xl lg:block" />
    </div>
  </div>
);

const PageSkeleton: React.FC<{ variant: "library" | "chapters" | "reader"; delay?: number }> = ({
  variant,
  delay = 250,
}) => {
  const [shown, setShown] = useState(delay <= 0);
  useEffect(() => {
    if (delay <= 0) return;
    const t = setTimeout(() => setShown(true), delay);
    return () => clearTimeout(t);
  }, [delay]);
  return (
    <div
      className="min-h-screen bg-lamp-bg px-5 pb-24 pt-28 sm:px-8"
      role="status"
      aria-busy="true"
      aria-label="Loading"
    >
      {shown && (variant === "library" ? <Library /> : variant === "chapters" ? <Chapters /> : <Reader />)}
    </div>
  );
};

export default PageSkeleton;
