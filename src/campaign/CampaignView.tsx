import { useMemo, useState } from 'react';
import { create, patch } from '../data/db';
import { search, titleOf, type Snapshot } from '../data/campaignData';
import type { TableName } from '../data/types';
import { useApp, SECTION_TABLE, type CampaignSection } from '../store';
import { Btn, Empty, MentionText } from '../shared/ui';
import { RecordEditor, createRecord, EventComposer, EventRow } from './editors';
import { prepSuggestions } from './prep';
import { Icon, type IconName } from '../shared/icons';
import { ImportPcModal } from '../import/ImportPcModal';
import { SessionNotes } from './SessionNotes';
import { relevance } from './relevance';
import { pagesToRead } from './sourcePages';
import { showSource } from '../sources/SourceViewer';
import { RelevantView } from './RelevantView';
import { WorldView } from './WorldView';
import { SourcesView } from '../sources/SourcesView';

const SECTION_TIPS: Record<string, string> = {
  relevant: 'What matters right now: where the party is, and the people, quests and items most likely to come up',
  world: 'The world at a glance: geography, history, peoples, factions, religion and magic, all searchable',
  sources: 'Your PDFs: open any page, search them, and link pages to places, people and quests',
  prep: 'Session summary: last time, where they are, threads to pull, who might show up, plus detailed notes from your source books',
  sessions: 'Each session with its recap and a timeline of what happened',
  characters: 'Player characters: stats, HP, inventory and attunement',
  npcs: 'Everyone the party meets, with secrets only you can see',
  quests: 'Open threads and their next steps',
  items: 'Loot and magic items: who has them, charges and attunement',
  locations: 'Places, with read-aloud descriptions and who is there',
  factions: 'Groups, their goals and how they feel about the party',
  encounters: 'Prepared fights with difficulty worked out for your party',
  notes: 'Anything else. Type @ to link people, places and items',
  search: 'Find anything in this campaign',
};

const SECTIONS: { key: CampaignSection; label: string; icon: IconName }[] = [
  { key: 'relevant', label: 'Right now', icon: 'eye' }, { key: 'world', label: 'World', icon: 'globe' }, { key: 'prep', label: 'Session summary', icon: 'compass' }, { key: 'sessions', label: 'Sessions', icon: 'scroll' },
  { key: 'characters', label: 'PCs', icon: 'shield' }, { key: 'npcs', label: 'NPCs', icon: 'user' },
  { key: 'quests', label: 'Quests', icon: 'quest' }, { key: 'items', label: 'Items', icon: 'gem' },
  { key: 'locations', label: 'Places', icon: 'pin' }, { key: 'factions', label: 'Factions', icon: 'flag' },
  { key: 'encounters', label: 'Encounters', icon: 'swords' }, { key: 'notes', label: 'Notes', icon: 'note' },
  { key: 'sources', label: 'Source books', icon: 'book' }, { key: 'search', label: 'Search', icon: 'search' },
];

function subtitle(table: TableName, r: Record<string, unknown>, snap: Snapshot): string {
  switch (table) {
    case 'characters': return [r.race, r.className, `lvl ${r.level}`, `${r.hp}/${r.maxHp} HP`].filter(Boolean).join(' · ');
    case 'npcs': return [r.role, r.attitude, r.status !== 'alive' ? r.status : ''].filter(Boolean).join(' · ');
    case 'items': {
      const owner = r.ownerType === 'pc' ? snap.characters.find((c) => c.id === r.ownerId)?.name : r.ownerType === 'npc' ? snap.npcs.find((c) => c.id === r.ownerId)?.name : r.ownerType === 'location' ? snap.locations.find((c) => c.id === r.ownerId)?.name : r.ownerType === 'party' ? 'party stash' : '';
      return [r.magic ? r.rarity : '', owner, r.attuned ? 'attuned' : '', r.magic && !r.identified ? 'unidentified' : ''].filter(Boolean).join(' · ');
    }
    case 'quests': return String(r.status);
    case 'locations': return String(r.kind ?? '');
    case 'factions': return String(r.attitude);
    case 'sessions': return String(r.date ?? '');
    case 'encounters': return `${(r.creatures as unknown[]).length} creature types`;
    default: return '';
  }
}

