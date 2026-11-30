// D&D Beyond character import. D&D Beyond has no public API: the player (or DM) opens their
// public character's JSON in a browser tab and pastes or uploads it here. Nothing is fetched by the app.
// The JSON holds raw choices, not final numbers, so this file works out scores, HP, AC and so on.

import type { Abilities } from '../data/types';

export interface ImportedItem {
  name: string; magic: boolean; rarity: string; requiresAttunement: boolean; attuned: boolean;
  equipped: boolean; quantity: number; charges: number; maxCharges: number;
}

export interface ImportedCharacter {
  source: 'ddb-json' | 'pdf';
  ddbId: string;
  name: string; player: string; race: string; className: string; level: number;
  ac: number; maxHp: number; hp: number; tempHp: number; speed: number;
  abilities: Abilities; initiativeBonus: number; passivePerception: number;
  spells: string[]; items: ImportedItem[]; notes: string;
  warnings: string[];
}

const ABIL_KEYS = ['str', 'dex', 'con', 'int', 'wis', 'cha'] as const;
const ABIL_NAMES = ['strength', 'dexterity', 'constitution', 'intelligence', 'wisdom', 'charisma'];
const mod = (s: number) => Math.floor((s - 10) / 2);

/** Pulls the character id out of a D&D Beyond link, or accepts a bare id. */
export function ddbIdFromInput(input: string): string | null {
  const s = input.trim();
  if (/^\d{3,}$/.test(s)) return s;
  const m = /dndbeyond\.com\/(?:profile\/[^/]+\/)?characters\/(\d+)/i.exec(s) ?? /character\/v\d\/character\/(\d+)/i.exec(s);
  return m ? m[1] : null;
}

export const ddbJsonUrl = (id: string) => `https://character-service.dndbeyond.com/character/v5/character/${id}`;

type Json = Record<string, unknown>;
const obj = (v: unknown): Json => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Json) : {});
const arr = (v: unknown): Json[] => (Array.isArray(v) ? (v.filter((x) => x && typeof x === 'object') as Json[]) : []);
const num = (v: unknown, d = 0): number => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const str = (v: unknown): string => (typeof v === 'string' ? v : '');

interface Modifier { type: string; subType: string; value: number | null; fixedValue: number | null }

function allModifiers(data: Json): Modifier[] {
  const groups = obj(data.modifiers);
  const out: Modifier[] = [];
  for (const g of Object.values(groups)) {
    for (const m of arr(g)) {
      out.push({ type: str(m.type), subType: str(m.subType), value: typeof m.value === 'number' ? m.value : null, fixedValue: typeof m.fixedValue === 'number' ? m.fixedValue : null });
    }
  }
  return out;
}

const modVal = (m: Modifier) => m.fixedValue ?? m.value ?? 0;

