// Pure combat rules: initiative order, turn advance, damage/heal, effect ticking.
import type { Effect, Token } from '../data/types';

export type CombatToken = Pick<Token, 'id' | 'name' | 'initiative' | 'initBonus' | 'hp' | 'maxHp' | 'tempHp' | 'effects' | 'conditions'>;

/** Highest initiative first; ties broken by bonus, then name. Tokens without initiative go last. */
export function initiativeOrder<T extends CombatToken>(tokens: T[]): T[] {
  return [...tokens].sort((a, b) => {
    const ai = a.initiative ?? -Infinity, bi = b.initiative ?? -Infinity;
    if (bi !== ai) return bi - ai;
    if (b.initBonus !== a.initBonus) return b.initBonus - a.initBonus;
    return a.name.localeCompare(b.name);
  });
}

/** Applies damage: temp HP absorbs first, HP floors at 0. */
export function applyDamage(t: Pick<Token, 'hp' | 'tempHp'>, amount: number): { hp: number; tempHp: number } {
  const n = Math.max(0, Math.floor(amount));
  const fromTemp = Math.min(t.tempHp, n);
  return { tempHp: t.tempHp - fromTemp, hp: Math.max(0, t.hp - (n - fromTemp)) };
}

export function applyHeal(t: Pick<Token, 'hp' | 'maxHp'>, amount: number): { hp: number } {
  return { hp: Math.min(t.maxHp, t.hp + Math.max(0, Math.floor(amount))) };
}

/** Temp HP doesn't stack: keep the higher value. */
export function applyTempHp(t: Pick<Token, 'tempHp'>, amount: number): { tempHp: number } {
  return { tempHp: Math.max(t.tempHp, Math.max(0, Math.floor(amount))) };
}

/** Ticks effects at the start of a creature's turn. Returns remaining effects and names that expired. */
export function tickEffects(effects: Effect[]): { effects: Effect[]; expired: string[] } {
  const expired: string[] = [];
  const next: Effect[] = [];
  for (const e of effects) {
    if (e.roundsLeft === null) { next.push(e); continue; }
    const left = e.roundsLeft - 1;
    if (left <= 0) expired.push(e.name);
    else next.push({ ...e, roundsLeft: left });
  }
  return { effects: next, expired };
}

export interface TurnState { round: number; turnIndex: number }

/** Advances the turn pointer. Wraps to the next round at the end of the order. */
export function nextTurn(state: TurnState, count: number): TurnState {
  if (count <= 0) return state;
  const idx = state.turnIndex + 1;
  return idx >= count ? { round: state.round + 1, turnIndex: 0 } : { round: state.round, turnIndex: idx };
}

export function prevTurn(state: TurnState, count: number): TurnState {
  if (count <= 0) return state;
  if (state.turnIndex > 0) return { round: state.round, turnIndex: state.turnIndex - 1 };
  return state.round > 1 ? { round: state.round - 1, turnIndex: count - 1 } : state;
}

/** Concentration save DC when a concentrating creature takes damage. */
export const concentrationDc = (damage: number) => Math.max(10, Math.floor(damage / 2));

/** Grid distance in feet using the 5-ft diagonal rule (SRD default). */
export function gridDistanceFt(dx: number, dy: number, feetPerCell: number): number {
  return Math.max(Math.abs(dx), Math.abs(dy)) * feetPerCell;
}

/** Auto-numbers copies: "Goblin" → "Goblin 3" if Goblin, Goblin 2 already exist. */
export function nextCopyName(base: string, existing: string[]): string {
  const re = new RegExp(`^${base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?: (\\d+))?$`);
  let max = 0;
  for (const n of existing) {
    const m = re.exec(n);
    if (m) max = Math.max(max, m[1] ? parseInt(m[1], 10) : 1);
  }
  return max === 0 ? base : `${base} ${max + 1}`;
}
