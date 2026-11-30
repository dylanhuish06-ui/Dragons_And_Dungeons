import { useEffect, useRef, useState } from 'react';
import { create, patch, remove } from '../data/db';
import type { Snapshot } from '../data/campaignData';
import type { MapRecord, Scene, TemplateShape } from '../data/types';
import { useApp } from '../store';
import { useElementSize } from '../shared/hooks';
import { Btn, ConfirmBtn, Empty, Field, Modal, NumInput, RefSelect, TextInput, Toggle, pickFile } from '../shared/ui';
import { MapCanvas, type Tool, type WallMode } from './MapCanvas';
import { computeVisible, gridDims, wallsOf } from './vision';
import { Select } from '../shared/ui';
import { LivePanel } from '../live/LivePanel';
import { RelevantView } from '../campaign/RelevantView';
import { AddPanel, DicePanel, InitiativePanel, LogPanel, TemplatePanel, TokenPanel } from './panels';
import { initiativeOrder } from './combat';
import { Icon, type IconName } from '../shared/icons';
import { DEFAULT_TV, openTvWindow, setTv } from '../tv/tv';
import type { ViewRect } from './MapCanvas';

export async function uploadMapImage(campaignId: string, file: File): Promise<MapRecord> {
  const img = await new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = URL.createObjectURL(file); });
  return create('maps', { campaignId, name: file.name.replace(/\.[^.]+$/, ''), image: file, width: img.naturalWidth, height: img.naturalHeight, gridSize: 70 });
}

export function BattleMapView({ snap }: { snap: Snapshot }) {
  const sceneId = useApp((s) => s.sceneId);
  const scene = snap.scenes.find((s) => s.id === sceneId);
  return scene ? <SceneView key={scene.id} snap={snap} scene={scene} /> : <SceneList snap={snap} />;
}

function SceneList({ snap }: { snap: Snapshot }) {
  const openScene = useApp((s) => s.openScene);
  const campaignId = snap.campaigns[0].id;
  const [name, setName] = useState('');
  const [mapId, setMapId] = useState('');
  const newScene = async (mid = mapId) => {
    const s = await create('scenes', { campaignId, name: name.trim() || `Scene ${snap.scenes.length + 1}`, mapId: mid });
    setName('');
    openScene(s.id);
  };
  return (
    <div className="scene-list">
      <LivePanel snap={snap} />
      <section className="card">
        <h2>New scene</h2>
        <div className="grid">
          <Field label="Name"><input value={name} onChange={(e) => setName(e.target.value)} placeholder="Goblin ambush" /></Field>
          <Field label="Map"><RefSelect snap={snap} table="maps" value={mapId} onChange={setMapId} empty="Blank grid" /></Field>
        </div>
        <div className="row wrap">
          <Btn kind="primary" onClick={() => newScene()}>Create scene</Btn>
          <Btn onClick={async () => { const f = await pickFile('image/*'); if (!f) return; const m = await uploadMapImage(campaignId, f); await newScene(m.id); }}>Upload a map image…</Btn>
        </div>
      </section>
      <section className="card">
        <h2>Scenes</h2>
        {!snap.scenes.length && <Empty>No scenes yet. Create one above, or paint a map in the Map Maker.</Empty>}
        {snap.scenes.map((s) => {
          const n = snap.tokens.filter((t) => t.sceneId === s.id).length;
          const map = snap.maps.find((m) => m.id === s.mapId);
          return (
            <div key={s.id} className="list-row">
              <button className="linkish grow" onClick={() => openScene(s.id)}><b>{s.name}</b> <span className="muted small">· {map?.name ?? 'blank grid'} · {n} token{n === 1 ? '' : 's'}{s.combatActive ? ` · in combat, round ${s.round}` : ''}</span></button>
              <ConfirmBtn small onConfirm={() => remove('scenes', s.id)}>Delete</ConfirmBtn>
            </div>
          );
        })}
      </section>
    </div>
  );
}

type PanelTab = 'init' | 'token' | 'add' | 'dice' | 'areas' | 'log' | 'live' | 'info';

