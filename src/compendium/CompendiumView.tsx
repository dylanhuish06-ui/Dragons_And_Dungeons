import { useMemo, useState } from 'react';
import { create, patch, remove } from '../data/db';
import { fmtCr, SRD_ATTRIBUTION } from '../data/srd';
import type { Snapshot } from '../data/campaignData';
import type { Ability, CreatureTemplate, ItemTemplate, SpellTemplate } from '../data/types';
import { useSrd } from '../shared/hooks';
import { Btn, ConfirmBtn, Empty, Field, NumInput, RefSelect, Select, TextInput, Toggle } from '../shared/ui';
import { ItemCard, SpellCard, StatBlock } from './StatBlock';
import { useCompendium } from './Picker';
import { addMonsterTokens } from '../battle-map/actions';
import { useApp } from '../store';
import { Icon } from '../shared/icons';

type Tab = 'monsters' | 'spells' | 'items' | 'conditions' | 'about';

export function CompendiumView({ snap }: { snap: Snapshot }) {
  const [tab, setTab] = useState<Tab>('monsters');
  const [sel, setSel] = useState('');
  const [q, setQ] = useState('');
  const [f1, setF1] = useState('');
  const srd = useSrd();
  const monsters = useCompendium('monsters');
  const spells = useCompendium('spells');
  const items = useCompendium('items');
  const campaignId = snap.campaigns[0].id;

  const list = useMemo(() => {
    const n = q.toLowerCase();
    if (tab === 'monsters') return (monsters ?? []).filter((m) => m.name.toLowerCase().includes(n) && (!f1 || (f1.startsWith('cr:') ? String(m.cr) === f1.slice(3) : m.type === f1))).sort((a, b) => a.cr - b.cr || a.name.localeCompare(b.name))
      .map((m) => ({ id: m.id, name: m.name, sub: `CR ${fmtCr(m.cr)} · ${m.size} ${m.type}`, home: m.source === 'Homebrew' }));
    if (tab === 'spells') return (spells ?? []).filter((s) => s.name.toLowerCase().includes(n) && (!f1 || String(s.level) === f1)).sort((a, b) => a.level - b.level || a.name.localeCompare(b.name))
      .map((s) => ({ id: s.id, name: s.name, sub: `${s.level ? 'Level ' + s.level : 'Cantrip'} · ${s.school}${s.concentration ? ' · C' : ''}`, home: s.source === 'Homebrew' }));
    if (tab === 'items') return (items ?? []).filter((i) => i.name.toLowerCase().includes(n) && (!f1 || (f1 === 'magic' ? i.magic : f1 === 'mundane' ? !i.magic : i.rarity === f1))).sort((a, b) => a.name.localeCompare(b.name))
      .map((i) => ({ id: i.id, name: i.name, sub: `${i.magic ? i.rarity : i.category}${i.attunement ? ' · attunement' : ''}`, home: i.source === 'Homebrew' }));
    if (tab === 'conditions') return (srd?.conditions ?? []).filter((c) => c.name.toLowerCase().includes(n)).map((c) => ({ id: c.id, name: c.name, sub: '', home: false }));
    return [];
  }, [tab, q, f1, monsters, spells, items, srd]);

  const filters: Record<string, { value: string; label: string }[]> = {
    monsters: [{ value: '', label: 'All' }, ...['aberration', 'beast', 'celestial', 'construct', 'dragon', 'elemental', 'fey', 'fiend', 'giant', 'humanoid', 'monstrosity', 'ooze', 'plant', 'undead'].map((t) => ({ value: t, label: t })),
      ...[0, 0.125, 0.25, 0.5, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 15, 20].map((c) => ({ value: `cr:${c}`, label: `CR ${fmtCr(c)}` }))],
    spells: [{ value: '', label: 'All levels' }, ...Array.from({ length: 10 }, (_, i) => ({ value: String(i), label: i ? `Level ${i}` : 'Cantrips' }))],
    items: [{ value: '', label: 'All' }, { value: 'magic', label: 'Magic' }, { value: 'mundane', label: 'Mundane' }, ...['Uncommon', 'Rare', 'Very Rare', 'Legendary'].map((r) => ({ value: r, label: r }))],
  };

  const newHomebrew = async () => {
    if (tab === 'monsters') setSel((await create('creatures', { campaignId })).id);
    if (tab === 'spells') setSel((await create('spells', { campaignId })).id);
    if (tab === 'items') setSel((await create('itemTemplates', { campaignId })).id);
  };

  const selMonster = monsters?.find((m) => m.id === sel);
  const selSpell = spells?.find((m) => m.id === sel);
  const selItem = items?.find((m) => m.id === sel);
  const selCond = srd?.conditions.find((c) => c.id === sel);

  return (
    <div className={'compendium' + (sel ? ' has-detail' : '')}>
      <nav className="subnav">
        {(['monsters', 'spells', 'items', 'conditions', 'about'] as Tab[]).map((t) => <button key={t} className={tab === t ? 'active' : ''} onClick={() => { setTab(t); setSel(''); setF1(''); }}>{t[0].toUpperCase() + t.slice(1)}</button>)}
      </nav>
      {tab === 'about' ? (
        <div className="detail-pane about"><h2>About the compendium</h2><p>{SRD_ATTRIBUTION}</p><p>Homebrew you create here belongs to the current campaign and is exported with it.</p></div>
      ) : (
        <>
          <div className="list-pane">
            <div className="list-head">
              <input placeholder="Search…" value={q} onChange={(e) => setQ(e.target.value)} />
              {filters[tab] && <Select value={f1} options={filters[tab]} onChange={setF1} />}
              {tab !== 'conditions' && <Btn small kind="primary" onClick={newHomebrew} title="Create homebrew">+ Homebrew</Btn>}
            </div>
            {!srd && <Empty>Loading the SRD…</Empty>}
            <div className="muted small pad">{list.length} entries</div>
            {list.slice(0, 300).map((r) => (
              <button key={r.id} className={'list-row' + (r.id === sel ? ' active' : '')} onClick={() => setSel(r.id)}>
                <b>{r.name}{r.home && <span className="badge">homebrew</span>}</b><span className="muted small">{r.sub}</span>
              </button>
            ))}
          </div>
          <div className="detail-pane">
            {sel && <button className="back linkish" onClick={() => setSel('')}><Icon name="back" size={16} /> Back</button>}
            {!sel && <Empty>Pick an entry.</Empty>}
            {selMonster && (selMonster.source === 'Homebrew' ? <MonsterForm m={selMonster} onDelete={() => { remove('creatures', selMonster.id); setSel(''); }} /> : null)}
            {selMonster && <><AddToScene snap={snap} m={selMonster} /><StatBlock m={selMonster} /></>}
            {selSpell && (selSpell.source === 'Homebrew' ? <SpellForm s={selSpell} onDelete={() => { remove('spells', selSpell.id); setSel(''); }} /> : null)}
            {selSpell && <SpellCard s={selSpell} />}
            {selItem && (selItem.source === 'Homebrew' ? <ItemForm it={selItem} onDelete={() => { remove('itemTemplates', selItem.id); setSel(''); }} /> : null)}
            {selItem && <><GiveItem snap={snap} it={selItem} /><ItemCard it={selItem} /></>}
            {selCond && <div className="statblock"><h3>{selCond.name}</h3>{selCond.desc.split('\n').map((l, i) => <p key={i}>{l}</p>)}</div>}
          </div>
        </>
      )}
    </div>
  );
}