/** Parses the JSON from D&D Beyond's character service (with or without its {success, data} wrapper). */
export function parseDdbJson(text: string): ImportedCharacter {
  let root: unknown;
  try { root = JSON.parse(text); } catch { throw new Error("That isn't valid JSON. Copy the whole page from the D&D Beyond JSON link, from the first { to the last }."); }
  const data = obj(obj(root).data && typeof obj(root).data === 'object' ? obj(root).data : root);
  if (!data.name || !Array.isArray(data.classes)) {
    if (obj(root).success === false) throw new Error(`D&D Beyond refused that character: ${str(obj(root).message) || 'it may be private'}. Set the character to Public in its settings and copy the JSON again.`);
    throw new Error("This doesn't look like a D&D Beyond character. It needs a name and a list of classes.");
  }
  const warnings: string[] = [];
  const mods = allModifiers(data);
  const sum = (type: string, subType: string) => mods.filter((m) => m.type === type && m.subType === subType).reduce((a, m) => a + modVal(m), 0);
  const maxSet = (subType: string) => mods.filter((m) => m.type === 'set' && m.subType === subType).reduce((a, m) => Math.max(a, modVal(m)), 0);

  // ability scores: override wins, else base + bonus + modifiers, raised to any "set" value
  const byId = (list: unknown, id: number) => { const x = arr(list).find((s) => num(s.id) === id); return x && typeof x.value === 'number' ? x.value : null; };
  const abilities = {} as Abilities;
  ABIL_KEYS.forEach((k, i) => {
    const id = i + 1;
    const override = byId(data.overrideStats, id);
    if (override !== null) { abilities[k] = override; return; }
    const base = byId(data.stats, id) ?? 10;
    const bonus = byId(data.bonusStats, id) ?? 0;
    const total = base + bonus + sum('bonus', `${ABIL_NAMES[i]}-score`);
    abilities[k] = Math.max(total, maxSet(`${ABIL_NAMES[i]}-score`));
  });

  const classes = arr(data.classes);
  const level = Math.max(1, classes.reduce((a, c) => a + num(c.level), 0));
  const className = classes
    .map((c) => { const def = obj(c.definition), sub = obj(c.subclassDefinition); return `${str(def.name)}${str(sub.name) ? ` (${str(sub.name)})` : ''} ${num(c.level)}`.trim(); })
    .join(' / ');
  const classNames = classes.map((c) => str(obj(c.definition).name).toLowerCase());
  const prof = Math.ceil(level / 4) + 1;

  // hit points
  const conMod = mod(abilities.con);
  const perLevel = sum('bonus', 'hit-points-per-level');
  const override = typeof data.overrideHitPoints === 'number' ? data.overrideHitPoints : null;
  const maxHp = override ?? Math.max(1, num(data.baseHitPoints) + num(data.bonusHitPoints) + (conMod + perLevel) * level);
  const hp = Math.max(0, maxHp - num(data.removedHitPoints));

  // armour class from equipped armour, shield, unarmoured defence and bonuses
  const dexMod = mod(abilities.dex);
  const inventory = arr(data.inventory);
  const equipped = inventory.filter((i) => i.equipped === true);
  const armor = equipped.map((i) => obj(i.definition)).filter((d) => [1, 2, 3].includes(num(d.armorTypeId)));
  const shields = equipped.map((i) => obj(i.definition)).filter((d) => num(d.armorTypeId) === 4);
  let ac: number;
  if (armor.length) {
    const a = armor.reduce((best, d) => (num(d.armorClass) > num(best.armorClass) ? d : best));
    const t = num(a.armorTypeId);
    ac = num(a.armorClass) + (t === 1 ? dexMod : t === 2 ? Math.min(dexMod, 2) : 0);
  } else {
    ac = 10 + dexMod;
    if (classNames.includes('barbarian')) ac += Math.max(0, conMod);
    else if (classNames.includes('monk') && !shields.length) ac += Math.max(0, mod(abilities.wis));
    ac += sum('bonus', 'unarmored-armor-class');
  }
  ac += shields.reduce((a, d) => a + num(d.armorClass, 2), 0);
  ac += sum('bonus', 'armor-class') + sum('bonus', 'armored-armor-class') * (armor.length ? 1 : 0);
  if (typeof data.overrideArmorClass === 'number') ac = data.overrideArmorClass;

  // speed, initiative, passive perception
  const race = obj(data.race);
  const walk = num(obj(obj(race.weightSpeeds).normal).walk, 30) + sum('bonus', 'speed') + sum('bonus', 'speed-walking') + sum('bonus', 'unarmored-movement') * (armor.length ? 0 : 1);
  const initiativeBonus = dexMod + sum('bonus', 'initiative');
  const percProf = mods.some((m) => m.type === 'expertise' && m.subType === 'perception') ? 2 : mods.some((m) => m.type === 'proficiency' && m.subType === 'perception') ? 1 : 0;
  const passivePerception = 10 + mod(abilities.wis) + percProf * prof + sum('bonus', 'passive-perception');

  // spells from every source, de-duplicated, cantrips first
  const spellDefs: Json[] = [];
  for (const cs of arr(data.classSpells)) for (const s of arr(cs.spells)) spellDefs.push(obj(s.definition));
  for (const g of Object.values(obj(data.spells))) for (const s of arr(g)) spellDefs.push(obj(s.definition));
  const seen = new Set<string>();
  const spells = spellDefs
    .filter((d) => str(d.name) && !seen.has(str(d.name)) && seen.add(str(d.name)))
    .sort((a, b) => num(a.level) - num(b.level) || str(a.name).localeCompare(str(b.name)))
    .map((d) => `${str(d.name)}${num(d.level) ? ` (${num(d.level)})` : ''}`);

  const items: ImportedItem[] = inventory.map((i) => {
    const d = obj(i.definition);
    const lu = obj(i.limitedUse);
    const maxUses = num(lu.maxUses);
    return {
      name: str(d.name) || 'Unknown item', magic: d.magic === true, rarity: str(d.rarity) || 'Common',
      requiresAttunement: d.canAttune === true, attuned: i.isAttuned === true, equipped: i.equipped === true,
      quantity: Math.max(1, num(i.quantity, 1)), maxCharges: maxUses, charges: Math.max(0, maxUses - num(lu.numberUsed)),
    };
  });

  const cur = obj(data.currencies);
  const coins = (['pp', 'gp', 'ep', 'sp', 'cp'] as const).filter((c) => num(cur[c]) > 0).map((c) => `${num(cur[c])} ${c}`).join(', ');
  const notesObj = obj(data.notes);
  const notes = [
    str(obj(data.background).definition ? obj(obj(data.background).definition).name : '') && `Background: ${str(obj(obj(data.background).definition).name)}`,
    coins && `Coins: ${coins}`,
    str(notesObj.backstory) && `Backstory: ${str(notesObj.backstory).slice(0, 1200)}`,
  ].filter(Boolean).join('\n');

  if (armor.length > 1) warnings.push('More than one suit of armour is equipped; AC uses the best one.');
  if (mods.some((m) => m.subType.includes('armor-class') && m.type === 'set')) warnings.push('A feature sets AC directly. Check the AC below.');
  if (!str(race.fullName)) warnings.push('No species/race found.');

  return {
    source: 'ddb-json', ddbId: String(data.id ?? ''),
    name: str(data.name), player: str(data.username) || str(obj(data.userInfo).username), race: str(race.fullName) || str(race.baseName),
    className, level, ac, maxHp, hp, tempHp: num(data.temporaryHitPoints), speed: walk,
    abilities, initiativeBonus, passivePerception, spells, items, notes, warnings,
  };
}

