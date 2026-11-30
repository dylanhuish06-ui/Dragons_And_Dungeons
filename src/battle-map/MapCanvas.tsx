import { useEffect, useMemo, useRef, useState } from 'react';
import { Stage, Layer, Image as KImage, Shape, Group, Circle, Text, Line, Rect, Arc, Wedge } from 'react-konva';
import type Konva from 'konva';
import type { AreaTemplate, MapRecord, Scene, Token, TemplateShape, Wall } from '../data/types';
import { patch, uid } from '../data/db';
import { useImage, useObjectUrl } from '../shared/hooks';
import { renderMaker } from '../map-maker/render';
import { gridDistanceFt } from './combat';
import { distToWall, playersSee, wallPatch, wallsOf } from './vision';

export type Tool = 'select' | 'ruler' | 'reveal' | 'hide' | 'template' | 'wall';
export type WallMode = 'wall' | 'door' | 'erase';

export interface CanvasProps {
  scene: Scene; map: MapRecord | undefined; tokens: Token[];
  width: number; height: number;
  tool: Tool; brush: number; templateShape: TemplateShape; templateSize: number;
  selectedId: string; onSelect: (id: string) => void;
  selectedTemplate: string; onSelectTemplate: (id: string) => void;
  activeTokenId: string; playerView: boolean; fitSignal: number;
  /** TV mode: nothing can be moved or selected. */
  readOnly?: boolean;
  /** TV mode: frame this part of the map (map pixels) instead of the whole map. */
  fitRect?: ViewRect | null;
  /** DM mode: reports which part of the map is on screen. */
  onViewRect?: (r: ViewRect) => void;
  /** Hide HP rings on NPC and monster tokens. */
  hideEnemyHp?: boolean;
  /** With the wall tool: draw walls, draw doors, or erase. */
  wallMode?: WallMode;
  /** DM mode: double-click/tap sends a ping. */
  onPing?: (x: number, y: number) => void;
  /** A ping to show (map pixels); fades after a few seconds. */
  ping?: { x: number; y: number; at: number } | null;
}

export interface ViewRect { x: number; y: number; w: number; h: number }

const DEFAULT_GRID = 70, DEFAULT_COLS = 20, DEFAULT_ROWS = 14;
const TOKEN_FONT = '"Alegreya SC", Georgia, serif';
const LABEL_FONT = '"Alegreya Sans", system-ui, sans-serif';
const RIM: Record<Token['kind'], string> = { pc: '#d9b46a', npc: '#ece3cf', monster: '#1b1f2a' };

function shade(hex: string, amt: number): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  const f = (c: number) => Math.max(0, Math.min(255, Math.round(amt > 0 ? c + (255 - c) * amt : c * (1 + amt))));
  return '#' + [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => f(c).toString(16).padStart(2, '0')).join('');
}
const lighten = (h: string) => shade(h, 0.35);
const darken = (h: string) => shade(h, -0.45);

function useMapSource(map: MapRecord | undefined): { src: CanvasImageSource | null; w: number; h: number } {
  const url = useObjectUrl(map?.image ?? null);
  const img = useImage(url);
  const maker = useMemo(() => (map?.makerData && !map.image ? renderMaker(map.makerData, map.gridSize) : null), [map?.makerData, map?.image, map?.gridSize]);
  if (img) return { src: img, w: img.naturalWidth, h: img.naturalHeight };
  if (maker) return { src: maker, w: maker.width, h: maker.height };
  return { src: null, w: (map?.width ?? DEFAULT_COLS * DEFAULT_GRID), h: (map?.height ?? DEFAULT_ROWS * DEFAULT_GRID) };
}

const ftToPx = (ft: number, grid: number, fpc: number) => (ft / fpc) * grid;

