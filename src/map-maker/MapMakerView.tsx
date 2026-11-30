import { useEffect, useRef, useState } from 'react';
import { create, patch, remove, uid } from '../data/db';
import type { Snapshot } from '../data/campaignData';
import type { MakerData, MapRecord } from '../data/types';
import { useApp } from '../store';
import { Btn, ConfirmBtn, Empty, Field, NumInput, TextInput, saveFile } from '../shared/ui';
import { Icon, type IconName } from '../shared/icons';
import { GeneratePanel, IdeasPanel, MapThumb } from './GeneratePanel';
import type { MapSpec } from './generate';
import { TERRAIN, STAMPS, MOODS, emptyMaker, renderMaker, canvasToBlob, drawStamp, type Mood } from './render';

const CELL = 36;

function StampPreview({ kind }: { kind: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current; if (!c) return;
    const ctx = c.getContext('2d')!;
    ctx.clearRect(0, 0, 48, 48);
    ctx.fillStyle = '#5b8a3a'; ctx.fillRect(0, 0, 48, 48);
    drawStamp(ctx, kind, 24, 24, 44);
  }, [kind]);
  return <canvas ref={ref} width={48} height={48} className="stamp-prev" />;
}
type MTool = 'paint' | 'fill' | 'stamp' | 'erase' | 'wall' | 'door' | 'unwall';

export function MapMakerView({ snap }: { snap: Snapshot }) {
  const { makerMapId, openMaker } = useApp();
  const map = snap.maps.find((m) => m.id === makerMapId && m.makerData);
  if (map) return <MakerEditor key={map.id} map={map} snap={snap} />;
  const makerMaps = snap.maps.filter((m) => m.makerData);
  return <MakerHome snap={snap} makerMaps={makerMaps} openMaker={openMaker} />;
}

function MakerHome({ snap, makerMaps, openMaker }: { snap: Snapshot; makerMaps: MapRecord[]; openMaker: (id: string) => void }) {
  const pending = useApp((s) => s.pendingMapSpec);
  const [incoming, setIncoming] = useState<{ spec: MapSpec; nonce: number } | null>(pending);
  useEffect(() => { if (pending) { setIncoming(pending); useApp.setState({ pendingMapSpec: null }); requestAnimationFrame(() => document.querySelector('.generate')?.scrollIntoView({ behavior: 'smooth' })); } }, [pending]);
  return (
    <div className="scene-list maker-home">
      <IdeasPanel snap={snap} onCustomise={(spec) => { setIncoming({ spec, nonce: Date.now() }); requestAnimationFrame(() => document.querySelector('.generate')?.scrollIntoView({ behavior: 'smooth' })); }} />
      <GeneratePanel snap={snap} incoming={incoming} />
      <section className="card">
        <h2>Paint by hand</h2>
        <p className="muted">Start from a blank canvas: paint terrain, drop props and draw walls, then send the map straight to the Battle Map.</p>
        <div className="row wrap">
          {[['Forest clearing', 'grass'], ['Dungeon room', 'stone'], ['Tavern', 'wood'], ['Desert', 'sand'], ['Cave', 'void']].map(([n, t]) => (
            <Btn key={n} onClick={async () => {
              const data = emptyMaker(30, 20, t);
              const m = await create('maps', { campaignId: snap.campaigns[0].id, name: n, makerData: data, gridSize: 70, width: 30 * 70, height: 20 * 70 });
              openMaker(m.id);
            }}>+ {n}</Btn>
          ))}
        </div>
      </section>
      <section className="card">
        <h2>Your maps</h2>
        {!makerMaps.length && <Empty>No painted maps yet.</Empty>}
        {makerMaps.map((m) => (
          <div key={m.id} className="list-row">
            <MapThumb data={m.makerData!} cell={4} onClick={() => openMaker(m.id)} />
            <button className="linkish grow" onClick={() => openMaker(m.id)}><b>{m.name}</b> <span className="muted small">· {m.makerData!.cols}×{m.makerData!.rows}</span></button>
            <ConfirmBtn small onConfirm={() => remove('maps', m.id)}>Delete</ConfirmBtn>
          </div>
        ))}
      </section>
    </div>
  );
}

