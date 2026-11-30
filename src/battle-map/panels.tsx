import { useMemo, useState } from 'react';
import { patch, remove, uid } from '../data/db';
import type { Snapshot } from '../data/campaignData';
import type { Effect, Scene, TemplateShape, Token } from '../data/types';
import { CONDITION_NAMES } from '../data/srd';
import { roll } from '../shared/dice';
import { Btn, ConfirmBtn, Empty, NumInput, TextInput, Toggle } from '../shared/ui';
import { StatBlock } from '../compendium/StatBlock';
import { CompendiumPicker, useCompendium } from '../compendium/Picker';
import { useApp } from '../store';
import { Icon } from '../shared/icons';
import { useSrd } from '../shared/hooks';

const condTip = (desc?: string) => { const t = (desc ?? '').replace(/^- /gm, '').replace(/\n+/g, ' '); return t.length > 280 ? t.slice(0, 278) + '…' : t; };
const DICE_TIPS: Record<string, string> = { '2d20kh1': 'Advantage: roll two d20s, keep the higher', '2d20kl1': 'Disadvantage: roll two d20s, keep the lower', '4d6kh3': 'Ability score: roll 4d6, drop the lowest', '1d100': 'Percentile dice' };
import { applyDamage, applyHeal, applyTempHp, concentrationDc, initiativeOrder, nextTurn, prevTurn, tickEffects } from './combat';
import { addMonsterTokens, addNpcToken, addPcToken, endCombat, logScene, rollInitiativeAll } from './actions';

async function updateToken(t: Token, changes: Partial<Token>) {
  await patch('tokens', t.id, changes);
  // one record per thing: PC hit points follow their token live
  if (t.kind === 'pc' && ('hp' in changes || 'tempHp' in changes)) {
    const c: { hp?: number; tempHp?: number } = {};
    if (changes.hp !== undefined) c.hp = changes.hp;
    if (changes.tempHp !== undefined) c.tempHp = changes.tempHp;
    await patch('characters', t.refId, c);
  }
}

