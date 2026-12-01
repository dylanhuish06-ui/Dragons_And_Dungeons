// Loading a whole campaign, backlinks, search, export/import.
import { z } from 'zod';
import { db, TABLES, uid } from './db';
import { parseMentions, plain, type MentionType } from './mentions';
import type { Base, TableMap, TableName } from './types';

export type Snapshot = { [K in TableName]: TableMap[K][] };

export async function loadSnapshot(campaignId: string): Promise<Snapshot> {
  const out = {} as Snapshot;
  for (const t of TABLES) {
    const table = db[t] as unknown as { where: (k: string) => { equals: (v: string) => { toArray: () => Promise<unknown[]> } } };
    (out as Record<string, unknown[]>)[t] = t === 'campaigns'
      ? (await db.campaigns.get(campaignId).then((c) => (c ? [c] : [])))
      : await table.where('campaignId').equals(campaignId).toArray();
  }
  return out;
}

/** Fields that hold free text (and so may hold mentions), per table. */
export const TEXT_FIELDS: Partial<Record<TableName, string[]>> = {
  characters: ['notes', 'spells'], npcs: ['notes', 'secrets', 'role'], items: ['notes'], locations: ['description', 'notes', 'atmosphere', 'dangers', 'climate', 'population', 'ruler', 'traits'],
  factions: ['goals', 'notes'], quests: ['hook', 'nextStep', 'notes'], sessions: ['summary', 'lootNotes'], events: ['text'],
  notes: ['body'], encounters: ['notes'], lore: ['summary', 'common', 'body'],
};

export const TYPE_OF_TABLE: Partial<Record<TableName, MentionType>> = {
  characters: 'pc', npcs: 'npc', items: 'item', locations: 'location', factions: 'faction', quests: 'quest', notes: 'note', sessions: 'session', lore: 'lore',
};

export function titleOf(table: TableName, rec: Record<string, unknown>): string {
  if (table === 'quests') return String(rec.title || 'Untitled quest');
  if (table === 'notes') return String(rec.title || 'Untitled note');
  if (table === 'lore') return String(rec.title || 'Untitled entry');
  if (table === 'sessions') return `Session ${rec.number}${rec.title ? ': ' + rec.title : ''}`;
  if (table === 'events') { const t = plain(String(rec.text || '')); return (t.length > 70 ? t.slice(0, 68) + '…' : t) || 'Event'; }
  return String(rec.name ?? 'Untitled');
}

/** Text of a field; list fields (like place traits) are joined line by line. */
export const fieldText = (v: unknown): string => (Array.isArray(v) ? v.join('\n') : String(v ?? ''));

export interface Backlink { table: TableName; id: string; title: string }

export function backlinks(snap: Snapshot, targetId: string): Backlink[] {
  const out: Backlink[] = [];
  for (const [table, fields] of Object.entries(TEXT_FIELDS) as [TableName, string[]][]) {
    for (const rec of snap[table] as unknown as Record<string, unknown>[]) {
      if (rec.id === targetId) continue;
      if (fields.some((f) => parseMentions(fieldText(rec[f])).some((m) => m.id === targetId))) {
        out.push({ table, id: String(rec.id), title: titleOf(table, rec) });
      }
    }
  }
  return out;
}

export interface SearchHit { table: TableName; id: string; title: string; snippet: string }

const SEARCHABLE: TableName[] = ['characters', 'npcs', 'items', 'locations', 'factions', 'quests', 'sessions', 'events', 'notes', 'scenes', 'maps', 'encounters', 'lore'];

