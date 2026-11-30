import type { CreatureTemplate, ItemTemplate, SpellTemplate } from '../data/types';
import { abilityMod, fmtCr, fmtMod } from '../data/srd';

const ABIL = ['str', 'dex', 'con', 'int', 'wis', 'cha'] as const;

export function StatBlock({ m }: { m: CreatureTemplate }) {
  const line = (label: string, v: string) => (v ? <p><b>{label}</b> {v}</p> : null);
  const section = (title: string, list: { name: string; desc: string }[]) =>
    list.length ? (<><h4>{title}</h4>{list.map((a) => <p key={a.name}><b><i>{a.name}.</i></b> {a.desc}</p>)}</>) : null;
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
        {ABIL.map((k) => <div key={k}><b>{k.toUpperCase()}</b><span>{m[k]} ({fmtMod(abilityMod(m[k]))})</span></div>)}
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