export function InitiativePanel({ scene, tokens, onSelect, selectedId }: { scene: Scene; tokens: Token[]; onSelect: (id: string) => void; selectedId: string }) {
  const order = initiativeOrder(tokens);
  const active = scene.combatActive ? order[scene.turnIndex] : undefined;
  const notify = useApp((s) => s.notify);

  const advance = async (dir: 1 | -1) => {
    const st = dir === 1 ? nextTurn(scene, order.length) : prevTurn(scene, order.length);
    await patch('scenes', scene.id, st);
    if (dir === 1) {
      const t = order[st.turnIndex];
      if (st.round !== scene.round) await logScene(scene.id, `Round ${st.round} begins`, 'combat');
      if (t) {
        const r = tickEffects(t.effects);
        if (r.expired.length || r.effects.length !== t.effects.length || t.effects.some((e) => e.roundsLeft !== null)) await patch('tokens', t.id, { effects: r.effects });
        if (r.expired.length) { await logScene(scene.id, `${t.name}: ${r.expired.join(', ')} ended`, 'combat'); notify(`${t.name}: ${r.expired.join(', ')} ended`); }
        onSelect(t.id);
      }
    }
  };
  const start = async () => {
    await rollInitiativeAll(scene.id, true);
    await patch('scenes', scene.id, { combatActive: true, round: 1, turnIndex: 0 });
    await logScene(scene.id, 'Combat started. Round 1.', 'combat');
  };

  return (
    <div className="panel">
      <div className="row wrap">
        {!scene.combatActive ? <Btn kind="primary" onClick={start} disabled={!tokens.length}><Icon name="swords" /> Start combat</Btn> : (
          <>
            <Btn onClick={() => advance(-1)} title="Previous turn"><Icon name="back" /></Btn>
            <Btn kind="primary" onClick={() => advance(1)}>Next turn</Btn>
            <span className="round">Round {scene.round}</span>
          </>
        )}
        <Btn small onClick={() => rollInitiativeAll(scene.id, false)}><Icon name="dice" size={16} /> Roll initiative</Btn>
        {scene.combatActive && <ConfirmBtn small label="Tap again to end" onConfirm={async () => { await endCombat(scene); notify('Combat ended and logged to the session'); }}>End combat</ConfirmBtn>}
      </div>
      {!tokens.length && <Empty>Add tokens from the Add tab.</Empty>}
      <div className="init-list">
        {order.map((t) => (
          <div key={t.id} className={'init-row' + (t.id === active?.id ? ' current' : '') + (t.id === selectedId ? ' sel' : '') + (t.hp <= 0 ? ' down' : '')} onClick={() => onSelect(t.id)}>
            <span className="dot" style={{ background: t.color }} />
            <span className="init-num" onClick={(e) => e.stopPropagation()}><NumInput value={t.initiative} width={52} onSave={(initiative) => patch('tokens', t.id, { initiative })} /></span>
            <span className="init-name">{t.name}{t.hidden && <Icon name="hidden" size={14} className="muted" />}{t.conditions.length > 0 && <span className="muted small"> · {t.conditions.join(', ')}</span>}</span>
            <span className="init-hp">{t.hp}/{t.maxHp}{t.tempHp ? `+${t.tempHp}` : ''}</span>
            <span className="muted small">AC {t.ac}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function TokenPanel({ scene, token, snap }: { scene: Scene; token: Token | undefined; snap: Snapshot }) {
  const [amt, setAmt] = useState(5);
  const [effName, setEffName] = useState('');
  const [effRounds, setEffRounds] = useState(10);
  const [effConc, setEffConc] = useState(false);
  const [showStats, setShowStats] = useState(true);
  const monsters = useCompendium('monsters');
  const srd = useSrd();
  const openDrawer = useApp((s) => s.openDrawer);
  const notify = useApp((s) => s.notify);
  if (!token) return <div className="panel"><Empty>Tap a token on the map to manage it.</Empty></div>;
  const t = token;
  const npc = t.kind === 'npc' ? snap.npcs.find((n) => n.id === t.refId) : undefined;
  const tpl = monsters?.find((m) => m.id === (t.kind === 'monster' ? t.refId : npc?.creatureTemplateId));

  const damage = async (n: number) => {
    const r = applyDamage(t, n);
    await updateToken(t, r);
    let msg = `${t.name} takes ${n} damage (${r.hp}/${t.maxHp})`;
    if (t.effects.some((e) => e.concentration) && n > 0) msg += ` · concentration save DC ${concentrationDc(n)}`;
    if (r.hp === 0) msg += ' · down!';
    await logScene(scene.id, msg, 'combat');
    if (msg.includes('concentration')) notify(`${t.name}: concentration save DC ${concentrationDc(n)}`);
  };
  const heal = async (n: number) => { const r = applyHeal(t, n); await updateToken(t, r); await logScene(scene.id, `${t.name} heals ${n} (${r.hp}/${t.maxHp})`, 'combat'); };
  const toggleCond = (c: string) => patch('tokens', t.id, { conditions: t.conditions.includes(c) ? t.conditions.filter((x) => x !== c) : [...t.conditions, c] });
  const addEffect = () => {
    if (!effName.trim()) return;
    const e: Effect = { id: uid(), name: effName.trim(), roundsLeft: effRounds > 0 ? effRounds : null, concentration: effConc, source: '' };
    patch('tokens', t.id, { effects: [...t.effects, e] });
    logScene(scene.id, `${t.name} gains ${e.name}${e.roundsLeft ? ` (${e.roundsLeft} rounds)` : ''}`, 'combat');
    setEffName('');
  };

  return (
    <div className="panel token-panel">
      <div className="row">
        <span className="dot big" style={{ background: t.color }} />
        <div className="grow"><TextInput value={t.name} onSave={(name) => patch('tokens', t.id, { name })} /></div>
        <input type="color" value={t.color} onChange={(e) => patch('tokens', t.id, { color: e.target.value })} />
      </div>
      <div className="hp-box">
        <div className="hp-big"><b>{t.hp}</b>/<NumInput value={t.maxHp} width={56} onSave={(maxHp) => patch('tokens', t.id, { maxHp })} />{t.tempHp > 0 && <span className="temp"> +{t.tempHp} temp</span>}</div>
        <div className="row">
          <NumInput value={amt} min={0} width={64} onSave={setAmt} />
          <Btn kind="primary" onClick={() => damage(amt)}>Damage</Btn>
          <Btn onClick={() => heal(amt)}>Heal</Btn>
          <Btn small onClick={() => updateToken(t, applyTempHp(t, amt))}>Temp</Btn>
        </div>
        <div className="row quick">{[1, 3, 5, 10].map((n) => <Btn key={n} small onClick={() => damage(n)}>−{n}</Btn>)}<Btn small onClick={() => heal(t.maxHp)}>Full</Btn></div>
      </div>
      <div className="row wrap">
        <label className="field inline"><span>AC</span><NumInput value={t.ac} width={56} onSave={(ac) => patch('tokens', t.id, { ac })} /></label>
        <label className="field inline"><span>Init bonus</span><NumInput value={t.initBonus} width={56} onSave={(initBonus) => patch('tokens', t.id, { initBonus })} /></label>
        <label className="field inline"><span>Size</span><NumInput value={t.size} min={1} max={4} width={50} onSave={(size) => patch('tokens', t.id, { size: Math.max(1, Math.min(4, size)) })} /></label>
        <Toggle label="Hidden from players" value={t.hidden} onChange={(hidden) => patch('tokens', t.id, { hidden })} />
      </div>
      <h4>Conditions</h4>
      <div className="cond-grid">
        {CONDITION_NAMES.map((c) => <button key={c} className={'cond' + (t.conditions.includes(c) ? ' on' : '')} onClick={() => toggleCond(c)} data-tip-title={c} data-tip={condTip(srd?.conditions.find((x) => x.name === c)?.desc)}>{c}</button>)}
      </div>
      <h4>Effects</h4>
      {t.effects.map((e) => (
        <div key={e.id} className="row effect">
          <b>{e.name}</b>
          <span className="muted small">{e.roundsLeft === null ? 'until removed' : `${e.roundsLeft} rd`}{e.concentration ? ' · conc.' : ''}</span>
          <Btn small kind="ghost" onClick={() => patch('tokens', t.id, { effects: t.effects.filter((x) => x.id !== e.id) })} title="Remove effect"><Icon name="close" size={14} /></Btn>
        </div>
      ))}
      <div className="row wrap">
        <input placeholder="Bless, Hex, On fire…" value={effName} onChange={(e) => setEffName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && addEffect()} style={{ flex: 1, minWidth: 120 }} />
        <NumInput value={effRounds} min={0} width={56} onSave={setEffRounds} /><span className="small muted">rds</span>
        <Toggle label="Conc." value={effConc} onChange={setEffConc} />
        <Btn small onClick={addEffect}>Add</Btn>
      </div>
      <div className="row wrap" style={{ marginTop: 12 }}>
        {t.kind === 'pc' && <Btn small onClick={() => openDrawer('characters', t.refId)}>Open PC sheet</Btn>}
        {npc && <Btn small onClick={() => openDrawer('npcs', npc.id)}>Open NPC</Btn>}
        {tpl && <Btn small onClick={() => setShowStats(!showStats)}>{showStats ? 'Hide' : 'Show'} stat block</Btn>}
        <ConfirmBtn small onConfirm={() => remove('tokens', t.id)}>Remove token</ConfirmBtn>
      </div>
      {showStats && tpl && <StatBlock m={tpl} onRoll={async (label, expr) => {
        try {
          const r = roll(expr);
          await logScene(scene.id, `${t.name}: ${label} ${expr} → ${r.total}  (${r.text})`, 'roll');
          notify(`${t.name} · ${label}: ${r.total}`);
        } catch { notify(`Couldn't roll ${expr}`); }
      }} />}
    </div>
  );
}

export function AddPanel({ scene, snap }: { scene: Scene; snap: Snapshot }) {
  const [picking, setPicking] = useState(false);
  const [count, setCount] = useState(1);
  const monsters = useCompendium('monsters');
  const notify = useApp((s) => s.notify);
  const onMap = useMemo(() => new Set(snap.tokens.filter((t) => t.sceneId === scene.id).map((t) => t.refId)), [snap.tokens, scene.id]);
  return (
    <div className="panel">
      <h4>Party</h4>
      <div className="row wrap">
        {snap.characters.map((c) => <Btn key={c.id} small disabled={onMap.has(c.id)} onClick={() => addPcToken(scene, c)}>{onMap.has(c.id) ? 'On map: ' : '+ '}{c.name}</Btn>)}
        {snap.characters.length > 0 && <Btn small kind="primary" onClick={async () => { for (const c of snap.characters) await addPcToken(scene, c); }}>Add whole party</Btn>}
        {!snap.characters.length && <span className="muted small">No PCs yet. Add them in Campaign → PCs.</span>}
      </div>
      <h4>Monsters</h4>
      <div className="row">
        <NumInput value={count} min={1} max={20} width={56} onSave={(n) => setCount(Math.max(1, Math.min(20, n)))} /><span>×</span>
        <Btn kind="primary" onClick={() => setPicking(true)}>Pick from compendium</Btn>
      </div>
      {picking && <CompendiumPicker kind="monsters" title={`Add ${count} creature${count > 1 ? 's' : ''}`} onClose={() => setPicking(false)} onPick={async (m) => { setPicking(false); await addMonsterTokens(scene, m, count); notify(`Added ${count} × ${m.name}`); }} />}
      <h4>NPCs</h4>
      <div className="row wrap">
        {snap.npcs.filter((n) => n.status !== 'dead').map((n) => <Btn key={n.id} small onClick={() => addNpcToken(scene, n, monsters?.find((m) => m.id === n.creatureTemplateId))}>+ {n.name}</Btn>)}
        {!snap.npcs.length && <span className="muted small">No NPCs yet.</span>}
      </div>
      <h4>Encounters</h4>
      <div className="row wrap">
        {snap.encounters.map((e) => (
          <Btn key={e.id} small onClick={async () => {
            for (const c of e.creatures) { const m = monsters?.find((x) => x.id === c.templateId); if (m) await addMonsterTokens(scene, m, c.count); }
            await patch('scenes', scene.id, { encounterId: e.id });
            notify(`Placed ${e.name}`);
          }}>+ {e.name}</Btn>
        ))}
        {!snap.encounters.length && <span className="muted small">Build encounters in Campaign → Encounters.</span>}
      </div>
    </div>
  );
}

export function DicePanel({ scene }: { scene: Scene }) {
  const [expr, setExpr] = useState('1d20');
  const [last, setLast] = useState<{ total: number; text: string } | null>(null);
  const [err, setErr] = useState('');
  const doRoll = async (e: string) => {
    try {
      const r = roll(e);
      setLast({ total: r.total, text: r.text }); setErr('');
      await logScene(scene.id, `${e} → ${r.total}  (${r.text})`, 'roll');
    } catch (x) { setErr((x as Error).message); }
  };
  return (
    <div className="panel">
      <div className="dice-result">{last ? <><b>{last.total}</b><span className="muted small">{last.text}</span></> : <span className="muted">Roll something</span>}</div>
      <div className="row">
        <input value={expr} onChange={(e) => setExpr(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && doRoll(expr)} placeholder="2d6+3" style={{ flex: 1 }} />
        <Btn kind="primary" onClick={() => doRoll(expr)}>Roll</Btn>
      </div>
      {err && <p className="warn small">{err}</p>}
      <div className="dice-grid">
        {['1d4', '1d6', '1d8', '1d10', '1d12', '1d20', '1d100', '2d20kh1', '2d20kl1', '4d6kh3'].map((d) => (
          <Btn key={d} small tip={DICE_TIPS[d] ?? `Roll ${d}`} onClick={() => { setExpr(d); doRoll(d); }}>{d === '2d20kh1' ? 'Adv' : d === '2d20kl1' ? 'Dis' : d === '4d6kh3' ? 'Stat' : d.slice(1)}</Btn>
        ))}
      </div>
      <LogPanel scene={scene} only="roll" />
    </div>
  );
}

export function LogPanel({ scene, only }: { scene: Scene; only?: 'roll' }) {
  const entries = [...scene.log].reverse().filter((e) => !only || e.kind === only).slice(0, 80);
  return (
    <div className="log">
      {entries.map((e) => <div key={e.id} className={`log-row log-${e.kind}`}><span className="muted small">{new Date(e.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span> {e.text}</div>)}
      {!entries.length && <p className="muted small">Nothing logged yet.</p>}
    </div>
  );
}

export function TemplatePanel({ scene, selectedTemplate, onSelect, shape, setShape, size, setSize }: { scene: Scene; selectedTemplate: string; onSelect: (id: string) => void; shape: TemplateShape; setShape: (s: TemplateShape) => void; size: number; setSize: (n: number) => void }) {
  const sel = scene.templates.find((t) => t.id === selectedTemplate);
  const spells = useCompendium('spells');
  const [q, setQ] = useState('');
  const matches = q ? (spells ?? []).filter((s) => s.area && s.name.toLowerCase().includes(q.toLowerCase())).slice(0, 6) : [];
  const shapeFor = (t: string): TemplateShape => (t === 'cone' ? 'cone' : t === 'line' ? 'line' : t === 'cube' ? 'square' : 'circle');
  return (
    <div className="panel">
      <p className="small muted">Pick a shape, then tap the map. For cones and lines, drag from the caster toward the target.</p>
      <div className="row wrap">
        {(['circle', 'cone', 'line', 'square'] as TemplateShape[]).map((s) => <Btn key={s} small active={shape === s} onClick={() => setShape(s)}>{s}</Btn>)}
        <NumInput value={size} min={5} step={5} width={64} onSave={setSize} /><span className="small">ft</span>
      </div>
      <input placeholder="Or find a spell: Fireball, Burning Hands…" value={q} onChange={(e) => setQ(e.target.value)} />
      {matches.map((s) => <button key={s.id} className="link-row" onClick={() => { setShape(shapeFor(s.area!.type)); setSize(s.area!.type === 'sphere' || s.area!.type === 'cylinder' ? s.area!.size : s.area!.size); setQ(''); }}>{s.name} · {s.area!.size}-ft {s.area!.type}</button>)}
      {sel && (
        <div className="card">
          <div className="row"><b>Selected: {sel.shape} {sel.sizeFt} ft</b></div>
          <div className="row wrap">
            <TextInput value={sel.label} placeholder="Label" onSave={(label) => patch('scenes', scene.id, { templates: scene.templates.map((t) => (t.id === sel.id ? { ...t, label } : t)) })} />
            <input type="color" value={sel.color} onChange={(e) => patch('scenes', scene.id, { templates: scene.templates.map((t) => (t.id === sel.id ? { ...t, color: e.target.value } : t)) })} />
            <Btn small kind="danger" onClick={() => { patch('scenes', scene.id, { templates: scene.templates.filter((t) => t.id !== sel.id) }); onSelect(''); }}>Delete</Btn>
          </div>
        </div>
      )}
      {scene.templates.length > 0 && <Btn small kind="ghost" onClick={() => patch('scenes', scene.id, { templates: [] })}>Clear all templates</Btn>}
    </div>
  );
}
