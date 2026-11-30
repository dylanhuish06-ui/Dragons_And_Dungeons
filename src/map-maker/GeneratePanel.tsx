import { useEffect, useMemo, useRef, useState } from 'react';
import type { Snapshot } from '../data/campaignData';
import { useApp } from '../store';
import { Btn, Field, NumInput, Select } from '../shared/ui';
import { Icon } from '../shared/icons';
import { sampleErrorText } from '../shared/claude';
import { renderMaker, MOODS } from './render';
import { generateMap, specFromText, describeSpec, MAP_KINDS, BIOMES, INTERIORS, FEATURES, type Generated, type MapSpec } from './generate';
import { claudeAvailable, designWithClaude, suggestWithClaude, type MapIdea } from './aiDesign';
import { saveGeneratedMap, sceneFromGenerated, ideasFromCampaign } from './useGenerated';
import { campaignBrief } from '../campaign/brief';
import type { MakerData } from '../data/types';

export function MapThumb({ data, cell = 14, onClick, active }: { data: MakerData; cell?: number; onClick?: () => void; active?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current; if (!el) return;
    let live = true;
    const id = requestAnimationFrame(() => { if (!live) return; const c = renderMaker(data, cell); c.className = 'thumb-canvas'; el.replaceChildren(c); });
    return () => { live = false; cancelAnimationFrame(id); };
  }, [data, cell]);
  return <div ref={ref} className={'map-thumb' + (active ? ' active' : '') + (onClick ? ' clickable' : '')} onClick={onClick} role={onClick ? 'button' : undefined} tabIndex={onClick ? 0 : undefined} />;
}

export function useHouseStyle(campaignId: string): [string, (s: string) => void] {
  const key = `dnd.mapStyle.${campaignId}`;
  const [v, setV] = useState(() => { try { return localStorage.getItem(key) ?? ''; } catch { return ''; } });
  return [v, (s: string) => { setV(s); try { localStorage.setItem(key, s); } catch { /* unavailable */ } }];
}

export function useClaude(): boolean | undefined {
  const [ok, setOk] = useState<boolean | undefined>(undefined);
  useEffect(() => { let live = true; claudeAvailable().then((v) => live && setOk(v)); return () => { live = false; }; }, []);
  return ok;
}

const partyContext = (snap: Snapshot) => {
  const pcs = snap.characters.map((c) => `${c.name} (${c.className || 'adventurer'} ${c.level})`).join(', ');
  return pcs ? `Party: ${pcs}.` : '';
};

const FEATURE_TIPS: Record<string, string> = {
  road: 'A winding dirt road across the map', river: 'A river cutting through; crossing it costs movement', pond: 'A pond or pool to fight around', bridge: 'A wooden bridge where the road meets the river',
  clearing: 'An open clearing in the middle', campfire: 'A campfire that lights up the dark', camp: 'Tents, crates and a fire: someone lives here', cliffs: 'Solid rock along one edge',
  ruins: 'Broken walls, pillars and a statue', graveyard: 'Rows of statues and bones', altar: 'An altar flanked by braziers', lava: 'A pool of glowing lava',
  treasure: 'Chests worth fighting over', stairs: 'Stairs up or down', torches: 'Torches on the walls for light', pillars: 'Pillars for cover in the big room',
};

