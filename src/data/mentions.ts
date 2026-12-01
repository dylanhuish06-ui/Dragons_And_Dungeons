// Mentions: `@[Display Name](type:id)` inside any text field.
import type { TableName } from './types';

export type MentionType = 'pc' | 'npc' | 'item' | 'location' | 'faction' | 'quest' | 'note' | 'session' | 'monster' | 'lore';

export const MENTION_TABLE: Record<MentionType, TableName> = {
  pc: 'characters', npc: 'npcs', item: 'items', location: 'locations', faction: 'factions',
  quest: 'quests', note: 'notes', session: 'sessions', monster: 'creatures', lore: 'lore',
};

export interface Mention { name: string; type: MentionType; id: string }
export type Segment = { text: string } | { mention: Mention };

const RE = /@\[([^\]]+)\]\((pc|npc|item|location|faction|quest|note|session|monster|lore):([^)\s]+)\)/g;

export function parseMentions(text: string): Mention[] {
  const out: Mention[] = [];
  for (const m of (text || '').matchAll(RE)) out.push({ name: m[1], type: m[2] as MentionType, id: m[3] });
  return out;
}

export function segments(text: string): Segment[] {
  const out: Segment[] = [];
  let last = 0;
  for (const m of (text || '').matchAll(RE)) {
    if (m.index! > last) out.push({ text: text.slice(last, m.index) });
    out.push({ mention: { name: m[1], type: m[2] as MentionType, id: m[3] } });
    last = m.index! + m[0].length;
  }
  if (last < (text || '').length) out.push({ text: text.slice(last) });
  return out;
}

export const mentionToken = (m: Mention) => `@[${m.name.replace(/[[\]]/g, '')}](${m.type}:${m.id})`;

/** Plain text with mentions shown as their names. */
export const plain = (text: string) => (text || '').replace(RE, '$1');

/** True if any of the given text fields mention the id. */
export function mentionsId(id: string, ...texts: (string | undefined)[]): boolean {
  return texts.some((t) => !!t && parseMentions(t).some((m) => m.id === id));
}