function TemplateShapeView({ t, grid, fpc, selected, draggable, onSelect, onMove }: { t: AreaTemplate; grid: number; fpc: number; selected: boolean; draggable: boolean; onSelect: () => void; onMove: (x: number, y: number) => void }) {
  const size = ftToPx(t.sizeFt, grid, fpc);
  const common = { fill: t.color, opacity: 0.32, stroke: selected ? '#fff' : t.color, strokeWidth: selected ? 3 : 2 };
  return (
    <Group x={t.x} y={t.y} draggable={draggable} onClick={onSelect} onTap={onSelect}
      onDragEnd={(e) => onMove(e.target.x(), e.target.y())}>
      {t.shape === 'circle' && <Circle radius={size} {...common} />}
      {t.shape === 'square' && <Rect x={-size / 2} y={-size / 2} width={size} height={size} {...common} />}
      {t.shape === 'cone' && <Wedge radius={size} angle={53} rotation={t.angle - 26.5} {...common} />}
      {t.shape === 'line' && <Group rotation={t.angle}><Rect y={-grid / 2} width={size} height={grid} {...common} /></Group>}
      <Text text={`${t.label || t.shape} ${t.sizeFt}ft`} fontSize={14} fill="#fff" x={6} y={-20} shadowColor="#000" shadowBlur={3} />
    </Group>
  );
}