function SpecEditor({ spec, onChange }: { spec: MapSpec; onChange: (s: MapSpec) => void }) {
  const u = (c: Partial<MapSpec>) => onChange({ ...spec, ...c });
  const toggle = (f: string) => u({ features: spec.features.includes(f) ? spec.features.filter((x) => x !== f) : [...spec.features, f] });
  return (
    <div className="spec-editor">
      <div className="grid">
        <Field label="Name"><input value={spec.title} onChange={(e) => u({ title: e.target.value })} /></Field>
        <Field label="Type"><Select value={spec.kind} options={MAP_KINDS} onChange={(kind) => u({ kind })} /></Field>
        {(spec.kind === 'wilderness' || spec.kind === 'ruins') && <Field label="Land"><Select value={spec.biome ?? 'forest'} options={BIOMES} onChange={(biome) => u({ biome })} /></Field>}
        {spec.kind === 'interior' && <Field label="Building"><Select value={spec.interior ?? 'tavern'} options={INTERIORS} onChange={(interior) => u({ interior })} /></Field>}
        <Field label="Light"><Select value={spec.mood ?? (spec.kind === 'dungeon' || spec.kind === 'cave' ? 'dungeon' : 'day')} options={MOODS} onChange={(mood) => u({ mood })} /></Field>
        <Field label="Squares across"><NumInput value={spec.cols} min={16} max={48} onSave={(cols) => u({ cols: Math.max(16, Math.min(48, cols)) })} /></Field>
        <Field label="Squares down"><NumInput value={spec.rows} min={12} max={36} onSave={(rows) => u({ rows: Math.max(12, Math.min(36, rows)) })} /></Field>
        {spec.kind === 'dungeon' && <Field label="Rooms"><NumInput value={spec.rooms ?? 6} min={2} max={12} onSave={(rooms) => u({ rooms: Math.max(2, Math.min(12, rooms)) })} /></Field>}
        <Field label={`Cover and clutter: ${Math.round(spec.density * 100)}%`}><input type="range" min={0} max={1} step={0.05} value={spec.density} onChange={(e) => u({ density: Number(e.target.value) })} /></Field>
      </div>
      <div className="feature-chips">
        {FEATURES.map((f) => <button key={f} className={spec.features.includes(f) ? 'on' : ''} onClick={() => toggle(f)} data-tip={FEATURE_TIPS[f]}>{f}</button>)}
      </div>
      {(spec.areas.length > 0 || spec.props.length > 0) && <p className="small muted">Plus {spec.areas.length} set piece{spec.areas.length === 1 ? '' : 's'} and {spec.props.length} placed object{spec.props.length === 1 ? '' : 's'} from the design.</p>}
      {spec.notes && <p className="small design-notes">{spec.notes}</p>}
    </div>
  );
}

