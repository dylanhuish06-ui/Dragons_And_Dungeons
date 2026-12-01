import { useState, type ReactNode } from 'react';
import { create, patch, remove } from '../data/db';
import { backlinks, titleOf, type Snapshot } from '../data/campaignData';
import { abilityMod, fmtMod, SIZE_CELLS } from '../data/srd';
import type { Character, Encounter, Faction, GameEvent, Item, Location, Lore, LoreCategory, NPC, Note, OwnerType, Quest, Session, SourceRef, TableMap, TableName, EventType } from '../data/types';
import { SourceRefs } from '../sources/SourcesView';
import { LORE_LABEL } from '../shared/Glance';
import { Btn, ConfirmBtn, Field, MentionArea, MentionText, NumInput, RefSelect, Select, TextInput, Toggle, Empty } from '../shared/ui';
import { CompendiumPicker, useCompendium } from '../compendium/Picker';
import { ItemCard, StatBlock } from '../compendium/StatBlock';
import { useApp, TABLE_SECTION } from '../store';
import { addMonsterTokens } from '../battle-map/actions';
import { db } from '../data/db';
import { Icon } from '../shared/icons';
import { showHandout } from '../tv/tv';

function TvButton({ campaignId, title, body }: { campaignId: string; title: string; body: string }) {
  const notify = useApp((s) => s.notify);
  return <Btn small onClick={async () => { await showHandout(campaignId, title, body); notify('Shown on the player screen'); }} title="Show this on the player screen"><Icon name="tv" size={16} /> Show players</Btn>;
}

const SOURCED: TableName[] = ['locations', 'npcs', 'factions', 'quests', 'items', 'encounters', 'notes', 'lore'];

type EditorProps<T extends TableName> = { snap: Snapshot; rec: TableMap[T] };

export function RecordEditor({ table, id, snap }: { table: TableName; id: string; snap: Snapshot }) {
  const rec = (snap[table] as unknown as { id: string }[]).find((r) => r.id === id);
  if (!rec) return <Empty>This record was deleted.</Empty>;
  const body = (() => {
    switch (table) {
      case 'characters': return <CharacterEditor snap={snap} rec={rec as Character} />;
      case 'npcs': return <NpcEditor snap={snap} rec={rec as NPC} />;
      case 'items': return <ItemEditor snap={snap} rec={rec as Item} />;
      case 'locations': return <LocationEditor snap={snap} rec={rec as Location} />;
      case 'factions': return <FactionEditor snap={snap} rec={rec as Faction} />;
      case 'quests': return <QuestEditor snap={snap} rec={rec as Quest} />;
      case 'sessions': return <SessionEditor snap={snap} rec={rec as Session} />;
      case 'notes': return <NoteEditor snap={snap} rec={rec as Note} />;
      case 'encounters': return <EncounterEditor snap={snap} rec={rec as Encounter} />;
      case 'events': return <EventEditor snap={snap} rec={rec as GameEvent} />;
      case 'lore': return <LoreEditor snap={snap} rec={rec as Lore} />;
      default: return <p className="muted">No editor for {table}.</p>;
    }
  })();
  return (
    <div className="editor">
      {body}
      {SOURCED.includes(table) && <SourceRefs table={table} id={id} name={titleOf(table, rec as Record<string, unknown>)} refs={(rec as { sources?: SourceRef[] }).sources ?? []} />}
      <Backlinks snap={snap} id={id} />
      <div className="editor-foot">
        <ConfirmBtn small label={table === 'sessions' ? 'Tap again: deletes the session and its log' : undefined} onConfirm={() => { remove(table, id); useApp.getState().closeDrawer(); }}>Delete</ConfirmBtn>
      </div>
    </div>
  );
}

function Backlinks({ snap, id }: { snap: Snapshot; id: string }) {
  const links = backlinks(snap, id);
  const open = useApp((s) => s.openDrawer);
  if (!links.length) return null;
  return (
    <div className="backlinks">
      <h4>Mentioned in</h4>
      {links.map((l) => <button key={l.table + l.id} className="link-row" data-glance={`${l.table}:${l.id}`} onClick={() => open(l.table, l.id)}>{l.title} <span className="muted">· {TABLE_SECTION[l.table] ?? l.table}</span></button>)}
    </div>
  );
}

