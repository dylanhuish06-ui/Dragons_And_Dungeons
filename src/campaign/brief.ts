// Turns the campaign into a plain-text brief an AI model can plan from, plus ready-made prep requests.
import type { Snapshot } from '../data/campaignData';
import { plain } from '../data/mentions';
import { prepSuggestions } from './prep';

const clip = (s: string, n: number) => { const t = plain(s).trim(); return t.length > n ? t.slice(0, n - 1) + '…' : t; };

export function campaignBrief(snap: Snapshot): string {
  const c = snap.campaigns[0];
  const cur = c.currentSessionNumber;
  const L: string[] = [];
  const name = (table: 'npcs' | 'locations' | 'factions', id: string) => (snap[table] as { id: string; name: string }[]).find((x) => x.id === id)?.name;

  L.push(`# Campaign: ${c.name}`, `Rules: D&D 5e (${c.ruleset} rules). Next session: ${cur}.`);
  if (c.description) L.push(clip(c.description, 600));

  L.push('', '## Party');
  for (const p of snap.characters) {
    const items = snap.items.filter((i) => i.ownerType === 'pc' && i.ownerId === p.id && i.magic).map((i) => `${i.name}${i.identified ? '' : ' (unidentified)'}${i.attuned ? ' (attuned)' : ''}`);
    L.push(`- ${p.name}: ${[p.race, p.className].filter(Boolean).join(' ')}, level ${p.level}, AC ${p.ac}, HP ${p.hp}/${p.maxHp}${p.player ? `, played by ${p.player}` : ''}${items.length ? `. Magic items: ${items.join(', ')}` : ''}${p.notes ? `. Notes: ${clip(p.notes, 300)}` : ''}`);
  }

  const open = snap.quests.filter((q) => q.status === 'open');
  if (open.length) {
    L.push('', '## Open quests');
    for (const q of open) L.push(`- ${q.title}${q.giverNpcId ? ` (from ${name('npcs', q.giverNpcId) ?? 'unknown'})` : ''}. Hook: ${clip(q.hook, 300) || '—'}. Next step: ${clip(q.nextStep, 300) || 'not decided'}. Last came up in session ${q.lastTouchedSession}.`);
  }
  const closed = snap.quests.filter((q) => q.status !== 'open');
  if (closed.length) L.push('', `Finished quests: ${closed.map((q) => `${q.title} (${q.status})`).join(', ')}.`);

  if (snap.npcs.length) {
    L.push('', '## NPCs');
    for (const n of snap.npcs) {
      L.push(`- ${n.name}: ${[n.race, n.role].filter(Boolean).join(', ') || 'no role'}; ${n.attitude}; ${n.status}${n.locationId ? `; at ${name('locations', n.locationId)}` : ''}${n.factionId ? `; ${name('factions', n.factionId)}` : ''}.${n.secrets ? ` Secret: ${clip(n.secrets, 300)}` : ''}${n.notes ? ` Notes: ${clip(n.notes, 300)}` : ''}`);
    }
  }
  if (snap.factions.length) {
    L.push('', '## Factions');
    for (const f of snap.factions) L.push(`- ${f.name} (${f.attitude} to the party). Goals: ${clip(f.goals, 300) || '—'}${f.notes ? `. Notes: ${clip(f.notes, 200)}` : ''}`);
  }
  if (snap.locations.length) {
    L.push('', '## Places');
    for (const l of snap.locations) L.push(`- ${l.name}${l.kind ? ` (${l.kind})` : ''}${l.parentId ? `, in ${name('locations', l.parentId)}` : ''}: ${clip(l.description, 300)}${l.traits?.length ? ` Unique: ${l.traits.map((t) => clip(t, 120)).join('; ')}.` : ''}${l.atmosphere ? ` Atmosphere: ${clip(l.atmosphere, 150)}` : ''}${l.dangers ? ` Dangers: ${clip(l.dangers, 150)}` : ''}${l.notes ? ` DM notes: ${clip(l.notes, 200)}` : ''}`);
  }
  if (snap.lore.length) {
    L.push('', '## World');
    for (const w of snap.lore) L.push(`- ${w.title} (${w.category}): ${clip(w.summary || w.body, 250)}${w.common ? ` Players know: ${clip(w.common, 150)}` : ''}`);
  }

  const recent = [...snap.sessions].sort((a, b) => b.number - a.number).slice(0, 3).reverse();
  if (recent.length || snap.events.length) {
    L.push('', '## Recent sessions');
    const nums = new Set([...recent.map((s) => s.number), cur - 1, cur].filter((n) => n > 0));
    for (const n of [...nums].sort((a, b) => a - b)) {
      const s = snap.sessions.find((x) => x.number === n);
      const ev = snap.events.filter((e) => e.sessionNumber === n).sort((a, b) => a.when - b.when);
      if (!s && !ev.length) continue;
      L.push(`### Session ${n}${s?.title ? `: ${s.title}` : ''}`);
      if (s?.summary) L.push(clip(s.summary, 1200));
      for (const e of ev) L.push(`- (${e.type}) ${clip(e.text, 300)}`);
    }
  }

  const notes = [...snap.notes].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 8);
  if (notes.length) {
    L.push('', '## DM notes');
    for (const n of notes) L.push(`- ${n.title}: ${clip(n.body, 500)}`);
  }
  if (snap.encounters.length) {
    L.push('', '## Prepared encounters');
    for (const e of snap.encounters) L.push(`- ${e.name}: ${e.creatures.map((c) => `${c.count} × ${c.templateId.replace(/^srd-m-/, '').replace(/-/g, ' ')}`).join(', ')}${e.notes ? `. ${clip(e.notes, 200)}` : ''}`);
  }
  const sug = prepSuggestions(snap).slice(0, 8);
  if (sug.length) { L.push('', '## Loose ends flagged by the app'); for (const s of sug) L.push(`- ${s.text}`); }
  return L.join('\n').slice(0, 60000);
}