function AddToScene({ snap, m }: { snap: Snapshot; m: CreatureTemplate }) {
  const [sceneId, setSceneId] = useState(snap.scenes[0]?.id ?? '');
  const [count, setCount] = useState(1);
  const { notify, openScene } = useApp();
  if (!snap.scenes.length) return <p className="muted small">Create a scene in the Battle Map to place this creature.</p>;
  return (
    <div className="row wrap addbar">
      <NumInput value={count} min={1} max={20} width={60} onSave={(n) => setCount(Math.max(1, Math.min(20, n)))} />
      <span>×</span>
      <RefSelect snap={snap} table="scenes" value={sceneId} onChange={setSceneId} empty="— scene —" />
      <Btn small kind="primary" disabled={!sceneId} onClick={async () => {
        const scene = snap.scenes.find((s) => s.id === sceneId)!;
        await addMonsterTokens(scene, m, count);
        notify(`Added ${count} ${m.name} to ${scene.name}`);
      }}>Add to scene</Btn>
      {sceneId && <Btn small kind="ghost" onClick={() => openScene(sceneId)}>Open scene</Btn>}
    </div>
  );
}

function GiveItem({ snap, it }: { snap: Snapshot; it: ItemTemplate }) {
  const [pc, setPc] = useState('');
  const notify = useApp((s) => s.notify);
  return (
    <div className="row wrap addbar">
      <span className="small">Give to</span>
      <RefSelect snap={snap} table="characters" value={pc} onChange={setPc} empty="Party stash" />
      <Btn small kind="primary" onClick={async () => {
        await create('items', { campaignId: snap.campaigns[0].id, name: it.name, itemTemplateId: it.id, magic: it.magic, rarity: it.rarity, requiresAttunement: it.attunement, identified: true, ownerType: pc ? 'pc' : 'party', ownerId: pc });
        notify(`${it.name} added to ${pc ? snap.characters.find((c) => c.id === pc)?.name : 'the party stash'}`);
      }}>Add item</Btn>
    </div>
  );
}

