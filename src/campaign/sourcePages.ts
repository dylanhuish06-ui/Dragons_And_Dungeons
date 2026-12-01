// Picks the source-book pages that matter for the next session and pulls their text, so detailed
// notes can quote the actual adventure instead of guessing. Runs locally; pages never leave the
// browser except as part of a request the DM chooses to send.
import type { Snapshot } from '../data/campaignData';
import type { SourceDoc, SourceRef } from '../data/types';
import { pageText, resolveDoc, searchDoc } from '../sources/pdf';
import { relevance } from './relevance';

export interface PageExcerpt { doc: string; page: number; why: string; text: string }

/** Linked pages first (place, its parent, top quests, people, encounters there); then a search for the place's name. */
export function pagesToRead(snap: Snapshot): { ref: SourceRef; why: string }[] {
  const rel = relevance(snap);
  const L = rel.location;
  const out: { ref: SourceRef; why: string }[] = [];
  const add = (refs: SourceRef[] | undefined, why: string) => { for (const r of refs ?? []) if (!out.some((o) => o.ref.doc === r.doc && o.ref.page === r.page)) out.push({ ref: r, why }); };
  if (L) {
    add(L.sources, L.name);
    for (const kid of snap.locations.filter((l) => l.parentId === L.id)) add(kid.sources, kid.name);
    for (const e of snap.encounters.filter((x) => x.locationId === L.id)) add(e.sources, e.name);
  }
  for (const q of rel.quests.slice(0, 3)) add(q.rec.sources, q.rec.title);
  for (const n of rel.npcs.slice(0, 4)) add(n.rec.sources, n.rec.name);
  for (const w of snap.lore) if (L && (w.body + w.summary + w.common).includes(L.id)) add(w.sources, w.title);
  return out;
}

export async function gatherExcerpts(snap: Snapshot, books: SourceDoc[], opts: { maxPages?: number; maxChars?: number } = {}): Promise<PageExcerpt[]> {
  const maxPages = opts.maxPages ?? 14, maxChars = opts.maxChars ?? 45000;
  const wanted = pagesToRead(snap);
  // No links yet? Look the current place up in the books.
  const L = relevance(snap).location;
  if (wanted.length < 3 && L && books.length) {
    for (const b of books) {
      const hits = await searchDoc(b, L.name, { rank: true }).catch(() => []);
      for (const h of hits.slice(0, 4)) if (!wanted.some((w) => w.ref.page === h.page && w.ref.doc === b.name)) wanted.push({ ref: { doc: b.name, page: h.page }, why: `mentions ${L.name}` });
    }
  }
  const out: PageExcerpt[] = [];
  let used = 0;
  for (const w of wanted) {
    if (out.length >= maxPages || used >= maxChars) break;
    const doc = resolveDoc(books, w.ref.doc);
    if (!doc) continue;
    // Pages run on; take the next page too when the linked one is short.
    for (const p of [w.ref.page, w.ref.page + 1]) {
      if (p < 1 || (doc.pageCount && p > doc.pageCount) || out.some((o) => o.doc === doc.name && o.page === p)) continue;
      const { text } = await pageText(doc, p).catch(() => ({ text: '' }));
      const clean = text.replace(/https?:\/\/\S+/g, '').replace(/\b\d{1,2}\/\d{1,2}\/\d{4},? \d{1,2}[ :]\d{2}\b/g, '').replace(/page \d+ of \d+/g, '').trim();
      if (!clean) continue;
      const room = maxChars - used;
      out.push({ doc: doc.name, page: p, why: w.why, text: clean.slice(0, room) });
      used += Math.min(room, clean.length);
      if (p === w.ref.page && clean.length > 1800) break;
    }
  }
  return out;
}

export const excerptBlock = (ex: PageExcerpt[]) => ex.length
  ? `<source_pages>\n${ex.map((e) => `[${e.doc}, page ${e.page} (for ${e.why})]\n${e.text}`).join('\n\n')}\n</source_pages>`
  : '';
