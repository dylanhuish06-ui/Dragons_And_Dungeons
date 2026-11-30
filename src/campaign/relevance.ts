// "Right now": which NPCs, quests, items and places matter most at this moment of the game.
// Scores come from where the party is, what came up in recent sessions, and (if the app is
// listening) names just heard at the table. Every score keeps its reasons, so the DM can see why.
import type { Snapshot } from '../data/campaignData';
import { parseMentions } from '../data/mentions';
import type { Item, Location, NPC, Quest, TableName } from '../data/types';

export interface Ranked<T> { rec: T; score: number; reasons: string[] }
export interface Relevance {
  location: Location | null; locationSource: 'chosen' | 'player screen' | 'recent sessions' | 'none';
  npcs: Ranked<NPC>[]; quests: Ranked<Quest>[]; items: Ranked<Item>[]; places: Ranked<Location>[];
}

class Scores<T extends { id: string }> {
  private m = new Map<string, Ranked<T>>();
  constructor(list: T[]) { for (const r of list) this.m.set(r.id, { rec: r, score: 0, reasons: [] }); }
  add(id: string, pts: number, reason: string) {
    const e = this.m.get(id); if (!e) return;
    e.score += pts;
    if (reason && !e.reasons.includes(reason)) e.reasons.push(reason);
  }
  top(n: number, min = 1) { return [...this.m.values()].filter((e) => e.score >= min).sort((a, b) => b.score - a.score).slice(0, n); }
}

const textOf: Partial<Record<TableName, (r: Record<string, unknown>) => string>> = {
  events: (r) => String(r.text ?? ''),
  sessions: (r) => `${r.summary ?? ''} ${r.lootNotes ?? ''}`,
};

