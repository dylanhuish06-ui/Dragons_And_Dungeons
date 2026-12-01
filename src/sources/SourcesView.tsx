// Campaign → Source books: the PDFs you run from, plus the page links on any record.
import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { create, db, patch, remove } from '../data/db';
import type { SourceRef, TableName } from '../data/types';
import { useApp } from '../store';
import { Btn, ConfirmBtn, Empty, TextInput, pickFile } from '../shared/ui';
import { Icon } from '../shared/icons';
import { bookName, countPages, refLabel, resolveDoc } from './pdf';
import { showSource } from './SourceViewer';

const mb = (n: number) => `${(n / 1048576).toFixed(n > 10485760 ? 0 : 1)} MB`;

export function useBooks(campaignId: string) {
  return useLiveQuery(() => db.sourceDocs.where('campaignId').equals(campaignId).toArray(), [campaignId]) ?? [];
}

export async function addBook(campaignId: string): Promise<string | null> {
  const f = await pickFile('application/pdf,.pdf');
  if (!f) return null;
  const pages = await countPages(f);
  const rec = await create('sourceDocs', { campaignId, name: bookName(f.name), file: f, pageCount: pages, size: f.size });
  return rec.name;
}

export function SourcesView() {
  const campaignId = useApp((s) => s.campaignId);
  const notify = useApp((s) => s.notify);
  const books = useBooks(campaignId);
  const [busy, setBusy] = useState(false);
  const add = async () => {
    setBusy(true);
    try { const n = await addBook(campaignId); if (n) notify(`Added ${n}`); }
    catch (e) { notify(`Couldn't read that PDF: ${(e as Error).message}`); }
    finally { setBusy(false); }
  };
  return (
    <div className="sources-view">
      <section className="card">
        <h2>Source books</h2>
        <p className="muted">Add the PDFs you run this campaign from (your D&D Beyond prints, adventures you own, your own setting notes). They stay in this browser: they're never exported, uploaded or put in the campaign file. Records link to pages by the book's name, so if you re-add a book under the same name, the links still work.</p>
        <div className="row wrap"><Btn kind="primary" onClick={add} disabled={busy}>{busy ? 'Reading…' : '+ Add a PDF'}</Btn>{books.length > 0 && <Btn onClick={() => showSource({})}><Icon name="book" size={16} /> Open the viewer</Btn>}</div>
        {books.length === 0 && <Empty>No books yet.</Empty>}
        {books.map((b) => (
          <div key={b.id} className="book-row">
            <Icon name="book" />
            <TextInput value={b.name} onSave={(name) => name.trim() && patch('sourceDocs', b.id, { name: name.trim() })} />
            <span className="muted small">{b.pageCount} pages · {mb(b.size)}</span>
            <Btn small onClick={() => showSource({ doc: b.name, page: 1 })}>Open</Btn>
            <ConfirmBtn small onConfirm={() => remove('sourceDocs', b.id)}>Remove</ConfirmBtn>
          </div>
        ))}
      </section>
      <section className="card">
        <h2>How page links work</h2>
        <ul className="tips">
          <li>Every place, person, quest, item, encounter, note and world entry has a <b>Source pages</b> row. Tap a page to open the book there.</li>
          <li><b>Find in book</b> searches for the record's name and jumps to the page that mentions it most. Then press <b>Link page</b> to keep it.</li>
          <li>The viewer has its own search, and <b>pop out</b> puts it in a separate window for your iPad or a second screen. Page links you tap afterwards open there.</li>
        </ul>
      </section>
    </div>
  );
}

/** The "Source pages" row on a record. */
export function SourceRefs({ table, id, name, refs }: { table: TableName; id: string; name: string; refs: SourceRef[] }) {
  const campaignId = useApp((s) => s.campaignId);
  const books = useBooks(campaignId);
  const many = books.length > 1 || refs.some((r) => !resolveDoc(books, r.doc));
  const linkTo = { table, id, name };
  return (
    <div className="source-refs">
      <h4><Icon name="book" size={16} /> Source pages</h4>
      <div className="row wrap">
        {refs.map((r, i) => {
          const ok = !!resolveDoc(books, r.doc);
          return (
            <span key={i} className={'page-chip' + (ok ? '' : ' missing')}>
              <button onClick={() => showSource({ doc: r.doc, page: r.page, linkTo })} data-tip={ok ? `Open ${r.doc} at page ${r.page}` : `Add "${r.doc}" under Source books to open this`}>{refLabel(r, many)}</button>
              <button className="x" aria-label="Remove page link" onClick={() => patch(table, id, { sources: refs.filter((_, j) => j !== i) } as never)}>×</button>
            </span>
          );
        })}
        {books.length > 0
          ? <Btn small kind="ghost" onClick={() => showSource({ query: name, linkTo })} tip={`Search the book for "${name}" and jump to the best page`}><Icon name="search" size={14} /> Find in book</Btn>
          : <span className="small muted">Add a PDF under Source books to link pages.</span>}
      </div>
    </div>
  );
}
