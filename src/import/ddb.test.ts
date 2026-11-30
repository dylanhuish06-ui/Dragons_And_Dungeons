import { parseDdbJson, ddbIdFromInput, characterFromPdfFields, readPdfFields } from './ddb';
import { applyImport } from './applyImport';
import { create, db } from '../data/db';

// A trimmed character in the shape D&D Beyond's character service returns.
const sample = {
  success: true,
  data: {
    id: 123456789, name: 'Vex Thornwood', username: 'dylan',
    race: { fullName: 'Wood Elf', weightSpeeds: { normal: { walk: 35 } } },
    classes: [
      { level: 4, definition: { name: 'Rogue', hitDice: 8 }, subclassDefinition: { name: 'Thief' } },
      { level: 1, definition: { name: 'Fighter', hitDice: 10 }, subclassDefinition: null },
    ],
    stats: [{ id: 1, value: 10 }, { id: 2, value: 15 }, { id: 3, value: 13 }, { id: 4, value: 12 }, { id: 5, value: 14 }, { id: 6, value: 8 }],
    bonusStats: [{ id: 1, value: null }, { id: 2, value: null }, { id: 3, value: null }, { id: 4, value: null }, { id: 5, value: null }, { id: 6, value: null }],
    overrideStats: [{ id: 1, value: null }, { id: 2, value: null }, { id: 3, value: null }, { id: 4, value: null }, { id: 5, value: null }, { id: 6, value: null }],
    baseHitPoints: 32, bonusHitPoints: null, overrideHitPoints: null, removedHitPoints: 7, temporaryHitPoints: 3,
    modifiers: {
      race: [{ type: 'bonus', subType: 'dexterity-score', value: 2 }, { type: 'bonus', subType: 'wisdom-score', value: 1 }, { type: 'bonus', subType: 'speed', value: 0 }],
      class: [{ type: 'proficiency', subType: 'perception', value: null }],
      background: [],
      item: [{ type: 'bonus', subType: 'armor-class', value: 1 }],
      feat: [{ type: 'bonus', subType: 'initiative', value: 5 }],
    },
    inventory: [
      { equipped: true, isAttuned: false, quantity: 1, definition: { name: 'Studded Leather', armorClass: 12, armorTypeId: 1, magic: false, rarity: 'Common' } },
      { equipped: true, isAttuned: true, quantity: 1, definition: { name: 'Cloak of Protection', magic: true, rarity: 'Uncommon', canAttune: true } },
      { equipped: false, isAttuned: false, quantity: 3, definition: { name: 'Potion of Healing', magic: true, rarity: 'Common' } },
      { equipped: true, isAttuned: false, quantity: 1, limitedUse: { maxUses: 7, numberUsed: 2 }, definition: { name: 'Wand of Magic Missiles', magic: true, rarity: 'Uncommon' } },
    ],
    classSpells: [{ spells: [{ definition: { name: 'Mage Hand', level: 0 } }] }],
    spells: { race: [{ definition: { name: 'Druidcraft', level: 0 } }], item: [], feat: [], class: [] },
    currencies: { cp: 0, sp: 12, gp: 55, ep: 0, pp: 0 },
    background: { definition: { name: 'Urchin' } },
    notes: { backstory: 'Grew up on the docks.' },
  },
};

