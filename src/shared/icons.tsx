// A small hand-drawn line icon set, so the interface doesn't depend on emoji rendering.
import type { ReactNode } from 'react';

const P: Record<string, ReactNode> = {
  globe: <><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c2.6 2.6 3.8 5.6 3.8 9s-1.2 6.4-3.8 9c-2.6-2.6-3.8-5.6-3.8-9S9.4 5.6 12 3z" /></>,
  map: <><path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z" /><path d="M9 4v14M15 6v14" /></>,
  brush: <><path d="M14 4l6 6-8 8-3-3z" /><path d="M9 15c-3 0-5 2-5 5 3 0 5-2 5-5z" /></>,
  book: <><path d="M4 5c3-1 6-1 8 1v14c-2-2-5-2-8-1z" /><path d="M20 5c-3-1-6-1-8 1v14c2-2 5-2 8-1z" /></>,
  claw: <><path d="M5 20c2-6 5-10 9-13" /><path d="M9 20c1-5 4-9 9-11" /><path d="M13 20c1-3 3-6 7-7" /><path d="M14 7l1-3M18 9l2-2M20 13h2" /></>,
  hand: <><path d="M8 12V6a1.5 1.5 0 013 0v5" /><path d="M11 11V4.5a1.5 1.5 0 013 0V11" /><path d="M14 11V6a1.5 1.5 0 013 0v7c0 4-2.5 7-6 7-2.5 0-4-1.5-5.5-4L4 12.5a1.5 1.5 0 012.5-1.5L8 13" /></>,
  ruler: <><path d="M3 16L16 3l5 5L8 21z" /><path d="M7 12l2 2M10 9l2 2M13 6l2 2" /></>,
  flame: <><path d="M12 21c-4 0-6-3-6-6 0-4 4-6 4-10 3 2 4 4 4 6 1-1 2-2 2-4 2 2 2 5 2 8 0 3-2 6-6 6z" /></>,
  sun: <><circle cx="12" cy="12" r="4" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2" /></>,
  moon: <><path d="M20 14A8 8 0 1110 4a6 6 0 0010 10z" /></>,
  fit: <><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" /></>,
  eye: <><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></>,
  gear: <><path d="M4 7h10M18 7h2M4 17h4M12 17h8" /><circle cx="16" cy="7" r="2" /><circle cx="10" cy="17" r="2" /></>,
  compass: <><circle cx="12" cy="12" r="9" /><path d="M15.5 8.5l-2 5-5 2 2-5z" /></>,
  scroll: <><path d="M6 4h11a2 2 0 012 2v12a2 2 0 01-2 2H7" /><path d="M6 4a2 2 0 00-2 2v1h4V6a2 2 0 00-2-2zM7 20a2 2 0 002-2v-1H5v1a2 2 0 002 2z" /><path d="M10 9h6M10 13h6" /></>,
  shield: <><path d="M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z" /><path d="M12 3v18" /></>,
  user: <><circle cx="12" cy="8" r="4" /><path d="M4 21c1-4 4-6 8-6s7 2 8 6" /></>,
  quest: <><path d="M12 4v10" /><circle cx="12" cy="19" r="1.2" /><path d="M5 3h14" /></>,
  gem: <><path d="M6 4h12l3 5-9 11L3 9z" /><path d="M3 9h18M9 4l3 16M15 4l-3 16" /></>,
  pin: <><path d="M12 21s-7-6-7-11a7 7 0 0114 0c0 5-7 11-7 11z" /><circle cx="12" cy="10" r="2.5" /></>,
  flag: <><path d="M5 21V4" /><path d="M5 4h12l-3 4 3 4H5" /></>,
  swords: <><path d="M4 4l10 10M20 4L10 14" /><path d="M12 16l-4 4M12 16l4 4M6 14l4 4M18 14l-4 4" /></>,
  note: <><path d="M5 3h10l4 4v14H5z" /><path d="M15 3v4h4M8 12h8M8 16h6" /></>,
  search: <><circle cx="11" cy="11" r="6.5" /><path d="M16 16l5 5" /></>,
  dice: <><path d="M12 2l9 5v10l-9 5-9-5V7z" /><path d="M3 7l9 5 9-5M12 12v10" /></>,
  bucket: <><path d="M5 8l7-5 7 7-7 7-7-7z" /><path d="M19 10c1 2 2 3.5 2 5a2 2 0 01-4 0c0-1.5 1-3 2-5z" /></>,
  stamp: <><path d="M12 3a3 3 0 00-3 3c0 2 2 3 2 6H7a2 2 0 00-2 2v2h14v-2a2 2 0 00-2-2h-4c0-3 2-4 2-6a3 3 0 00-3-3z" /><path d="M5 20h14" /></>,
  eraser: <><path d="M4 15l9-9 7 7-6 6H8z" /><path d="M9 10l7 7M8 19h12" /></>,
  wall: <><path d="M3 6h18v12H3zM3 12h18M9 6v6M15 12v6" /></>,
  scissors: <><circle cx="6" cy="7" r="2.5" /><circle cx="6" cy="17" r="2.5" /><path d="M8 8.5L20 18M8 15.5L20 6" /></>,
  undo: <><path d="M9 7L4 12l5 5" /><path d="M4 12h11a5 5 0 010 10h-3" /></>,
  plus: <><path d="M12 5v14M5 12h14" /></>,
  back: <><path d="M15 5l-7 7 7 7" /></>,
  down: <><path d="M6 9l6 6 6-6" /></>,
  close: <><path d="M6 6l12 12M18 6L6 18" /></>,
  tv: <><rect x="3" y="5" width="18" height="12" rx="2" /><path d="M8 21h8M12 17v4" /></>,
  door: <><path d="M6 21V4a1 1 0 011-1h10a1 1 0 011 1v17" /><path d="M4 21h16" /><circle cx="14.5" cy="12" r="1" /></>,
  heart: <><path d="M12 20s-8-5-8-11a4.5 4.5 0 018-3 4.5 4.5 0 018 3c0 6-8 11-8 11z" /></>,
  skull: <><path d="M5 11a7 7 0 0114 0c0 3-2 4-2 4v3H7v-3s-2-1-2-4z" /><circle cx="9.5" cy="11" r="1.5" /><circle cx="14.5" cy="11" r="1.5" /><path d="M10 18v3M14 18v3" /></>,
  hidden: <><path d="M3 3l18 18" /><path d="M10.6 5.1A10 10 0 0112 5c6 0 10 7 10 7a17 17 0 01-3.2 3.9M6.6 6.6C3.8 8.4 2 12 2 12s4 7 10 7a9.6 9.6 0 004.4-1.1" /></>,
};

