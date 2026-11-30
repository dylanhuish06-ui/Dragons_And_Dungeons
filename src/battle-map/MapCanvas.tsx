import { useEffect, useMemo, useRef, useState } from 'react';
import { Stage, Layer, Image as KImage, Shape, Group, Circle, Text, Line, Rect, Arc, Wedge } from 'react-konva';
import type Konva from 'konva';
import type { AreaTemplate, MapRecord, Scene, Token, TemplateShape } from '../data/types';
import { patch, uid } from '../data/db';
import { useImage, useObjectUrl } from '../shared/hooks';
import { renderMaker } from '../map-maker/render';
import { gridDistanceFt } from './combat';

export type Tool = 'select' | 'ruler' | 'reveal' | 'hide' | 'template';

export interface CanvasProps {
  scene: Scene; map: MapRecord | undefined; tokens: Token[];
  width: number; height: number;
  tool: Tool; brush: number; templateShape: TemplateShape; templateSize: number;
  selectedId: string; onSelect: (id: string) => void;
  selectedTemplate: string; onSelectTemplate: (id: string) => void;
  activeTokenId: string; playerView: boolean; fitSignal: number;
}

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
  useEffect(() => { document.fonts?.ready.then(() => setFontsReady(true)).catch(() => undefined); }, []);

  // fit the map into view
  useEffect(() => {
    if (!width || !height) return;
    const scale = Math.min(width / mapW, height / mapH, 1.5);
    setView({ scale, x: (width - mapW * scale) / 2, y: (height - mapH * scale) / 2 });
  }, [width, height, mapW, mapH, p.fitSignal, scene.id]);

  const toMap = () => {
    const st = stageRef.current; if (!st) return null;
    const pos = st.getPointerPosition(); if (!pos) return null;
    return { x: (pos.x - view.x) / view.scale, y: (pos.y - view.y) / view.scale };
  };
  const cellAt = (pt: { x: number; y: number }) => ({ cx: Math.floor((pt.x - ox) / grid), cy: Math.floor((pt.y - oy) / grid) });

  const revealed = useMemo(() => new Set(scene.fog.revealed), [scene.fog.revealed]);
  const effectiveRevealed = fogDraft ?? revealed;

  const paintFog = (pt: { x: number; y: number }, set: Set<string>) => {
    const { cx, cy } = cellAt(pt);
    const r = p.brush - 1;
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      const key = `${cx + dx},${cy + dy}`;
      if (tool === 'reveal') set.add(key); else set.delete(key);
    }
  };

  const onDown = (e: Konva.KonvaEventObject<MouseEvent | TouchEvent>) => {
    if ('touches' in e.evt && e.evt.touches.length > 1) return;
    const pt = toMap(); if (!pt) return;
    if (tool === 'ruler') setRuler({ x1: pt.x, y1: pt.y, x2: pt.x, y2: pt.y });
    else if (tool === 'reveal' || tool === 'hide') { const s = new Set(revealed); paintFog(pt, s); setFogDraft(s); }
    else if (tool === 'template') setDraft({ id: uid(), shape: p.templateShape, x: pt.x, y: pt.y, sizeFt: p.templateSize, angle: 0, color: '#f97316', label: '' });
    else if (tool === 'select' && e.target === e.target.getStage()) { p.onSelect(''); p.onSelectTemplate(''); }
  };
  const onMove = () => {
    const pt = toMap(); if (!pt) return;
    if (ruler) setRuler({ ...ruler, x2: pt.x, y2: pt.y });
    if (fogDraft) { const s = new Set(fogDraft); paintFog(pt, s); setFogDraft(s); }
    if (draft) setDraft({ ...draft, angle: (Math.atan2(pt.y - draft.y, pt.x - draft.x) * 180) / Math.PI });
  };
  const onUp = () => {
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

  const visibleTokens = p.playerView ? tokens.filter((t) => !t.hidden && (!scene.fog.enabled || revealed.has(`${t.x},${t.y}`))) : tokens;
  const rulerFt = ruler ? gridDistanceFt(Math.round((ruler.x2 - ruler.x1) / grid), Math.round((ruler.y2 - ruler.y1) / grid), fpc) : 0;

  return (
    <Stage ref={stageRef} width={width} height={height} x={view.x} y={view.y} scaleX={view.scale} scaleY={view.scale}
      draggable={tool === 'select'}
      onDragEnd={(e) => { if (e.target === stageRef.current) setView((v) => ({ ...v, x: e.target.x(), y: e.target.y() })); }}
      onWheel={onWheel} onMouseDown={onDown} onTouchStart={onDown} onMouseMove={onMove} onTouchMove={onTouchMove}
      onMouseUp={onUp} onTouchEnd={() => { pinch.current = null; onUp(); }}
      style={{ background: '#141821', touchAction: 'none', cursor: tool === 'select' ? 'grab' : 'crosshair' }}>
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
          <TemplateShapeView key={t.id} t={t} grid={grid} fpc={fpc} selected={t.id === p.selectedTemplate} draggable={tool === 'select' && !p.playerView}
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
          const lk = Math.max(1, grid / 60), labelW = Math.max(64, t.name.length * 6.6 + 14) * lk;
          return (
            <Group key={t.id} x={ox + t.x * grid + size / 2} y={oy + t.y * grid + size / 2} draggable={tool === 'select'}
              opacity={t.hidden ? 0.5 : 1}
              onClick={() => p.onSelect(t.id)} onTap={() => p.onSelect(t.id)}
              onDragStart={() => p.onSelect(t.id)} onDragEnd={(e) => moveToken(t, e.target)}>
              {active && <Circle radius={r + 9} stroke="#e8c877" strokeWidth={3} dash={[10, 6]} shadowColor="#e8c877" shadowBlur={10} />}
              <Circle radius={r + 3} fill="rgba(10,12,18,.55)" />
              <Arc innerRadius={r + 1} outerRadius={r + 5} angle={360} fill="rgba(0,0,0,.45)" />
              <Arc innerRadius={r + 1} outerRadius={r + 5} angle={360 * hpFrac} rotation={-90} fill={hpColor} />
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
                  <Text text={t.name} fontFamily={LABEL_FONT} fontSize={12 * lk} fill="#ece3cf" width={labelW} x={-labelW / 2} y={2.5 * lk} align="center" />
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
        </Layer>
      )}
      <Layer listening={false}>
        {ruler && (
          <>
            <Line points={[ruler.x1, ruler.y1, ruler.x2, ruler.y2]} stroke="#e8c877" strokeWidth={4 / view.scale} dash={[10 / view.scale, 6 / view.scale]} />
            <Text x={ruler.x2 + 10 / view.scale} y={ruler.y2 - 24 / view.scale} text={`${rulerFt} ft`} fontSize={20 / view.scale} fontStyle="bold" fontFamily={TOKEN_FONT} fill="#e8c877" shadowColor="#000" shadowBlur={4} />
          </>
        )}
      </Layer>
    </Stage>
  );
}