function MakerEditor({ map, snap }: { map: MapRecord; snap: Snapshot }) {
  const { openMaker, openScene, notify } = useApp();
  const [data, setData] = useState<MakerData>(map.makerData!);
  const [tool, setTool] = useState<MTool>('paint');
  const [terrain, setTerrain] = useState('stone');
  const [stamp, setStamp] = useState<string>('tree');
  const [brush, setBrush] = useState(1);
  const [zoom, setZoom] = useState(1);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ active: boolean; start?: { x: number; y: number }; last?: { cx: number; cy: number }; dirty: boolean }>({ active: false, dirty: false });
  const [painting, setPainting] = useState(false);
  const [wallPreview, setWallPreview] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(null);
  const history = useRef<MakerData[]>([]);

  useEffect(() => {
    const src = renderMaker(data, CELL, { grid: true, quality: painting ? 'fast' : 'full' });
    const c = canvasRef.current; if (!c) return;
    c.width = src.width; c.height = src.height;
    const ctx = c.getContext('2d')!;
    ctx.drawImage(src, 0, 0);
    if (wallPreview) {
      ctx.strokeStyle = '#facc15'; ctx.lineWidth = 5; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(wallPreview.x1 * CELL, wallPreview.y1 * CELL); ctx.lineTo(wallPreview.x2 * CELL, wallPreview.y2 * CELL); ctx.stroke();
    }
  }, [data, wallPreview, painting]);

  const save = (d: MakerData) => patch('maps', map.id, { makerData: d, width: d.cols * map.gridSize, height: d.rows * map.gridSize });
  const commit = (d: MakerData) => { setData(d); save(d); };
  const pushHistory = () => { history.current = [...history.current.slice(-30), data]; };

  const at = (e: React.PointerEvent) => {
    const r = canvasRef.current!.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * data.cols, py = ((e.clientY - r.top) / r.height) * data.rows;
    return { cx: Math.floor(px), cy: Math.floor(py), gx: Math.round(px), gy: Math.round(py) };
  };

  const applyAt = (d: MakerData, cx: number, cy: number): MakerData => {
    if (cx < 0 || cy < 0 || cx >= d.cols || cy >= d.rows) return d;
    if (tool === 'paint') {
      const tiles = [...d.tiles];
      const r = brush - 1;
      for (let y = cy - r; y <= cy + r; y++) for (let x = cx - r; x <= cx + r; x++) if (x >= 0 && y >= 0 && x < d.cols && y < d.rows) tiles[y * d.cols + x] = terrain;
      return { ...d, tiles };
    }
    if (tool === 'stamp') {
      if (d.stamps.some((s) => s.x === cx && s.y === cy)) return d;
      return { ...d, stamps: [...d.stamps, { id: uid(), kind: stamp, x: cx, y: cy }] };
    }
    if (tool === 'erase') return { ...d, stamps: d.stamps.filter((s) => !(s.x === cx && s.y === cy)) };
    if (tool === 'fill') return { ...d, tiles: d.tiles.map(() => terrain) };
    return d;
  };

  const onDown = (e: React.PointerEvent) => {
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    const p = at(e);
    pushHistory();
    setPainting(true);
    drag.current = { active: true, start: { x: p.gx, y: p.gy }, last: { cx: p.cx, cy: p.cy }, dirty: false };
    if (tool === 'wall' || tool === 'door' || tool === 'unwall') { setWallPreview({ x1: p.gx, y1: p.gy, x2: p.gx, y2: p.gy }); return; }
    setData((d) => applyAt(d, p.cx, p.cy));
    drag.current.dirty = true;
  };
  const onMove = (e: React.PointerEvent) => {
    if (!drag.current.active) return;
    const p = at(e);
    if (tool === 'wall' || tool === 'door' || tool === 'unwall') {
      const s = drag.current.start!;
      // snap to straight lines along the grid
      const dx = p.gx - s.x, dy = p.gy - s.y;
      const end = Math.abs(dx) >= Math.abs(dy) ? { x: p.gx, y: s.y } : { x: s.x, y: p.gy };
      setWallPreview({ x1: s.x, y1: s.y, x2: end.x, y2: end.y });
      return;
    }
    if (tool === 'paint' || tool === 'erase') {
      // interpolate between pointer samples so fast strokes don't leave gaps
      const last = drag.current.last ?? { cx: p.cx, cy: p.cy };
      const steps = Math.max(Math.abs(p.cx - last.cx), Math.abs(p.cy - last.cy), 1);
      setData((d) => {
        let out = d;
        for (let i = 1; i <= steps; i++) out = applyAt(out, Math.round(last.cx + ((p.cx - last.cx) * i) / steps), Math.round(last.cy + ((p.cy - last.cy) * i) / steps));
        return out;
      });
      drag.current.last = { cx: p.cx, cy: p.cy };
    }
  };
  const onUp = () => {
    if (!drag.current.active) return;
    drag.current.active = false;
    setPainting(false);
    if (wallPreview) {
      const w = wallPreview; setWallPreview(null);
      if (w.x1 === w.x2 && w.y1 === w.y2) return;
      if (tool === 'wall') commit({ ...data, walls: [...data.walls, w] });
      else if (tool === 'door') commit({ ...data, walls: [...data.walls, { ...w, door: true }] });
      else {
        const on = (q: typeof w) => (w.y1 === w.y2 && q.y1 === q.y2 && q.y1 === w.y1 && Math.max(q.x1, q.x2) > Math.min(w.x1, w.x2) && Math.min(q.x1, q.x2) < Math.max(w.x1, w.x2)) ||
          (w.x1 === w.x2 && q.x1 === q.x2 && q.x1 === w.x1 && Math.max(q.y1, q.y2) > Math.min(w.y1, w.y2) && Math.min(q.y1, q.y2) < Math.max(w.y1, w.y2));
        commit({ ...data, walls: data.walls.filter((q) => !on(q)) });
      }
      return;
    }
    save(data);
  };

  const undo = () => { const prev = history.current.pop(); if (prev) commit(prev); };
  const resize = (cols: number, rows: number) => {
    cols = Math.max(5, Math.min(80, cols)); rows = Math.max(5, Math.min(80, rows));
    const tiles: string[] = [];
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) tiles.push(x < data.cols && y < data.rows ? data.tiles[y * data.cols + x] : data.tiles[0] ?? 'grass');
    pushHistory();
    commit({ cols, rows, tiles, stamps: data.stamps.filter((s) => s.x < cols && s.y < rows), walls: data.walls.filter((w) => Math.max(w.x1, w.x2) <= cols && Math.max(w.y1, w.y2) <= rows) });
  };
  const sendToBattleMap = async () => {
    await save(data);
    const s = await create('scenes', { campaignId: map.campaignId, name: map.name, mapId: map.id });
    notify('Scene created from your map');
    openScene(s.id);
  };
  const downloadPng = async () => {
    const blob = await canvasToBlob(renderMaker(data, 70));
    try { await saveFile(`${map.name.replace(/[^\w-]+/g, '_')}.png`, blob); } catch { notify('Download was cancelled or is not available here'); }
  };
  const scenesUsing = snap.scenes.filter((s) => s.mapId === map.id);

  return (
    <div className="maker">
      <div className="scene-bar">
        <button className="linkish" onClick={() => openMaker('')}><Icon name="back" size={16} /> Maps</button>
        <div className="grow"><TextInput value={map.name} onSave={(name) => patch('maps', map.id, { name })} /></div>
        <Btn small onClick={undo} disabled={!history.current.length}><Icon name="undo" size={16} /> Undo</Btn>
        <Btn small kind="primary" onClick={sendToBattleMap}>Send to Battle Map</Btn>
      </div>
      <div className="maker-body">
        <aside className="maker-tools">
          <div className="seg">
            {([['paint', 'Paint', 'brush', 'Paint terrain square by square'], ['fill', 'Fill', 'bucket', 'Cover the whole map in one terrain'], ['stamp', 'Props', 'stamp', 'Place trees, furniture, fires and more'], ['erase', 'Erase', 'eraser', 'Remove props'], ['wall', 'Wall', 'wall', 'Drag along grid lines to build walls; they block sight'], ['door', 'Door', 'door', 'Drag along a grid line to add a door'], ['unwall', 'Remove wall', 'scissors', 'Drag along a wall to knock it down']] as [MTool, string, IconName, string][]).map(([k, l, ic, tip]) => (
              <button key={k} className={tool === k ? 'active' : ''} onClick={() => setTool(k)} data-tip={tip}><Icon name={ic} size={16} /> {l}</button>
            ))}
          </div>
          {(tool === 'paint' || tool === 'fill') && (
            <>
              <h4>Terrain</h4>
              <div className="swatches">
                {Object.entries(TERRAIN).map(([k, t]) => <button key={k} className={terrain === k ? 'active' : ''} onClick={() => setTerrain(k)} title={t.label}><i style={{ background: t.base }} />{t.label}</button>)}
              </div>
              {tool === 'paint' && <div className="row"><span className="small">Brush</span>{[1, 2, 3].map((b) => <Btn key={b} small active={brush === b} onClick={() => setBrush(b)}>{b * 2 - 1}</Btn>)}</div>}
            </>
          )}
          {tool === 'stamp' && (
            <>
              <h4>Props</h4>
              <div className="swatches">{STAMPS.map((s) => <button key={s} className={stamp === s ? 'active' : ''} onClick={() => setStamp(s)}><StampPreview kind={s} /> {s}</button>)}</div>
            </>
          )}
          {(tool === 'wall' || tool === 'door' || tool === 'unwall') && <p className="small muted">Drag along grid lines; walls snap to straight runs. Walls and closed doors block sight when the battle map uses line-of-sight fog.</p>}
          <h4>Lighting</h4>
          <select value={data.mood ?? 'day'} onChange={(e) => commit({ ...data, mood: e.target.value as Mood })}>{MOODS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}</select>
          <h4>Size</h4>
          <div className="row">
            <NumInput value={data.cols} width={56} onSave={(c) => resize(c, data.rows)} /> × <NumInput value={data.rows} width={56} onSave={(r) => resize(data.cols, r)} />
          </div>
          <h4>Zoom</h4>
          <div className="row">{[0.5, 0.75, 1, 1.5].map((z) => <Btn key={z} small active={zoom === z} onClick={() => setZoom(z)}>{z * 100}%</Btn>)}</div>
          <Field label="Feet per square"><NumInput value={map.feetPerCell} onSave={(feetPerCell) => patch('maps', map.id, { feetPerCell })} /></Field>
          <div className="row wrap"><Btn small onClick={downloadPng}>Download PNG</Btn></div>
          {scenesUsing.length > 0 && <p className="small muted">Used by: {scenesUsing.map((s) => <button key={s.id} className="linkish" onClick={() => openScene(s.id)}>{s.name}</button>)}</p>}
        </aside>
        <div className="maker-canvas">
          <canvas ref={canvasRef} style={{ width: data.cols * CELL * zoom, height: data.rows * CELL * zoom, touchAction: 'none' }}
            onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} />
        </div>
      </div>
    </div>
  );
}