export function GeneratePanel({ snap, incoming }: { snap: Snapshot; incoming: { spec: MapSpec; nonce: number } | null }) {
  const campaignId = snap.campaigns[0].id;
  const { openMaker, openScene, notify } = useApp();
  const [houseStyle, setHouseStyle] = useHouseStyle(campaignId);
  const claude = useClaude();
  const [desc, setDesc] = useState('');
  const [spec, setSpec] = useState<MapSpec>(() => specFromText('forest road with a stream'));
  const [options, setOptions] = useState<Generated[]>([]);
  const [pick, setPick] = useState(0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const ctl = useRef<AbortController | null>(null);

  const roll = (s: MapSpec) => { const gens = [0, 1, 2].map(() => generateMap({ ...s, seed: Math.floor(Math.random() * 1e9) })); setOptions(gens); setPick(0); };
  useEffect(() => { if (incoming) { setSpec(incoming.spec); setDesc(incoming.spec.notes || incoming.spec.title); roll(incoming.spec); } }, [incoming?.nonce]); // eslint-disable-line react-hooks/exhaustive-deps

  const design = async () => {
    ctl.current?.abort(); const c = new AbortController(); ctl.current = c;
    setBusy(true); setErr('');
    try { const s = await designWithClaude(desc, houseStyle, partyContext(snap), c.signal); setSpec(s); roll(s); }
    catch (e) { setErr(sampleErrorText(e) || (e as Error).message); }
    finally { setBusy(false); }
  };
  const readLocal = () => { const s = { ...specFromText(`${desc}. ${houseStyle}`), title: specFromText(desc).title }; setSpec(s); roll(s); };
  const chosen = options[pick];

  return (
    <section className="card generate">
      <h2>Generate a battle map</h2>
      <Field label="Describe the place" wide>
        <textarea rows={2} value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="A goblin ambush on a forest road at dusk, a fallen tree across the path, a stream to the north" />
      </Field>
      <div className="row wrap">
        {claude && <Btn kind="primary" disabled={busy || !desc.trim()} onClick={design}>{busy ? 'Claude is designing…' : 'Design with Claude'}</Btn>}
        {busy && <Btn onClick={() => ctl.current?.abort()}>Stop</Btn>}
        <Btn kind={claude ? 'default' : 'primary'} disabled={!desc.trim()} onClick={readLocal}>Build from description</Btn>
        <Btn onClick={() => roll(spec)}>Generate 3 options</Btn>
      </div>
      {claude === false && <p className="small muted">Open the app from claude.ai to have Claude design maps. The built-in generator reads your description either way.</p>}
      {err && <p className="error-box">{err}</p>}
      <details className="howto">
        <summary>Your map preferences (used for every map)</summary>
        <textarea rows={2} value={houseStyle} onChange={(e) => setHouseStyle(e.target.value)} placeholder='e.g. "30 by 20 squares, plenty of half cover, at least two ways in, a hazard the party can use"' />
      </details>
      <SpecEditor spec={spec} onChange={setSpec} />
      {options.length > 0 && (
        <>
          <h4>Pick one</h4>
          <div className="thumb-row">{options.map((g, i) => <MapThumb key={g.data.seed} data={g.data} active={i === pick} onClick={() => setPick(i)} />)}</div>
          {chosen && (
            <div className="row wrap">
              <Btn kind="primary" onClick={async () => { const s = await sceneFromGenerated(snap, chosen, spec); notify(`Scene ready: ${spec.title}`); openScene(s.id); }}><Icon name="map" size={16} /> Make a scene with the party</Btn>
              <Btn onClick={async () => { const m = await saveGeneratedMap(campaignId, chosen, spec); notify('Map saved'); openMaker(m.id); }}><Icon name="brush" size={16} /> Save and edit</Btn>
              <Btn kind="ghost" onClick={() => roll(spec)}>Another 3</Btn>
              <span className="small muted">{describeSpec(spec)}</span>
            </div>
          )}
        </>
      )}
    </section>
  );
}

export function IdeasPanel({ snap, onCustomise }: { snap: Snapshot; onCustomise: (spec: MapSpec) => void }) {
  const campaignId = snap.campaigns[0].id;
  const [houseStyle] = useHouseStyle(campaignId);
  const claude = useClaude();
  const { openScene, notify } = useApp();
  const [ideas, setIdeas] = useState<(MapIdea & { gen: Generated })[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const withMaps = (list: MapIdea[]) => list.map((i) => ({ ...i, gen: generateMap({ ...i.spec, seed: Math.floor(Math.random() * 1e9) }) }));
  const brief = useMemo(() => campaignBrief(snap), [snap]);

  const fromClaude = async () => {
    setBusy(true); setErr('');
    try { setIdeas(withMaps(await suggestWithClaude(brief, houseStyle, 4))); }
    catch (e) { setErr(sampleErrorText(e) || (e as Error).message); }
    finally { setBusy(false); }
  };
  const fromNotes = () => {
    const list = ideasFromCampaign(snap, houseStyle);
    if (!list.length) { setErr('Nothing to go on yet: add encounters, quests with next steps, or log some session events with places in them.'); return; }
    setErr(''); setIdeas(withMaps(list));
  };

  return (
    <section className="card ideas">
      <h2>Maps for session {snap.campaigns[0].currentSessionNumber}</h2>
      <p className="small muted">Proposals based on your open quests, planned encounters, recent sessions and notes, built to your map preferences.</p>
      <div className="row wrap">
        {claude && <Btn kind="primary" disabled={busy} onClick={fromClaude}>{busy ? 'Claude is reading your campaign…' : 'Suggest maps with Claude'}</Btn>}
        <Btn kind={claude ? 'default' : 'primary'} onClick={fromNotes}>Suggest from my notes</Btn>
      </div>
      {err && <p className="error-box">{err}</p>}
      <div className="idea-grid">
        {ideas.map((i, n) => (
          <div key={n} className="idea">
            <MapThumb data={i.gen.data} cell={10} />
            <b>{i.title}</b>
            <span className="small muted">{i.why}</span>
            <span className="small">{describeSpec(i.spec)}</span>
            <div className="row wrap">
              <Btn small kind="primary" onClick={async () => { const s = await sceneFromGenerated(snap, i.gen, i.spec); notify(`Scene ready: ${i.title}`); openScene(s.id); }}>Make scene</Btn>
              <Btn small onClick={() => onCustomise(i.spec)}>Customise</Btn>
              <Btn small kind="ghost" onClick={() => setIdeas(ideas.map((x, k) => (k === n ? { ...x, gen: generateMap({ ...x.spec, seed: Math.floor(Math.random() * 1e9) }) } : x)))}>Re-roll</Btn>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

