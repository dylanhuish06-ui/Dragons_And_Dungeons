// Spotting encounters in table talk without Claude: combat language, monster names and counts.

const COMBAT = /\b(roll(?:s|ing)? (?:for |your )?initiative|initiative|attacks?|attacked|attacking|ambush(?:ed|es)?|charges?|charging|draws? (?:a |their |your )?(?:weapons?|swords?|blades?|bows?)|fight|battle|hostile|lunges?|leaps? at|rush(?:es)? (?:at|toward)|arrows? (?:fly|flies|whistle)|surprise round|combat|swings? at|opens? fire|they spot you|roar|snarl|growl)\b/g;
const TENSION = /\b(suddenly|out of the (?:dark|shadows|trees)|you hear|footsteps|something moves|eyes glint|blocks? (?:the|your) (?:path|way)|surrounded|guards?)\b/g;
const NUMBERS: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, several: 3, few: 3, couple: 2, pack: 4, band: 5, horde: 8, dozen: 12 };

export interface Detection { score: number; combatHits: string[]; creatures: { name: string; count: number }[] }

let monsterRe: RegExp | null = null;
let monsterNames: Map<string, string> = new Map();

/** Teach the detector the monster names it should listen for (SRD + homebrew). */
export function setMonsterNames(names: string[]) {
  monsterNames = new Map();
  for (const n of names) {
    const base = n.toLowerCase();
    if (base.length < 3 || /[(),]/.test(base)) continue;
    monsterNames.set(base, n);
    monsterNames.set(base.endsWith('f') ? base.slice(0, -1) + 'ves' : base.endsWith('y') ? base.slice(0, -1) + 'ies' : base + 's', n);
  }
  monsterNames.set('wolves', 'Wolf'); monsterNames.set('bandits', 'Bandit'); monsterNames.set('bandit', 'Bandit');
  const words = [...monsterNames.keys()].sort((a, b) => b.length - a.length).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  monsterRe = words.length ? new RegExp(`\\b(?:(\\d+|${Object.keys(NUMBERS).join('|')})\\s+(?:\\w+\\s+)?)?(${words.join('|')})\\b`, 'g') : null;
}

export function detect(text: string): Detection {
  const t = text.toLowerCase();
  const combatHits = [...t.matchAll(COMBAT)].map((m) => m[0]);
  const tension = [...t.matchAll(TENSION)].length;
  const counts = new Map<string, number>();
  if (monsterRe) for (const m of t.matchAll(monsterRe)) {
    const name = monsterNames.get(m[2])!;
    const n = m[1] ? (Number(m[1]) || NUMBERS[m[1]] || 1) : m[2] !== name.toLowerCase() ? 3 : 1;
    counts.set(name, Math.max(counts.get(name) ?? 0, Math.min(12, n)));
  }
  const creatures = [...counts.entries()].map(([name, count]) => ({ name, count }));
  const score = Math.min(6, combatHits.length * 2) + Math.min(4, creatures.length * 2) + Math.min(2, tension);
  return { score, combatHits, creatures };
}

/** Strips timestamps and cue numbers from .srt/.vtt transcripts; plain text passes through. */
export function parseTranscript(raw: string): string[] {
  return raw
    .replace(/^WEBVTT.*$/m, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !/^\d+$/.test(l) && !/-->/.test(l) && !/^NOTE\b/.test(l))
    .map((l) => l.replace(/^\[?\d{1,2}:\d{2}(?::\d{2})?(?:[.,]\d+)?\]?\s*/, '').replace(/<[^>]+>/g, ''))
    .filter(Boolean);
}
