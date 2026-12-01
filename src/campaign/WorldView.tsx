// Campaign → World: geography, history, peoples, factions, religion and magic in one searchable chart.
// Places and factions you already keep show up here too, so nothing is entered twice.
import { useMemo, useState } from 'react';
import type { Snapshot } from '../data/campaignData';
import { create } from '../data/db';
import { plain } from '../data/mentions';
import type { LoreCategory, SourceRef, TableName } from '../data/types';
import { useApp } from '../store';
import { Btn, Empty } from '../shared/ui';
import { Icon } from '../shared/icons';
import { LORE_LABEL } from '../shared/Glance';
import { showSource } from '../sources/SourceViewer';

type Cat = LoreCategory | 'all';
const CATS: Cat[] = ['all', 'geography', 'history', 'society', 'faction', 'religion', 'magic', 'other'];

interface Entry { table: TableName; id: string; title: string; cat: LoreCategory; kind: string; summary: string; facts: string[]; sources: SourceRef[]; hay: string }

const first = (s: string, n = 160) => { const t = plain(s).replace(/\s+/g, ' ').trim(); const m = /^(.{20,}?[.!?])(\s|$)/.exec(t); const r = m ? m[1] : t; return r.length > n ? r.slice(0, n - 1) + '…' : r; };

export function worldEntries(snap: Snapshot): Entry[] {
  const loc = (id: string) => snap.locations.find((l) => l.id === id)?.name ?? '';
  const out: Entry[] = [];
  for (const l of snap.locations) {
    const traits = l.traits ?? [];
    out.push({ table: 'locations', id: l.id, title: l.name, cat: 'geography', kind: [l.kind, l.parentId && `in ${loc(l.parentId)}`].filter(Boolean).join(' · ') || 'Place',
      summary: first(l.description), facts: [...traits.slice(0, 3), l.climate ? `Climate: ${l.climate}` : '', l.ruler ? `Ruled by ${l.ruler}` : ''].filter(Boolean),
      sources: l.sources ?? [], hay: [l.name, l.kind, l.description, l.atmosphere, l.climate, l.population, l.ruler, l.dangers, ...traits].join(' ') });
  }
  for (const f of snap.factions) {
    const members = snap.npcs.filter((n) => n.factionId === f.id).map((n) => n.name);
    out.push({ table: 'factions', id: f.id, title: f.name, cat: 'faction', kind: `Faction · ${f.attitude}`, summary: first(f.goals),
      facts: members.length ? [`Members: ${members.slice(0, 4).join(', ')}${members.length > 4 ? '…' : ''}`] : [], sources: f.sources ?? [], hay: [f.name, f.goals, f.notes, ...members].join(' ') });
  }
  for (const w of snap.lore) {
    out.push({ table: 'lore', id: w.id, title: w.title, cat: w.category, kind: LORE_LABEL[w.category], summary: w.summary || first(w.common || w.body),
      facts: w.common && w.summary ? [`Players know: ${first(w.common, 110)}`] : [], sources: w.sources ?? [], hay: [w.title, w.summary, w.common, w.body].join(' ') });
  }
  return out;
}