function sortRows(table: TableName, rows: Record<string, unknown>[]) {
  if (table === 'sessions') return [...rows].sort((a, b) => Number(b.number) - Number(a.number));
  if (table === 'quests') { const o: Record<string, number> = { open: 0, done: 1, failed: 2 }; return [...rows].sort((a, b) => o[String(a.status)] - o[String(b.status)] || titleOf(table, a).localeCompare(titleOf(table, b))); }
  if (table === 'notes') return [...rows].sort((a, b) => Number(b.updatedAt) - Number(a.updatedAt));
  return [...rows].sort((a, b) => titleOf(table, a).localeCompare(titleOf(table, b)));
}

export function CampaignView({ snap }: { snap: Snapshot }) {
  const { section, selected, openSection } = useApp();
  const table = SECTION_TABLE[section];
  const selId = selected[section];
  return (
    <div className={'campaign' + (selId && table ? ' has-detail' : '')}>
      <nav className="subnav">
        {SECTIONS.map((s) => <button key={s.key} className={section === s.key ? 'active' : ''} onClick={() => openSection(s.key)} data-tip={SECTION_TIPS[s.key]}><Icon name={s.icon} /> <span>{s.label}</span></button>)}
      </nav>
      {section === 'relevant' && <RelevantView snap={snap} />}
      {section === 'world' && <WorldView snap={snap} />}
      {section === 'sources' && <SourcesView />}
      {section === 'prep' && <PrepView snap={snap} />}
      {section === 'search' && <SearchView snap={snap} />}
      {table && <ListDetail snap={snap} section={section} table={table} selId={selId} />}
    </div>
  );
}

function ListDetail({ snap, section, table, selId }: { snap: Snapshot; section: CampaignSection; table: TableName; selId?: string }) {
  const openSection = useApp((s) => s.openSection);
  const [filter, setFilter] = useState('');
  const [importing, setImporting] = useState(false);
  const rows = sortRows(table, snap[table] as unknown as Record<string, unknown>[]).filter((r) => !filter || titleOf(table, r).toLowerCase().includes(filter.toLowerCase()));
  const label = SECTIONS.find((s) => s.key === section)!.label;
  const add = async () => { const id = await createRecord(table, snap.campaigns[0].id); openSection(section, id); };
  return (
    <>
      <div className="list-pane">
        <div className="list-head">
          <input placeholder={`Filter ${label.toLowerCase()}…`} value={filter} onChange={(e) => setFilter(e.target.value)} />
          {table === 'characters' && <Btn small onClick={() => setImporting(true)} title="Import from D&D Beyond or a PDF sheet">Import</Btn>}
          <Btn kind="primary" small onClick={add}>+ New</Btn>
        </div>
        {importing && <ImportPcModal snap={snap} onClose={() => setImporting(false)} onDone={(id) => { setImporting(false); openSection(section, id); }} />}
        {rows.length === 0 && <Empty>No {label.toLowerCase()} yet.</Empty>}
        {rows.map((r) => (
          <button key={String(r.id)} className={'list-row' + (r.id === selId ? ' active' : '')} onClick={() => openSection(section, String(r.id))} data-glance={`${table}:${r.id}`}>
            <b>{titleOf(table, r)}</b>
            <span className="muted small">{subtitle(table, r, snap)}</span>
          </button>
        ))}
      </div>
      <div className="detail-pane">
        {selId ? (
          <>
            <button className="back linkish" onClick={() => useApp.setState((s) => ({ selected: { ...s.selected, [section]: undefined } }))}><Icon name="back" size={16} /> {label}</button>
            <RecordEditor key={selId} table={table} id={selId} snap={snap} />
          </>
        ) : <Empty>Pick something on the left, or add a new one.</Empty>}
      </div>
    </>
  );
}

