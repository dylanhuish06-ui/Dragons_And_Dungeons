// The source-book window: a side panel (or its own browser window) that shows a page of a PDF.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import { db, patch } from '../data/db';
import type { SourceDoc, SourceRef, TableName } from '../data/types';
import { useApp } from '../store';
import { Btn } from '../shared/ui';
import { Icon } from '../shared/icons';
import { normalise, openPdf, pageText, resolveDoc, searchDoc, type Hit } from './pdf';

export interface ViewerTarget { doc?: string; page?: number; query?: string; linkTo?: { table: TableName; id: string; name: string } }

const CHANNEL = 'dnd-source';
const POPOUT = '#source';
export const isSourceWindow = () => typeof location !== 'undefined' && location.hash.startsWith(POPOUT);

let channel: BroadcastChannel | null = null;
const bc = () => { if (!channel && typeof BroadcastChannel !== 'undefined') channel = new BroadcastChannel(CHANNEL); return channel; };

/** True while a popped-out book window is open; page links then go there instead of the side panel. */
let popoutAlive = false;
if (typeof window !== 'undefined') bc()?.addEventListener('message', (e) => { if (e.data?.type === 'popout') popoutAlive = !!e.data.alive; });

/** Opens the book at a page or a phrase: in the pop-out window if there is one, else in the side panel. */
export function showSource(t: ViewerTarget) {
  if (popoutAlive && !t.linkTo) { bc()?.postMessage({ type: 'show', target: t }); return; }
  useApp.getState().openSource(t);
  useApp.setState((s) => ({ sourceView: s.sourceView ? { ...s.sourceView, ...t } : s.sourceView }));
}

