// Side-effecting battle-map operations (Dexie writes).
import { db, create, patch, uid } from '../data/db';
import { mentionToken } from '../data/mentions';
import { SIZE_CELLS } from '../data/srd';
import type { Character, CreatureTemplate, LogEntry, NPC, Scene, Token } from '../data/types';
import { d20 } from '../shared/dice';
import { abilityMod } from '../data/srd';
import { nextCopyName } from './combat';

async function freeCell(scene: Scene, size: number): Promise<{ x: number; y: number }> {
  const tokens = await db.tokens.where('sceneId').equals(scene.id).toArray();
  const map = scene.mapId ? await db.maps.get(scene.mapId) : undefined;
  const cols = map ? Math.max(4, Math.floor(map.width / map.gridSize)) : 20;
  const rows = map ? Math.max(4, Math.floor(map.height / map.gridSize)) : 14;
  const taken = new Set<string>();
  for (const t of tokens) for (let dx = 0; dx < t.size; dx++) for (let dy = 0; dy < t.size; dy++) taken.add(`${t.x + dx},${t.y + dy}`);
  const cx = Math.floor(cols / 2), cy = Math.floor(rows / 2);
  for (let r = 0; r < Math.max(cols, rows); r++) {
    for (let y = cy - r; y <= cy + r; y++) for (let x = cx - r; x <= cx + r; x++) {
      if (x < 0 || y < 0 || x + size > cols || y + size > rows) continue;
      let ok = true;
      for (let dx = 0; dx < size && ok; dx++) for (let dy = 0; dy < size && ok; dy++) if (taken.has(`${x + dx},${y + dy}`)) ok = false;
      if (ok) return { x, y };
    }
  }
  return { x: 0, y: 0 };
}

export async function addPcToken(scene: Scene, pc: Character) {
  const existing = await db.tokens.where('sceneId').equals(scene.id).filter((t) => t.refId === pc.id).first();
  if (existing) return existing;
  const pos = await freeCell(scene, 1);
  return create('tokens', {
    campaignId: scene.campaignId, sceneId: scene.id, kind: 'pc', refId: pc.id, name: pc.name, ...pos, size: 1,
    hp: pc.hp, maxHp: pc.maxHp, tempHp: pc.tempHp, ac: pc.ac, initBonus: pc.initiativeBonus, color: pc.color,
  });
}

export async function addNpcToken(scene: Scene, npc: NPC, template?: CreatureTemplate) {
  const pos = await freeCell(scene, template ? SIZE_CELLS[template.size] ?? 1 : 1);
  return create('tokens', {
    campaignId: scene.campaignId, sceneId: scene.id, kind: 'npc', refId: npc.id, name: npc.name, ...pos,
    size: template ? SIZE_CELLS[template.size] ?? 1 : 1,
    hp: template?.hp ?? 10, maxHp: template?.hp ?? 10, ac: template?.ac ?? 10,
    initBonus: template ? abilityMod(template.dex) : 0,
    color: npc.attitude === 'hostile' ? '#dc2626' : npc.attitude === 'friendly' ? '#16a34a' : '#d97706',
  });
}

export async function addMonsterTokens(scene: Scene, m: CreatureTemplate, count = 1): Promise<Token[]> {
  return db.transaction('rw', [db.tokens, db.maps], () => addMonsterTokensInner(scene, m, count));
}

async function addMonsterTokensInner(scene: Scene, m: CreatureTemplate, count: number): Promise<Token[]> {
  const out: Token[] = [];
  const size = SIZE_CELLS[m.size] ?? 1;
  for (let i = 0; i < count; i++) {
    const names = (await db.tokens.where('sceneId').equals(scene.id).toArray()).map((t) => t.name);
    const pos = await freeCell(scene, size);
    out.push(await create('tokens', {
      campaignId: scene.campaignId, sceneId: scene.id, kind: 'monster', refId: m.id, name: nextCopyName(m.name, names), ...pos,
      size, hp: m.hp, maxHp: m.hp, ac: m.ac, initBonus: abilityMod(m.dex), color: '#b91c1c',
    }));
  }
  return out;
}

export async function logScene(sceneId: string, text: string, kind: LogEntry['kind'] = 'info') {
  const s = await db.scenes.get(sceneId);
  if (!s) return;
  const log = [...s.log, { id: uid(), at: Date.now(), text, kind }].slice(-200);
  await patch('scenes', sceneId, { log });
}

export async function rollInitiativeAll(sceneId: string, onlyMissing: boolean) {
  await db.transaction('rw', db.tokens, db.scenes, async () => {
    const tokens = await db.tokens.where('sceneId').equals(sceneId).toArray();
    const lines: string[] = [];
    for (const t of tokens) {
      if (onlyMissing && t.initiative !== null) continue;
      const total = d20() + t.initBonus;
      await patch('tokens', t.id, { initiative: total });
      lines.push(`${t.name} ${total}`);
    }
    if (lines.length) await logScene(sceneId, `Initiative: ${lines.join(', ')}`, 'roll');
  });
}

/** Ends combat: writes PC HP back to their records and logs a combat event to the current session. */
export async function endCombat(scene: Scene): Promise<number> {
  return db.transaction('rw', [db.tokens, db.scenes, db.characters, db.events, db.campaigns], () => endCombatInner(scene));
}

async function endCombatInner(scene: Scene): Promise<number> {
  const tokens = await db.tokens.where('sceneId').equals(scene.id).toArray();
  const campaign = await db.campaigns.get(scene.campaignId);
  for (const t of tokens.filter((t) => t.kind === 'pc')) await patch('characters', t.refId, { hp: t.hp, tempHp: t.tempHp });
  const mention = (t: Token) => (t.kind === 'pc' ? mentionToken({ name: t.name, type: 'pc', id: t.refId }) : t.kind === 'npc' ? mentionToken({ name: t.name, type: 'npc', id: t.refId }) : t.name);
  const down = tokens.filter((t) => t.kind !== 'pc' && t.hp <= 0);
  const pcs = tokens.filter((t) => t.kind === 'pc');
  const others = tokens.filter((t) => t.kind !== 'pc');
  const text = `Combat in ${scene.name} lasted ${Math.max(1, scene.round)} round${scene.round === 1 ? '' : 's'}. ` +
    `${pcs.length ? 'Party: ' + pcs.map(mention).join(', ') + '. ' : ''}` +
    `${others.length ? 'Opposition: ' + others.map(mention).join(', ') + '. ' : ''}` +
    `${down.length ? `Defeated: ${down.map((t) => t.name).join(', ')}.` : ''}`;
  await create('events', { campaignId: scene.campaignId, sessionNumber: campaign?.currentSessionNumber ?? 1, when: Date.now(), type: 'combat', text: text.trim() });
  await patch('scenes', scene.id, { combatActive: false, round: 0, turnIndex: 0 });
  for (const t of tokens) await patch('tokens', t.id, { initiative: null });
  await logScene(scene.id, 'Combat ended. PC hit points saved and the fight was logged to the session.', 'combat');
  return pcs.length;
}
