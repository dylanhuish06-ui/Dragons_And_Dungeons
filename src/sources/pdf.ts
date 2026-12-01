// Source books: PDFs the DM adds to a campaign. Kept in IndexedDB, rendered with pdf.js, never sent anywhere.
import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { SourceDoc, SourceRef } from '../data/types';

type PdfJs = typeof import('pdfjs-dist');
let lib: Promise<PdfJs> | null = null;

/** pdf.js is big, so it loads the first time a book is opened. */
export function pdfjs(): Promise<PdfJs> {
  if (!lib) {
    lib = (async () => {
      const [m, worker] = await Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')]);
      m.GlobalWorkerOptions.workerSrc = worker.default;
      return m;
    })();
  }
  return lib;
}

const docs = new Map<string, Promise<PDFDocumentProxy>>();

export function openPdf(doc: SourceDoc): Promise<PDFDocumentProxy> {
  const key = doc.id + ':' + doc.size;
  let p = docs.get(key);
  if (!p) {
    p = (async () => {
      if (!doc.file) throw new Error('This book has no file attached.');
      const { getDocument } = await pdfjs();
      const data = new Uint8Array(await doc.file.arrayBuffer());
      // No font, CMap or wasm downloads: everything stays offline.
      return getDocument({ data, useSystemFonts: true, useWorkerFetch: false, disableAutoFetch: true }).promise;
    })();
    p.catch(() => docs.delete(key));
    docs.set(key, p);
  }
  return p;
}

/** Counts pages without keeping the document open. */
export async function countPages(file: Blob): Promise<number> {
  const { getDocument } = await pdfjs();
  const task = getDocument({ data: new Uint8Array(await file.arrayBuffer()), useSystemFonts: true, useWorkerFetch: false });
  const n = (await task.promise).numPages;
  await task.destroy();
  return n;
}

// ---------- text and search ----------

export interface PageText { text: string; display: string; items: { str: string; transform: number[]; width: number; height: number }[] }
const textCache = new Map<string, Promise<PageText>>();

export function pageText(doc: SourceDoc, page: number): Promise<PageText> {
  const key = `${doc.id}:${page}`;
  let p = textCache.get(key);
  if (!p) {
    p = (async () => {
      const pdf = await openPdf(doc);
      const tc = await (await pdf.getPage(page)).getTextContent();
      const items = (tc.items as { str?: string; transform?: number[]; width?: number; height?: number }[])
        .filter((i) => typeof i.str === 'string')
        .map((i) => ({ str: i.str!, transform: i.transform ?? [1, 0, 0, 1, 0, 0], width: i.width ?? 0, height: i.height ?? 0 }));
      const display = tidy(items.map((i) => i.str).join(' '));
      return { text: display.toLowerCase(), display, items };
    })();
    textCache.set(key, p);
  }
  return p;
}

/** Lower case, straight quotes, ligatures expanded, single spaces: so "Pelc’s" finds "pelc's" and "ﬁre" finds "fire". */
export function normalise(s: string): string { return tidy(s).toLowerCase(); }

/** normalise() without the lower-casing, for showing text. Lower-cased, it is exactly normalise(). */
function tidy(s: string): string {
  return s.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/ﬁ/g, 'fi').replace(/ﬂ/g, 'fl').replace(/ﬀ/g, 'ff')
    .replace(/ﬃ/g, 'ffi').replace(/\s+/g, ' ');
}

export interface Hit { page: number; snippet: string; count: number }

/** Every page that contains the phrase, with a snippet around the first match. Pages with more matches come first when `rank` is set. */
export async function searchDoc(doc: SourceDoc, query: string, opts: { signal?: { cancelled: boolean }; rank?: boolean } = {}): Promise<Hit[]> {
  const q = normalise(query.trim());
  if (!q) return [];
  const pdf = await openPdf(doc);
  const hits: Hit[] = [];
  for (let p = 1; p <= pdf.numPages; p++) {
    if (opts.signal?.cancelled) break;
    const { text, display } = await pageText(doc, p);
    let i = text.indexOf(q);
    if (i < 0) continue;
    const first = i;
    let count = 0;
    while (i >= 0) { count++; i = text.indexOf(q, i + q.length); }
    const a = Math.max(0, first - 50), b = Math.min(text.length, first + q.length + 70);
    hits.push({ page: p, count, snippet: (a > 0 ? '…' : '') + display.slice(a, b) + (b < text.length ? '…' : '') });
  }
  return opts.rank ? [...hits].sort((x, y) => y.count - x.count || x.page - y.page) : hits;
}

// ---------- refs ----------

/** Finds the book a reference points at: by name, or the only book if there's just one. */
export function resolveDoc(docs: SourceDoc[], name?: string): SourceDoc | undefined {
  if (name) {
    const n = name.trim().toLowerCase();
    const hit = docs.find((d) => d.name.trim().toLowerCase() === n) ?? docs.find((d) => d.name.toLowerCase().includes(n) || n.includes(d.name.toLowerCase()));
    if (hit) return hit;
  }
  return docs.length === 1 ? docs[0] : undefined;
}

export const refLabel = (r: SourceRef, many: boolean) => (r.label ? r.label + ' · ' : '') + (many ? `${r.doc} p. ${r.page}` : `p. ${r.page}`);

/** Name a new book after its file: "Frozen_Sick_-_Wildemount.pdf" becomes "Frozen Sick - Wildemount". */
export function bookName(fileName: string): string {
  return fileName.replace(/\.pdf$/i, '').replace(/^[0-9a-f]{6,}-/i, '').replace(/[_]+/g, ' ').replace(/\s+-\s+Dungeons\s*(&|and)?\s*Dragons.*$/i, '').replace(/\s+/g, ' ').trim() || 'Source book';
}