function popOut(campaignId: string, t: ViewerTarget) {
  const url = location.href.replace(/#.*$/, '') + POPOUT + '=' + encodeURIComponent(JSON.stringify({ campaignId, doc: t.doc, page: t.page, query: t.query }));
  return !!window.open(url, 'dnd-source', 'popup,width=900,height=1000');
}

/** The panel inside the main window. */
export function SourcePanel() {
  const view = useApp((s) => s.sourceView) as (ViewerTarget & { nonce: number }) | null;
  const close = useApp((s) => s.closeSource);
  const campaignId = useApp((s) => s.campaignId);
  const notify = useApp((s) => s.notify);
  if (!view) return null;
  return (
    <aside className="source-panel" aria-label="Source book">
      <SourceViewer campaignId={campaignId} target={view} key={campaignId}
        onClose={close}
        onPopOut={(t) => { if (popOut(campaignId, t)) close(); else notify('Your browser blocked the new window. Allow pop-ups for this page.'); }} />
    </aside>
  );
}

/** The whole page when opened as its own window (e.g. on the iPad beside you). */
export function SourceWindow() {
  const init = useMemo(() => {
    try { return JSON.parse(decodeURIComponent(location.hash.slice(POPOUT.length + 1))) as ViewerTarget & { campaignId: string }; } catch { return { campaignId: '' } as ViewerTarget & { campaignId: string }; }
  }, []);
  const [target, setTarget] = useState<ViewerTarget & { nonce: number }>({ ...init, nonce: 1 });
  useEffect(() => {
    document.title = 'Source book · Dragons And Dungeons';
    const ch = bc();
    const onMsg = (e: MessageEvent) => { if (e.data?.type === 'show') setTarget({ ...e.data.target, nonce: Date.now() }); if (e.data?.type === 'ping') ch?.postMessage({ type: 'popout', alive: true }); };
    ch?.addEventListener('message', onMsg);
    ch?.postMessage({ type: 'popout', alive: true });
    const bye = () => ch?.postMessage({ type: 'popout', alive: false });
    window.addEventListener('pagehide', bye);
    return () => { bye(); ch?.removeEventListener('message', onMsg); window.removeEventListener('pagehide', bye); };
  }, []);
  return <div className="source-window"><SourceViewer campaignId={init.campaignId} target={target} standalone /></div>;
}
// A main window that loads after the pop-out asks whether one is open.
if (typeof window !== 'undefined' && !isSourceWindow()) bc()?.postMessage({ type: 'ping' });

function SourceViewer({ campaignId, target, onClose, onPopOut, standalone }: {
  campaignId: string; target: ViewerTarget & { nonce: number }; onClose?: () => void; onPopOut?: (t: ViewerTarget) => void; standalone?: boolean;
}) {
  const docs = useLiveQuery(() => db.sourceDocs.where('campaignId').equals(campaignId).toArray(), [campaignId]);
  const [docId, setDocId] = useState('');
  const [page, setPage] = useState(1);
  const [zoom, setZoom] = useState(1);
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<Hit[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [error, setError] = useState('');
  const notify = useApp((s) => s.notify);
  const doc = docs?.find((d) => d.id === docId);

  // Follow new targets (a page link clicked, a phrase to find).
  useEffect(() => {
    if (!docs) return;
    const d = resolveDoc(docs, target.doc) ?? docs.find((x) => x.id === docId) ?? docs[0];
    if (!d) return;
    setDocId(d.id);
    if (target.page) setPage(target.page);
    if (target.query !== undefined) setQuery(target.query);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target.nonce, !!docs]);

  useEffect(() => {
    setPdf(null); setError('');
    if (!doc) return;
    let live = true;
    openPdf(doc).then((p) => { if (live) { setPdf(p); setPage((x) => Math.min(Math.max(1, x), p.numPages)); } }, (e) => live && setError(String(e?.message ?? e)));
    return () => { live = false; };
  }, [doc?.id, doc?.size]);

  // Search runs as you type (after a pause) and when a phrase arrives from a record.
  useEffect(() => {
    setHits(null);
    if (!doc || !pdf || query.trim().length < 2) return;
    const signal = { cancelled: false };
    const t = setTimeout(async () => {
      setSearching(true);
      try {
        const h = await searchDoc(doc, query, { signal, rank: !!target.query && query === target.query });
        if (signal.cancelled) return;
        setHits(h);
        if (target.query && query === target.query && !target.page && h.length) setPage(h[0].page);
      } finally { if (!signal.cancelled) setSearching(false); }
    }, 250);
    return () => { signal.cancelled = true; clearTimeout(t); setSearching(false); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, doc?.id, pdf]);

  const go = (p: number) => pdf && setPage(Math.min(pdf.numPages, Math.max(1, p)));
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest?.('input, textarea, select')) return;
      if (e.key === 'ArrowRight' || e.key === 'PageDown') go(page + 1);
      if (e.key === 'ArrowLeft' || e.key === 'PageUp') go(page - 1);
      if (e.key === 'Escape' && onClose) onClose();
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  });

  const link = target.linkTo;
  const addLink = async () => {
    if (!link || !doc) return;
    const rec = await (db[link.table] as unknown as { get: (id: string) => Promise<{ sources?: SourceRef[] } | undefined> }).get(link.id);
    const list = rec?.sources ?? [];
    if (list.some((r) => r.page === page && resolveDoc([doc], r.doc))) { notify('Already linked'); return; }
    await patch(link.table, link.id, { sources: [...list, { doc: doc.name, page }] } as never);
    notify(`Linked page ${page} to ${link.name}`);
  };

  if (docs && docs.length === 0) {
    return (
      <div className="source-viewer empty">
        <div className="source-bar"><b className="source-title">Source books</b>{onClose && <Btn small kind="ghost" onClick={onClose} tip="Close"><Icon name="close" size={16} /></Btn>}</div>
        <p className="muted">No books in this campaign yet. Add your PDFs under Campaign → Source books; they stay in this browser.</p>
        {!standalone && <Btn onClick={() => { onClose?.(); useApp.getState().openSection('sources'); }}>Go to Source books</Btn>}
      </div>
    );
  }

  return (
    <div className="source-viewer">
      <div className="source-bar">
        {docs && docs.length > 1
          ? <select value={docId} onChange={(e) => { setDocId(e.target.value); setPage(1); }} aria-label="Book">{docs.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>
          : <b className="source-title" title={doc?.name}>{doc?.name ?? '…'}</b>}
        <span className="grow" />
        {onPopOut && <Btn small kind="ghost" onClick={() => onPopOut({ doc: doc?.name, page, query })} tip="Open in its own window: put it on the iPad or a second screen. Page links follow it there."><Icon name="tv" size={16} /></Btn>}
        {onClose && <Btn small kind="ghost" onClick={onClose} tip="Close (Esc)"><Icon name="close" size={16} /></Btn>}
      </div>
      <div className="source-bar">
        <Btn small onClick={() => go(page - 1)} disabled={page <= 1} tip="Previous page (←)">‹</Btn>
        <span className="page-no"><input type="number" value={page} min={1} max={pdf?.numPages ?? 1} onChange={(e) => go(Number(e.target.value) || 1)} aria-label="Page" /> / {pdf?.numPages ?? doc?.pageCount ?? '…'}</span>
        <Btn small onClick={() => go(page + 1)} disabled={!pdf || page >= pdf.numPages} tip="Next page (→)">›</Btn>
        <span className="grow" />
        <Btn small kind="ghost" onClick={() => setZoom((z) => Math.max(0.6, +(z - 0.2).toFixed(1)))} tip="Smaller">−</Btn>
        <Btn small kind="ghost" onClick={() => setZoom(1)} tip="Fit width">{Math.round(zoom * 100)}%</Btn>
        <Btn small kind="ghost" onClick={() => setZoom((z) => Math.min(3, +(z + 0.2).toFixed(1)))} tip="Bigger">+</Btn>
      </div>
      <div className="source-search">
        <Icon name="search" size={16} />
        <input placeholder="Find in this book…" value={query} onChange={(e) => setQuery(e.target.value)} />
        {query && <button className="linkish small" onClick={() => setQuery('')}>clear</button>}
      </div>
      {(hits || searching) && (
        <div className="source-hits">
          {searching && !hits && <p className="muted small">Searching…</p>}
          {hits && hits.length === 0 && <p className="muted small">Not found in this book.</p>}
          {hits && hits.length > 0 && <p className="muted small">{hits.length} page{hits.length === 1 ? '' : 's'}</p>}
          {hits?.slice(0, 40).map((h) => (
            <button key={h.page} className={'hit' + (h.page === page ? ' active' : '')} onClick={() => setPage(h.page)}>
              <b>p. {h.page}</b> <Snippet text={h.snippet} q={query} />
            </button>
          ))}
        </div>
      )}
      {link && doc && <div className="source-link"><span className="small">Viewing for <b>{link.name}</b></span><Btn small kind="primary" onClick={addLink}>Link page {page}</Btn></div>}
      {error && <p className="warn small">Couldn't open this PDF: {error}</p>}
      {pdf && doc && <PageCanvas pdf={pdf} doc={doc} page={page} zoom={zoom} query={query} />}
    </div>
  );
}

function Snippet({ text, q }: { text: string; q: string }) {
  const i = text.toLowerCase().indexOf(normalise(q));
  if (i < 0) return <span className="small">{text}</span>;
  return <span className="small">{text.slice(0, i)}<mark>{text.slice(i, i + normalise(q).length)}</mark>{text.slice(i + normalise(q).length)}</span>;
}

function PageCanvas({ pdf, doc, page, zoom, query }: { pdf: PDFDocumentProxy; doc: SourceDoc; page: number; zoom: number; query: string }) {
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [marks, setMarks] = useState<{ x: number; y: number; w: number; h: number }[]>([]);
  const [width, setWidth] = useState(0);
  const [busy, setBusy] = useState(true);

  useEffect(() => {
    const el = wrap.current; if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el); setWidth(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (!width || !canvas.current) return;
    let task: RenderTask | null = null; let live = true;
    setBusy(true);
    (async () => {
      const p = await pdf.getPage(page);
      const base = p.getViewport({ scale: 1 });
      const scale = ((width - 2) / base.width) * zoom;
      const vp = p.getViewport({ scale });
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const c = canvas.current!; if (!live) return;
      c.width = Math.floor(vp.width * dpr); c.height = Math.floor(vp.height * dpr);
      c.style.width = `${Math.floor(vp.width)}px`; c.style.height = `${Math.floor(vp.height)}px`;
      const ctx = c.getContext('2d')!;
      task = p.render({ canvas: c, canvasContext: ctx, viewport: vp, transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined });
      await task.promise.catch(() => undefined);
      if (!live) return;
      setBusy(false);
      wrap.current?.scrollTo({ top: 0 });
      // Highlight text runs that contain the phrase.
      const q = normalise(query.trim());
      if (q.length < 2) { setMarks([]); return; }
      const { items } = await pageText(doc, page);
      const out: { x: number; y: number; w: number; h: number }[] = [];
      for (const it of items) {
        if (!normalise(it.str).includes(q) && !(q.includes(normalise(it.str)) && it.str.trim().length > 3)) continue;
        const [x0, y0] = vp.convertToViewportPoint(it.transform[4], it.transform[5]) as number[];
        const [x1, y1] = vp.convertToViewportPoint(it.transform[4] + it.width, it.transform[5] + (it.height || Math.abs(it.transform[3]))) as number[];
        out.push({ x: Math.min(x0, x1), y: Math.min(y0, y1), w: Math.abs(x1 - x0), h: Math.abs(y1 - y0) });
      }
      if (live) setMarks(out);
    })();
    return () => { live = false; task?.cancel(); };
  }, [pdf, doc, page, zoom, width, query]);

  return (
    <div className="source-page" ref={wrap}>
      <div className="source-sheet">
        <canvas ref={canvas} />
        {marks.map((m, i) => <i key={i} className="source-mark" style={{ left: m.x, top: m.y, width: m.w, height: m.h }} />)}
        {busy && <span className="source-busy muted small">Loading page…</span>}
      </div>
    </div>
  );
}
