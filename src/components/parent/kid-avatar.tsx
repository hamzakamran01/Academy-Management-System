import { useId } from "react";
import { cn } from "@/lib/cn";

/**
 * Illustrated profile icon for a child — a calm, faceless figure (boy or
 * girl), never initials. Pure SVG so it stays crisp at any size and works
 * offline. `gender` other/unknown falls back to a neutral figure.
 */
export function KidAvatar({ gender, size = 56, className, ring = false }: { gender?: string | null; size?: number; className?: string; ring?: boolean }) {
  const uid = useId().replace(/:/g, "");
  const kind = gender === "female" ? "girl" : gender === "male" ? "boy" : "kid";
  const pal = {
    boy: { bg1: "#E0E7FF", bg2: "#C7D2FE", shirt: "#4F46E5", collar: "#6366F1", hair: "#2B2140" },
    girl: { bg1: "#FCE7F3", bg2: "#F5D0FE", shirt: "#A21CAF", collar: "#C026D3", hair: "#3A2430" },
    kid: { bg1: "#DCFCE7", bg2: "#CCFBF1", shirt: "#0F766E", collar: "#14B8A6", hair: "#2A2A33" },
  }[kind];
  const skin = "#F2C9A5";
  const skinShade = "#E3B08A";
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      className={cn("shrink-0 rounded-[30%]", ring && "ring-2 ring-white/70", className)}
      role="img"
      aria-label={kind === "girl" ? "Girl" : kind === "boy" ? "Boy" : "Student"}
    >
      <defs>
        <linearGradient id={`bg${uid}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={pal.bg1} />
          <stop offset="1" stopColor={pal.bg2} />
        </linearGradient>
        <clipPath id={`clip${uid}`}>
          <rect width="64" height="64" rx="19" />
        </clipPath>
      </defs>
      <g clipPath={`url(#clip${uid})`}>
        <rect width="64" height="64" fill={`url(#bg${uid})`} />
        {/* long hair sits behind the head for girls */}
        {kind === "girl" && <path d="M17 31c0-10.5 6.7-18 15-18s15 7.5 15 18v15c0 2.2-1.8 4-4 4H21c-2.2 0-4-1.8-4-4z" fill={pal.hair} />}
        {/* shoulders */}
        <path d="M10 66c0-12.7 9.8-21 22-21s22 8.3 22 21z" fill={pal.shirt} />
        <path d="M25 45.6 32 53l7-7.4c-2.1-.7-4.5-1.1-7-1.1s-4.9.4-7 1.1z" fill={pal.collar} />
        {/* neck + head */}
        <rect x="27.5" y="37" width="9" height="10" rx="4" fill={skinShade} />
        <circle cx="32" cy="29" r="11.5" fill={skin} />
        {/* hair */}
        {kind === "girl" ? (
          <path d="M20.6 28.6c.3-7.6 5.4-12.6 11.4-12.6 6.4 0 11.4 5 11.4 12.3-3.6-1.3-6.8-3.6-8.9-6.6-2.8 3.4-8 5.9-13.9 6.9z" fill={pal.hair} />
        ) : kind === "boy" ? (
          <path d="M20.5 27.5c0-7.4 5.1-12.3 11.6-12.3 6.6 0 11.4 4.6 11.4 11.6-1.2-2.4-3-4-5.3-4.8-3.8 1.9-10.5 2.6-17.7 5.5z" fill={pal.hair} />
        ) : (
          <path d="M20.6 27.8c.4-7.2 5.4-11.9 11.4-11.9 6.2 0 11 4.5 11.4 11.3-4.4-2.9-8.3-3.6-11.4-3.6s-7 .8-11.4 4.2z" fill={pal.hair} />
        )}
        {kind === "girl" && <circle cx="43.5" cy="20.5" r="3.4" fill={pal.collar} />}
      </g>
    </svg>
  );
}
