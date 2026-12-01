import Dexie, { type Table } from 'dexie';
import type { Base, TableMap, TableName } from './types';

export class DnDDatabase extends Dexie {
  campaigns!: Table<TableMap['campaigns'], string>;
  characters!: Table<TableMap['characters'], string>;
  npcs!: Table<TableMap['npcs'], string>;
  items!: Table<TableMap['items'], string>;
  locations!: Table<TableMap['locations'], string>;
  factions!: Table<TableMap['factions'], string>;
  quests!: Table<TableMap['quests'], string>;
  maps!: Table<TableMap['maps'], string>;
  scenes!: Table<TableMap['scenes'], string>;
  tokens!: Table<TableMap['tokens'], string>;
  encounters!: Table<TableMap['encounters'], string>;
  sessions!: Table<TableMap['sessions'], string>;
  events!: Table<TableMap['events'], string>;
  notes!: Table<TableMap['notes'], string>;
  creatures!: Table<TableMap['creatures'], string>;
  spells!: Table<TableMap['spells'], string>;
  itemTemplates!: Table<TableMap['itemTemplates'], string>;
  lore!: Table<TableMap['lore'], string>;
  sourceDocs!: Table<TableMap['sourceDocs'], string>;

  constructor(name = 'dragons-and-dungeons') {
    super(name);
    const idx = 'id, campaignId, updatedAt';
    this.version(1).stores({
      campaigns: 'id, updatedAt',
      characters: idx, npcs: idx, items: idx + ', ownerId', locations: idx, factions: idx,
      quests: idx, maps: idx, scenes: idx, tokens: idx + ', sceneId', encounters: idx,
      sessions: idx + ', number', events: idx + ', sessionNumber', notes: idx,
      creatures: idx, spells: idx, itemTemplates: idx,
    });
    this.version(2).stores({ lore: idx + ', category', sourceDocs: idx });
  }
}

export const db = new DnDDatabase();

export const TABLES: TableName[] = [
  'campaigns', 'characters', 'npcs', 'items', 'locations', 'factions', 'quests', 'maps', 'scenes',
  'tokens', 'encounters', 'sessions', 'events', 'notes', 'creatures', 'spells', 'itemTemplates', 'lore', 'sourceDocs',
];

export const uid = (): string =>
  (globalThis.crypto && 'randomUUID' in globalThis.crypto)
    ? globalThis.crypto.randomUUID()
    : Math.random().toString(36).slice(2) + Date.now().toString(36);

type NewRecord<T extends TableName> = Partial<Omit<TableMap[T], keyof Base>> & { campaignId: string; tags?: string[]; id?: string };

const DEFAULTS: { [K in TableName]: Omit<TableMap[K], keyof Base> } = {
  campaigns: { name: 'New campaign', ruleset: '2014', description: '', currentSessionNumber: 1 },
  characters: {
    name: 'New hero', player: '', race: '', className: '', level: 1, ac: 10, maxHp: 10, hp: 10, tempHp: 0, speed: 30,
    abilities: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 }, passivePerception: 10, initiativeBonus: 0,
    spells: '', notes: '', color: '#3b82f6',
  },
  npcs: { name: 'New NPC', role: '', race: '', attitude: 'neutral', status: 'alive', locationId: '', factionId: '', creatureTemplateId: '', secrets: '', notes: '' },
  items: { name: 'New item', itemTemplateId: '', ownerType: 'party', ownerId: '', magic: false, rarity: 'Common', attuned: false, requiresAttunement: false, identified: true, charges: 0, maxCharges: 0, notes: '' },
  locations: { name: 'New location', kind: '', parentId: '', description: '', notes: '', traits: [], atmosphere: '', climate: '', population: '', ruler: '', dangers: '' },
  factions: { name: 'New faction', goals: '', attitude: 'neutral', notes: '' },
  quests: { title: 'New quest', status: 'open', hook: '', nextStep: '', giverNpcId: '', notes: '', lastTouchedSession: 1 },
  maps: { name: 'New map', image: null, makerData: null, gridSize: 70, feetPerCell: 5, width: 1400, height: 1000, offsetX: 0, offsetY: 0, locationId: '' },
  scenes: { name: 'New scene', mapId: '', round: 0, turnIndex: 0, combatActive: false, fog: { enabled: false, revealed: [] }, templates: [], log: [], encounterId: '' },
  tokens: { name: 'Token', sceneId: '', kind: 'monster', refId: '', x: 0, y: 0, size: 1, hp: 10, maxHp: 10, tempHp: 0, ac: 10, initiative: null, initBonus: 0, conditions: [], effects: [], hidden: false, color: '#dc2626' },
  encounters: { name: 'New encounter', creatures: [], difficulty: '', notes: '', questId: '', locationId: '' },
  sessions: { number: 1, date: '', title: '', summary: '', xpAwarded: 0, lootNotes: '' },
  events: { sessionNumber: 1, when: 0, type: 'discovery', text: '' },
  notes: { title: 'New note', body: '' },
  lore: { title: 'New entry', category: 'other', summary: '', body: '', common: '' },
  sourceDocs: { name: 'Source', file: null, pageCount: 0, size: 0 },
  creatures: {
    name: 'New creature', size: 'Medium', type: 'humanoid', alignment: '', ac: 12, hp: 10, hitDice: '3d8', speed: '30 ft.',
    str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10, proficiencies: '', resistances: '', immunities: '', vulnerabilities: '',
    conditionImmunities: '', senses: '', languages: '', cr: 0, xp: 0, traits: [], actions: [], legendaryActions: [], reactions: [], source: 'Homebrew',
  },
  spells: { name: 'New spell', level: 1, school: 'Evocation', castingTime: '1 action', range: '60 feet', components: 'V, S', duration: 'Instantaneous', concentration: false, ritual: false, desc: '', higherLevel: '', area: null, classes: [], source: 'Homebrew' },
  itemTemplates: { name: 'New item', category: 'Wondrous Items', rarity: 'Uncommon', magic: true, attunement: false, desc: '', cost: '', weight: 0, damage: '', ac: null, source: 'Homebrew' },
};

