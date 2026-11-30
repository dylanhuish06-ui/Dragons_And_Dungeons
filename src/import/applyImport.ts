import { create, db, patch } from '../data/db';
import type { Character } from '../data/types';
import type { ImportedCharacter } from './ddb';

export interface ImportChoice { createItems: boolean; replaceSpells: boolean }

/** Creates a new PC from an import, or updates an existing one. Returns the PC id. */
export async function applyImport(campaignId: string, imp: ImportedCharacter, existingId: string | null, choice: ImportChoice): Promise<string> {
  const fields: Partial<Character> = {
    name: imp.name, player: imp.player, race: imp.race, className: imp.className, level: imp.level,
    ac: imp.ac, maxHp: imp.maxHp, hp: imp.hp, tempHp: imp.tempHp, speed: imp.speed,
    abilities: imp.abilities, initiativeBonus: imp.initiativeBonus, passivePerception: imp.passivePerception,
    ...(imp.ddbId ? { ddbId: imp.ddbId } : {}),
  };
  return db.transaction('rw', [db.characters, db.items, db.tokens], async () => {
    let id: string;
    if (existingId) {
      const pc = await db.characters.get(existingId);
      if (!pc) throw new Error('That PC no longer exists.');
      const spells = choice.replaceSpells || !pc.spells.trim() ? imp.spells.join(', ') : pc.spells;
      const notes = imp.notes && !pc.notes.includes(imp.notes) ? (pc.notes ? `${pc.notes}\n\n${imp.notes}` : imp.notes) : pc.notes;
      await patch('characters', existingId, { ...fields, spells, notes });
      // keep tokens of this PC in step with the new numbers
      for (const t of await db.tokens.filter((t) => t.refId === existingId).toArray()) {
        await patch('tokens', t.id, { name: imp.name, maxHp: imp.maxHp, hp: imp.hp, ac: imp.ac, initBonus: imp.initiativeBonus });
      }
      id = existingId;
    } else {
      id = (await create('characters', { campaignId, ...fields, spells: imp.spells.join(', '), notes: imp.notes })).id;
    }
    if (choice.createItems) {
      const owned = await db.items.where('ownerId').equals(id).toArray();
      for (const it of imp.items) {
        const match = owned.find((o) => o.name.toLowerCase() === it.name.toLowerCase());
        const label = it.quantity > 1 ? `${it.name} ×${it.quantity}` : it.name;
        if (match) await patch('items', match.id, { attuned: it.attuned, charges: it.charges, maxCharges: it.maxCharges || match.maxCharges });
        else if (!owned.some((o) => o.name.toLowerCase() === label.toLowerCase())) {
          await create('items', { campaignId, name: label, ownerType: 'pc', ownerId: id, magic: it.magic, rarity: it.rarity, requiresAttunement: it.requiresAttunement, attuned: it.attuned, identified: true, charges: it.charges, maxCharges: it.maxCharges });
        }
      }
    }
    return id;
  });
}