export function WorldView({ snap }: { snap: Snapshot }) {
  const [cat, setCat] = useState<Cat>('all');
  const [q, setQ] = useState('');
  const [mode, setMode] = useState<'chart' | 'cards'>(() => (typeof window !== 'undefined' && window.innerWidth < 700 ? 'cards' : 'chart'));
  const open = useApp((s) => s.openDrawer);
  const all = useMemo(() => worldEntries(snap), [snap]);
  const needle = q.trim().toLowerCase();
  const counts = useMemo(() => { const c: Record<string, number> = { all: all.length }; for (const e of all) c[e.cat] = (c[e.cat] ?? 0) + 1; return c; }, [all]);
  const rows = all
    .filter((e) => cat === 'all' || e.cat === cat)
    .filter((e) => !needle || plain(e.hay).toLowerCase().includes(needle))
    .sort((a, b) => CATS.indexOf(a.cat) - CATS.indexOf(b.cat) || (needle ? Number(!a.title.toLowerCase().includes(needle)) - Number(!b.title.toLowerCase().includes(needle)) : 0) || a.title.localeCompare(b.title));
  const add = async () => {
    const category: LoreCategory = cat === 'all' ? 'history' : cat;
    const r = await create('lore', { campaignId: snap.campaigns[0].id, category, title: needle ? q.trim() : 'New entry' });
    open('lore', r.id);
  };
  const pages = (e: Entry) => e.sources.length > 0 && (
    <span className="world-pages">{e.sources.slice(0, 3).map((s, i) => <button key={i} className="page-chip-mini" onClick={(ev) => { ev.stopPropagation(); showSource({ doc: s.doc, page: s.page }); }} data-tip={`Open ${s.doc} at page ${s.page}`}>p.{s.page}</button>)}</span>
  );

  return (
    <div className="world">
      <div className="world-head">
        <div className="world-search"><Icon name="search" size={18} /><input placeholder="Search the world: places, peoples, gods, history…" value={q} onChange={(e) => setQ(e.target.value)} />{q && <button className="linkish small" onClick={() => setQ('')}>clear</button>}</div>
        <div className="seg" role="group" aria-label="View">
          <button className={mode === 'chart' ? 'active' : ''} onClick={() => setMode('chart')} data-tip="One row per entry, easy to scan">Chart</button>
          <button className={mode === 'cards' ? 'active' : ''} onClick={() => setMode('cards')} data-tip="Bigger cards with more detail">Cards</button>
        </div>
        <Btn kind="primary" small onClick={add}>+ {needle ? `"${q.trim()}"` : cat === 'all' ? 'World entry' : LORE_LABEL[cat]}</Btn>
      </div>
      <div className="world-cats">
        {CATS.map((c) => (counts[c] || c === 'all' || c === cat) ? <button key={c} className={'cat-chip cat-' + c + (cat === c ? ' active' : '')} onClick={() => setCat(c)}>{c === 'all' ? 'Everything' : LORE_LABEL[c]} <span>{counts[c] ?? 0}</span></button> : null)}
        <span className="muted small">{['religion', 'magic', 'society', 'history'].filter((c) => !counts[c]).length ? 'Empty kinds are hidden; add one with the button.' : ''}</span>
      </div>
      {rows.length === 0 && <Empty>{needle ? `Nothing matches "${q}". Add it as a new entry?` : 'Nothing here yet. Add places and factions in their sections, or a world entry with the button above.'}</Empty>}
      {mode === 'chart' && rows.length > 0 && (
        <table className="world-chart">
          <thead><tr><th>Name</th><th>Kind</th><th>At a glance</th><th>Stand-out details</th><th>Pages</th></tr></thead>
          <tbody>
            {rows.map((e) => (
              <tr key={e.table + e.id} onClick={() => open(e.table, e.id)} data-glance={`${e.table}:${e.id}`} tabIndex={0} onKeyDown={(ev) => ev.key === 'Enter' && open(e.table, e.id)}>
                <td><b>{e.title}</b></td>
                <td><span className={'cat-dot cat-' + e.cat} />{e.kind}</td>
                <td>{e.summary}</td>
                <td>{e.facts.length ? <ul className="facts">{e.facts.slice(0, 3).map((f) => <li key={f}>{f}</li>)}</ul> : <span className="muted">—</span>}</td>
                <td>{pages(e) || <span className="muted">—</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {mode === 'cards' && rows.length > 0 && (
        <div className="world-cards">
          {rows.map((e) => (
            <button key={e.table + e.id} className={'world-card cat-' + e.cat} onClick={() => open(e.table, e.id)} data-glance={`${e.table}:${e.id}`}>
              <span className="small muted"><span className={'cat-dot cat-' + e.cat} />{e.kind}</span>
              <b>{e.title}</b>
              {e.summary && <span className="small">{e.summary}</span>}
              {e.facts.length > 0 && <ul className="facts">{e.facts.slice(0, 4).map((f) => <li key={f}>{f}</li>)}</ul>}
              {pages(e)}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