// ---------- fillable PDF character sheets (D&D Beyond export and the official WotC sheet) ----------

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

const PDF_KEYS: Record<string, string[]> = {
  name: ['charactername', 'charactername2', 'name'],
  player: ['playername', 'player'],
  race: ['race', 'species', 'racespecies'],
  classLevel: ['classlevel', 'class', 'classandlevel', 'classlevel2'],
  level: ['level', 'charlevel', 'characterlevel'],
  str: ['str', 'strength', 'strscore'], dex: ['dex', 'dexterity', 'dexscore'], con: ['con', 'constitution', 'conscore'],
  int: ['int', 'intelligence', 'intscore'], wis: ['wis', 'wisdom', 'wisscore'], cha: ['cha', 'charisma', 'chascore'],
  ac: ['ac', 'armorclass', 'armourclass'],
  hpMax: ['hpmax', 'maxhp', 'hitpointmaximum', 'maxhitpoints'],
  hpCurrent: ['hpcurrent', 'currenthp', 'currenthitpoints'],
  hpTemp: ['hptemp', 'temphp', 'temporaryhitpoints'],
  speed: ['speed', 'walkspeed'],
  init: ['initiative', 'init'],
  passive: ['passive', 'passiveperception', 'passive1', 'passivewisdomperception', 'passiveperceptionscore'],
  spells: ['spellname', 'spells', 'cantrips'],
  equipment: ['equipment', 'inventory', 'eqname'],
};