export type PrepKind = 'notes' | 'plan' | 'recap' | 'npcs' | 'custom';

export const PREP_KINDS: { key: PrepKind; label: string; hint: string }[] = [
  { key: 'notes', label: 'Detailed session notes', hint: 'Room-by-room and scene-by-scene running notes for where the party is now, built from the pages of your source books: DCs, read-aloud, tactics, treasure.' },
  { key: 'plan', label: 'Next session plan', hint: 'Scenes, encounters, NPC beats and a closing hook for the next session.' },
  { key: 'recap', label: "Players' recap", hint: 'A short "previously on…" to read aloud or show on the player screen. No secrets.' },
  { key: 'npcs', label: 'NPC voices', hint: 'Voice, manner and a few lines for the NPCs likely to show up.' },
  { key: 'custom', label: 'Ask something else', hint: 'Anything: a riddle, a tavern menu, a rival adventuring party…' },
];

const STYLE = 'Write for a busy Dungeon Master at the table: plain English, short paragraphs and bullet points, markdown headings. Use only the names and facts in the brief and any source pages; where you invent something new, keep it consistent with the brief and mark it "(new)". Do not restate the brief.';

export function prepPrompt(kind: PrepKind, brief: string, extra: string, sources = ''): string {
  const ask = {
    notes: `Write detailed running notes for session {N}, for the part of the adventure the party is in now. Base them on the <source_pages> (the DM's own copy of the published adventure) and the campaign brief; the brief says what has already happened, so skip finished parts. For each scene or area likely to come up, in the order the party will probably meet them: what's there; a short read-aloud in your own words; who's present and what they want; checks and DCs; traps and hazards; monsters with numbers and tactics; treasure; and where it leads. Then: NPC quick-reference (voice, wants, knows), clocks or countdowns, and a list of the source pages to keep open, as "page N". Quote numbers (DCs, damage, HP, gp) exactly from the source pages. Don't copy long passages: summarise in your own words. If the source pages don't cover something, say so rather than inventing it.`,
    plan: `Plan session ${'{N}'} for this campaign. Give: a one-paragraph opening recap; 3 to 5 scenes, each with where it happens, who is there, what the party wants, what gets in the way, and how it can end; one combat encounter balanced for this party (SRD 5.1 monsters, with numbers); clues or rewards to hand out; and a cliffhanger to end on. Follow up the open quests and loose ends.`,
    recap: 'Write a "Previously on…" recap of the most recent sessions for the players, 120 to 200 words, second person plural ("you"), vivid but factual. Leave out every NPC secret and DM-only note. End with the question the party is facing now.',
    npcs: 'For the 3 to 5 NPCs most likely to appear next session, give each: a one-line voice and manner, what they want from the party right now, what they know and will (and will not) say, and three lines of dialogue in their voice.',
    custom: 'Answer the DM\'s request below using the campaign brief.',
  }[kind];
  const sessionNo = /Next session: (\d+)/.exec(brief)?.[1] ?? 'the next';
  return `You are helping a Dungeon Master prepare their D&D campaign.\n\n${ask.replace('{N}', sessionNo)}\n${extra.trim() ? `\nThe DM adds: ${extra.trim()}\n` : ''}\n${STYLE}\n\n<campaign_brief>\n${brief}\n</campaign_brief>${sources ? `\n\n${sources}` : ''}`;
}
