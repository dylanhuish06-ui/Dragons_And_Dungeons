// Draws Map Maker data onto a canvas. Shared by the Map Maker preview, the Battle Map and PNG export.
import type { MakerData } from '../data/types';

export const TERRAIN: Record<string, { label: string; base: string; detail: string }> = {
  grass: { label: 'Grass', base: '#5b8a3a', detail: '#6f9e48' },
  dirt: { label: 'Dirt', base: '#8b6a45', detail: '#7a5c3a' },
  stone: { label: 'Stone floor', base: '#8d8d8d', detail: '#777777' },
  wood: { label: 'Wood floor', base: '#9a6b3f', detail: '#86592f' },
  water: { label: 'Water', base: '#3b78a8', detail: '#5591c0' },
  sand: { label: 'Sand', base: '#d6c08a', detail: '#c9b175' },
  lava: { label: 'Lava', base: '#c2410c', detail: '#f59e0b' },
  snow: { label: 'Snow', base: '#e8eef2', detail: '#cfd9e0' },
  void: { label: 'Void', base: '#111111', detail: '#1b1b1b' },
};

export const STAMPS = ['tree', 'rock', 'bush', 'door', 'chest', 'table', 'pillar', 'statue', 'campfire', 'barrel', 'stairs', 'bed'] as const;
export type StampKind = (typeof STAMPS)[number];
export const STAMP_ICON: Record<StampKind, string> = { tree: '🌳', rock: '🪨', bush: '🌿', door: '🚪', chest: '🧰', table: '🪑', pillar: '🏛️', statue: '🗿', campfire: '🔥', barrel: '🛢️', stairs: '🪜', bed: '🛏️' };

export function emptyMaker(cols = 30, rows = 20, fill = 'grass'): MakerData {
  return { cols, rows, tiles: Array(cols * rows).fill(fill), stamps: [], walls: [] };
}

// deterministic pseudo-random per cell so textures don't shimmer between renders
const hash = (x: number, y: number, k: number) => {
  let h = (x * 374761393 + y * 668265263 + k * 2147483647) | 0;
  h = (h ^ (h >>> 13)) * 1274126177;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
};

