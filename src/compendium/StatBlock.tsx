import type { ReactNode } from 'react';
import type { CreatureTemplate, ItemTemplate, SpellTemplate } from '../data/types';

export type OnRoll = (label: string, expression: string) => void;

const ROLLABLE = /([+-]\d+) to hit|(\d+d\d+(?:\s*[+-]\s*\d+)?)/g;

/** Turns "+4 to hit" and "1d6 + 2" inside text into roll buttons. */
export function RollText({ text, label, onRoll }: { text: string; label: string; onRoll?: OnRoll }): ReactNode {
  if (!onRoll) return text;
  const out: ReactNode[] = [];
  let last = 0, i = 0;
  for (const m of text.matchAll(ROLLABLE)) {
    if (m.index! > last) out.push(text.slice(last, m.index));
    const expr = m[1] ? `1d20${m[1]}` : m[2].replace(/\s+/g, '');
    const what = m[1] ? `${label} (attack)` : `${label} (damage)`;
    out.push(<button key={i++} className="roll-chip" title={`Roll ${expr}`} onClick={() => onRoll(what, expr)}>🎲 {m[0]}</button>);
    last = m.index! + m[0].length;
  }
  out.push(text.slice(last));
  return <>{out}</>;
}
import { abilityMod, fmtCr, fmtMod } from '../data/srd';

const ABIL = ['str', 'dex', 'con', 'int', 'wis', 'cha'] as const;

export function StatBlock({ m, onRoll }: { m: CreatureTemplate; onRoll?: OnRoll }) {
  const line = (label: string, v: string) => (v ? <p><b>{label}</b> {v}</p> : null);
  const section = (title: string, list: { name: string; desc: string }[]) =>
    list.length ? (<><h4>{title}</h4>{list.map((a) => <p key={a.name}><b><i>{a.name}.</i></b> <RollText text={a.desc} label={a.name} onRoll={onRoll} /></p>)}</>) : null;
  return (
    <div className="statblock">
      <h3>{m.name}</h3>
      <p className="muted"><i>{m.size} {m.type}{m.alignment ? `, ${m.alignment}` : ''}</i></p>
      <hr />
      <p><b>Armor Class</b> {m.ac}</p>
      <p><b>Hit Points</b> {m.hp}{m.hitDice ? ` (${m.hitDice})` : ''}</p>
      <p><b>Speed</b> {m.speed}</p>
      <hr />
      <div className="abil-row">
        {ABIL.map((k) => <div key={k}><b>{k.toUpperCase()}</b>{onRoll
          ? <button className="roll-chip" onClick={() => onRoll(`${k.toUpperCase()} check`, `1d20${fmtMod(abilityMod(m[k]))}`)}>{m[k]} ({fmtMod(abilityMod(m[k]))})</button>
          : <span>{m[k]} ({fmtMod(abilityMod(m[k]))})</span>}</div>)}
      </div>
      <hr />
      {line('Proficiencies', m.proficiencies)}
      {line('Damage Vulnerabilities', m.vulnerabilities)}
      {line('Damage Resistances', m.resistances)}
      {line('Damage Immunities', m.immunities)}
      {line('Condition Immunities', m.conditionImmunities)}
      {line('Senses', m.senses)}
      {line('Languages', m.languages)}
      <p><b>Challenge</b> {fmtCr(m.cr)} ({m.xp.toLocaleString()} XP)</p>
      <hr />
      {section('Traits', m.traits)}
      {section('Actions', m.actions)}
      {section('Reactions', m.reactions)}
      {section('Legendary Actions', m.legendaryActions)}
      <p className="muted small">Source: {m.source}</p>
    </div>
  );
}

export function SpellCard({ s }: { s: SpellTemplate }) {
  return (
    <div className="statblock">
      <h3>{s.name}</h3>
      <p className="muted"><i>{s.level === 0 ? `${s.school} cantrip` : `Level ${s.level} ${s.school.toLowerCase()}`}{s.ritual ? ' (ritual)' : ''}</i></p>
      <hr />
      <p><b>Casting Time</b> {s.castingTime}</p>
      <p><b>Range</b> {s.range}{s.area ? ` (${s.area.size}-ft ${s.area.type})` : ''}</p>
      <p><b>Components</b> {s.components}</p>
      <p><b>Duration</b> {s.concentration ? 'Concentration, ' : ''}{s.duration}</p>
      <hr />
      {s.desc.split('\n').map((p, i) => <p key={i}>{p}</p>)}
      {s.higherLevel && <p><b><i>At Higher Levels.</i></b> {s.higherLevel}</p>}
      {s.classes.length > 0 && <p className="muted small">Classes: {s.classes.join(', ')}</p>}
      <p className="muted small">Source: {s.source}</p>
    </div>
  );
}

export function ItemCard({ it }: { it: ItemTemplate }) {
  return (
    <div className="statblock">
      <h3>{it.name}</h3>
      <p className="muted"><i>{it.subtitle || `${it.category}, ${it.rarity.toLowerCase()}`}{it.attunement && !it.subtitle ? ' (requires attunement)' : ''}</i></p>
      <hr />
      {it.damage && <p><b>Damage</b> {it.damage}</p>}
      {it.ac != null && <p><b>Armor Class</b> {it.ac}</p>}
      {it.cost && <p><b>Cost</b> {it.cost}</p>}
      {it.weight ? <p><b>Weight</b> {it.weight} lb.</p> : null}
      {it.desc.split('\n').map((p, i) => <p key={i}>{p}</p>)}
      <p className="muted small">Source: {it.source}</p>
    </div>
  );
}