const up = <T extends TableName>(table: T, id: string) => (changes: Partial<TableMap[T]>) => patch(table, id, changes);

function Title(p: { value: string; onSave: (v: string) => void; sub?: ReactNode }) {
  return <div className="editor-title"><TextInput value={p.value} onSave={p.onSave} />{p.sub}</div>;
}

function CharacterEditor({ snap, rec }: EditorProps<'characters'>) {
  const u = up('characters', rec.id);
  const items = snap.items.filter((i) => i.ownerType === 'pc' && i.ownerId === rec.id);
  const attuned = items.filter((i) => i.attuned).length;
  const open = useApp((s) => s.openDrawer);
  return (
    <>
      <Title value={rec.name} onSave={(name) => u({ name })} sub={<input type="color" value={rec.color} onChange={(e) => u({ color: e.target.value })} title="Token colour" />} />
      {rec.ddbId && <p className="small muted">Imported from <a className="linkish" href={`https://www.dndbeyond.com/characters/${rec.ddbId}`} target="_blank" rel="noreferrer">D&D Beyond #{rec.ddbId}</a>. To pull in changes, use Import again; it updates this PC.</p>}
      <div className="grid">
        <Field label="Player"><TextInput value={rec.player} onSave={(player) => u({ player })} /></Field>
        <Field label="Race / species"><TextInput value={rec.race} onSave={(race) => u({ race })} /></Field>
        <Field label="Class"><TextInput value={rec.className} onSave={(className) => u({ className })} /></Field>
        <Field label="Level"><NumInput value={rec.level} min={1} max={20} onSave={(level) => u({ level })} /></Field>
        <Field label="AC"><NumInput value={rec.ac} onSave={(ac) => u({ ac })} /></Field>
        <Field label="HP"><NumInput value={rec.hp} onSave={(hp) => u({ hp })} /></Field>
        <Field label="Max HP"><NumInput value={rec.maxHp} onSave={(maxHp) => u({ maxHp })} /></Field>
        <Field label="Speed (ft)"><NumInput value={rec.speed} onSave={(speed) => u({ speed })} /></Field>
        <Field label="Initiative bonus"><NumInput value={rec.initiativeBonus} onSave={(initiativeBonus) => u({ initiativeBonus })} /></Field>
        <Field label="Passive Perception"><NumInput value={rec.passivePerception} onSave={(passivePerception) => u({ passivePerception })} /></Field>
      </div>
      <div className="abil-edit">
        {(['str', 'dex', 'con', 'int', 'wis', 'cha'] as const).map((k) => (
          <Field key={k} label={`${k.toUpperCase()} ${fmtMod(abilityMod(rec.abilities[k]))}`}>
            <NumInput value={rec.abilities[k]} onSave={(v) => u({ abilities: { ...rec.abilities, [k]: v }, ...(k === 'dex' ? { initiativeBonus: abilityMod(v) } : {}) })} />
          </Field>
        ))}
      </div>
      <Btn small onClick={() => u({ hp: rec.maxHp, tempHp: 0 })}>Long rest (full HP)</Btn>
      <h4>Inventory {attuned > 0 && <span className={attuned > 3 ? 'warn' : 'muted'}>· attuned {attuned}/3</span>}</h4>
      {items.length ? items.map((i) => <button key={i.id} className="link-row" data-glance={`items:${i.id}`} onClick={() => open('items', i.id)}>{i.name}{i.attuned ? ' (attuned)' : ''}{i.magic && !i.identified ? ' (unidentified)' : ''}{i.maxCharges ? ` · ${i.charges}/${i.maxCharges} charges` : ''}</button>) : <p className="muted">Nothing yet. Add items in the Items section.</p>}
      <Field label="Spells & features" wide><MentionArea snap={snap} value={rec.spells} onSave={(spells) => u({ spells })} rows={3} placeholder="Spells known, features, things to remember" /></Field>
      <Field label="Notes" wide><MentionArea snap={snap} value={rec.notes} onSave={(notes) => u({ notes })} /></Field>
    </>
  );
}

function NpcEditor({ snap, rec }: EditorProps<'npcs'>) {
  const u = up('npcs', rec.id);
  const [picking, setPicking] = useState(false);
  const monsters = useCompendium('monsters');
  const tpl = monsters?.find((m) => m.id === rec.creatureTemplateId);
  const [showStats, setShowStats] = useState(false);
  return (
    <>
      <Title value={rec.name} onSave={(name) => u({ name })} />
      <div className="grid">
        <Field label="Role"><TextInput value={rec.role} onSave={(role) => u({ role })} placeholder="Innkeeper, villain, patron…" /></Field>
        <Field label="Race"><TextInput value={rec.race} onSave={(race) => u({ race })} /></Field>
        <Field label="Attitude"><Select value={rec.attitude} options={['friendly', 'neutral', 'hostile'] as const} onChange={(attitude) => u({ attitude })} /></Field>
        <Field label="Status"><Select value={rec.status} options={['alive', 'dead', 'missing'] as const} onChange={(status) => u({ status })} /></Field>
        <Field label="Location"><RefSelect snap={snap} table="locations" value={rec.locationId} onChange={(locationId) => u({ locationId })} /></Field>
        <Field label="Faction"><RefSelect snap={snap} table="factions" value={rec.factionId} onChange={(factionId) => u({ factionId })} /></Field>
      </div>
      <Field label="Stat block" wide>
        <div className="row">
          {tpl ? <Btn small onClick={() => setShowStats(!showStats)}>{showStats ? 'Hide' : 'Show'} {tpl.name}</Btn> : <span className="muted">None</span>}
          <Btn small onClick={() => setPicking(true)}>{tpl ? 'Change' : 'Pick from compendium'}</Btn>
          {tpl && <Btn small kind="ghost" onClick={() => u({ creatureTemplateId: '' })}>Clear</Btn>}
        </div>
      </Field>
      {showStats && tpl && <StatBlock m={tpl} />}
      {picking && <CompendiumPicker kind="monsters" title="Stat block for this NPC" onClose={() => setPicking(false)} onPick={(m) => { u({ creatureTemplateId: m.id }); setPicking(false); }} />}
      <div className="row"><TvButton campaignId={rec.campaignId} title={rec.name} body={[rec.race, rec.role].filter(Boolean).join(', ')} /></div>
      <Field label="Secrets (DM only)" wide><MentionArea snap={snap} value={rec.secrets} onSave={(secrets) => u({ secrets })} rows={3} /></Field>
      <Field label="Notes" wide><MentionArea snap={snap} value={rec.notes} onSave={(notes) => u({ notes })} /></Field>
    </>
  );
}

const OWNER_TYPES: { value: OwnerType; label: string }[] = [
  { value: 'party', label: 'Party stash' }, { value: 'pc', label: 'A PC' }, { value: 'npc', label: 'An NPC' }, { value: 'location', label: 'A location' }, { value: 'none', label: 'Nobody (lost)' },
];

function ItemEditor({ snap, rec }: EditorProps<'items'>) {
  const u = up('items', rec.id);
  const [picking, setPicking] = useState(false);
  const items = useCompendium('items');
  const tpl = items?.find((i) => i.id === rec.itemTemplateId);
  const notify = useApp((s) => s.notify);
  const attunedCount = rec.ownerType === 'pc' ? snap.items.filter((i) => i.ownerType === 'pc' && i.ownerId === rec.ownerId && i.attuned && i.id !== rec.id).length : 0;
  return (
    <>
      <Title value={rec.name} onSave={(name) => u({ name })} />
      <div className="row"><Btn small onClick={() => setPicking(true)}>{tpl ? `Based on ${tpl.name} · change` : 'Fill from compendium'}</Btn></div>
      {picking && <CompendiumPicker kind="items" title="Base this item on…" onClose={() => setPicking(false)} onPick={(t) => {
        u({ itemTemplateId: t.id, name: rec.name === 'New item' ? t.name : rec.name, magic: t.magic, rarity: t.rarity, requiresAttunement: t.attunement });
        setPicking(false);
      }} />}
      <div className="grid">
        <Field label="Owned by"><Select value={rec.ownerType} options={OWNER_TYPES} onChange={(ownerType) => u({ ownerType, ownerId: '', attuned: false })} /></Field>
        {rec.ownerType === 'pc' && <Field label="PC"><RefSelect snap={snap} table="characters" value={rec.ownerId} onChange={(ownerId) => u({ ownerId, attuned: false })} /></Field>}
        {rec.ownerType === 'npc' && <Field label="NPC"><RefSelect snap={snap} table="npcs" value={rec.ownerId} onChange={(ownerId) => u({ ownerId })} /></Field>}
        {rec.ownerType === 'location' && <Field label="Location"><RefSelect snap={snap} table="locations" value={rec.ownerId} onChange={(ownerId) => u({ ownerId })} /></Field>}
        <Field label="Rarity"><Select value={rec.rarity} options={['Common', 'Uncommon', 'Rare', 'Very Rare', 'Legendary', 'Artifact', 'Varies']} onChange={(rarity) => u({ rarity })} /></Field>
      </div>
      <div className="row wrap">
        <Toggle label="Magic" value={rec.magic} onChange={(magic) => u({ magic })} />
        <Toggle label="Identified" value={rec.identified} onChange={(identified) => u({ identified })} />
        <Toggle label="Needs attunement" value={rec.requiresAttunement} onChange={(requiresAttunement) => u({ requiresAttunement, attuned: requiresAttunement && rec.attuned })} />
        {rec.requiresAttunement && rec.ownerType === 'pc' && (
          <Toggle label="Attuned" value={rec.attuned} onChange={(attuned) => { if (attuned && attunedCount >= 3) notify('That PC is already attuned to 3 items.'); u({ attuned }); }} />
        )}
      </div>
      <div className="row">
        <Field label="Charges"><div className="row">
          <Btn small onClick={() => u({ charges: Math.max(0, rec.charges - 1) })}>−</Btn>
          <b className="big">{rec.charges}</b>
          <Btn small onClick={() => u({ charges: rec.maxCharges ? Math.min(rec.maxCharges, rec.charges + 1) : rec.charges + 1 })}>+</Btn>
        </div></Field>
        <Field label="Max charges"><NumInput value={rec.maxCharges} min={0} onSave={(maxCharges) => u({ maxCharges })} width={80} /></Field>
        {rec.maxCharges > 0 && <Btn small onClick={() => u({ charges: rec.maxCharges })}>Recharge</Btn>}
      </div>
      <Field label="Notes" wide><MentionArea snap={snap} value={rec.notes} onSave={(notes) => u({ notes })} /></Field>
      <div className="row"><TvButton campaignId={rec.campaignId} title={rec.identified ? rec.name : 'An unidentified item'} body={rec.identified ? (tpl ? [tpl.subtitle || `${tpl.category}, ${tpl.rarity.toLowerCase()}`, tpl.desc].filter(Boolean).join('\n') : rec.rarity) : `${rec.magic ? 'It hums with magic. ' : ''}You'll need to identify it to learn more.`} /></div>
      {tpl && <ItemCard it={tpl} />}
    </>
  );
}

function LocationEditor({ snap, rec }: EditorProps<'locations'>) {
  const u = up('locations', rec.id);
  const open = useApp((s) => s.openDrawer);
  const npcs = snap.npcs.filter((n) => n.locationId === rec.id);
  const kids = snap.locations.filter((l) => l.parentId === rec.id);
  const items = snap.items.filter((i) => i.ownerType === 'location' && i.ownerId === rec.id);
  return (
    <>
      <Title value={rec.name} onSave={(name) => u({ name })} />
      <div className="grid">
        <Field label="Kind"><TextInput value={rec.kind} onSave={(kind) => u({ kind })} placeholder="City, dungeon, tavern…" /></Field>
        <Field label="Inside"><RefSelect snap={snap} table="locations" value={rec.parentId} onChange={(parentId) => parentId !== rec.id && u({ parentId })} /></Field>
      </div>
      <Field label="What makes it unique (one per line)" wide><LinesInput value={rec.traits ?? []} onSave={(traits) => u({ traits })} placeholder={'The thing players will remember: a smell, a rule, a landmark, a strange custom.\nOne per line; the first three show everywhere this place appears.'} /></Field>
      <Field label="Description (read-aloud)" wide><MentionArea snap={snap} value={rec.description} onSave={(description) => u({ description })} /></Field>
      {rec.description.trim() && <TvButton campaignId={rec.campaignId} title={rec.name} body={rec.description} />}
      <Field label="Atmosphere: sights, sounds, smells" wide><MentionArea snap={snap} value={rec.atmosphere ?? ''} onSave={(atmosphere) => u({ atmosphere })} rows={2} placeholder="What the senses catch first" /></Field>
      <div className="grid">
        <Field label="Climate & weather"><TextInput value={rec.climate ?? ''} onSave={(climate) => u({ climate })} /></Field>
        <Field label="Population"><TextInput value={rec.population ?? ''} onSave={(population) => u({ population })} placeholder="Who lives here, how many" /></Field>
        <Field label="Ruled or run by"><TextInput value={rec.ruler ?? ''} onSave={(ruler) => u({ ruler })} /></Field>
      </div>
      <Field label="Dangers & hazards" wide><MentionArea snap={snap} value={rec.dangers ?? ''} onSave={(dangers) => u({ dangers })} rows={2} /></Field>
      <Field label="DM notes" wide><MentionArea snap={snap} value={rec.notes} onSave={(notes) => u({ notes })} /></Field>
      {(npcs.length > 0 || kids.length > 0 || items.length > 0) && <h4>Here</h4>}
      {kids.map((l) => <button key={l.id} className="link-row" data-glance={`locations:${l.id}`} onClick={() => open('locations', l.id)}>{l.name} <span className="muted small">place</span></button>)}
      {npcs.map((n) => <button key={n.id} className="link-row" data-glance={`npcs:${n.id}`} onClick={() => open('npcs', n.id)}>{n.name} <span className="muted small">{n.role || 'NPC'}</span></button>)}
      {items.map((i) => <button key={i.id} className="link-row" data-glance={`items:${i.id}`} onClick={() => open('items', i.id)}>{i.name} <span className="muted small">item</span></button>)}
    </>
  );
}

/** A textarea that saves as a list, one entry per line. */
function LinesInput({ value, onSave, placeholder }: { value: string[]; onSave: (v: string[]) => void; placeholder?: string }) {
  const [v, setV] = useState(value.join('\n'));
  return <textarea className="lines-input" rows={Math.max(3, value.length + 1)} value={v} placeholder={placeholder} onChange={(e) => setV(e.target.value)}
    onBlur={() => { const next = v.split('\n').map((x) => x.trim()).filter(Boolean); if (next.join('\n') !== value.join('\n')) onSave(next); }} />;
}

const LORE_CATS = (Object.keys(LORE_LABEL) as LoreCategory[]).map((value) => ({ value, label: LORE_LABEL[value] }));

function LoreEditor({ snap, rec }: EditorProps<'lore'>) {
  const u = up('lore', rec.id);
  return (
    <>
      <Title value={rec.title} onSave={(title) => u({ title })} />
      <div className="grid">
        <Field label="Kind"><Select value={rec.category} options={LORE_CATS} onChange={(category) => u({ category })} /></Field>
      </div>
      <Field label="At a glance (one line for the chart)" wide><TextInput value={rec.summary} onSave={(summary) => u({ summary })} placeholder="The one thing to remember" /></Field>
      <Field label="What the players know" wide><MentionArea snap={snap} value={rec.common} onSave={(common) => u({ common })} rows={3} placeholder="Common knowledge, rumours, what a local would say" /></Field>
      {rec.common.trim() && <TvButton campaignId={rec.campaignId} title={rec.title} body={rec.common} />}
      <Field label="The full story (DM only)" wide><MentionArea snap={snap} value={rec.body} onSave={(body) => u({ body })} rows={6} /></Field>
    </>
  );
}

function FactionEditor({ snap, rec }: EditorProps<'factions'>) {
  const u = up('factions', rec.id);
  const open = useApp((s) => s.openDrawer);
  const members = snap.npcs.filter((n) => n.factionId === rec.id);
  return (
    <>
      <Title value={rec.name} onSave={(name) => u({ name })} />
      <Field label="Attitude to the party"><Select value={rec.attitude} options={['ally', 'neutral', 'hostile'] as const} onChange={(attitude) => u({ attitude })} /></Field>
      <Field label="Goals" wide><MentionArea snap={snap} value={rec.goals} onSave={(goals) => u({ goals })} rows={3} /></Field>
      <Field label="Notes" wide><MentionArea snap={snap} value={rec.notes} onSave={(notes) => u({ notes })} /></Field>
      <h4>Members</h4>
      {members.length ? members.map((n) => <button key={n.id} className="link-row" data-glance={`npcs:${n.id}`} onClick={() => open('npcs', n.id)}>{n.name}{n.role ? ` · ${n.role}` : ''}</button>) : <p className="muted">Set an NPC's faction to list them here.</p>}
    </>
  );
}

function QuestEditor({ snap, rec }: EditorProps<'quests'>) {
  const current = snap.campaigns[0]?.currentSessionNumber ?? 1;
  const u = (changes: Partial<Quest>) => patch('quests', rec.id, { ...changes, lastTouchedSession: current });
  return (
    <>
      <Title value={rec.title} onSave={(title) => u({ title })} />
      <div className="grid">
        <Field label="Status"><Select value={rec.status} options={['open', 'done', 'failed'] as const} onChange={(status) => u({ status })} /></Field>
        <Field label="Quest giver"><RefSelect snap={snap} table="npcs" value={rec.giverNpcId} onChange={(giverNpcId) => u({ giverNpcId })} /></Field>
      </div>
      <p className="muted small">Last came up in session {rec.lastTouchedSession}. <button className="linkish" onClick={() => u({})}>Mark as touched now</button></p>
      <Field label="Hook" wide><MentionArea snap={snap} value={rec.hook} onSave={(hook) => u({ hook })} rows={2} /></Field>
      <Field label="Next step" wide><MentionArea snap={snap} value={rec.nextStep} onSave={(nextStep) => u({ nextStep })} rows={2} placeholder="What should happen next time this comes up?" /></Field>
      <Field label="Notes" wide><MentionArea snap={snap} value={rec.notes} onSave={(notes) => u({ notes })} /></Field>
    </>
  );
}

const EVENT_TYPES: EventType[] = ['discovery', 'social', 'combat', 'travel', 'off-table'];

export function EventComposer({ snap, sessionNumber }: { snap: Snapshot; sessionNumber: number }) {
  const [type, setType] = useState<EventType>('discovery');
  const [key, setKey] = useState(0);
  return (
    <div className="composer">
      <Select value={type} options={EVENT_TYPES} onChange={setType} />
      <MentionArea key={key} snap={snap} value="" rows={2} placeholder="What happened? Type @ to link people, places and items, then tap away to save."
        onSave={(text) => { if (!text.trim()) return; create('events', { campaignId: snap.campaigns[0].id, sessionNumber, when: Date.now(), type, text }); setKey((k) => k + 1); }} />
    </div>
  );
}

export function EventRow({ e, snap }: { e: GameEvent; snap: Snapshot }) {
  const [edit, setEdit] = useState(false);
  return (
    <div className={`event event-${e.type}`}>
      <div className="event-head">
        <span className="badge">{e.type}</span>
        <span className="muted small">{e.when ? new Date(e.when).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' }) : ''}</span>
        <button className="linkish" onClick={() => setEdit(!edit)}>{edit ? 'done' : 'edit'}</button>
        {edit && <ConfirmBtn small onConfirm={() => remove('events', e.id)}>Delete</ConfirmBtn>}
      </div>
      {edit ? <MentionArea snap={snap} value={e.text} onSave={(text) => patch('events', e.id, { text })} /> : <MentionText text={e.text} />}
    </div>
  );
}

function EventEditor({ snap, rec }: EditorProps<'events'>) {
  return (
    <>
      <div className="grid">
        <Field label="Type"><Select value={rec.type} options={EVENT_TYPES} onChange={(type) => patch('events', rec.id, { type })} /></Field>
        <Field label="Session"><NumInput value={rec.sessionNumber} onSave={(sessionNumber) => patch('events', rec.id, { sessionNumber })} /></Field>
      </div>
      <Field label="What happened" wide><MentionArea snap={snap} value={rec.text} onSave={(text) => patch('events', rec.id, { text })} /></Field>
    </>
  );
}

function SessionEditor({ snap, rec }: EditorProps<'sessions'>) {
  const u = up('sessions', rec.id);
  const events = snap.events.filter((e) => e.sessionNumber === rec.number).sort((a, b) => a.when - b.when);
  return (
    <>
      <div className="editor-title"><span className="big">Session {rec.number}</span><TextInput value={rec.title} onSave={(title) => u({ title })} placeholder="Title" /></div>
      <div className="grid">
        <Field label="Date played"><input type="date" value={rec.date} onChange={(e) => u({ date: e.target.value })} /></Field>
        <Field label="XP awarded"><NumInput value={rec.xpAwarded} onSave={(xpAwarded) => u({ xpAwarded })} /></Field>
      </div>
      <Field label="Summary / recap" wide><MentionArea snap={snap} value={rec.summary} onSave={(summary) => u({ summary })} /></Field>
      {rec.summary.trim() && <TvButton campaignId={rec.campaignId} title={`Previously… (session ${rec.number})`} body={rec.summary} />}
      <Field label="Loot handed out" wide><MentionArea snap={snap} value={rec.lootNotes} onSave={(lootNotes) => u({ lootNotes })} rows={2} /></Field>
      <h4>Timeline ({events.length})</h4>
      <div className="timeline">{events.map((e) => <EventRow key={e.id} e={e} snap={snap} />)}</div>
      <EventComposer snap={snap} sessionNumber={rec.number} />
    </>
  );
}

function NoteEditor({ snap, rec }: EditorProps<'notes'>) {
  const u = up('notes', rec.id);
  return (
    <>
      <Title value={rec.title} onSave={(title) => u({ title })} />
      <MentionArea snap={snap} value={rec.body} onSave={(body) => u({ body })} rows={14} placeholder="Write anything. Type @ to link." />
      {rec.body.trim() && <div className="row" style={{ marginTop: 8 }}><TvButton campaignId={rec.campaignId} title={rec.title} body={rec.body} /></div>}
    </>
  );
}

// 2014 DMG XP thresholds per character level: easy, medium, hard, deadly
const XP_THRESH: number[][] = [[25, 50, 75, 100], [50, 100, 150, 200], [75, 150, 225, 400], [125, 250, 375, 500], [250, 500, 750, 1100], [300, 600, 900, 1400], [350, 750, 1100, 1700], [450, 900, 1400, 2100], [550, 1100, 1600, 2400], [600, 1200, 1900, 2800], [800, 1600, 2400, 3600], [1000, 2000, 3000, 4500], [1100, 2200, 3400, 5100], [1250, 2500, 3800, 5700], [1400, 2800, 4300, 6400], [1600, 3200, 4800, 7200], [2000, 3900, 5900, 8800], [2100, 4200, 6300, 9500], [2400, 4900, 7300, 10900], [2800, 5700, 8500, 12700]];
const MULT = (n: number) => (n <= 1 ? 1 : n === 2 ? 1.5 : n <= 6 ? 2 : n <= 10 ? 2.5 : n <= 14 ? 3 : 4);

export function encounterDifficulty(pcLevels: number[], xps: number[]): { adjusted: number; label: string } {
  const count = xps.length;
  const adjusted = Math.round(xps.reduce((a, b) => a + b, 0) * MULT(count));
  if (!pcLevels.length || !count) return { adjusted, label: count ? 'add PCs to rate' : '—' };
  const t = [0, 1, 2, 3].map((i) => pcLevels.reduce((a, l) => a + XP_THRESH[Math.min(19, Math.max(0, l - 1))][i], 0));
  const label = adjusted >= t[3] ? 'Deadly' : adjusted >= t[2] ? 'Hard' : adjusted >= t[1] ? 'Medium' : adjusted >= t[0] ? 'Easy' : 'Trivial';
  return { adjusted, label };
}

function EncounterEditor({ snap, rec }: EditorProps<'encounters'>) {
  const u = up('encounters', rec.id);
  const monsters = useCompendium('monsters');
  const [picking, setPicking] = useState(false);
  const [sceneId, setSceneId] = useState('');
  const notify = useApp((s) => s.notify);
  const openScene = useApp((s) => s.openScene);
  const xps: number[] = [];
  for (const c of rec.creatures) { const m = monsters?.find((x) => x.id === c.templateId); for (let i = 0; i < c.count; i++) xps.push(m?.xp ?? 0); }
  const diff = encounterDifficulty(snap.characters.map((c) => c.level), xps);
  const run = async () => {
    const scene = snap.scenes.find((s) => s.id === sceneId);
    if (!scene || !monsters) return;
    for (const c of rec.creatures) { const m = monsters.find((x) => x.id === c.templateId); if (m) await addMonsterTokens(scene, m, c.count); }
    await patch('scenes', scene.id, { encounterId: rec.id });
    notify(`Placed ${xps.length} creature${xps.length === 1 ? '' : 's'} in ${scene.name}`);
    openScene(scene.id);
  };
  return (
    <>
      <Title value={rec.name} onSave={(name) => u({ name })} />
      <p><b>{diff.label}</b> <span className="muted">· adjusted XP {diff.adjusted.toLocaleString()} for {snap.characters.length} PC{snap.characters.length === 1 ? '' : 's'}</span></p>
      {rec.creatures.map((c, i) => {
        const m = monsters?.find((x) => x.id === c.templateId);
        return (
          <div key={i} className="row">
            <NumInput value={c.count} min={1} width={64} onSave={(count) => u({ creatures: rec.creatures.map((x, j) => (j === i ? { ...x, count: Math.max(1, count) } : x)) })} />
            <span>× {m?.name ?? 'Unknown'} {m && <span className="muted">(CR {m.cr}, {SIZE_CELLS[m.size] > 1 ? m.size : ''})</span>}</span>
            <Btn small kind="ghost" onClick={() => u({ creatures: rec.creatures.filter((_, j) => j !== i) })} title="Remove"><Icon name="close" size={14} /></Btn>
          </div>
        );
      })}
      <Btn small onClick={() => setPicking(true)}>+ Add creature</Btn>
      {picking && <CompendiumPicker kind="monsters" title="Add a creature" onClose={() => setPicking(false)} onPick={(m) => { u({ creatures: [...rec.creatures, { templateId: m.id, count: 1 }] }); setPicking(false); }} />}
      <div className="grid">
        <Field label="Quest"><RefSelect snap={snap} table="quests" value={rec.questId} onChange={(questId) => u({ questId })} /></Field>
        <Field label="Location"><RefSelect snap={snap} table="locations" value={rec.locationId} onChange={(locationId) => u({ locationId })} /></Field>
      </div>
      <Field label="Tactics & notes" wide><MentionArea snap={snap} value={rec.notes} onSave={(notes) => u({ notes })} /></Field>
      <h4>Run it</h4>
      <div className="row">
        <RefSelect snap={snap} table="scenes" value={sceneId} onChange={setSceneId} empty="— pick a scene —" />
        <Btn kind="primary" small disabled={!sceneId || !rec.creatures.length} onClick={run}>Place on map</Btn>
      </div>
    </>
  );
}

export async function createRecord(table: TableName, campaignId: string): Promise<string> {
  if (table === 'sessions') {
    const c = await db.campaigns.get(campaignId);
    const r = await create('sessions', { campaignId, number: c?.currentSessionNumber ?? 1, date: new Date().toISOString().slice(0, 10) });
    return r.id;
  }
  if (table === 'quests') {
    const c = await db.campaigns.get(campaignId);
    return (await create('quests', { campaignId, lastTouchedSession: c?.currentSessionNumber ?? 1 })).id;
  }
  return (await create(table, { campaignId } as never)).id;
}

export { titleOf };