export function drawStamp(ctx: CanvasRenderingContext2D, kind: string, cx: number, cy: number, s: number) {
  ctx.save();
  ctx.translate(cx, cy);
  const r = s / 2;
  const shadow = () => { ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.beginPath(); ctx.ellipse(r * 0.12, r * 0.15, r * 0.8, r * 0.7, 0, 0, Math.PI * 2); ctx.fill(); };
  switch (kind) {
    case 'tree':
      shadow();
      for (const [dx, dy, rr, c] of [[0, 0, 0.85, '#2f5d1f'], [-0.25, -0.2, 0.5, '#3f7a2a'], [0.2, -0.1, 0.45, '#4a8a32'], [0, 0.25, 0.4, '#3a6f26']] as [number, number, number, string][]) {
        ctx.fillStyle = c; ctx.beginPath(); ctx.arc(dx * r, dy * r, rr * r, 0, Math.PI * 2); ctx.fill();
      }
      break;
    case 'bush':
      for (const [dx, dy] of [[-0.3, 0], [0.3, 0.05], [0, -0.25], [0, 0.25]]) { ctx.fillStyle = '#4f8d36'; ctx.beginPath(); ctx.arc(dx * r, dy * r, r * 0.38, 0, Math.PI * 2); ctx.fill(); }
      break;
    case 'rock':
      shadow(); ctx.fillStyle = '#6b6b6b'; ctx.beginPath();
      ctx.moveTo(-0.7 * r, 0.2 * r); ctx.lineTo(-0.4 * r, -0.55 * r); ctx.lineTo(0.3 * r, -0.65 * r); ctx.lineTo(0.75 * r, 0); ctx.lineTo(0.35 * r, 0.6 * r); ctx.lineTo(-0.45 * r, 0.55 * r); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#8a8a8a'; ctx.beginPath(); ctx.moveTo(-0.4 * r, -0.55 * r); ctx.lineTo(0.3 * r, -0.65 * r); ctx.lineTo(0.1 * r, -0.1 * r); ctx.closePath(); ctx.fill();
      break;
    case 'door':
      ctx.fillStyle = '#6b3f1d'; ctx.fillRect(-0.45 * r, -0.85 * r, 0.9 * r, 1.7 * r);
      ctx.strokeStyle = '#3d220e'; ctx.lineWidth = Math.max(1, s / 30); ctx.strokeRect(-0.45 * r, -0.85 * r, 0.9 * r, 1.7 * r);
      ctx.fillStyle = '#d4a017'; ctx.beginPath(); ctx.arc(0.25 * r, 0, r * 0.08, 0, Math.PI * 2); ctx.fill();
      break;
    case 'chest':
      shadow(); ctx.fillStyle = '#8b5a2b'; ctx.fillRect(-0.6 * r, -0.4 * r, 1.2 * r, 0.8 * r);
      ctx.fillStyle = '#d4a017'; ctx.fillRect(-0.6 * r, -0.08 * r, 1.2 * r, 0.12 * r); ctx.fillRect(-0.08 * r, -0.15 * r, 0.16 * r, 0.25 * r);
      break;
    case 'table':
      shadow(); ctx.fillStyle = '#7a4e2a'; ctx.fillRect(-0.75 * r, -0.5 * r, 1.5 * r, r);
      ctx.strokeStyle = '#4a2e18'; ctx.lineWidth = Math.max(1, s / 40); ctx.strokeRect(-0.75 * r, -0.5 * r, 1.5 * r, r);
      break;
    case 'pillar':
      shadow(); ctx.fillStyle = '#bdbdbd'; ctx.beginPath(); ctx.arc(0, 0, r * 0.6, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#8f8f8f'; ctx.lineWidth = Math.max(1, s / 25); ctx.stroke();
      break;
    case 'statue':
      shadow(); ctx.fillStyle = '#9ca3af'; ctx.fillRect(-0.6 * r, -0.6 * r, 1.2 * r, 1.2 * r);
      ctx.fillStyle = '#d1d5db'; ctx.beginPath(); ctx.arc(0, -0.1 * r, r * 0.3, 0, Math.PI * 2); ctx.fill(); ctx.fillRect(-0.25 * r, 0.1 * r, 0.5 * r, 0.35 * r);
      break;
    case 'campfire':
      ctx.fillStyle = '#57534e'; for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; ctx.beginPath(); ctx.arc(Math.cos(a) * 0.6 * r, Math.sin(a) * 0.6 * r, r * 0.16, 0, Math.PI * 2); ctx.fill(); }
      ctx.fillStyle = '#f97316'; ctx.beginPath(); ctx.arc(0, 0, r * 0.4, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fde047'; ctx.beginPath(); ctx.arc(0, 0.05 * r, r * 0.2, 0, Math.PI * 2); ctx.fill();
      break;
    case 'barrel':
      shadow(); ctx.fillStyle = '#7c4a21'; ctx.beginPath(); ctx.arc(0, 0, r * 0.6, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#3f2a14'; ctx.lineWidth = Math.max(1, s / 25); ctx.beginPath(); ctx.arc(0, 0, r * 0.45, 0, Math.PI * 2); ctx.stroke();
      break;
    case 'stairs':
      for (let i = 0; i < 5; i++) { ctx.fillStyle = i % 2 ? '#7d7d7d' : '#a3a3a3'; ctx.fillRect(-0.8 * r, (-0.8 + i * 0.32) * r, 1.6 * r, 0.32 * r); }
      break;
    case 'bed':
      shadow(); ctx.fillStyle = '#7a4e2a'; ctx.fillRect(-0.5 * r, -0.85 * r, r, 1.7 * r);
      ctx.fillStyle = '#e5e7eb'; ctx.fillRect(-0.4 * r, -0.75 * r, 0.8 * r, 0.35 * r); ctx.fillStyle = '#991b1b'; ctx.fillRect(-0.45 * r, -0.3 * r, 0.9 * r, 1.05 * r);
      break;
  }
  ctx.restore();
}

/** Renders maker data at `cell` px per cell. Returns a canvas. */
export function renderMaker(data: MakerData, cell = 70, opts: { grid?: boolean } = {}): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = data.cols * cell; c.height = data.rows * cell;
  const ctx = c.getContext('2d')!;
  for (let y = 0; y < data.rows; y++) for (let x = 0; x < data.cols; x++) {
    const t = TERRAIN[data.tiles[y * data.cols + x]] ?? TERRAIN.void;
    ctx.fillStyle = t.base; ctx.fillRect(x * cell, y * cell, cell + 1, cell + 1);
    ctx.fillStyle = t.detail;
    const n = 3 + Math.floor(hash(x, y, 1) * 4);
    for (let i = 0; i < n; i++) {
      const px = x * cell + hash(x, y, i + 2) * cell, py = y * cell + hash(x, y, i + 9) * cell;
      ctx.globalAlpha = 0.6; ctx.beginPath(); ctx.arc(px, py, cell * (0.03 + hash(x, y, i + 20) * 0.05), 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
    const key = data.tiles[y * data.cols + x];
    if (key === 'stone' || key === 'wood') {
      ctx.strokeStyle = 'rgba(0,0,0,0.18)'; ctx.lineWidth = 1;
      if (key === 'stone') ctx.strokeRect(x * cell + 0.5, y * cell + 0.5, cell - 1, cell - 1);
      else for (let i = 1; i < 4; i++) { ctx.beginPath(); ctx.moveTo(x * cell, y * cell + (i * cell) / 4); ctx.lineTo((x + 1) * cell, y * cell + (i * cell) / 4); ctx.stroke(); }
    }
  }
  // soften terrain borders
  for (let y = 0; y < data.rows; y++) for (let x = 0; x < data.cols; x++) {
    const k = data.tiles[y * data.cols + x];
    if (x + 1 < data.cols && data.tiles[y * data.cols + x + 1] !== k) { ctx.fillStyle = 'rgba(0,0,0,0.12)'; ctx.fillRect((x + 1) * cell - 2, y * cell, 4, cell); }
    if (y + 1 < data.rows && data.tiles[(y + 1) * data.cols + x] !== k) { ctx.fillStyle = 'rgba(0,0,0,0.12)'; ctx.fillRect(x * cell, (y + 1) * cell - 2, cell, 4); }
  }
  if (opts.grid) {
    ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = 1;
    for (let x = 0; x <= data.cols; x++) { ctx.beginPath(); ctx.moveTo(x * cell + 0.5, 0); ctx.lineTo(x * cell + 0.5, c.height); ctx.stroke(); }
    for (let y = 0; y <= data.rows; y++) { ctx.beginPath(); ctx.moveTo(0, y * cell + 0.5); ctx.lineTo(c.width, y * cell + 0.5); ctx.stroke(); }
  }
  for (const s of data.stamps) drawStamp(ctx, s.kind, (s.x + 0.5) * cell, (s.y + 0.5) * cell, cell);
  ctx.lineCap = 'round';
  for (const w of data.walls) {
    if (w.door) {
      ctx.strokeStyle = '#3d220e'; ctx.lineWidth = Math.max(6, cell / 5);
      if (w.open) ctx.setLineDash([cell / 8, cell / 8]);
      ctx.beginPath(); ctx.moveTo(w.x1 * cell, w.y1 * cell); ctx.lineTo(w.x2 * cell, w.y2 * cell); ctx.stroke();
      ctx.strokeStyle = w.open ? '#a77b4f' : '#8b5a2b'; ctx.lineWidth = Math.max(4, cell / 8);
      ctx.beginPath(); ctx.moveTo(w.x1 * cell, w.y1 * cell); ctx.lineTo(w.x2 * cell, w.y2 * cell); ctx.stroke();
      ctx.setLineDash([]);
      continue;
    }
    ctx.strokeStyle = '#1f1a17'; ctx.lineWidth = Math.max(4, cell / 7);
    ctx.beginPath(); ctx.moveTo(w.x1 * cell, w.y1 * cell); ctx.lineTo(w.x2 * cell, w.y2 * cell); ctx.stroke();
    ctx.strokeStyle = '#57534e'; ctx.lineWidth = Math.max(2, cell / 14);
    ctx.beginPath(); ctx.moveTo(w.x1 * cell, w.y1 * cell); ctx.lineTo(w.x2 * cell, w.y2 * cell); ctx.stroke();
  }
  return c;
}

export function canvasToBlob(c: HTMLCanvasElement): Promise<Blob> {
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Export failed'))), 'image/png'));
}
