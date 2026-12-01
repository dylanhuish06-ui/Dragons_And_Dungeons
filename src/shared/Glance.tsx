// Quick-glance cards: hover anything that stands for a record (a row, a card, an @-mention) and see
// what you'd need at the table without opening it.
import type { ReactNode } from 'react';
import type { Snapshot } from '../data/campaignData';
import { plain } from '../data/mentions';
import type { CreatureTemplate, LoreCategory, TableName } from '../data/types';
import { useCompendium } from '../compendium/Picker';

const cut = (s: string | undefined, n: number) => { const t = plain(s ?? '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1).replace(/[\s,;:.]+\S*$/, '') + '…' : t; };
const firstSentence = (s: string | undefined, n = 170) => { const t = plain(s ?? '').trim(); const m = /^(.{20,}?[.!?])(\s|$)/.exec(t); return cut(m ? m[1] : t, n); };

export const LORE_LABEL: Record<LoreCategory, string> = { geography: 'Geography', history: 'History', society: 'Peoples & society', faction: 'Factions', religion: 'Religion', magic: 'Magic', other: 'Other' };

function Line({ k, children }: { k: string; children: ReactNode }) {
  if (children === '' || children == null || children === false) return null;
  return <div className="g-line"><span className="g-k">{k}</span><span>{children}</span></div>;
}

function Stat({ m }: { m?: CreatureTemplate }) {
  if (!m) return null;
  return <div className="g-stats"><span>{m.name}</span><span>AC <b>{m.ac}</b></span><span>HP <b>{m.hp}</b></span><span>CR <b>{m.cr < 1 && m.cr > 0 ? `1/${Math.round(1 / m.cr)}` : m.cr}</b></span><span>Spd {m.speed.split(',')[0]}</span></div>;
}

/** The card itself. `why` is the optional "why it's here" line from the Right now view. */
export function Glance({ snap, table, id, why }: { snap: Snapshot; table: TableName; id: string; why?: string }) {
  const monsters = useCompendium('monsters');
  const rows = snap[table] as unknown as Record<string, unknown>[] | undefined;
  const r = rows?.find((x) => x.id === id);
  if (!r) return null;
  const loc = (lid: unknown) => snap.locations.find((l) => l.id === lid)?.name ?? '';
  const npc = (nid: unknown) => snap.npcs.find((n) => n.id === nid)?.name ?? '';
  const owner = (t: unknown, oid: unknown) => t === 'pc' ? snap.characters.find((c) => c.id === oid)?.name : t === 'npc' ? npc(oid) : t === 'location' ? loc(oid) : t === 'party' ? 'Party stash' : t === 'none' ? 'Lost' : '';
  let head: ReactNode = null; let body: ReactNode = null; let tags: string[] = [];

  switch (table) {
    case 'npcs': {
      const n = snap.npcs.find((x) => x.id === id)!;
      const tpl = monsters?.find((m) => m.id === n.creatureTemplateId);
      const carried = snap.items.filter((i) => i.ownerType === 'npc' && i.ownerId === n.id).map((i) => i.name);
      const faction = snap.factions.find((f) => f.id === n.factionId)?.name;
      head = <><b>{n.name}</b><span>{[n.race, n.role].filter(Boolean).join(' · ')}</span></>;
      tags = [n.attitude, n.status !== 'alive' ? n.status : ''].filter(Boolean);
      body = <>
        <Stat m={tpl} />
        <Line k="Where">{loc(n.locationId)}</Line>
        <Line k="With">{faction}</Line>
        <Line k="Carries">{carried.join(', ')}</Line>
        {n.notes && <p>{firstSentence(n.notes, 190)}</p>}
        {n.secrets && <p className="g-secret"><span className="g-k">Secret</span> {cut(n.secrets, 170)}</p>}
      </>;
      break;
    }
    case 'characters': {
      const c = snap.characters.find((x) => x.id === id)!;
      head = <><b>{c.name}</b><span>{[c.race, c.className && `${c.className} ${c.level}`].filter(Boolean).join(' · ')}{c.player ? ` · ${c.player}` : ''}</span></>;
      body = <>
        <div className="g-stats"><span>HP <b>{c.hp}/{c.maxHp}</b></span><span>AC <b>{c.ac}</b></span><span>PP <b>{c.passivePerception}</b></span><span>Init <b>{c.initiativeBonus >= 0 ? '+' : ''}{c.initiativeBonus}</b></span></div>
        <Line k="Magic">{snap.items.filter((i) => i.ownerType === 'pc' && i.ownerId === c.id && i.magic).map((i) => i.name + (i.attuned ? ' (attuned)' : '')).join(', ')}</Line>
        {c.notes && <p>{firstSentence(c.notes)}</p>}
      </>;
      break;
    }
    case 'quests': {
      const q = snap.quests.find((x) => x.id === id)!;
      const encs = snap.encounters.filter((e) => e.questId === q.id).map((e) => e.name);
      head = <><b>{q.title}</b><span>{q.giverNpcId ? `From ${npc(q.giverNpcId)}` : 'Quest'}</span></>;
      tags = [q.status];
      body = <>
        {q.hook && <p>{cut(q.hook, 200)}</p>}
        <Line k="Next">{cut(q.nextStep, 200)}</Line>
        <Line k="Fights">{encs.slice(0, 4).join(', ') + (encs.length > 4 ? ` +${encs.length - 4}` : '')}</Line>
        {q.notes && <p className="g-dim">{cut(q.notes, 150)}</p>}
      </>;
      break;
    }
    case 'items': {
      const i = snap.items.find((x) => x.id === id)!;
      head = <><b>{i.name}</b><span>{[i.magic ? i.rarity : 'Mundane', owner(i.ownerType, i.ownerId)].filter(Boolean).join(' · ')}</span></>;
      tags = [i.magic && !i.identified ? 'unidentified' : '', i.requiresAttunement ? (i.attuned ? 'attuned' : 'needs attunement') : ''].filter(Boolean);
      body = <>
        {i.maxCharges > 0 && <div className="g-stats"><span>Charges <b>{i.charges}/{i.maxCharges}</b></span></div>}
        {i.notes && <p>{cut(i.notes, 230)}</p>}
      </>;
      break;
    }
    case 'locations': {
      const l = snap.locations.find((x) => x.id === id)!;
      const people = snap.npcs.filter((n) => n.locationId === l.id && n.status !== 'dead').map((n) => n.name);
      const parent = loc(l.parentId);
      head = <><b>{l.name}</b><span>{[l.kind, parent && `in ${parent}`].filter(Boolean).join(' · ')}</span></>;
      body = <>
        {!!l.traits?.length && <ul className="g-traits">{l.traits.slice(0, 3).map((t) => <li key={t}>{cut(t, 110)}</li>)}</ul>}
        {!l.traits?.length && l.description && <p>{firstSentence(l.description, 200)}</p>}
        {l.atmosphere && <p className="g-dim">{cut(l.atmosphere, 140)}</p>}
        <Line k="Danger">{cut(l.dangers, 120)}</Line>
        <Line k="Here">{people.slice(0, 5).join(', ') + (people.length > 5 ? ` +${people.length - 5}` : '')}</Line>
      </>;
      break;
    }
    case 'factions': {
      const f = snap.factions.find((x) => x.id === id)!;
      const members = snap.npcs.filter((n) => n.factionId === f.id).map((n) => n.name);
      head = <><b>{f.name}</b><span>Faction</span></>;
      tags = [f.attitude];
      body = <>
        {f.goals && <p><span className="g-k">Wants</span> {cut(f.goals, 200)}</p>}
        <Line k="Members">{members.slice(0, 5).join(', ') + (members.length > 5 ? ` +${members.length - 5}` : '')}</Line>
      </>;
      break;
    }
    case 'lore': {
      const w = snap.lore.find((x) => x.id === id)!;
      head = <><b>{w.title}</b><span>{LORE_LABEL[w.category]}</span></>;
      body = <>
        {w.summary && <p>{cut(w.summary, 200)}</p>}
        {w.common && <p className="g-dim"><span className="g-k">Players know</span> {cut(w.common, 150)}</p>}
        {!w.summary && w.body && <p>{firstSentence(w.body, 200)}</p>}
      </>;
      break;
    }
    case 'encounters': {
      const e = snap.encounters.find((x) => x.id === id)!;
      head = <><b>{e.name}</b><span>{loc(e.locationId) || 'Encounter'}</span></>;
      body = <>
        <Line k="Foes">{e.creatures.map((c) => `${c.count}× ${monsters?.find((m) => m.id === c.templateId)?.name ?? '?'}`).join(', ')}</Line>
        {e.notes && <p>{cut(e.notes, 180)}</p>}
      </>;
      break;
    }
    case 'notes': { const n = snap.notes.find((x) => x.id === id)!; head = <><b>{n.title}</b><span>Note</span></>; body = <p>{cut(n.body, 260)}</p>; break; }
    case 'sessions': { const s = snap.sessions.find((x) => x.id === id)!; head = <><b>Session {s.number}{s.title ? `: ${s.title}` : ''}</b><span>{s.date}</span></>; body = <p>{cut(s.summary, 260)}</p>; break; }
    default: return null;
  }
  return (
    <div className="glance-in">
      <div className="g-head">{head}{tags.length > 0 && <span className="g-tags">{tags.map((t) => <i key={t} className={`g-tag g-${t.replace(/\s+/g, '-')}`}>{t}</i>)}</span>}</div>
      <div className="g-body">{body}</div>
      {why && <div className="g-why"><span className="g-k">Why now</span> {why}</div>}
    </div>
  );
}