describe('D&D Beyond JSON import', () => {
  it('works out final numbers from raw character data', () => {
    const c = parseDdbJson(JSON.stringify(sample));
    expect(c.name).toBe('Vex Thornwood');
    expect(c.level).toBe(5);
    expect(c.className).toBe('Rogue (Thief) 4 / Fighter 1');
    expect(c.abilities).toEqual({ str: 10, dex: 17, con: 13, int: 12, wis: 15, cha: 8 });
    expect(c.maxHp).toBe(32 + 1 * 5); // base + CON mod × level
    expect(c.hp).toBe(30);
    expect(c.tempHp).toBe(3);
    expect(c.ac).toBe(12 + 3 + 1); // studded leather + DEX + cloak
    expect(c.speed).toBe(35);
    expect(c.initiativeBonus).toBe(3 + 5);
    expect(c.passivePerception).toBe(10 + 2 + 3); // WIS mod + proficiency at level 5
    expect(c.spells).toEqual(['Druidcraft', 'Mage Hand']);
    expect(c.items.find((i) => i.name === 'Wand of Magic Missiles')).toMatchObject({ charges: 5, maxCharges: 7 });
    expect(c.items.find((i) => i.name === 'Cloak of Protection')).toMatchObject({ attuned: true, requiresAttunement: true });
    expect(c.notes).toContain('55 gp');
  });

  it('handles unwrapped JSON and override values', () => {
    const d = structuredClone(sample.data) as Record<string, unknown>;
    d.overrideHitPoints = 50;
    (d.overrideStats as { id: number; value: number | null }[])[0].value = 19;
    const c = parseDdbJson(JSON.stringify(d));
    expect(c.maxHp).toBe(50);
    expect(c.abilities.str).toBe(19);
  });

  it('explains bad input', () => {
    expect(() => parseDdbJson('not json')).toThrow(/valid JSON/);
    expect(() => parseDdbJson('{"success":false,"message":"Character is private"}')).toThrow(/Public/);
    expect(() => parseDdbJson('{"foo":1}')).toThrow(/doesn't look like/);
  });

  it('reads character ids from links', () => {
    expect(ddbIdFromInput('https://www.dndbeyond.com/characters/123456789')).toBe('123456789');
    expect(ddbIdFromInput('https://www.dndbeyond.com/profile/someone/characters/987654/json')).toBe('987654');
    expect(ddbIdFromInput('  42424242 ')).toBe('42424242');
    expect(ddbIdFromInput('hello')).toBeNull();
  });
});

describe('PDF sheet import', () => {
  it('maps official sheet field names', () => {
    const c = characterFromPdfFields({
      CharacterName: 'Brannoc', 'ClassLevel': 'Fighter 3', 'Race ': 'Dwarf', PlayerName: 'Sam',
      STR: '16', DEX: '10', CON: '16', INT: '8', WIS: '12', CHA: '10', AC: '18', HPMax: '31', Speed: '25ft', Initiative: '+0', Passive: '11',
      Equipment: 'Chain mail\nShield\nHandaxe (2)',
    });
    expect(c).toMatchObject({ name: 'Brannoc', className: 'Fighter 3', level: 3, race: 'Dwarf', ac: 18, maxHp: 31, speed: 25, passivePerception: 11 });
    expect(c.abilities.str).toBe(16);
    expect(c.items.map((i) => i.name)).toEqual(['Chain mail', 'Shield', 'Handaxe (2)']);
  });

  it('reads fields from a real fillable PDF', async () => {
    const { PDFDocument } = await import('pdf-lib');
    const doc = await PDFDocument.create();
    const page = doc.addPage();
    const form = doc.getForm();
    const add = (n: string, v: string, y: number) => { const f = form.createTextField(n); f.setText(v); f.addToPage(page, { x: 10, y, width: 100, height: 14 }); };
    add('CharacterName', 'Lyra', 700); add('ClassLevel', 'Wizard 3', 680); add('DEX', '14', 660); add('HPMax', '17', 640); add('AC', '12', 620);
    const bytes = await doc.save();
    const fields = await readPdfFields(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);
    const c = characterFromPdfFields(fields);
    expect(c).toMatchObject({ name: 'Lyra', level: 3, maxHp: 17, ac: 12 });
  });
});

describe('applying an import', () => {
  it('creates a PC with items, then updates it without duplicating', async () => {
    const camp = await create('campaigns', { campaignId: '', name: 'Import test' });
    const c = parseDdbJson(JSON.stringify(sample));
    const id = await applyImport(camp.id, c, null, { createItems: true, replaceSpells: true });
    expect((await db.characters.get(id))?.ddbId).toBe('123456789');
    expect(await db.items.where('ownerId').equals(id).count()).toBe(4);
    const levelled = { ...c, level: 6, maxHp: 44, hp: 44 };
    await applyImport(camp.id, levelled, id, { createItems: true, replaceSpells: false });
    expect((await db.characters.get(id))?.maxHp).toBe(44);
    expect(await db.items.where('ownerId').equals(id).count()).toBe(4);
  });
});