const firstInt = (s: string | undefined, d: number) => { const m = /-?\d+/.exec(s ?? ''); return m ? parseInt(m[0], 10) : d; };

/** Maps a PDF's form fields to a character. `fields` is field name → value. */
export function characterFromPdfFields(fields: Record<string, string>): ImportedCharacter {
  const byNorm = new Map<string, string>();
  for (const [k, v] of Object.entries(fields)) if (v?.trim()) byNorm.set(norm(k), v.trim());
  const get = (key: keyof typeof PDF_KEYS) => { for (const c of PDF_KEYS[key]) { const v = byNorm.get(c); if (v) return v; } return undefined; };
  const collect = (prefixes: string[]) => [...byNorm.entries()].filter(([k]) => prefixes.some((p) => k.startsWith(p))).map(([, v]) => v);

  const warnings: string[] = [];
  const name = get('name');
  if (!name) throw new Error('No character name found in this PDF. Make sure it is a fillable character sheet, such as the one D&D Beyond exports.');
  const classLevel = get('classLevel') ?? '';
  const levelsInClass = [...classLevel.matchAll(/(\d+)/g)].reduce((a, m) => a + parseInt(m[1], 10), 0);
  const level = Math.max(1, Math.min(20, firstInt(get('level'), levelsInClass || 1)));
  const abilities = {} as Abilities;
  for (const k of ABIL_KEYS) {
    const v = get(k);
    abilities[k] = Math.max(1, Math.min(30, firstInt(v, 10)));
    if (!v) warnings.push(`No ${k.toUpperCase()} score found; using 10.`);
  }
  const maxHp = firstInt(get('hpMax'), 0);
  if (!maxHp) warnings.push('No maximum HP found.');
  const spells = collect(['spellname', 'spells', 'cantrip']).flatMap((v) => v.split(/\n|,/)).map((s) => s.trim()).filter(Boolean);
  const equipment = collect(['equipment', 'eqname', 'inventory']).flatMap((v) => v.split('\n')).map((s) => s.trim()).filter(Boolean);
  return {
    source: 'pdf', ddbId: '', name, player: get('player') ?? '', race: get('race') ?? '',
    className: classLevel.replace(/\s+/g, ' ').trim(), level,
    ac: firstInt(get('ac'), 10), maxHp: maxHp || 10, hp: firstInt(get('hpCurrent'), maxHp || 10), tempHp: firstInt(get('hpTemp'), 0),
    speed: firstInt(get('speed'), 30), abilities, initiativeBonus: firstInt(get('init'), mod(abilities.dex)),
    passivePerception: firstInt(get('passive'), 10 + mod(abilities.wis)),
    spells: [...new Set(spells)].slice(0, 80),
    items: [...new Set(equipment)].slice(0, 60).map((n) => ({ name: n, magic: false, rarity: 'Common', requiresAttunement: false, attuned: false, equipped: false, quantity: 1, charges: 0, maxCharges: 0 })),
    notes: '', warnings,
  };
}

/** Reads every text field from a fillable PDF. pdf-lib is loaded only when needed. */
export async function readPdfFields(bytes: ArrayBuffer): Promise<Record<string, string>> {
  const { PDFDocument, PDFTextField, PDFDropdown } = await import('pdf-lib');
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const out: Record<string, string> = {};
  for (const f of doc.getForm().getFields()) {
    try {
      if (f instanceof PDFTextField) out[f.getName()] = f.getText() ?? '';
      else if (f instanceof PDFDropdown) out[f.getName()] = f.getSelected().join(', ');
    } catch { /* unreadable field */ }
  }
  if (!Object.keys(out).length) throw new Error('This PDF has no fillable fields. Export the sheet again from D&D Beyond (Manage → Export to PDF) and upload that file.');
  return out;
}