const abilitiesToText = (list: Ability[]) => list.map((a) => `${a.name}. ${a.desc}`).join('\n');
const textToAbilities = (t: string): Ability[] => t.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => { const i = l.indexOf('. '); return i > 0 ? { name: l.slice(0, i), desc: l.slice(i + 2) } : { name: l, desc: '' }; });

function AbilitiesField({ label, value, onSave }: { label: string; value: Ability[]; onSave: (v: Ability[]) => void }) {
  const [t, setT] = useState(abilitiesToText(value));
  return <Field label={`${label} (one per line: "Name. Description")`} wide><textarea rows={3} value={t} onChange={(e) => setT(e.target.value)} onBlur={() => onSave(textToAbilities(t))} /></Field>;
}

function MonsterForm({ m, onDelete }: { m: CreatureTemplate; onDelete: () => void }) {
  const u = (c: Partial<CreatureTemplate>) => patch('creatures', m.id, c);
  return (
    <div className="editor homebrew">
      <div className="editor-title"><TextInput value={m.name} onSave={(name) => u({ name })} /></div>
      <div className="grid">
        <Field label="Size"><Select value={m.size} options={['Tiny', 'Small', 'Medium', 'Large', 'Huge', 'Gargantuan']} onChange={(size) => u({ size })} /></Field>
        <Field label="Type"><TextInput value={m.type} onSave={(type) => u({ type })} /></Field>
        <Field label="AC"><NumInput value={m.ac} onSave={(ac) => u({ ac })} /></Field>
        <Field label="HP"><NumInput value={m.hp} onSave={(hp) => u({ hp })} /></Field>
        <Field label="Hit dice"><TextInput value={m.hitDice} onSave={(hitDice) => u({ hitDice })} /></Field>
        <Field label="Speed"><TextInput value={m.speed} onSave={(speed) => u({ speed })} /></Field>
        <Field label="CR"><NumInput value={m.cr} step={0.125} onSave={(cr) => u({ cr })} /></Field>
        <Field label="XP"><NumInput value={m.xp} onSave={(xp) => u({ xp })} /></Field>
        {(['str', 'dex', 'con', 'int', 'wis', 'cha'] as const).map((k) => <Field key={k} label={k.toUpperCase()}><NumInput value={m[k]} onSave={(v) => u({ [k]: v })} /></Field>)}
        <Field label="Senses"><TextInput value={m.senses} onSave={(senses) => u({ senses })} /></Field>
        <Field label="Languages"><TextInput value={m.languages} onSave={(languages) => u({ languages })} /></Field>
      </div>
      <AbilitiesField label="Traits" value={m.traits} onSave={(traits) => u({ traits })} />
      <AbilitiesField label="Actions" value={m.actions} onSave={(actions) => u({ actions })} />
      <AbilitiesField label="Legendary actions" value={m.legendaryActions} onSave={(legendaryActions) => u({ legendaryActions })} />
      <ConfirmBtn small onConfirm={onDelete}>Delete homebrew</ConfirmBtn>
      <h4>Preview</h4>
    </div>
  );
}

