// A small ready-made campaign so the app can be tried in a minute.
import { create } from './db';
import { mentionToken } from './mentions';
import { emptyMaker } from '../map-maker/render';
import type { MakerData } from './types';

export function ambushMap(): MakerData {
  const m = emptyMaker(24, 16, 'grass');
  const set = (x: number, y: number, k: string) => { if (x >= 0 && y >= 0 && x < m.cols && y < m.rows) m.tiles[y * m.cols + x] = k; };
  // winding road
  for (let x = 0; x < 24; x++) { const y = 7 + Math.round(Math.sin(x / 4) * 1.5); set(x, y, 'dirt'); set(x, y + 1, 'dirt'); }
  // stream
  for (let y = 0; y < 16; y++) { const x = 17 + Math.round(Math.sin(y / 3)); set(x, y, 'water'); }
  // ruined watch post (stone floor + walls)
  for (let y = 1; y <= 4; y++) for (let x = 3; x <= 7; x++) set(x, y, 'stone');
  m.walls.push({ x1: 3, y1: 1, x2: 8, y2: 1 }, { x1: 3, y1: 1, x2: 3, y2: 5 }, { x1: 8, y1: 1, x2: 8, y2: 3 }, { x1: 3, y1: 5, x2: 6, y2: 5 }, { x1: 6, y1: 5, x2: 7, y2: 5, door: true, open: false });
  const trees = [[1, 2], [10, 1], [12, 3], [11, 12], [14, 13], [2, 12], [5, 13], [20, 3], [21, 11], [9, 14], [13, 0], [22, 6]];
  trees.forEach(([x, y], i) => m.stamps.push({ id: 't' + i, kind: 'tree', x, y }));
  m.stamps.push({ id: 'r1', kind: 'rock', x: 9, y: 5 }, { id: 'r2', kind: 'rock', x: 14, y: 10 }, { id: 'b1', kind: 'bush', x: 12, y: 6 }, { id: 'b2', kind: 'bush', x: 10, y: 10 },
    { id: 'c1', kind: 'campfire', x: 5, y: 3 }, { id: 'ch', kind: 'chest', x: 4, y: 2 }, { id: 'ba', kind: 'barrel', x: 7, y: 2 });
  return m;
}