export type IconName = keyof typeof P;

export function Icon({ name, size = 18, className }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg className={'icon ' + (className ?? '')} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {P[name]}
    </svg>
  );
}

/** The brand mark: a d20, red with gilt edges. */
export function BrandMark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <defs>
        <linearGradient id="d20g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#c8463a" /><stop offset="1" stopColor="#6e1a16" /></linearGradient>
      </defs>
      <path d="M16 1.5l12.6 7.3v14.4L16 30.5 3.4 23.2V8.8z" fill="url(#d20g)" stroke="#e8c877" strokeWidth="1.3" strokeLinejoin="round" />
      <path d="M16 7.5l7.2 12.3H8.8z" fill="#a8302a" stroke="#e8c877" strokeWidth="1" strokeLinejoin="round" />
      <path d="M16 1.5v6M3.4 8.8l5.4 11M28.6 8.8l-5.4 11M8.8 19.8L3.4 23.2M23.2 19.8l5.4 3.4M8.8 19.8L16 30.5l7.2-10.7M16 7.5L3.4 8.8M16 7.5l12.6 1.3" fill="none" stroke="#e8c877" strokeWidth=".8" opacity=".7" />
      <text x="16" y="17.6" textAnchor="middle" fontSize="6.5" fontWeight="700" fill="#fff1dc" fontFamily="Cinzel, Georgia, serif">20</text>
    </svg>
  );
}
