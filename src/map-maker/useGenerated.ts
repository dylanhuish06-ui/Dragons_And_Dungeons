// Turning a generated map into records: a saved map, and optionally a ready-to-run scene.
import { create, db } from '../data/db';
import type { Snapshot } from '../data/campaignData';
import type { CreatureTemplate, MapRecord, Scene } from '../data/types';
import { abilityMod, SIZE_CELLS, loadSrd } from '../data/srd';
import { nextCopyName } from '../battle-map/combat';
import { campaignBrief } from '../campaign/brief';
import { describeSpec, specFromText, type Generated, type MapSpec } from './generate';
import type { MapIdea } from './aiDesign';

export const GRID = 70;

export async function saveGeneratedMap(campaignId: string, gen: Generated, spec: MapSpec): Promise<MapRecord> {
  return create('maps', { campaignId, name: spec.title, makerData: gen.data, gridSize: GRID, width: gen.data.cols * GRID, height: gen.data.rows * GRID });
}

/** Finds SRD/homebrew monsters by (fuzzy) name. */
export async function matchMonsters(names: { name: string; count: number }[], homebrew: CreatureTemplate[]): Promise<{ template: CreatureTemplate; count: number }[]> {
  const srd = await loadSrd();
  const all = [...homebrew, ...srd.monsters];
  const out: { template: CreatureTemplate; count: number }[] = [];
  for (const n of names) {
    const q = n.name.toLowerCase().replace(/s$/, '').trim();
    const t = all.find((m) => m.name.toLowerCase() === q) ?? all.find((m) => m.name.toLowerCase().startsWith(q)) ?? all.find((m) => q.includes(m.name.toLowerCase()));
    if (t) out.push({ template: t, count: Math.max(1, Math.min(12, n.count)) });
  }
  return out;
}

/** Creates a map + scene, places the party at the start and any monsters at the far side. */
export async function sceneFromGenerated(snap: Snapshot, gen: Generated, spec: MapSpec, monsters: { template: CreatureTemplate; count: number }[] = [], withParty = true): Promise<Scene> {
  const campaignId = snap.campaigns[0].id;
  const map = await saveGeneratedMap(campaignId, gen, spec);
  const scene = await create('scenes', { campaignId, name: spec.title, mapId: map.id, fog: { enabled: false, revealed: [], mode: 'manual' } });
  const taken = new Set<string>();
  const near = (x: number, y: number): { x: number; y: number } => {
    for (let r = 0; r < 6; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      const nx = x + dx, ny = y + dy, k = `${nx},${ny}`;
      if (nx < 0 || ny < 0 || nx >= gen.data.cols || ny >= gen.data.rows || taken.has(k)) continue;
      const t = gen.data.tiles[ny * gen.data.cols + nx];
      if (t === 'rockwall' || t === 'water' || t === 'deepwater' || t === 'lava' || t === 'void') continue;
      if (gen.data.stamps.some((s) => s.x === nx && s.y === ny)) continue;
      taken.add(k); return { x: nx, y: ny };
    }
    return { x, y };
  };
  await db.transaction('rw', [db.tokens], async () => {
    if (withParty) for (const pc of snap.characters) {
      const p = near(gen.partyStart.x, gen.partyStart.y);
      await create('tokens', { campaignId, sceneId: scene.id, kind: 'pc', refId: pc.id, name: pc.name, ...p, hp: pc.hp, maxHp: pc.maxHp, tempHp: pc.tempHp, ac: pc.ac, initBonus: pc.initiativeBonus, color: pc.color });
    }
    const names: string[] = [];
    let i = 0;
    for (const { template: m, count } of monsters) for (let c = 0; c < count; c++) {
      const spot = gen.enemySpots[i++ % Math.max(1, gen.enemySpots.length)] ?? { x: gen.data.cols - 3, y: Math.floor(gen.data.rows / 2) };
      const p = near(spot.x, spot.y);
      const name = nextCopyName(m.name, names); names.push(name);
      await create('tokens', { campaignId, sceneId: scene.id, kind: 'monster', refId: m.id, name, ...p, size: SIZE_CELLS[m.size] ?? 1, hp: m.hp, maxHp: m.hp, ac: m.ac, initBonus: abilityMod(m.dex), color: '#b91c1c' });
    }
  });
  return scene;
}

/** Map ideas without Claude: planned encounters, next steps of open quests, and places in recent play. */
export function ideasFromCampaign(snap: Snapshot, houseStyle: string): MapIdea[] {
  const ideas: MapIdea[] = [];
  const plain = (s: string) => s.replace(/@\[([^\]]+)\]\([^)]+\)/g, '$1');
  const locName = (id: string) => snap.locations.find((l) => l.id === id);
  for (const e of snap.encounters) {
    const loc = locName(e.locationId);
    const text = [e.name, loc?.name, loc?.description, plain(e.notes)].filter(Boolean).join('. ');
    ideas.push({ title: e.name, why: `Planned encounter${loc ? ` at ${loc.name}` : ''}.`, spec: { ...specFromText(`${text}. ${houseStyle}`), title: e.name } });
  }
  for (const q of snap.quests.filter((q) => q.status === 'open' && q.nextStep.trim())) {
    const text = plain(q.nextStep);
    ideas.push({ title: q.title, why: `Next step: ${text.slice(0, 90)}`, spec: { ...specFromText(`${text}. ${houseStyle}`), title: q.title } });
  }
  const cur = snap.campaigns[0]?.currentSessionNumber ?? 1;
  const recentPlaces = new Set<string>();
  for (const ev of snap.events.filter((e) => e.sessionNumber >= cur - 1)) for (const m of ev.text.matchAll(/@\[([^\]]+)\]\(location:([^)]+)\)/g)) recentPlaces.add(m[2]);
  for (const id of recentPlaces) {
    const l = locName(id);
    if (l) ideas.push({ title: l.name, why: 'Came up in the last session.', spec: { ...specFromText(`${l.name} ${l.kind}. ${plain(l.description)}. ${houseStyle}`), title: l.name } });
  }
  return ideas.slice(0, 6);
}

export const briefFor = campaignBrief;
export { describeSpec };