export function search(snap: Snapshot, q: string): SearchHit[] {
  const needle = q.trim().toLowerCase();
  if (!needle) return [];
  const hits: SearchHit[] = [];
  for (const t of SEARCHABLE) {
    for (const rec of snap[t] as unknown as Record<string, unknown>[]) {
      const title = titleOf(t, rec);
      const texts = [title, ...(TEXT_FIELDS[t] ?? []).map((f) => fieldText(rec[f]))].join(' \n ');
      const i = texts.toLowerCase().indexOf(needle);
      if (i >= 0) hits.push({ table: t, id: String(rec.id), title, snippet: texts.slice(Math.max(0, i - 30), i + 60).replace(/@\[([^\]]+)\]\([^)]+\)/g, '$1') });
    }
  }
  return hits.slice(0, 100);
}

// ---------- export / import ----------

const FILE_VERSION = 1;

async function blobToDataUrl(b: Blob): Promise<string> {
  const buf = new Uint8Array(await b.arrayBuffer());
  let s = '';
  for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return `data:${b.type || 'image/png'};base64,${btoa(s)}`;
}

function dataUrlToBlob(url: string): Blob {
  const [head, data] = url.split(',');
  const mime = /data:([^;]+)/.exec(head)?.[1] ?? 'image/png';
  const bin = atob(data);
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return new Blob([arr], { type: mime });
}

export async function exportCampaign(campaignId: string): Promise<string> {
  const snap = await loadSnapshot(campaignId);
  const maps = await Promise.all(snap.maps.map(async (m) => ({ ...m, image: m.image ? await blobToDataUrl(m.image) : null })));
  // Source books stay in this browser: they're the DM's own copies and can be huge.
  return JSON.stringify({ app: 'dragons-and-dungeons', version: FILE_VERSION, exportedAt: new Date().toISOString(), data: { ...snap, maps, sourceDocs: [] } });
}

const FileSchema = z.object({
  app: z.literal('dragons-and-dungeons'),
  version: z.number(),
  data: z.record(z.string(), z.array(z.record(z.string(), z.unknown()))),
});

/** Imports a campaign file as a NEW campaign (fresh ids, references remapped). Returns the new campaign id. */
export async function importCampaign(json: string): Promise<string> {
  const parsed = FileSchema.parse(JSON.parse(json));
  const data = parsed.data as Record<string, Record<string, unknown>[]>;
  if (!data.campaigns?.length) throw new Error('File has no campaign in it');
  const idMap = new Map<string, string>();
  for (const t of TABLES) for (const r of data[t] ?? []) if (typeof r.id === 'string') idMap.set(r.id, uid());
  const newCampaignId = idMap.get(String(data.campaigns[0].id))!;
  const taken = new Set((await db.campaigns.toArray()).map((c) => c.name));
  const remapString = (s: string) => {
    if (idMap.has(s)) return idMap.get(s)!;
    return s.replace(/(@\[[^\]]+\]\([a-z]+:)([^)\s]+)\)/g, (all, pre: string, id: string) => (idMap.has(id) ? `${pre}${idMap.get(id)})` : all));
  };
  const remap = (v: unknown): unknown => {
    if (typeof v === 'string') return remapString(v);
    if (Array.isArray(v)) return v.map(remap);
    if (v && typeof v === 'object' && !(v instanceof Blob)) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, remap(x)]));
    return v;
  };
  await db.transaction('rw', TABLES.map((t) => db[t]), async () => {
    for (const t of TABLES) {
      const rows = (data[t] ?? []).map((r) => {
        const out = remap(r) as Record<string, unknown>;
        out.campaignId = t === 'campaigns' ? undefined : newCampaignId;
        if (t === 'campaigns') { delete out.campaignId; out.name = taken.has(String(r.name)) ? `${String(r.name)} (imported)` : String(r.name); out.updatedAt = Date.now(); }
        if (t === 'maps' && typeof r.image === 'string') out.image = dataUrlToBlob(r.image);
        return out;
      });
      if (rows.length) await (db[t] as unknown as { bulkAdd: (r: unknown[]) => Promise<unknown> }).bulkAdd(rows);
    }
  });
  return newCampaignId;
}

export type AnyRecord = Base & Record<string, unknown>;