function PrepView({ snap }: { snap: Snapshot }) {
  const campaign = snap.campaigns[0];
  const current = campaign.currentSessionNumber;
  const suggestions = useMemo(() => prepSuggestions(snap), [snap]);
  const rel = useMemo(() => relevance(snap), [snap]);
  const open = useApp((s) => s.openDrawer);
  const notify = useApp((s) => s.notify);
  const sessionRec = snap.sessions.find((s) => s.number === current);
  const prevRec = [...snap.sessions].filter((s) => s.number < current).sort((a, b) => b.number - a.number)[0];
  const prevNo = prevRec?.number ?? current - 1;
  const prevEvents = snap.events.filter((e) => e.sessionNumber === prevNo).sort((a, b) => a.when - b.when);
  const nowEvents = snap.events.filter((e) => e.sessionNumber === current).sort((a, b) => b.when - a.when);
  const L = rel.location;
  const family = L ? new Set([L.id, L.parentId, ...snap.locations.filter((l) => l.parentId === L.id).map((l) => l.id)].filter(Boolean)) : new Set<string>();
  const fights = snap.encounters.filter((e) => family.has(e.locationId));
  const pages = useMemo(() => pagesToRead(snap).slice(0, 10), [snap]);

  const startSession = async () => {
    if (!sessionRec) await create('sessions', { campaignId: campaign.id, number: current, date: new Date().toISOString().slice(0, 10) });
    notify(`Session ${current} started`);
  };
  const finishSession = async () => {
    await patch('campaigns', campaign.id, { currentSessionNumber: current + 1 });
    notify(`Session ${current} closed. Next up: session ${current + 1}`);
  };

  return (
    <div className="prep">
      <section className="card session-summary">
        <h2>Session {current}{sessionRec?.title ? `: ${sessionRec.title}` : ''}</h2>
        <div className="row wrap">
          {!sessionRec && <Btn kind="primary" onClick={startSession}>Start session {current}</Btn>}
          {sessionRec && <span className="badge">In progress · started {sessionRec.date}</span>}
          {sessionRec && <Btn onClick={() => open('sessions', sessionRec.id)}>Session record</Btn>}
          {sessionRec && <Btn onClick={finishSession}>Finish session {current}</Btn>}
        </div>

        <div className="summary-grid">
          <div className="summary-block">
            <h4>Last time{prevNo > 0 ? ` · session ${prevNo}` : ''}</h4>
            {prevRec?.summary ? <MentionText text={prevRec.summary} />
              : prevEvents.length ? <ul className="tight">{prevEvents.slice(-5).map((e) => <li key={e.id}><MentionText text={e.text} /></li>)}</ul>
              : <p className="muted small">{current === 1 ? 'This is the first session.' : 'No recap or log for last session.'}</p>}
          </div>

          <div className="summary-block">
            <h4>Where they are</h4>
            {L ? <>
              <button className="linkish" onClick={() => open('locations', L.id)} data-glance={`locations:${L.id}`}><b>{L.name}</b></button>{L.kind && <span className="muted small"> · {L.kind}</span>}
              {!!L.traits?.length && <ul className="traits">{L.traits.slice(0, 3).map((t) => <li key={t}>{t}</li>)}</ul>}
              {!L.traits?.length && L.description && <p className="small"><MentionText text={L.description} /></p>}
            </> : <p className="muted small">Not set. Pick it in Right now.</p>}
          </div>

          <div className="summary-block">
            <h4>Threads to pull</h4>
            {rel.quests.length === 0 && <p className="muted small">No open quests.</p>}
            {rel.quests.slice(0, 4).map(({ rec }) => (
              <div key={rec.id} className="thread">
                <button className="linkish" onClick={() => open('quests', rec.id)} data-glance={`quests:${rec.id}`}><b>{rec.title}</b></button>
                {rec.nextStep && <div className="small"><span className="muted">Next:</span> <MentionText text={rec.nextStep} /></div>}
              </div>
            ))}
          </div>

          <div className="summary-block">
            <h4>Likely to appear</h4>
            {rel.npcs.length === 0 && <p className="muted small">Nobody stands out yet.</p>}
            <div className="chips">{rel.npcs.slice(0, 6).map(({ rec }) => <button key={rec.id} className={`chip chip-npc att-${rec.attitude}`} onClick={() => open('npcs', rec.id)} data-glance={`npcs:${rec.id}`}>{rec.name}</button>)}</div>
            {fights.length > 0 && <>
              <h4>Ready to run here</h4>
              <div className="chips">{fights.slice(0, 6).map((e) => <button key={e.id} className="chip" onClick={() => open('encounters', e.id)} data-glance={`encounters:${e.id}`}>{e.name}</button>)}</div>
            </>}
          </div>
        </div>

        {pages.length > 0 && (
          <div className="row wrap pages-open">
            <span className="small muted"><Icon name="book" size={14} /> Pages to have open:</span>
            {pages.map((p) => <button key={p.ref.doc + p.ref.page} className="page-chip-mini" onClick={() => showSource({ doc: p.ref.doc, page: p.ref.page })} data-tip={`${p.ref.doc}, for ${p.why}`}>p.{p.ref.page}</button>)}
          </div>
        )}

        <h4>Quick log</h4>
        <EventComposer snap={snap} sessionNumber={current} />
        <div className="timeline">{nowEvents.slice(0, 6).map((e) => <EventRow key={e.id} e={e} snap={snap} />)}</div>
      </section>

      <SessionNotes snap={snap} />

      {suggestions.length > 0 && (
        <section className="card">
          <h2>Loose ends</h2>
          <ul className="suggestions">
            {suggestions.map((s, i) => (
              <li key={i} className={`sug sug-${s.kind}`}>
                {s.ref ? <button className="linkish" onClick={() => open(s.ref!.table, s.ref!.id)} data-glance={`${s.ref.table}:${s.ref.id}`}>{s.text}</button> : s.text}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="card">
        <h2>Party</h2>
        {snap.characters.length === 0 && <p className="muted">No PCs yet.</p>}
        <div className="party">
          {snap.characters.map((c) => (
            <button key={c.id} className="pc-chip" onClick={() => open('characters', c.id)} style={{ borderColor: c.color }} data-glance={`characters:${c.id}`}>
              <b>{c.name}</b>
              <span className="small">{c.className} {c.level} · AC {c.ac}</span>
              <span className="hpbar"><i style={{ width: `${Math.max(0, Math.min(100, (c.hp / Math.max(1, c.maxHp)) * 100))}%` }} /></span>
              <span className="small">{c.hp}/{c.maxHp} HP · PP {c.passivePerception}</span>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}

function SearchView({ snap }: { snap: Snapshot }) {
  const [q, setQ] = useState('');
  const open = useApp((s) => s.openDrawer);
  const openScene = useApp((s) => s.openScene);
  const hits = useMemo(() => search(snap, q), [snap, q]);
  return (
    <div className="search-view">
      <input autoFocus placeholder="Search everything in this campaign…" value={q} onChange={(e) => setQ(e.target.value)} />
      {q && hits.length === 0 && <Empty>No matches.</Empty>}
      {hits.map((h) => (
        <button key={h.table + h.id} className="list-row" data-glance={`${h.table}:${h.id}`} onClick={() => (h.table === 'scenes' ? openScene(h.id) : open(h.table, h.id))}>
          <b>{h.title}</b><span className="muted small">{h.table} · {h.snippet}</span>
        </button>
      ))}
    </div>
  );
}
