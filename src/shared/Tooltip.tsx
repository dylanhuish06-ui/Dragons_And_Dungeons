// One tooltip for the whole app. Any element with `data-tip` (or a plain `title`, which is moved
// into `data-tip` so the browser's own tooltip doesn't double up) gets a parchment tooltip on hover
// or keyboard focus. `data-tip-title` adds a heading line.
// Elements with `data-glance="table:id"` get a quick-glance card for that record instead (any
// `data-tip` on them becomes the card's "why" line).
import { useEffect, useRef, useState, type ReactNode } from 'react';

interface TipState { title: string; text: string; glance: string; x: number; y: number; below: boolean }

function findTarget(el: EventTarget | null): HTMLElement | null {
  let n = el instanceof Element ? (el as HTMLElement) : null;
  while (n && n !== document.body) {
    if (n.getAttribute?.('title')) { n.setAttribute('data-tip', n.getAttribute('title')!); n.removeAttribute('title'); }
    if (n.dataset?.tip || n.dataset?.glance) return n;
    n = n.parentElement;
  }
  return null;
}

export function TooltipLayer({ renderGlance }: { renderGlance?: (ref: string, why: string) => ReactNode }) {
  const [tip, setTip] = useState<TipState | null>(null);
  const timer = useRef(0);
  const current = useRef<HTMLElement | null>(null);
  const hasGlance = useRef(!!renderGlance);
  hasGlance.current = !!renderGlance;

  useEffect(() => {
    const show = (el: HTMLElement) => {
      const r = el.getBoundingClientRect();
      const glance = hasGlance.current ? el.dataset.glance ?? '' : '';
      // Cards are tall: put them on whichever side of the element has more room.
      const below = glance ? r.top < window.innerHeight / 2 : r.top < 90;
      const half = glance ? Math.min(180, window.innerWidth / 2 - 8) : 16;
      setTip({ title: el.dataset.tipTitle ?? '', text: el.dataset.tip ?? '', glance, x: Math.min(window.innerWidth - half, Math.max(half, r.left + r.width / 2)), y: below ? r.bottom + 10 : r.top - 10, below });
    };
    const enter = (e: Event, delay: number) => {
      const el = findTarget(e.target);
      if (el === current.current) return;
      current.current = el;
      window.clearTimeout(timer.current);
      if (!el) { setTip(null); return; }
      timer.current = window.setTimeout(() => { if (current.current === el && el.isConnected) show(el); }, delay);
    };
    const hide = () => { current.current = null; window.clearTimeout(timer.current); setTip(null); };
    // Mouse and trackpad only: on touch, a tap opens things and a tooltip would just get stuck.
    const over = (e: Event) => { if ((e as PointerEvent).pointerType === 'touch') { hide(); return; } enter(e, 350); };
    const focus = (e: Event) => { if ((e.target as HTMLElement)?.matches?.(':focus-visible')) enter(e, 0); };
    document.addEventListener('pointerover', over);
    document.addEventListener('focusin', focus);
    document.addEventListener('focusout', hide);
    document.addEventListener('mousedown', hide);
    document.addEventListener('scroll', hide, true);
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') hide(); };
    window.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('pointerover', over);
      document.removeEventListener('focusin', focus);
      document.removeEventListener('focusout', hide);
      document.removeEventListener('mousedown', hide);
      document.removeEventListener('scroll', hide, true);
      window.removeEventListener('keydown', key);
    };
  }, []);

  if (tip?.glance && renderGlance) {
    const card = renderGlance(tip.glance, tip.text);
    if (card) return <div className={'tooltip glance' + (tip.below ? ' below' : '')} role="tooltip" style={{ left: tip.x, top: tip.y }}>{card}</div>;
  }
  if (!tip || !tip.text) return null;
  return (
    <div className={'tooltip' + (tip.below ? ' below' : '')} role="tooltip" style={{ left: tip.x, top: tip.y }}>
      {tip.title && <b>{tip.title}</b>}
      <span>{tip.text}</span>
    </div>
  );
}