function SceneView({ snap, scene }: { snap: Snapshot; scene: Scene }) {
  const openScene = useApp((s) => s.openScene);
  const [boxRef, size] = useElementSize<HTMLDivElement>();
  const [tool, setTool] = useState<Tool>('select');
  const [brush, setBrush] = useState(2);
  const [shape, setShape] = useState<TemplateShape>('circle');
  const [tplSize, setTplSize] = useState(20);
  const [selectedId, setSelectedId] = useState('');
  const [selectedTemplate, setSelectedTemplate] = useState('');
  const [panel, setPanel] = useState<PanelTab>('init');
  const [playerView, setPlayerView] = useState(false);
  const [fit, setFit] = useState(0);
  const [settings, setSettings] = useState(false);
  const [tvOpen, setTvOpen] = useState(false);
  const [wallMode, setWallMode] = useState<WallMode>('wall');
  useVisionFog(scene, snap);
  const viewRect = useRef<ViewRect | null>(null);
  const tv = { ...DEFAULT_TV, ...snap.campaigns[0].tv };
  const onTv = tv.sceneId === scene.id;
  const tokens = snap.tokens.filter((t) => t.sceneId === scene.id);
  const map = snap.maps.find((m) => m.id === scene.mapId);
  const order = initiativeOrder(tokens);
  const active = scene.combatActive ? order[scene.turnIndex] : undefined;
  const selected = tokens.find((t) => t.id === selectedId);

  const select = (id: string) => { setSelectedId(id); if (id) setPanel('token'); };
  const tools: { key: Tool; label: IconName; title: string }[] = [
    { key: 'select', label: 'hand', title: 'Move tokens and drag the map. Double-click to ping the player screen' }, { key: 'ruler', label: 'ruler', title: 'Measure distance in feet (drag across the map)' },
    { key: 'template', label: 'flame', title: 'Spell areas: tap to place, drag to aim cones and lines' }, { key: 'wall', label: 'wall', title: 'Walls and doors: drag between grid corners; click a door to open it' },
    { key: 'reveal', label: 'sun', title: 'Reveal fog: paint to show players more of the map' }, { key: 'hide', label: 'moon', title: 'Hide with fog: paint to cover parts of the map' },
  ];

  return (
    <div className="scene-view">
      <div className="scene-bar">
        <button className="linkish" onClick={() => openScene('')}><Icon name="back" size={16} /> Scenes</button>
        <b className="scene-name">{scene.name}</b>
        <div className="toolbar">
          {tools.map((t) => <button key={t.key} data-tip={t.title} className={tool === t.key ? 'active' : ''} onClick={() => { setTool(t.key); if (t.key === 'template') setPanel('areas'); if ((t.key === 'reveal' || t.key === 'hide') && !scene.fog.enabled) patch('scenes', scene.id, { fog: { ...scene.fog, enabled: true } }); }}><Icon name={t.label} /></button>)}
          {tool === 'wall' && <select value={wallMode} onChange={(e) => setWallMode(e.target.value as WallMode)} title="Wall tool"><option value="wall">Draw walls</option><option value="door">Draw doors</option><option value="erase">Erase</option></select>}
          {(tool === 'reveal' || tool === 'hide') && <select value={brush} onChange={(e) => setBrush(Number(e.target.value))} title="Brush size">{[1, 2, 3, 5].map((b) => <option key={b} value={b}>{b * 2 - 1}×{b * 2 - 1}</option>)}</select>}
          <button data-tip="Fit the whole map on screen" onClick={() => setFit((f) => f + 1)}><Icon name="fit" /></button>
          <button data-tip="Preview what players see: hidden tokens vanish and fog goes solid" className={playerView ? 'active' : ''} onClick={() => setPlayerView(!playerView)}><Icon name="eye" /></button>
          <button data-tip="Player screen for the iPad or TV" title="Player screen (iPad or TV)" className={onTv ? 'active' : ''} onClick={() => setTvOpen(true)}><Icon name="tv" /></button>
          <button data-tip="Scene settings: map, grid, fog and line of sight" title="Scene settings" onClick={() => setSettings(true)}><Icon name="gear" /></button>
        </div>
      </div>
      <div className="scene-body">
        <div className="canvas-box" ref={boxRef}>
          {size.width > 0 && (
            <MapCanvas scene={scene} map={map} tokens={tokens} width={size.width} height={size.height}
              tool={tool} brush={brush} templateShape={shape} templateSize={tplSize} wallMode={wallMode}
              selectedId={selectedId} onSelect={select} selectedTemplate={selectedTemplate} onSelectTemplate={setSelectedTemplate}
              activeTokenId={active?.id ?? ''} playerView={playerView} fitSignal={fit}
              onViewRect={(r) => { viewRect.current = r; }} ping={onTv ? tv.ping : null}
              onPing={(x, y) => onTv && setTv(scene.campaignId, { ping: { x, y, at: Date.now() } })} />
          )}
          {scene.combatActive && active && <div className="turn-banner">Round {scene.round} · <b>{active.name}</b>'s turn</div>}
        </div>
        <aside className="side">
          <nav className="side-tabs">
            {([['init', 'Initiative', 'Turn order, rounds and combat'], ['token', 'Token', 'HP, conditions and effects for the selected token'], ['add', 'Add', 'Put PCs, NPCs, monsters or a whole encounter on the map'], ['dice', 'Dice', 'Roll anything: 2d6+3, advantage, disadvantage'], ['areas', 'Areas', 'Spell areas: circles, cones, lines and cubes'], ['log', 'Log', 'Everything rolled and done in this scene'], ['info', 'Info', 'Right now: the people, quests and items most relevant to where the party is'], ['live', 'Live', 'Listen to the table and get battle maps as fights start']] as [PanelTab, string, string][]).map(([k, l, tip]) => (
              <button key={k} className={panel === k ? 'active' : ''} onClick={() => setPanel(k)} data-tip={tip}>{l}</button>
            ))}
          </nav>
          <div className="side-body">
            {panel === 'init' && <InitiativePanel scene={scene} tokens={tokens} onSelect={setSelectedId} selectedId={selectedId} />}
            {panel === 'token' && <TokenPanel scene={scene} token={selected} snap={snap} />}
            {panel === 'add' && <AddPanel scene={scene} snap={snap} />}
            {panel === 'dice' && <DicePanel scene={scene} />}
            {panel === 'areas' && <TemplatePanel scene={scene} selectedTemplate={selectedTemplate} onSelect={setSelectedTemplate} shape={shape} setShape={(s) => { setShape(s); setTool('template'); }} size={tplSize} setSize={setTplSize} />}
            {panel === 'log' && <div className="panel"><LogPanel scene={scene} /></div>}
            {panel === 'live' && <LivePanel snap={snap} compact />}
            {panel === 'info' && <RelevantView snap={snap} compact />}
          </div>
        </aside>
      </div>
      {tvOpen && <TvPanel scene={scene} snap={snap} getView={() => viewRect.current} onClose={() => setTvOpen(false)} />}
      {settings && <SceneSettings snap={snap} scene={scene} map={map} onClose={() => setSettings(false)} />}
    </div>
  );
}

/** In line-of-sight mode, works out what the PCs can see whenever they move or a wall/door changes. */
function useVisionFog(scene: Scene, snap: Snapshot) {
  const map = snap.maps.find((m) => m.id === scene.mapId);
  const pcs = snap.tokens.filter((t) => t.sceneId === scene.id && t.kind === 'pc');
  const on = scene.fog.enabled && scene.fog.mode === 'vision';
  const viewersKey = pcs.map((t) => `${t.x},${t.y},${t.size}`).join('|');
  const walls = wallsOf(map);
  const wallsKey = JSON.stringify(walls);
  const { cols, rows } = gridDims(map);
  const fpc = map?.feetPerCell ?? 5;
  const sight = scene.fog.sightFt ?? 0;
  useEffect(() => {
    if (!on) return;
    const seen = computeVisible(pcs.map((t) => ({ x: t.x, y: t.y, size: t.size })), walls, cols, rows, sight > 0 ? sight / fpc : null);
    const visible = [...seen].sort();
    const prev = [...(scene.fog.visible ?? [])].sort();
    const revealed = new Set(scene.fog.revealed);
    let grew = false;
    for (const k of visible) if (!revealed.has(k)) { revealed.add(k); grew = true; }
    if (grew || visible.join(';') !== prev.join(';')) patch('scenes', scene.id, { fog: { ...scene.fog, visible, revealed: [...revealed] } });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on, viewersKey, wallsKey, cols, rows, sight, fpc, scene.id]);
}

function TvPanel({ scene, snap, getView, onClose }: { scene: Scene; snap: Snapshot; getView: () => ViewRect | null; onClose: () => void }) {
  const campaignId = scene.campaignId;
  const tv = { ...DEFAULT_TV, ...snap.campaigns[0].tv };
  const onTv = tv.sceneId === scene.id;
  const notify = useApp((s) => s.notify);
  const onTvName = snap.scenes.find((s) => s.id === tv.sceneId)?.name;
  return (
    <Modal title="Player screen" onClose={onClose}>
      <p className="small muted">The player screen shows the map with solid fog, only the tokens players can see, the turn order and any handout you send. Everything else stays on this window.</p>
      <details className="howto" open={!onTv}>
        <summary>Using an iPad with your Mac (Sidecar)</summary>
        <ol>
          <li>On the Mac, open Control Centre → Screen Mirroring and pick your iPad, choosing <b>Use as Separate Display</b>.</li>
          <li>Press <b>Open player screen</b> below. A new window opens.</li>
          <li>Drag that window onto the iPad, then press <b>Full screen</b> in its corner (or the green button).</li>
        </ol>
        <p className="small muted">For a TV, do the same with AirPlay or an HDMI cable. If no window opens, open this app in a new tab and add #tv to the end of the address.</p>
      </details>
      <div className="row wrap">
        <Btn kind="primary" onClick={async () => { await setTv(campaignId, { sceneId: scene.id }); if (!openTvWindow()) notify('Your browser blocked the new window. Open this app in a new tab and add #tv to the end of the address.'); }}>
          <Icon name="tv" /> Open player screen
        </Btn>
        {!onTv && <Btn onClick={() => setTv(campaignId, { sceneId: scene.id, view: null, ping: null })}>Show this scene</Btn>}
        {onTv && <Btn kind="danger" onClick={() => setTv(campaignId, { sceneId: '', ping: null })}>Take scene off</Btn>}
      </div>
      <p className="small">{onTv ? <>This scene is on the player screen.</> : onTvName ? <>The player screen is showing <b>{onTvName}</b>.</> : <>Nothing is on the player screen yet.</>}</p>
      <h4>Framing</h4>
      <div className="row wrap">
        <Btn disabled={!onTv} onClick={() => { const v = getView(); if (v) setTv(campaignId, { view: v }); notify('The player screen now shows what you see'); }}>Match my view</Btn>
        <Btn disabled={!onTv} onClick={() => setTv(campaignId, { view: null })}>Show whole map</Btn>
      </div>
      <p className="small muted">Double-click (or double-tap) the map to ping a spot on the player screen.</p>
      <h4>What players see</h4>
      <div className="row wrap">
        <Toggle label="Turn order" value={tv.showInitiative} onChange={(showInitiative) => setTv(campaignId, { showInitiative })} />
        <Toggle label="Exact HP for monsters and NPCs" value={tv.showEnemyHp} onChange={(showEnemyHp) => setTv(campaignId, { showEnemyHp })} />
      </div>
      <p className="small muted">With exact HP off, players see "Hurt" or "Bloodied" instead of numbers. Hidden tokens and anything under fog never appear.</p>
      <h4>Handout</h4>
      {tv.handout ? (
        <div className="row wrap"><span className="grow"><b>{tv.handout.title}</b> is on the player screen.</span><Btn small onClick={() => setTv(campaignId, { handout: null })}>Clear handout</Btn></div>
      ) : <p className="small muted">Use "Show players" on a place, NPC, item, note or session recap to put its player-safe text on the screen.</p>}
    </Modal>
  );
}

function SceneSettings({ snap, scene, map, onClose }: { snap: Snapshot; scene: Scene; map: MapRecord | undefined; onClose: () => void }) {
  const openScene = useApp((s) => s.openScene);
  const openMaker = useApp((s) => s.openMaker);
  const u = (c: Partial<Scene>) => patch('scenes', scene.id, c);
  const um = (c: Partial<MapRecord>) => map && patch('maps', map.id, c);
  const cols = map ? Math.ceil((map.width - map.offsetX) / map.gridSize) : 20, rows = map ? Math.ceil((map.height - map.offsetY) / map.gridSize) : 14;
  const all: string[] = [];
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) all.push(`${x},${y}`);
  return (
    <Modal title="Scene settings" onClose={onClose}>
      <Field label="Scene name"><TextInput value={scene.name} onSave={(name) => u({ name })} /></Field>
      <Field label="Map">
        <div className="row">
          <RefSelect snap={snap} table="maps" value={scene.mapId} onChange={(mapId) => u({ mapId })} empty="Blank grid" />
          <Btn small onClick={async () => { const f = await pickFile('image/*'); if (!f) return; const m = await uploadMapImage(scene.campaignId, f); u({ mapId: m.id }); }}>Upload…</Btn>
        </div>
      </Field>
      {map && (
        <>
          <h4>Grid</h4>
          <p className="small muted">Match the grid to the squares printed on your map. Most VTT maps use 70 px or 100 px squares.</p>
          <div className="grid">
            <Field label="Square size (px)"><NumInput value={map.gridSize} min={10} onSave={(gridSize) => um({ gridSize: Math.max(10, gridSize) })} /></Field>
            <Field label="Feet per square"><NumInput value={map.feetPerCell} min={1} onSave={(feetPerCell) => um({ feetPerCell })} /></Field>
            <Field label="Offset X (px)"><NumInput value={map.offsetX} onSave={(offsetX) => um({ offsetX })} /></Field>
            <Field label="Offset Y (px)"><NumInput value={map.offsetY} onSave={(offsetY) => um({ offsetY })} /></Field>
            <Field label="…or squares across"><NumInput value={Math.round((map.width - map.offsetX) / map.gridSize)} min={1} onSave={(n) => n > 0 && um({ gridSize: Math.round(((map.width - map.offsetX) / n) * 100) / 100 })} /></Field>
          </div>
          <div className="row wrap">
            {[50, 70, 100, 140].map((g) => <Btn key={g} small onClick={() => um({ gridSize: g })}>{g}px</Btn>)}
            {map.makerData && <Btn small onClick={() => openMaker(map.id)}>Edit in Map Maker</Btn>}
          </div>
        </>
      )}
      <h4>Fog of war</h4>
      <div className="row wrap">
        <Select value={!scene.fog.enabled ? 'off' : scene.fog.mode ?? 'manual'}
          options={[{ value: 'off', label: 'Off' }, { value: 'manual', label: 'I paint it by hand' }, { value: 'vision', label: 'Line of sight (walls block)' }]}
          onChange={(v) => u({ fog: { ...scene.fog, enabled: v !== 'off', mode: v === 'vision' ? 'vision' : 'manual' } })} />
        <Btn small onClick={() => u({ fog: { ...scene.fog, enabled: true, revealed: [], visible: [] } })}>{scene.fog.mode === 'vision' ? 'Forget explored areas' : 'Hide everything'}</Btn>
        <Btn small onClick={() => u({ fog: { ...scene.fog, enabled: true, revealed: all } })}>Reveal everything</Btn>
      </div>
      {scene.fog.enabled && scene.fog.mode === 'vision' && (
        <div className="row wrap">
          <Field label="PCs can see (ft, 0 = no limit)"><NumInput value={scene.fog.sightFt ?? 0} min={0} step={5} onSave={(sightFt) => u({ fog: { ...scene.fog, sightFt: Math.max(0, sightFt) } })} /></Field>
          <p className="small muted grow">Fog lifts around PC tokens as they move. Draw walls and doors with the wall tool; click a door to open or close it. Places PCs have seen stay dimly visible.</p>
        </div>
      )}
      <h4>Danger zone</h4>
      <div className="row wrap">
        <ConfirmBtn small onConfirm={async () => { for (const t of snap.tokens.filter((t) => t.sceneId === scene.id && t.kind === 'monster')) await remove('tokens', t.id); }}>Remove all monsters</ConfirmBtn>
        <ConfirmBtn small onConfirm={async () => { await remove('scenes', scene.id); onClose(); openScene(''); }}>Delete scene</ConfirmBtn>
      </div>
    </Modal>
  );
}
