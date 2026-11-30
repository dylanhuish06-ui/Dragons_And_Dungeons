// Rule-based next-session prep suggestions. Pure function over a campaign snapshot.
import { parseMentions } from '../data/mentions';
import type { Snapshot } from '../data/campaignData';
import type { TableName } from '../data/types';

export interface Suggestion {
  kind: 'quest' | 'stale-quest' | 'npc' | 'faction' | 'item' | 'attunement' | 'pc' | 'session';
  text: string;
  ref?: { table: TableName; id: string };
  priority: number; // higher first
}

export function prepSuggestions(snap: Snapshot): Suggestion[] {
  const out: Suggestion[] = [];
  const campaign = snap.campaigns[0];
  const current = campaign?.currentSessionNumber ?? 1;
  const lastSession = current - 1;

  for (const q of snap.quests.filter((q) => q.status === 'open')) {
    if (q.nextStep.trim()) out.push({ kind: 'quest', priority: 90, text: `Next step for "${q.title}": ${stripMentions(q.nextStep)}`, ref: { table: 'quests', id: q.id } });
    else out.push({ kind: 'quest', priority: 60, text: `"${q.title}" is open but has no next step written down.`, ref: { table: 'quests', id: q.id } });
    if (current - (q.lastTouchedSession || 1) >= 2) out.push({ kind: 'stale-quest', priority: 70, text: `"${q.title}" hasn't come up in ${current - q.lastTouchedSession} sessions. Bring it back or let it resolve off-screen.`, ref: { table: 'quests', id: q.id } });
  }

  const lastEvents = snap.events.filter((e) => e.sessionNumber === lastSession);
  const mentionedNpcIds = new Map<string, number>();
  for (const e of lastEvents) for (const m of parseMentions(e.text)) if (m.type === 'npc') mentionedNpcIds.set(m.id, (mentionedNpcIds.get(m.id) ?? 0) + 1);
  const lastSessionRec = snap.sessions.find((s) => s.number === lastSession);
  if (lastSessionRec) for (const m of parseMentions(lastSessionRec.summary)) if (m.type === 'npc') mentionedNpcIds.set(m.id, (mentionedNpcIds.get(m.id) ?? 0) + 1);
  for (const [id, count] of mentionedNpcIds) {
    const npc = snap.npcs.find((n) => n.id === id);
    if (npc && npc.status === 'alive') out.push({ kind: 'npc', priority: 75 + count, text: `${npc.name} came up last session${count > 1 ? ` (${count} times)` : ''}. What do they do next?`, ref: { table: 'npcs', id } });
  }

  for (const f of snap.factions.filter((f) => f.attitude === 'hostile')) {
    out.push({ kind: 'faction', priority: 55, text: `${f.name} is hostile. What moves have they made since last session?${f.goals ? ' Goals: ' + stripMentions(f.goals) : ''}`, ref: { table: 'factions', id: f.id } });
  }

  for (const it of snap.items.filter((i) => i.magic && !i.identified)) {
    const owner = it.ownerType === 'pc' ? snap.characters.find((c) => c.id === it.ownerId)?.name : undefined;
    out.push({ kind: 'item', priority: 50, text: `${it.name} is still unidentified${owner ? ` (carried by ${owner})` : ''}. Plan the reveal.`, ref: { table: 'items', id: it.id } });
  }

  for (const pc of snap.characters) {
    const attuned = snap.items.filter((i) => i.ownerType === 'pc' && i.ownerId === pc.id && i.attuned).length;
    const unattuned = snap.items.filter((i) => i.ownerType === 'pc' && i.ownerId === pc.id && i.requiresAttunement && !i.attuned);
    if (attuned > 3) out.push({ kind: 'attunement', priority: 85, text: `${pc.name} is attuned to ${attuned} items (max 3).`, ref: { table: 'characters', id: pc.id } });
    else if (unattuned.length && attuned < 3) out.push({ kind: 'attunement', priority: 45, text: `${pc.name} can still attune to ${unattuned.map((i) => i.name).join(', ')} (${3 - attuned} slot${3 - attuned === 1 ? '' : 's'} free).`, ref: { table: 'characters', id: pc.id } });
    if (pc.hp < pc.maxHp / 2) out.push({ kind: 'pc', priority: 40, text: `${pc.name} ended at ${pc.hp}/${pc.maxHp} HP. Will they get a rest before the next fight?`, ref: { table: 'characters', id: pc.id } });
  }

  if (!snap.sessions.some((s) => s.number === current)) out.push({ kind: 'session', priority: 30, text: `Session ${current} has no record yet. Start it when you sit down to play.` });
  if (lastSessionRec && !lastSessionRec.summary.trim()) out.push({ kind: 'session', priority: 65, text: `Session ${lastSession} has no summary. Write a recap while it's fresh.`, ref: { table: 'sessions', id: lastSessionRec.id } });

  return out.sort((a, b) => b.priority - a.priority);
}

const stripMentions = (s: string) => s.replace(/@\[([^\]]+)\]\([^)]+\)/g, '$1');