function PingMark({ x, y, grid }: { x: number; y: number; grid: number }) {
  const ref = useRef<Konva.Group>(null);
  useEffect(() => {
    const g = ref.current; if (!g) return;
    let raf = 0; const start = performance.now();
    const tick = (now: number) => {
      const t = ((now - start) % 1200) / 1200;
      const ring = g.findOne('.wave');
      if (ring) { ring.scale({ x: 0.4 + t * 1.6, y: 0.4 + t * 1.6 }); ring.opacity(1 - t); }
      g.getLayer()?.batchDraw();
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);
  return (
    <Group ref={ref} x={x} y={y}>
      <Circle name="wave" radius={grid} stroke="#e8c877" strokeWidth={5} />
      <Circle radius={grid * 0.18} fill="#e8c877" stroke="#1b1f2a" strokeWidth={2} />
    </Group>
  );
}

export function MapCanvas(p: CanvasProps) {
  const { scene, map, tokens, width, height, tool } = p;
  const grid = map?.gridSize ?? DEFAULT_GRID;
  const fpc = map?.feetPerCell ?? 5;
  const ox = map?.offsetX ?? 0, oy = map?.offsetY ?? 0;
  const { src, w: mapW, h: mapH } = useMapSource(map);
  const cols = Math.ceil((mapW - ox) / grid), rows = Math.ceil((mapH - oy) / grid);
  const stageRef = useRef<Konva.Stage>(null);
  const [view, setView] = useState({ x: 0, y: 0, scale: 1 });
  const [ruler, setRuler] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(null);
  const [draft, setDraft] = useState<AreaTemplate | null>(null);
  const [fogDraft, setFogDraft] = useState<Set<string> | null>(null);
  const pinch = useRef<{ dist: number; center: { x: number; y: number } } | null>(null);
  const [, setFontsReady] = useState(false);
  const [pingVisible, setPingVisible] = useState(false);
  const [hover, setHover] = useState<{ id: string; x: number; y: number } | null>(null);
  const pingAt = p.ping?.at ?? 0;
  useEffect(() => {
    if (!pingAt || Date.now() - pingAt > 4000) { setPingVisible(false); return; }
    setPingVisible(true);
    const t = setTimeout(() => setPingVisible(false), 4000 - (Date.now() - pingAt));
    return () => clearTimeout(t);
  }, [pingAt]);
  useEffect(() => { document.fonts?.ready.then(() => setFontsReady(true)).catch(() => undefined); }, []);

  // fit the map into view
  const fr = p.fitRect;
  useEffect(() => {
    if (!width || !height) return;
    const r = fr ?? { x: 0, y: 0, w: mapW, h: mapH };
    const scale = Math.min(width / r.w, height / r.h, fr ? 4 : 1.5);
    setView({ scale, x: (width - r.w * scale) / 2 - r.x * scale, y: (height - r.h * scale) / 2 - r.y * scale });
  }, [width, height, mapW, mapH, p.fitSignal, scene.id, fr?.x, fr?.y, fr?.w, fr?.h]);

  // report the visible map area (used to send the DM's framing to the TV)
  const onViewRect = p.onViewRect;
  useEffect(() => {
    if (!onViewRect || !width || !height) return;
    onViewRect({ x: -view.x / view.scale, y: -view.y / view.scale, w: width / view.scale, h: height / view.scale });
  }, [view, width, height, onViewRect]);

  const toMap = () => {
    const st = stageRef.current; if (!st) return null;
    const pos = st.getPointerPosition(); if (!pos) return null;
    return { x: (pos.x - view.x) / view.scale, y: (pos.y - view.y) / view.scale };
  };
  const cellAt = (pt: { x: number; y: number }) => ({ cx: Math.floor((pt.x - ox) / grid), cy: Math.floor((pt.y - oy) / grid) });

  const revealed = useMemo(() => new Set(scene.fog.revealed), [scene.fog.revealed]);
  const effectiveRevealed = fogDraft ?? revealed;
  const vision = scene.fog.enabled && scene.fog.mode === 'vision';
  const visibleNow = useMemo(() => new Set(scene.fog.visible ?? []), [scene.fog.visible]);
  const walls = wallsOf(map);
  const [wallDraft, setWallDraft] = useState<Wall | null>(null);
  const toGridPt = (pt: { x: number; y: number }) => ({ gx: Math.round((pt.x - ox) / grid), gy: Math.round((pt.y - oy) / grid) });
  const saveWalls = (next: Wall[]) => { if (map) patch('maps', map.id, wallPatch(map, next)); };
  const toggleDoor = (w: Wall) => saveWalls(walls.map((x) => (x === w ? { ...x, open: !x.open } : x)));

  const paintFog = (pt: { x: number; y: number }, set: Set<string>) => {
    const { cx, cy } = cellAt(pt);
    const r = p.brush - 1;
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      const key = `${cx + dx},${cy + dy}`;
      if (tool === 'reveal') set.add(key); else set.delete(key);
    }
  };

  const onDown = (e: Konva.KonvaEventObject<MouseEvent | TouchEvent>) => {
    if (p.readOnly) return;
    if ('touches' in e.evt && e.evt.touches.length > 1) return;
    const pt = toMap(); if (!pt) return;
    if (tool === 'ruler') setRuler({ x1: pt.x, y1: pt.y, x2: pt.x, y2: pt.y });
    else if (tool === 'reveal' || tool === 'hide') { const s = new Set(revealed); paintFog(pt, s); setFogDraft(s); }
    else if (tool === 'wall') { const g = toGridPt(pt); setWallDraft({ x1: g.gx, y1: g.gy, x2: g.gx, y2: g.gy, door: p.wallMode === 'door' }); }
    else if (tool === 'template') setDraft({ id: uid(), shape: p.templateShape, x: pt.x, y: pt.y, sizeFt: p.templateSize, angle: 0, color: '#f97316', label: '' });
    else if (tool === 'select' && e.target === e.target.getStage()) { p.onSelect(''); p.onSelectTemplate(''); }
  };
  const onMove = () => {
    const pt = toMap(); if (!pt) return;
    if (ruler) setRuler({ ...ruler, x2: pt.x, y2: pt.y });
    if (wallDraft) { const g = toGridPt(pt); setWallDraft({ ...wallDraft, x2: g.gx, y2: g.gy }); }
    if (fogDraft) { const s = new Set(fogDraft); paintFog(pt, s); setFogDraft(s); }
    if (draft) setDraft({ ...draft, angle: (Math.atan2(pt.y - draft.y, pt.x - draft.x) * 180) / Math.PI });
  };
  const onUp = () => {
    if (wallDraft) {
      const w = wallDraft; setWallDraft(null);
      const pt = toMap();
      if (p.wallMode === 'erase' || (w.x1 === w.x2 && w.y1 === w.y2)) {
        if (!pt) return;
        const gx = (pt.x - ox) / grid, gy = (pt.y - oy) / grid;
        let best = -1, bestD = 0.35;
        walls.forEach((x, i) => { const d = distToWall(gx, gy, x); if (d < bestD) { bestD = d; best = i; } });
        if (best >= 0) saveWalls(walls.filter((_, i) => i !== best));
        return;
      }
      saveWalls([...walls, w]);
      return;
    }
    if (ruler) setTimeout(() => setRuler(null), 1500);
    if (fogDraft) { patch('scenes', scene.id, { fog: { ...scene.fog, revealed: [...fogDraft] } }); setTimeout(() => setFogDraft(null), 50); }
    if (draft) { patch('scenes', scene.id, { templates: [...scene.templates, draft] }); p.onSelectTemplate(draft.id); setDraft(null); }
  };

  const onWheel = (e: Konva.KonvaEventObject<WheelEvent>) => {
    e.evt.preventDefault();
    const st = stageRef.current!; const pos = st.getPointerPosition()!;
    const factor = e.evt.deltaY > 0 ? 1 / 1.1 : 1.1;
    const scale = Math.max(0.15, Math.min(5, view.scale * factor));
    const mx = (pos.x - view.x) / view.scale, my = (pos.y - view.y) / view.scale;
    setView({ scale, x: pos.x - mx * scale, y: pos.y - my * scale });
  };

  const onTouchMove = (e: Konva.KonvaEventObject<TouchEvent>) => {
    const t = e.evt.touches;
    if (t.length !== 2) { onMove(); return; }
    e.evt.preventDefault();
    const st = stageRef.current!; st.stopDrag();
    const rect = st.container().getBoundingClientRect();
    const p1 = { x: t[0].clientX - rect.left, y: t[0].clientY - rect.top }, p2 = { x: t[1].clientX - rect.left, y: t[1].clientY - rect.top };
    const center = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };
    const dist = Math.hypot(p1.x - p2.x, p1.y - p2.y);
    if (!pinch.current) { pinch.current = { dist, center }; return; }
    const scale = Math.max(0.15, Math.min(5, view.scale * (dist / pinch.current.dist)));
    const mx = (pinch.current.center.x - view.x) / view.scale, my = (pinch.current.center.y - view.y) / view.scale;
    setView({ scale, x: center.x - mx * scale, y: center.y - my * scale });
    pinch.current = { dist, center };
  };

  const moveToken = (t: Token, node: Konva.Node) => {
    const px = node.x() - (t.size * grid) / 2, py = node.y() - (t.size * grid) / 2;
    const x = Math.max(0, Math.min(cols - t.size, Math.round((px - ox) / grid)));
    const y = Math.max(0, Math.min(rows - t.size, Math.round((py - oy) / grid)));
    node.position({ x: ox + x * grid + (t.size * grid) / 2, y: oy + y * grid + (t.size * grid) / 2 });
    if (x !== t.x || y !== t.y) patch('tokens', t.id, { x, y });
  };

  const visibleTokens = p.playerView ? tokens.filter((t) => playersSee(scene, t)) : tokens;
  // walls drawn over uploaded images always; Map Maker walls only while editing walls (they're painted into the map)
  const showWallLines = !p.playerView && (tool === 'wall' || !map?.makerData);
  const rulerFt = ruler ? gridDistanceFt(Math.round((ruler.x2 - ruler.x1) / grid), Math.round((ruler.y2 - ruler.y1) / grid), fpc) : 0;

  const hovered = hover ? tokens.find((t) => t.id === hover.id) : undefined;
  return (
    <>
    <Stage ref={stageRef} width={width} height={height} x={view.x} y={view.y} scaleX={view.scale} scaleY={view.scale}
      draggable={tool === 'select' && !p.readOnly}
      onDragEnd={(e) => { if (e.target === stageRef.current) setView((v) => ({ ...v, x: e.target.x(), y: e.target.y() })); }}
      onDblClick={() => { const pt = toMap(); if (pt && p.onPing && !p.readOnly) p.onPing(pt.x, pt.y); }}
      onDblTap={() => { const pt = toMap(); if (pt && p.onPing && !p.readOnly) p.onPing(pt.x, pt.y); }}
      onWheel={onWheel} onMouseDown={onDown} onTouchStart={onDown} onMouseMove={onMove} onTouchMove={onTouchMove}
      onMouseUp={onUp} onTouchEnd={() => { pinch.current = null; onUp(); }}
      style={{ background: '#110c0a', touchAction: 'none', cursor: tool === 'select' ? 'grab' : 'crosshair' }}>
      <Layer listening={false}>
        {src ? <KImage image={src} width={mapW} height={mapH} /> : <Rect width={mapW} height={mapH} fill="#232a38" />}
        <Shape sceneFunc={(ctx, shape) => {
          ctx.beginPath();
          for (let x = 0; x <= cols; x++) { ctx.moveTo(ox + x * grid, oy); ctx.lineTo(ox + x * grid, oy + rows * grid); }
          for (let y = 0; y <= rows; y++) { ctx.moveTo(ox, oy + y * grid); ctx.lineTo(ox + cols * grid, oy + y * grid); }
          ctx.strokeShape(shape);
        }} stroke="rgba(0,0,0,0.35)" strokeWidth={1} />
      </Layer>
      <Layer>
        {[...scene.templates, ...(draft ? [draft] : [])].map((t) => (
          <TemplateShapeView key={t.id} t={t} grid={grid} fpc={fpc} selected={t.id === p.selectedTemplate} draggable={tool === 'select' && !p.playerView && !p.readOnly}
            onSelect={() => p.onSelectTemplate(t.id)}
            onMove={(x, y) => patch('scenes', scene.id, { templates: scene.templates.map((q) => (q.id === t.id ? { ...q, x, y } : q)) })} />
        ))}
      </Layer>
      <Layer>
        {visibleTokens.map((t) => {
          const size = t.size * grid, r = size / 2 - 6;
          const hpFrac = t.maxHp ? Math.max(0, Math.min(1, t.hp / t.maxHp)) : 1;
          const sel = t.id === p.selectedId, active = t.id === p.activeTokenId;
          const down = t.hp <= 0;
          const words = t.name.split(/\s+/).filter((w) => w && !/^\d+$/.test(w));
          const initials = words.map((w) => w[0]).join('').slice(0, 2).toUpperCase() + (/\s(\d+)$/.exec(t.name)?.[1] ?? '');
          const rim = RIM[t.kind];
          const hpColor = hpFrac > 0.5 ? '#5fae7a' : hpFrac > 0.25 ? '#e0a43a' : '#d2493f';
          const lk = Math.max(1, grid / 60, p.readOnly ? 1 / view.scale : 0), labelW = Math.min(Math.max(64, t.name.length * 6.6 + 14) * lk, size * 1.9);
          return (
            <Group key={t.id} x={ox + t.x * grid + size / 2} y={oy + t.y * grid + size / 2} draggable={tool === 'select' && !p.readOnly}
              opacity={t.hidden ? 0.5 : 1}
              onClick={() => p.onSelect(t.id)} onTap={() => p.onSelect(t.id)}
              onMouseEnter={(e) => { if (p.readOnly) return; const pos = e.target.getStage()?.getPointerPosition(); if (pos) setHover({ id: t.id, x: pos.x, y: pos.y }); }}
              onMouseLeave={() => setHover(null)}
              onDragStart={() => p.onSelect(t.id)} onDragEnd={(e) => moveToken(t, e.target)}>
              {active && <Circle radius={r + 9} stroke="#e8c877" strokeWidth={3} dash={[10, 6]} shadowColor="#e8c877" shadowBlur={10} />}
              <Circle radius={r + 3} fill="rgba(10,12,18,.55)" />
              {(!p.hideEnemyHp || t.kind === 'pc') && <>
                <Arc innerRadius={r + 1} outerRadius={r + 5} angle={360} fill="rgba(0,0,0,.45)" />
                <Arc innerRadius={r + 1} outerRadius={r + 5} angle={360 * hpFrac} rotation={-90} fill={hpColor} />
              </>}
              <Circle radius={r} stroke={sel ? '#fff7df' : rim} strokeWidth={sel ? 4 : 3}
                fillRadialGradientStartPoint={{ x: -r * 0.35, y: -r * 0.45 }} fillRadialGradientStartRadius={0}
                fillRadialGradientEndPoint={{ x: 0, y: 0 }} fillRadialGradientEndRadius={r}
                fillRadialGradientColorStops={down ? [0, '#6b6b70', 1, '#2b2b30'] : [0, lighten(t.color), 0.55, t.color, 1, darken(t.color)]}
                shadowColor="#000" shadowBlur={8} shadowOpacity={0.55} shadowOffsetY={2} />
              <Text text={down ? '✕' : initials} fontFamily={TOKEN_FONT} fontSize={Math.max(13, r * (initials.length > 2 ? 0.62 : 0.78))} fontStyle="bold" fill="#fffaf0"
                shadowColor="#000" shadowBlur={2} shadowOpacity={0.6} width={r * 2} height={r * 2} offsetX={r} offsetY={r - 1} align="center" verticalAlign="middle" />
              {t.conditions.slice(0, 4).map((c, i) => <Circle key={c} x={-r * 0.7 + i * 9} y={-r * 0.82} radius={4.5} fill="#9d6bd6" stroke="#1b1f2a" strokeWidth={1.5} />)}
              {t.effects.length > 0 && <Circle x={r * 0.75} y={-r * 0.78} radius={4.5} fill="#5fb3c9" stroke="#1b1f2a" strokeWidth={1.5} />}
              {(sel || active || grid >= 50) && (
                <Group y={r + 8}>
                  <Rect x={-labelW / 2} width={labelW} height={17 * lk} cornerRadius={8.5 * lk} fill="rgba(20,24,34,.85)" />
                  <Text text={t.name} fontFamily={LABEL_FONT} fontSize={12 * lk} fill="#ece3cf" width={labelW - 8 * lk} x={-labelW / 2 + 4 * lk} y={2.5 * lk} align="center" wrap="none" ellipsis />
                </Group>
              )}
            </Group>
          );
        })}
      </Layer>
      {scene.fog.enabled && (
        <Layer listening={false}>
          <Shape sceneFunc={(ctx, shape) => {
            ctx.beginPath();
            for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) if (!effectiveRevealed.has(`${x},${y}`)) ctx.rect(ox + x * grid - 0.5, oy + y * grid - 0.5, grid + 1, grid + 1);
            ctx.fillShape(shape);
          }} fill="#0d1018" opacity={p.playerView ? 1 : 0.62} />
          {vision && (
            <Shape sceneFunc={(ctx, shape) => {
              ctx.beginPath();
              for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
                const k = `${x},${y}`;
                if (effectiveRevealed.has(k) && !visibleNow.has(k)) ctx.rect(ox + x * grid - 0.5, oy + y * grid - 0.5, grid + 1, grid + 1);
              }
              ctx.fillShape(shape);
            }} fill="#0d1018" opacity={p.playerView ? 0.55 : 0.3} />
          )}
        </Layer>
      )}
      {(showWallLines || wallDraft || walls.some((w) => w.door)) && !p.playerView && (
        <Layer>
          {walls.map((w, i) => {
            if (!showWallLines && !w.door) return null;
            const pts = [ox + w.x1 * grid, oy + w.y1 * grid, ox + w.x2 * grid, oy + w.y2 * grid];
            return w.door
              ? <Line key={i} points={pts} stroke={w.open ? '#8fd18a' : '#d9a441'} strokeWidth={w.open ? 3 : 7} dash={w.open ? [6, 6] : undefined} lineCap="round" hitStrokeWidth={18}
                  onClick={() => tool === 'select' && !p.readOnly && toggleDoor(w)} onTap={() => tool === 'select' && !p.readOnly && toggleDoor(w)} />
              : <Line key={i} points={pts} stroke="#f0743e" strokeWidth={4} opacity={tool === 'wall' ? 0.95 : 0.55} lineCap="round" listening={false} />;
          })}
          {wallDraft && <Line points={[ox + wallDraft.x1 * grid, oy + wallDraft.y1 * grid, ox + wallDraft.x2 * grid, oy + wallDraft.y2 * grid]} stroke={wallDraft.door ? '#d9a441' : '#f0743e'} strokeWidth={6} dash={[8, 6]} lineCap="round" listening={false} />}
        </Layer>
      )}
      <Layer listening={false}>
        {pingVisible && p.ping && <PingMark x={p.ping.x} y={p.ping.y} grid={grid} />}
        {ruler && (
          <>
            <Line points={[ruler.x1, ruler.y1, ruler.x2, ruler.y2]} stroke="#e8c877" strokeWidth={4 / view.scale} dash={[10 / view.scale, 6 / view.scale]} />
            <Text x={ruler.x2 + 10 / view.scale} y={ruler.y2 - 24 / view.scale} text={`${rulerFt} ft`} fontSize={20 / view.scale} fontStyle="bold" fontFamily={TOKEN_FONT} fill="#e8c877" shadowColor="#000" shadowBlur={4} />
          </>
        )}
      </Layer>
    </Stage>
    {hovered && hover && !p.readOnly && (
      <div className="token-hover" style={{ left: Math.min(width - 230, hover.x + 16), top: Math.max(8, hover.y - 20) }}>
        <b>{hovered.name}</b>
        <span>{hovered.hp}/{hovered.maxHp} HP{hovered.tempHp ? ` +${hovered.tempHp}` : ''} · AC {hovered.ac}{hovered.initiative !== null ? ` · Init ${hovered.initiative}` : ''}</span>
        {hovered.conditions.length > 0 && <span className="cond-names">{hovered.conditions.join(', ')}</span>}
        {hovered.effects.length > 0 && <span className="eff-names">{hovered.effects.map((e) => `${e.name}${e.roundsLeft ? ` (${e.roundsLeft})` : ''}`).join(', ')}</span>}
        {hovered.hidden && <span className="muted">Hidden from players</span>}
      </div>
    )}
    </>
  );
}