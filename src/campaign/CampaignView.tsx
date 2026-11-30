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
import { ClaudePrep } from './ClaudePrep';
import { RelevantView } from './RelevantView';

const SECTION_TIPS: Record<string, string> = {
  relevant: 'What matters right now: where the party is, and the people, quests and items most likely to come up',
  prep: 'Plan the next session: suggestions, Claude prep, quick log and the party at a glance',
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
  { key: 'relevant', label: 'Right now', icon: 'eye' }, { key: 'prep', label: 'Prep', icon: 'compass' }, { key: 'sessions', label: 'Sessions', icon: 'scroll' },
  { key: 'characters', label: 'PCs', icon: 'shield' }, { key: 'npcs', label: 'NPCs', icon: 'user' },
  { key: 'quests', label: 'Quests', icon: 'quest' }, { key: 'items', label: 'Items', icon: 'gem' },
  { key: 'locations', label: 'Places', icon: 'pin' }, { key: 'factions', label: 'Factions', icon: 'flag' },
  { key: 'encounters', label: 'Encounters', icon: 'swords' }, { key: 'notes', label: 'Notes', icon: 'note' },
  { key: 'search', label: 'Search', icon: 'search' },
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
          <button key={String(r.id)} className={'list-row' + (r.id === selId ? ' active' : '')} onClick={() => openSection(section, String(r.id))}>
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
  const open = useApp((s) => s.openDrawer);
  const notify = useApp((s) => s.notify);
  const sessionRec = snap.sessions.find((s) => s.number === current);
  const lastEvents = snap.events.filter((e) => e.sessionNumber === current).sort((a, b) => b.when - a.when);
  const openQuests = snap.quests.filter((q) => q.status === 'open');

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
      <ClaudePrep snap={snap} />
      <section className="card">
        <h2>Session {current}</h2>
        <div className="row wrap">
          {!sessionRec && <Btn kind="primary" onClick={startSession}>Start session {current}</Btn>}
          {sessionRec && <Btn onClick={() => open('sessions', sessionRec.id)}>Open session record</Btn>}
          {sessionRec && <Btn onClick={finishSession}>Finish session {current}</Btn>}
        </div>
        <h4>Quick log</h4>
        <EventComposer snap={snap} sessionNumber={current} />
        <div className="timeline">{lastEvents.slice(0, 6).map((e) => <EventRow key={e.id} e={e} snap={snap} />)}</div>
      </section>

      <section className="card">
        <h2>Prep for next time</h2>
        {suggestions.length === 0 && <p className="muted">Nothing flagged. Add quests, NPCs and session events and suggestions will appear here.</p>}
        <ul className="suggestions">
          {suggestions.map((s, i) => (
            <li key={i} className={`sug sug-${s.kind}`}>
              {s.ref ? <button className="linkish" onClick={() => open(s.ref!.table, s.ref!.id)}>{s.text}</button> : s.text}
            </li>
          ))}
        </ul>
      </section>

      <section className="card">
        <h2>Open quests ({openQuests.length})</h2>
        {openQuests.map((q) => (
          <div key={q.id} className="quest-line">
            <button className="linkish" onClick={() => open('quests', q.id)}><b>{q.title}</b></button>
            {q.nextStep && <div className="small"><span className="muted">Next:</span> <MentionText text={q.nextStep} /></div>}
          </div>
        ))}
      </section>

      <section className="card">
        <h2>Party</h2>
        {snap.characters.length === 0 && <p className="muted">No PCs yet.</p>}
        <div className="party">
          {snap.characters.map((c) => (
            <button key={c.id} className="pc-chip" onClick={() => open('characters', c.id)} style={{ borderColor: c.color }}>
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
        <button key={h.table + h.id} className="list-row" onClick={() => (h.table === 'scenes' ? openScene(h.id) : open(h.table, h.id))}>
          <b>{h.title}</b><span className="muted small">{h.table} · {h.snippet}</span>
        </button>
      ))}
    </div>
  );
}