export function relevance(snap: Snapshot, opts: { liveText?: string } = {}): Relevance {
  const campaign = snap.campaigns[0];
  const cur = campaign?.currentSessionNumber ?? 1;
  const npcs = new Scores(snap.npcs), quests = new Scores(snap.quests), items = new Scores(snap.items), places = new Scores(snap.locations);
  const byType = { npc: npcs, quest: quests, item: items, location: places } as const;

  // 1. recent mentions: this session counts most, then the last two
  const weight = (n: number) => (n >= cur ? 5 : n === cur - 1 ? 4 : n === cur - 2 ? 2 : 0);
  const label = (n: number) => (n >= cur ? 'came up this session' : n === cur - 1 ? 'came up last session' : `came up in session ${n}`);
  const placeHits = new Map<string, number>();
  for (const ev of snap.events) {
    const w = weight(ev.sessionNumber); if (!w) continue;
    for (const m of parseMentions(textOf.events!(ev as unknown as Record<string, unknown>))) {
      const s = byType[m.type as keyof typeof byType];
      if (s) s.add(m.id, w, label(ev.sessionNumber));
      if (m.type === 'location') placeHits.set(m.id, (placeHits.get(m.id) ?? 0) + w);
    }
  }
  for (const se of snap.sessions) {
    const w = weight(se.number); if (!w) continue;
    for (const m of parseMentions(textOf.sessions!(se as unknown as Record<string, unknown>))) {
      byType[m.type as keyof typeof byType]?.add(m.id, w - 1, `in the session ${se.number} recap`);
      if (m.type === 'location') placeHits.set(m.id, (placeHits.get(m.id) ?? 0) + w - 1);
    }
  }
  const week = Date.now() - 7 * 864e5;
  for (const n of snap.notes.filter((n) => n.updatedAt > week)) for (const m of parseMentions(n.body)) byType[m.type as keyof typeof byType]?.add(m.id, 1, `in your note "${n.title}"`);

  // 2. where the party is
  let location: Location | null = null;
  let locationSource: Relevance['locationSource'] = 'none';
  const chosen = campaign?.currentLocationId ? snap.locations.find((l) => l.id === campaign.currentLocationId) : undefined;
  const tvScene = campaign?.tv?.sceneId ? snap.scenes.find((s) => s.id === campaign.tv!.sceneId) : undefined;
  const tvLoc = tvScene ? snap.locations.find((l) => l.id === snap.maps.find((m) => m.id === tvScene.mapId)?.locationId) : undefined;
  if (chosen) { location = chosen; locationSource = 'chosen'; }
  else if (tvLoc) { location = tvLoc; locationSource = 'player screen'; }
  else if (placeHits.size) { const [id] = [...placeHits.entries()].sort((a, b) => b[1] - a[1])[0]; location = snap.locations.find((l) => l.id === id) ?? null; if (location) locationSource = 'recent sessions'; }

  if (location) {
    const L = location;
    const family = new Set([L.id, L.parentId, ...snap.locations.filter((l) => l.parentId === L.id).map((l) => l.id)].filter(Boolean));
    places.add(L.id, 10, 'where the party is');
    for (const l of snap.locations) {
      if (l.parentId === L.id) places.add(l.id, 4, `inside ${L.name}`);
      if (l.id === L.parentId) places.add(l.id, 3, `${L.name} is in here`);
    }
    for (const n of snap.npcs) {
      if (n.locationId === L.id) npcs.add(n.id, 6, `at ${L.name}`);
      else if (family.has(n.locationId)) npcs.add(n.id, 3, `nearby, at ${snap.locations.find((l) => l.id === n.locationId)?.name}`);
    }
    for (const it of snap.items) if (it.ownerType === 'location' && family.has(it.ownerId)) items.add(it.id, 5, `can be found at ${snap.locations.find((l) => l.id === it.ownerId)?.name}`);
    for (const q of snap.quests) {
      const txt = `${q.hook} ${q.nextStep} ${q.notes}`;
      if (parseMentions(txt).some((m) => family.has(m.id))) quests.add(q.id, 5, `involves ${L.name}`);
      const giver = snap.npcs.find((n) => n.id === q.giverNpcId);
      if (giver && family.has(giver.locationId)) quests.add(q.id, 3, `${giver.name} is here`);
    }
  }

  // 3. names just heard at the table
  const heard = (opts.liveText ?? '').toLowerCase();
  if (heard) {
    const hit = (name: string) => { const n = name.toLowerCase(); if (n.length >= 3 && heard.includes(n)) return true; const first = n.split(/\s+/)[0]; return first.length >= 4 && new RegExp(`\\b${first.replace(/[^a-z0-9]/g, '')}\\b`).test(heard); };
    for (const n of snap.npcs) if (hit(n.name)) npcs.add(n.id, 8, 'just mentioned at the table');
    for (const l of snap.locations) if (hit(l.name)) places.add(l.id, 6, 'just mentioned at the table');
    for (const it of snap.items) if (hit(it.name)) items.add(it.id, 6, 'just mentioned at the table');
    for (const q of snap.quests) if (hit(q.title)) quests.add(q.id, 6, 'just mentioned at the table');
  }

  // 4. standing importance
  for (const q of snap.quests) {
    if (q.status !== 'open') { quests.add(q.id, -50, ''); continue; }
    quests.add(q.id, 3, 'open');
    if (q.nextStep.trim()) quests.add(q.id, 1, 'has a next step');
    if (cur - q.lastTouchedSession <= 1) quests.add(q.id, 2, 'active lately');
    // the people and things a live quest names are worth having to hand
    for (const m of parseMentions(`${q.hook} ${q.nextStep}`)) {
      if (m.type === 'npc') npcs.add(m.id, 2, `part of "${q.title}"`);
      if (m.type === 'item') items.add(m.id, 3, `part of "${q.title}"`);
      if (m.type === 'location') places.add(m.id, 2, `part of "${q.title}"`);
    }
    if (q.giverNpcId) npcs.add(q.giverNpcId, 1, `gave you "${q.title}"`);
  }
  for (const n of snap.npcs) {
    if (n.status === 'dead') npcs.add(n.id, -50, '');
    const f = snap.factions.find((x) => x.id === n.factionId);
    if (f?.attitude === 'hostile' && n.status === 'alive') npcs.add(n.id, 1, `with the hostile ${f.name}`);
  }
  for (const it of snap.items) {
    if (!it.magic) continue;
    const owner = it.ownerType === 'pc' ? snap.characters.find((c) => c.id === it.ownerId)?.name : it.ownerType === 'party' ? 'the party' : '';
    if (owner) items.add(it.id, 1, `carried by ${owner}`);
    if (!it.identified) items.add(it.id, 2, 'not identified yet');
    if (it.maxCharges) items.add(it.id, 1, `${it.charges}/${it.maxCharges} charges left`);
    if (it.requiresAttunement && !it.attuned && it.ownerType === 'pc') items.add(it.id, 1, 'not attuned yet');
  }

  return { location, locationSource, npcs: npcs.top(8), quests: quests.top(6), items: items.top(8), places: places.top(5) };
}