export function blank<T extends TableName>(table: T, rec: NewRecord<T>): TableMap[T] {
  const now = Date.now();
  const d = structuredCloneSafe(DEFAULTS[table]);
  return { ...d, tags: [], ...rec, id: rec.id ?? uid(), createdAt: now, updatedAt: now } as unknown as TableMap[T];
}

function structuredCloneSafe<T>(v: T): T { return JSON.parse(JSON.stringify(v)) as T }

export async function create<T extends TableName>(table: T, rec: NewRecord<T>): Promise<TableMap[T]> {
  const full = blank(table, rec);
  await (db[table] as unknown as Table<TableMap[T], string>).add(full);
  return full;
}

export async function patch<T extends TableName>(table: T, id: string, changes: Partial<TableMap[T]>): Promise<void> {
  await (db[table] as unknown as Table<TableMap[T], string>).update(id, { ...changes, updatedAt: Date.now() } as never);
}

export async function remove(table: TableName, id: string): Promise<void> {
  if (table === 'scenes') await db.tokens.where('sceneId').equals(id).delete();
  if (table === 'sessions') return removeSession(id);
  await (db[table] as unknown as Table<Base, string>).delete(id);
}

/**
 * Deleting a session takes its log with it and winds the session counter back, so the next
 * session you start fills the gap (delete session 3 of 3 and the next one is session 3 again).
 */
async function removeSession(id: string): Promise<void> {
  const s = await db.sessions.get(id);
  if (!s) return;
  await db.transaction('rw', [db.sessions, db.events, db.campaigns], async () => {
    await db.sessions.delete(id);
    const rest = await db.sessions.where('campaignId').equals(s.campaignId).toArray();
    if (!rest.some((r) => r.number === s.number)) {
      await db.events.where('campaignId').equals(s.campaignId).filter((e) => e.sessionNumber === s.number).delete();
    }
    const c = await db.campaigns.get(s.campaignId);
    if (!c) return;
    const highest = rest.reduce((m, r) => Math.max(m, r.number), 0);
    const next = Math.max(1, Math.min(c.currentSessionNumber, highest + 1));
    if (next !== c.currentSessionNumber) await db.campaigns.update(c.id, { currentSessionNumber: next, updatedAt: Date.now() });
  });
}

export async function deleteCampaign(campaignId: string): Promise<void> {
  await db.transaction('rw', TABLES.map((t) => db[t]), async () => {
    for (const t of TABLES) {
      if (t === 'campaigns') continue;
      await (db[t] as unknown as Table<Base, string>).where('campaignId').equals(campaignId).delete();
    }
    await db.campaigns.delete(campaignId);
  });
}
