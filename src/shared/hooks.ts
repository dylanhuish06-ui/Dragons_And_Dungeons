import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { loadSnapshot, type Snapshot } from '../data/campaignData';
import { loadSrd, type SrdData } from '../data/srd';
import { useApp } from '../store';

/** Live snapshot of the current campaign; re-renders on any change. */
export function useSnapshot(): Snapshot | undefined {
  const campaignId = useApp((s) => s.campaignId);
  return useLiveQuery(() => (campaignId ? loadSnapshot(campaignId) : Promise.resolve(undefined)), [campaignId]);
}

export function useSrd(): SrdData | null {
  const [data, setData] = useState<SrdData | null>(null);
  useEffect(() => { let live = true; loadSrd().then((d) => live && setData(d)); return () => { live = false; }; }, []);
  return data;
}

export function useObjectUrl(blob: Blob | null | undefined): string {
  const [url, setUrl] = useState('');
  useEffect(() => {
    if (!blob) { setUrl(''); return; }
    const u = URL.createObjectURL(blob);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [blob]);
  return url;
}

export function useImage(src: string): HTMLImageElement | null {
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  useEffect(() => {
    if (!src) { setImg(null); return; }
    const i = new Image();
    i.onload = () => setImg(i);
    i.src = src;
  }, [src]);
  return img;
}

export function useElementSize<T extends HTMLElement>(): [React.RefCallback<T>, { width: number; height: number }] {
  const [el, setEl] = useState<T | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useEffect(() => {
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setSize({ width: Math.floor(e.contentRect.width), height: Math.floor(e.contentRect.height) }));
    ro.observe(el);
    return () => ro.disconnect();
  }, [el]);
  return [setEl, size];
}