export async function seedDemoCampaign(): Promise<string> {
  const c = await create('campaigns', { campaignId: '', name: 'Demo: The Goblin Road', description: 'A starter campaign to try the app.', currentSessionNumber: 2 });
  const campaignId = c.id;
  const pcs = await Promise.all([
    create('characters', { campaignId, name: 'Brannoc', player: 'Sam', race: 'Dwarf', className: 'Fighter', level: 3, ac: 18, maxHp: 31, hp: 31, initiativeBonus: 0, passivePerception: 11, color: '#2563eb', abilities: { str: 16, dex: 10, con: 16, int: 8, wis: 12, cha: 10 } }),
    create('characters', { campaignId, name: 'Lyra', player: 'Jess', race: 'Half-Elf', className: 'Wizard', level: 3, ac: 12, maxHp: 17, hp: 9, initiativeBonus: 2, passivePerception: 13, color: '#9333ea', abilities: { str: 8, dex: 14, con: 12, int: 16, wis: 12, cha: 12 }, spells: 'Magic Missile, Shield, Sleep, Misty Step, Fire Bolt' }),
    create('characters', { campaignId, name: 'Thorn', player: 'Alex', race: 'Halfling', className: 'Rogue', level: 3, ac: 14, maxHp: 21, hp: 21, initiativeBonus: 3, passivePerception: 15, color: '#16a34a', abilities: { str: 8, dex: 16, con: 12, int: 12, wis: 14, cha: 12 } }),
    create('characters', { campaignId, name: 'Sister Maren', player: 'Chris', race: 'Human', className: 'Cleric', level: 3, ac: 16, maxHp: 24, hp: 24, initiativeBonus: 0, passivePerception: 14, color: '#eab308', abilities: { str: 12, dex: 10, con: 14, int: 10, wis: 16, cha: 12 }, spells: 'Bless, Cure Wounds, Spiritual Weapon, Sacred Flame' }),
  ]);
  const phandal = await create('locations', { campaignId, name: 'Oakhollow', kind: 'Village', description: 'A logging village of thirty families, nervous since the caravans stopped arriving.' });
  const road = await create('locations', { campaignId, name: 'The Old Watch Road', kind: 'Road', parentId: '', description: 'A rutted track through pine forest, with a ruined watch post halfway along.' });
  const redHand = await create('factions', { campaignId, name: 'The Red Hand', attitude: 'hostile', goals: 'Control the road and tax every caravan. Their boss answers to someone in the hills.' });
  const tom = await create('npcs', { campaignId, name: 'Old Tom Barrow', role: 'Innkeeper', race: 'Human', attitude: 'friendly', locationId: phandal.id, notes: 'Runs the Leaky Bucket. Knows every rumour, believes half of them.' });
  const gragg = await create('npcs', { campaignId, name: 'Gragg', role: 'Goblin boss', race: 'Goblin', attitude: 'hostile', factionId: redHand.id, locationId: road.id, creatureTemplateId: 'srd-m-goblin', secrets: 'Owes money to a hobgoblin warlord. Will sell out the Red Hand if cornered.' });
  const mira = await create('npcs', { campaignId, name: 'Mira Vance', role: 'Missing merchant', race: 'Human', attitude: 'friendly', status: 'missing', notes: 'Her caravan vanished on the Watch Road a week ago.' });
  const tok = (n: { name: string; id: string }, type: 'npc' | 'pc' | 'location' | 'item' | 'faction' | 'quest') => mentionToken({ name: n.name, type, id: n.id });
  const quest = await create('quests', { campaignId, title: 'Find Mira Vance', status: 'open', giverNpcId: tom.id, lastTouchedSession: 1,
    hook: `${tok(tom, 'npc')} offered 50 gp to find ${tok(mira, 'npc')}.`, nextStep: `Follow the goblin tracks off ${tok(road, 'location')} into the hills. ${tok(gragg, 'npc')} knows where she is.` });
  await create('quests', { campaignId, title: 'Who leads the Red Hand?', status: 'open', lastTouchedSession: 0, hook: `${tok(redHand, 'faction')} takes orders from someone in the hills.`, nextStep: '' });
  const wand = await create('items', { campaignId, name: 'Wand of Magic Missiles', itemTemplateId: 'srd-i-wand-of-magic-missiles', magic: true, rarity: 'Uncommon', identified: false, ownerType: 'pc', ownerId: pcs[1].id, charges: 7, maxCharges: 7, notes: 'Found on the goblin scout. Lyra hasn\'t worked out what it is yet.' });
  await create('items', { campaignId, name: 'Cloak of Protection', itemTemplateId: 'srd-i-cloak-of-protection', magic: true, rarity: 'Uncommon', requiresAttunement: true, attuned: true, ownerType: 'pc', ownerId: pcs[2].id });
  await create('items', { campaignId, name: 'Potion of Healing', itemTemplateId: 'srd-i-potion-of-healing', magic: true, rarity: 'Common', ownerType: 'party' });
  await create('sessions', { campaignId, number: 1, date: new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10), title: 'Trouble in Oakhollow',
    summary: `The party arrived in ${tok(phandal, 'location')}, took ${tok({ name: quest.title, id: quest.id }, 'quest')} from ${tok(tom, 'npc')}, and fought off a goblin scout on the road.` });
  const ev = (type: 'social' | 'combat' | 'discovery', text: string, h: number) => create('events', { campaignId, sessionNumber: 1, type, text, when: Date.now() - 7 * 864e5 + h * 36e5 });
  await ev('social', `${tok(pcs[0], 'pc')} arm-wrestled a logger at the Leaky Bucket and won. ${tok(tom, 'npc')} asked for help finding ${tok(mira, 'npc')}.`, 1);
  await ev('combat', `A goblin scout ambushed the party on ${tok(road, 'location')}. It fled toward the hills shouting the name ${tok(gragg, 'npc')}.`, 2);
  await ev('discovery', `${tok(pcs[1], 'pc')} picked up ${tok(wand, 'item')} from the scout's pack.`, 3);
  await create('notes', { campaignId, title: 'Ideas for the hills', body: `The goblin camp sits in a cave behind a waterfall. ${tok(gragg, 'npc')} keeps ${tok(mira, 'npc')} alive as a bargaining chip.` });
  const map = await create('maps', { campaignId, name: 'Watch Road ambush', makerData: ambushMap(), gridSize: 70, width: 24 * 70, height: 16 * 70, locationId: road.id });
  const scene = await create('scenes', { campaignId, name: 'Ambush on the Watch Road', mapId: map.id });
  const pcPos = [[2, 8], [3, 9], [2, 9], [3, 8]];
  for (let i = 0; i < pcs.length; i++) {
    const p = pcs[i];
    await create('tokens', { campaignId, sceneId: scene.id, kind: 'pc', refId: p.id, name: p.name, x: pcPos[i][0], y: pcPos[i][1], hp: p.hp, maxHp: p.maxHp, ac: p.ac, initBonus: p.initiativeBonus, color: p.color });
  }
  const gob = [['Goblin', 12, 6], ['Goblin 2', 13, 11], ['Goblin 3', 15, 7]] as const;
  for (const [name, x, y] of gob) await create('tokens', { campaignId, sceneId: scene.id, kind: 'monster', refId: 'srd-m-goblin', name, x, y, hp: 7, maxHp: 7, ac: 15, initBonus: 2, color: '#b91c1c' });
  await create('tokens', { campaignId, sceneId: scene.id, kind: 'npc', refId: gragg.id, name: 'Gragg', x: 16, y: 9, hp: 21, maxHp: 21, ac: 17, initBonus: 2, color: '#dc2626' });
  await create('encounters', { campaignId, name: 'Goblin camp guards', creatures: [{ templateId: 'srd-m-goblin', count: 4 }, { templateId: 'srd-m-wolf', count: 2 }], questId: quest.id, notes: 'Wolves are chained near the fire. Goblins flee at half strength.' });
  return campaignId;
}
