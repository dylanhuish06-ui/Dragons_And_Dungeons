// Dice expression parser: "2d6+3", "1d20", "2d20kh1" (advantage), "2d20kl1" (disadvantage), "4d6kh3", "d8-1".

export interface DiceTerm { sign: 1 | -1; count: number; sides: number; keep?: { mode: 'h' | 'l'; n: number }; rolls: number[]; kept: number[] }
export interface RollResult { expression: string; total: number; terms: (DiceTerm | { sign: 1 | -1; value: number })[]; text: string }

export type Rng = () => number;

const TERM = /([+-]?)\s*(?:(\d*)d(\d+)(?:k([hl])(\d+))?|(\d+))/gi;

export function roll(expression: string, rng: Rng = Math.random): RollResult {
  const expr = expression.replace(/\s+/g, '').toLowerCase();
  if (!expr) throw new Error('Empty expression');
  const terms: RollResult['terms'] = [];
  let consumed = 0;
  let total = 0;
  TERM.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = TERM.exec(expr))) {
    if (m.index !== consumed) throw new Error(`Can't read "${expression}"`);
    consumed = m.index + m[0].length;
    const sign: 1 | -1 = m[1] === '-' ? -1 : 1;
    if (m[3]) {
      const count = m[2] ? parseInt(m[2], 10) : 1;
      const sides = parseInt(m[3], 10);
      if (count < 1 || count > 100 || sides < 1 || sides > 1000) throw new Error('Dice out of range');
      const rolls = Array.from({ length: count }, () => 1 + Math.floor(rng() * sides));
      let kept = rolls;
      let keep: DiceTerm['keep'];
      if (m[4]) {
        keep = { mode: m[4] as 'h' | 'l', n: Math.min(parseInt(m[5], 10), count) };
        const sorted = [...rolls].sort((a, b) => (keep!.mode === 'h' ? b - a : a - b));
        kept = sorted.slice(0, keep.n);
      }
      const sum = kept.reduce((a, b) => a + b, 0);
      total += sign * sum;
      terms.push({ sign, count, sides, keep, rolls, kept });
    } else {
      const value = parseInt(m[6], 10);
      total += sign * value;
      terms.push({ sign, value });
    }
  }
  if (consumed !== expr.length || terms.length === 0) throw new Error(`Can't read "${expression}"`);
  const text = terms
    .map((t, i) => {
      const s = t.sign < 0 ? '- ' : i ? '+ ' : '';
      if ('value' in t) return `${s}${t.value}`;
      const shown = t.keep ? `[${t.rolls.join(', ')}] keep ${t.kept.join(', ')}` : `[${t.rolls.join(', ')}]`;
      return `${s}${shown}`;
    })
    .join(' ');
  return { expression, total, terms, text };
}

export const d20 = (rng: Rng = Math.random) => 1 + Math.floor(rng() * 20);

/** Average of a hit-dice expression like "2d6+3", used for monster HP fallback. */
export function average(expression: string): number {
  const r = roll(expression, () => 0.5 - 1e-9);
  // 0.5 rng gives floor(sides/2)+1 per die; adjust to true average (sides+1)/2, rounded down
  let total = 0;
  for (const t of r.terms) {
    if ('value' in t) total += t.sign * t.value;
    else total += t.sign * Math.floor((t.keep?.n ?? t.count) * (t.sides + 1) / 2);
  }
  return total;
}