function SpellForm({ s, onDelete }: { s: SpellTemplate; onDelete: () => void }) {
  const u = (c: Partial<SpellTemplate>) => patch('spells', s.id, c);
  const [desc, setDesc] = useState(s.desc);
  return (
    <div className="editor homebrew">
      <div className="editor-title"><TextInput value={s.name} onSave={(name) => u({ name })} /></div>
      <div className="grid">
        <Field label="Level"><NumInput value={s.level} min={0} max={9} onSave={(level) => u({ level })} /></Field>
        <Field label="School"><Select value={s.school} options={['Abjuration', 'Conjuration', 'Divination', 'Enchantment', 'Evocation', 'Illusion', 'Necromancy', 'Transmutation']} onChange={(school) => u({ school })} /></Field>
        <Field label="Casting time"><TextInput value={s.castingTime} onSave={(castingTime) => u({ castingTime })} /></Field>
        <Field label="Range"><TextInput value={s.range} onSave={(range) => u({ range })} /></Field>
        <Field label="Components"><TextInput value={s.components} onSave={(components) => u({ components })} /></Field>
        <Field label="Duration"><TextInput value={s.duration} onSave={(duration) => u({ duration })} /></Field>
        <Field label="Area shape"><Select value={s.area?.type ?? ''} options={['', 'sphere', 'cone', 'line', 'cube', 'cylinder']} onChange={(type) => u({ area: type ? { type, size: s.area?.size ?? 20 } : null })} /></Field>
        {s.area && <Field label="Area size (ft)"><NumInput value={s.area.size} onSave={(size) => u({ area: { type: s.area!.type, size } })} /></Field>}
      </div>
      <div className="row"><Toggle label="Concentration" value={s.concentration} onChange={(concentration) => u({ concentration })} /><Toggle label="Ritual" value={s.ritual} onChange={(ritual) => u({ ritual })} /></div>
      <Field label="Description" wide><textarea rows={5} value={desc} onChange={(e) => setDesc(e.target.value)} onBlur={() => u({ desc })} /></Field>
      <ConfirmBtn small onConfirm={onDelete}>Delete homebrew</ConfirmBtn>
      <h4>Preview</h4>
    </div>
  );
}

function ItemForm({ it, onDelete }: { it: ItemTemplate; onDelete: () => void }) {
  const u = (c: Partial<ItemTemplate>) => patch('itemTemplates', it.id, c);
  const [desc, setDesc] = useState(it.desc);
  return (
    <div className="editor homebrew">
      <div className="editor-title"><TextInput value={it.name} onSave={(name) => u({ name })} /></div>
      <div className="grid">
        <Field label="Category"><TextInput value={it.category} onSave={(category) => u({ category })} /></Field>
        <Field label="Rarity"><Select value={it.rarity} options={['Common', 'Uncommon', 'Rare', 'Very Rare', 'Legendary', 'Artifact']} onChange={(rarity) => u({ rarity })} /></Field>
        <Field label="Damage"><TextInput value={it.damage} onSave={(damage) => u({ damage })} placeholder="1d8 slashing" /></Field>
      </div>
      <div className="row"><Toggle label="Magic" value={it.magic} onChange={(magic) => u({ magic })} /><Toggle label="Requires attunement" value={it.attunement} onChange={(attunement) => u({ attunement })} /></div>
      <Field label="Description" wide><textarea rows={5} value={desc} onChange={(e) => setDesc(e.target.value)} onBlur={() => u({ desc })} /></Field>
      <ConfirmBtn small onConfirm={onDelete}>Delete homebrew</ConfirmBtn>
      <h4>Preview</h4>
    </div>
  );
}
