import type { Condition, CreatureTemplate, ItemTemplate, SpellTemplate } from './types';

export interface SrdData {
  monsters: CreatureTemplate[];
  spells: SpellTemplate[];
  items: ItemTemplate[];
  conditions: Condition[];
}

const base = { campaignId: 'srd', createdAt: 0, updatedAt: 0, tags: [] as string[] };
let cache: Promise<SrdData> | null = null;

/** Lazy-loads the bundled SRD 5.1 compendium (CC-BY-4.0). */
export function loadSrd(): Promise<SrdData> {
  if (!cache) {
    cache = Promise.all([
      import('./srd/monsters.json'), import('./srd/spells.json'), import('./srd/items.json'), import('./srd/conditions.json'),
    ]).then(([m, s, i, c]) => ({
      monsters: (m.default as unknown as Omit<CreatureTemplate, 'campaignId' | 'createdAt' | 'updatedAt' | 'tags'>[]).map((x) => ({ ...base, ...x })),
      spells: (s.default as unknown as Omit<SpellTemplate, 'campaignId' | 'createdAt' | 'updatedAt' | 'tags'>[]).map((x) => ({ ...base, ...x })),
      items: (i.default as unknown as Omit<ItemTemplate, 'campaignId' | 'createdAt' | 'updatedAt' | 'tags'>[]).map((x) => ({ ...base, ...x })),
      conditions: c.default as Condition[],
    }));
  }
  return cache;
}

/** SRD condition names, available synchronously for the token panel. */
export const CONDITION_NAMES = [
  'Blinded', 'Charmed', 'Deafened', 'Exhaustion', 'Frightened', 'Grappled', 'Incapacitated', 'Invisible',
  'Paralyzed', 'Petrified', 'Poisoned', 'Prone', 'Restrained', 'Stunned', 'Unconscious',
];

export const SIZE_CELLS: Record<string, number> = { Tiny: 1, Small: 1, Medium: 1, Large: 2, Huge: 3, Gargantuan: 4 };

export const abilityMod = (score: number) => Math.floor((score - 10) / 2);
export const fmtMod = (n: number) => (n >= 0 ? `+${n}` : `${n}`);
export const fmtCr = (cr: number) => (cr === 0.125 ? '1/8' : cr === 0.25 ? '1/4' : cr === 0.5 ? '1/2' : String(cr));

export const SRD_ATTRIBUTION =
  'This work includes material taken from the System Reference Document 5.1 ("SRD 5.1") by Wizards of the Coast LLC, available at https://dnd.wizards.com/resources/systems-reference-document. The SRD 5.1 is licensed under the Creative Commons Attribution 4.0 International License, available at https://creativecommons.org/licenses/by/4.0/legalcode. Data structured by the 5e-bits/5e-database project.';
