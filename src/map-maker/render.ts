// Draws Map Maker data onto a canvas. Shared by the Map Maker, the Battle Map, generators and PNG export.
//
// Pipeline: seamless procedural textures per terrain → terrain layers composited with organic (natural
// ground) or crisp (built floors) edges → shoreline foam and lava glow → ambient occlusion and cast
// shadows → walls and doors → props with shadows → lighting (mood darkness cut by light sources, warm glow).
import type { MakerData } from '../data/types';

export interface TerrainDef { label: string; base: string; organic: boolean; z: number }

export const TERRAIN: Record<string, TerrainDef> = {
  grass: { label: 'Grass', base: '#5b8a3a', organic: true, z: 6 },
  dirt: { label: 'Dirt', base: '#8b6a45', organic: true, z: 5 },
  sand: { label: 'Sand', base: '#d6c08a', organic: true, z: 4 },
  snow: { label: 'Snow', base: '#e8eef2', organic: true, z: 7 },
  swamp: { label: 'Swamp', base: '#4d5a32', organic: true, z: 3 },
  water: { label: 'Water', base: '#3b78a8', organic: true, z: 2 },
  deepwater: { label: 'Deep water', base: '#1f4f7a', organic: true, z: 1 },
  lava: { label: 'Lava', base: '#c2410c', organic: true, z: 2 },
  cave: { label: 'Cave floor', base: '#6b6258', organic: true, z: 8 },
  rockwall: { label: 'Solid rock', base: '#2e2a27', organic: true, z: 12 },
  cobble: { label: 'Cobblestones', base: '#8a857c', organic: false, z: 9 },
  stone: { label: 'Stone floor', base: '#8d8d8d', organic: false, z: 10 },
  wood: { label: 'Wood floor', base: '#9a6b3f', organic: false, z: 11 },
  void: { label: 'Void', base: '#0b0b0d', organic: false, z: 0 },
};

export const STAMPS = ['tree', 'bush', 'rock', 'log', 'mushrooms', 'door', 'chest', 'crate', 'barrel', 'table', 'bed', 'pillar', 'statue', 'altar', 'well', 'stairs', 'bones', 'campfire', 'torch', 'brazier', 'tent'] as const;
export type StampKind = (typeof STAMPS)[number];

export type Mood = NonNullable<MakerData['mood']>;
export const MOODS: { value: Mood; label: string }[] = [
  { value: 'day', label: 'Daylight' }, { value: 'dusk', label: 'Dusk' }, { value: 'night', label: 'Night' }, { value: 'dungeon', label: 'Underground' },
];

export function emptyMaker(cols = 30, rows = 20, fill = 'grass'): MakerData {
  return { cols, rows, tiles: Array(cols * rows).fill(fill), stamps: [], walls: [] };
}

// ---------- noise ----------

const hash3 = (x: number, y: number, k: number) => {
  let h = (x * 374761393 + y * 668265263 + k * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
};
const smooth = (t: number) => t * t * (3 - 2 * t);

/** Seamless value noise: wraps every `period` lattice cells. */
function vnoise(x: number, y: number, period: number, seed: number): number {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const w = (v: number) => ((v % period) + period) % period;
  const a = hash3(w(xi), w(yi), seed), b = hash3(w(xi + 1), w(yi), seed), c = hash3(w(xi), w(yi + 1), seed), d = hash3(w(xi + 1), w(yi + 1), seed);
  const u = smooth(xf), v = smooth(yf);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function fbm(x: number, y: number, period: number, seed: number, oct = 4): number {
  let s = 0, amp = 0.5, f = 1, norm = 0;
  for (let i = 0; i < oct; i++) { s += amp * vnoise(x * f, y * f, period * f, seed + i * 17); norm += amp; amp *= 0.5; f *= 2; }
  return s / norm;
}

const hex = (h: string): [number, number, number] => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const mix = (a: number[], b: number[], t: number) => a.map((v, i) => v + (b[i] - v) * t);

function canvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h));
  return c;
}

// ---------- seamless terrain textures (4 × 4 cells, aligned to the grid) ----------

const texCache = new Map<string, HTMLCanvasElement>();

function noiseFill(ctx: CanvasRenderingContext2D, S: number, cell: number, stops: [number, string][], freq: number, seed: number, oct = 4, contrast = 1) {
  const img = ctx.createImageData(S, S);
  const cols = stops.map(([t, c]) => [t, ...hex(c)] as number[]);
  const period = Math.max(1, Math.round(freq * 4));
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    let n = fbm((x / S) * period, (y / S) * period, period, seed, oct);
    n = Math.min(1, Math.max(0, 0.5 + (n - 0.5) * contrast));
    let i = 0;
    while (i < cols.length - 2 && n > cols[i + 1][0]) i++;
    const a = cols[i], b = cols[i + 1];
    const t = Math.min(1, Math.max(0, (n - a[0]) / Math.max(1e-6, b[0] - a[0])));
    const c = mix(a.slice(1), b.slice(1), t);
    const o = (y * S + x) * 4;
    img.data[o] = c[0]; img.data[o + 1] = c[1]; img.data[o + 2] = c[2]; img.data[o + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  void cell;
}

function speckle(ctx: CanvasRenderingContext2D, S: number, n: number, seed: number, colors: string[], rMin: number, rMax: number, alpha = 0.6) {
  for (let i = 0; i < n; i++) {
    const x = hash3(i, 1, seed) * S, y = hash3(i, 2, seed) * S, r = rMin + hash3(i, 3, seed) * (rMax - rMin);
    ctx.globalAlpha = alpha * (0.5 + hash3(i, 4, seed) * 0.5);
    ctx.fillStyle = colors[Math.floor(hash3(i, 5, seed) * colors.length)];
    for (const [dx, dy] of [[0, 0], [S, 0], [0, S], [-S, 0], [0, -S]]) { ctx.beginPath(); ctx.ellipse(x + dx, y + dy, r, r * (0.6 + hash3(i, 6, seed) * 0.4), hash3(i, 7, seed) * 3, 0, Math.PI * 2); ctx.fill(); }
  }
  ctx.globalAlpha = 1;
}

function texture(key: string, cell: number): HTMLCanvasElement {
  const id = `${key}@${cell}`;
  const hit = texCache.get(id);
  if (hit) return hit;
  const S = cell * 4;
  const c = canvas(S, S);
  const ctx = c.getContext('2d')!;
  const seed = key.length * 31 + key.charCodeAt(0);
  switch (key) {
    case 'grass': {
      noiseFill(ctx, S, cell, [[0, '#3f6b28'], [0.45, '#55843a'], [0.7, '#6a9a45'], [1, '#86ad5a']], 3, seed, 5, 1.6);
      ctx.lineCap = 'round';
      for (let i = 0; i < S * S / 90; i++) {
        const x = hash3(i, 11, seed) * S, y = hash3(i, 12, seed) * S, len = cell * (0.05 + hash3(i, 13, seed) * 0.08), a = -Math.PI / 2 + (hash3(i, 14, seed) - 0.5) * 0.9;
        ctx.strokeStyle = hash3(i, 15, seed) > 0.5 ? 'rgba(150,190,95,.55)' : 'rgba(40,70,25,.45)';
        ctx.lineWidth = Math.max(0.6, cell / 70);
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len); ctx.stroke();
      }
      speckle(ctx, S, 10, seed + 3, ['#d9d27a', '#e8e8e8', '#c98ad1'], cell * 0.02, cell * 0.035, 0.8);
      break;
    }
    case 'dirt':
      noiseFill(ctx, S, cell, [[0, '#6e5236'], [0.5, '#8b6a45'], [1, '#a5845a']], 4, seed, 5, 1.5);
      speckle(ctx, S, S / 6, seed, ['#5d4430', '#a38a6a', '#7b6a5a'], cell * 0.02, cell * 0.06, 0.7);
      break;
    case 'sand': {
      noiseFill(ctx, S, cell, [[0, '#c7ac72'], [0.5, '#d9c18c'], [1, '#e9d6a6']], 3, seed, 4, 1.3);
      ctx.strokeStyle = 'rgba(160,130,80,.25)'; ctx.lineWidth = Math.max(1, cell / 40);
      for (let k = 0; k < 10; k++) { ctx.beginPath(); for (let x = 0; x <= S; x += 4) { const y = (k / 10) * S + Math.sin((x / S) * Math.PI * 4 + k) * cell * 0.12; if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); } ctx.stroke(); }
      break;
    }
    case 'snow':
      noiseFill(ctx, S, cell, [[0, '#cfdbe6'], [0.5, '#e6eef4'], [1, '#fbfdff']], 3, seed, 4, 1.4);
      speckle(ctx, S, S / 4, seed, ['#ffffff'], cell * 0.01, cell * 0.025, 0.9);
      break;
    case 'swamp':
      noiseFill(ctx, S, cell, [[0, '#2e3a22'], [0.45, '#3f4d2c'], [0.6, '#56653a'], [1, '#6f7d45']], 3, seed, 5, 1.8);
      speckle(ctx, S, S / 10, seed, ['#7d9a3e', '#5f7a2e'], cell * 0.04, cell * 0.09, 0.75);
      break;
    case 'water':
    case 'deepwater': {
      const deep = key === 'deepwater';
      noiseFill(ctx, S, cell, deep ? [[0, '#123352'], [0.5, '#1d4a72'], [1, '#2a5e8a']] : [[0, '#2c6694'], [0.5, '#3b7fb0'], [1, '#5598c6']], 2, seed, 4, 1.3);
      ctx.strokeStyle = deep ? 'rgba(140,190,230,.18)' : 'rgba(200,235,255,.28)'; ctx.lineWidth = Math.max(1, cell / 45);
      for (let i = 0; i < 26; i++) {
        const x = hash3(i, 21, seed) * S, y = hash3(i, 22, seed) * S, w = cell * (0.2 + hash3(i, 23, seed) * 0.4);
        ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + w / 2, y - cell * 0.05, x + w, y); ctx.stroke();
      }
      break;
    }
    case 'lava': {
      noiseFill(ctx, S, cell, [[0, '#2a0f08'], [0.42, '#4a1a0c'], [0.5, '#c2410c'], [0.65, '#f07a18'], [1, '#ffd54a']], 3, seed, 5, 2.2);
      break;
    }
    case 'cave':
      noiseFill(ctx, S, cell, [[0, '#4a443e'], [0.5, '#655c52'], [1, '#7e7468']], 4, seed, 5, 1.6);
      speckle(ctx, S, S / 5, seed, ['#3a3530', '#8a8074'], cell * 0.02, cell * 0.07, 0.6);
      break;
    case 'rockwall':
      noiseFill(ctx, S, cell, [[0, '#1d1a18'], [0.5, '#302b27'], [0.75, '#433c36'], [1, '#5a524a']], 5, seed, 5, 2);
      break;
    case 'cobble': {
      noiseFill(ctx, S, cell, [[0, '#4a4640'], [1, '#5e5951']], 4, seed, 3, 1);
      const n = 3;
      for (let gy = 0; gy < 4 * n; gy++) for (let gx = 0; gx < 4 * n; gx++) {
        const s = cell / n, off = (gy % 2) * s * 0.5;
        const x = gx * s + off + s * 0.5, y = gy * s + s * 0.5, j = hash3(gx, gy, seed);
        const g = ctx.createRadialGradient(x - s * 0.15, y - s * 0.2, s * 0.05, x, y, s * 0.55);
        const t = 120 + Math.floor(j * 40);
        g.addColorStop(0, `rgb(${t + 25},${t + 20},${t + 12})`); g.addColorStop(1, `rgb(${t - 30},${t - 32},${t - 36})`);
        ctx.fillStyle = g;
        for (const dx of [0, -S]) { ctx.beginPath(); ctx.ellipse(x + dx, y, s * 0.44, s * 0.4, j * 3, 0, Math.PI * 2); ctx.fill(); }
      }
      break;
    }
    case 'stone': {
      noiseFill(ctx, S, cell, [[0, '#3c3b39'], [1, '#4b4a47']], 4, seed, 3, 1);
      for (let gy = 0; gy < 4; gy++) for (let gx = 0; gx < 4; gx++) {
        const j = hash3(gx, gy, seed), t = 128 + Math.floor(j * 34), inset = cell * 0.045;
        const x = gx * cell + inset, y = gy * cell + inset, w = cell - inset * 2, r = cell * 0.08;
        const g = ctx.createLinearGradient(x, y, x + w, y + w);
        g.addColorStop(0, `rgb(${t + 18},${t + 16},${t + 12})`); g.addColorStop(1, `rgb(${t - 18},${t - 19},${t - 22})`);
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.roundRect(x, y, w, w, r); ctx.fill();
        // wear and cracks
        ctx.globalAlpha = 0.25; ctx.strokeStyle = '#2b2a28'; ctx.lineWidth = Math.max(0.7, cell / 90);
        if (j > 0.55) { ctx.beginPath(); ctx.moveTo(x + w * 0.2, y + w * j); ctx.lineTo(x + w * 0.5, y + w * 0.55); ctx.lineTo(x + w * 0.85, y + w * (1 - j)); ctx.stroke(); }
        ctx.globalAlpha = 1;
      }
      const over = ctx.getImageData(0, 0, S, S);
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const o = (y * S + x) * 4, n = (fbm((x / S) * 12, (y / S) * 12, 12, seed + 9, 3) - 0.5) * 36; over.data[o] += n; over.data[o + 1] += n; over.data[o + 2] += n; }
      ctx.putImageData(over, 0, 0);
      break;
    }
    case 'wood': {
      const planks = 4;
      for (let gy = 0; gy < 4 * planks; gy++) {
        const h = cell / planks, y = gy * h, shift = hash3(gy, 0, seed) * cell * 2;
        for (let seg = -1; seg < 4; seg++) {
          const x = seg * cell * 1.5 + shift, w = cell * 1.5, j = hash3(gy, seg + 5, seed);
          const base = mix(hex('#8a5a32'), hex('#b07a48'), j);
          ctx.fillStyle = `rgb(${base.map(Math.round).join(',')})`;
          for (const dx of [0, S, -S]) ctx.fillRect(x + dx, y, w, h);
          ctx.strokeStyle = 'rgba(60,35,18,.55)'; ctx.lineWidth = Math.max(1, cell / 60);
          for (const dx of [0, S, -S]) { ctx.beginPath(); ctx.moveTo(x + dx, y); ctx.lineTo(x + dx, y + h); ctx.stroke(); }
        }
        ctx.fillStyle = 'rgba(40,22,10,.6)'; ctx.fillRect(0, y + h - Math.max(1, cell / 55), S, Math.max(1, cell / 55));
      }
      const grain = ctx.getImageData(0, 0, S, S);
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
        const o = (y * S + x) * 4;
        const n = Math.sin((x / S) * 40 + fbm((x / S) * 4, (y / S) * 40, 4, seed + 5, 3) * 9) * 9 + (fbm((x / S) * 8, (y / S) * 8, 8, seed + 2, 2) - 0.5) * 20;
        grain.data[o] += n; grain.data[o + 1] += n * 0.8; grain.data[o + 2] += n * 0.6;
      }
      ctx.putImageData(grain, 0, 0);
      break;
    }
    default:
      ctx.fillStyle = TERRAIN[key]?.base ?? '#0b0b0d'; ctx.fillRect(0, 0, S, S);
      speckle(ctx, S, 30, seed, ['#18181c'], cell * 0.02, cell * 0.05, 0.6);
  }
  texCache.set(id, c);
  return c;
}

// ---------- organic terrain masks ----------

const RES = 8; // mask samples per cell

/** Alpha mask for one terrain: bilinear field of cell membership, roughened by noise, then sharpened. */
function terrainMask(data: MakerData, key: string, organic: boolean, seed: number, band?: [number, number]): HTMLCanvasElement {
  // liquids spread a little further so diagonal streams stay joined
  const thr = ['water', 'deepwater', 'swamp', 'lava'].includes(key) ? 0.34 : 0.44;
  const W = data.cols * RES, H = data.rows * RES;
  const c = canvas(W, H);
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(W, H);
  const at = (x: number, y: number) => {
    const cx = Math.min(data.cols - 1, Math.max(0, x)), cy = Math.min(data.rows - 1, Math.max(0, y));
    return data.tiles[cy * data.cols + cx] === key ? 1 : 0;
  };
  for (let py = 0; py < H; py++) {
    for (let px = 0; px < W; px++) {
      const gx = (px + 0.5) / RES - 0.5, gy = (py + 0.5) / RES - 0.5;
      let a: number;
      if (!organic) a = at(Math.floor(gx + 0.5), Math.floor(gy + 0.5));
      else {
        const x0 = Math.floor(gx), y0 = Math.floor(gy), fx = gx - x0, fy = gy - y0;
        const f = at(x0, y0) * (1 - fx) * (1 - fy) + at(x0 + 1, y0) * fx * (1 - fy) + at(x0, y0 + 1) * (1 - fx) * fy + at(x0 + 1, y0 + 1) * fx * fy;
        const n = fbm(px / RES * 0.9, py / RES * 0.9, 4096, seed, 3) - 0.5;
        const v = f + n * 0.55;
        if (band) a = v > band[0] && v < band[1] ? 1 - Math.abs((v - (band[0] + band[1]) / 2) / ((band[1] - band[0]) / 2)) : 0;
        else a = Math.min(1, Math.max(0, (v - thr) / 0.12));
      }
      img.data[(py * W + px) * 4 + 3] = Math.round(a * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

function maskedLayer(mask: HTMLCanvasElement, fill: CanvasImageSource | string, w: number, h: number): HTMLCanvasElement {
  const c = canvas(w, h);
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(mask, 0, 0, w, h);
  ctx.globalCompositeOperation = 'source-in';
  if (typeof fill === 'string') ctx.fillStyle = fill;
  else ctx.fillStyle = ctx.createPattern(fill, 'repeat')!;
  ctx.fillRect(0, 0, w, h);
  return c;
}

// ---------- props ----------

const LIGHT_DIR = { x: 0.14, y: 0.2 }; // shadows fall down-right

function shadowBlob(ctx: CanvasRenderingContext2D, r: number, sx = 0.85, sy = 0.75) {
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.filter = `blur(${Math.max(1, r * 0.12)}px)`;
  ctx.beginPath(); ctx.ellipse(r * LIGHT_DIR.x * 2, r * LIGHT_DIR.y * 2, r * sx, r * sy, 0, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function radial(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, inner: string, outer: string) {
  const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.05, x, y, r);
  g.addColorStop(0, inner); g.addColorStop(1, outer);
  return g;
}

export function drawStamp(ctx: CanvasRenderingContext2D, kind: string, cx: number, cy: number, s: number) {
  ctx.save();
  ctx.translate(cx, cy);
  const r = s / 2;
  const lw = Math.max(1, s / 40);
  switch (kind) {
    case 'tree': {
      shadowBlob(ctx, r * 1.05, 1, 0.9);
      ctx.fillStyle = '#4a3018'; ctx.beginPath(); ctx.arc(0, 0, r * 0.14, 0, Math.PI * 2); ctx.fill();
      const blobs: [number, number, number][] = [[-0.35, 0.1, 0.55], [0.35, 0.15, 0.55], [0, -0.3, 0.55], [0.05, 0.35, 0.5], [0, 0, 0.6]];
      for (const [dx, dy, rr] of blobs) { ctx.fillStyle = radial(ctx, dx * r, dy * r, rr * r, '#5f9a3c', '#24481a'); ctx.beginPath(); ctx.arc(dx * r, dy * r, rr * r, 0, Math.PI * 2); ctx.fill(); }
      for (const [dx, dy, rr] of [[-0.2, -0.25, 0.22], [0.2, -0.05, 0.18], [-0.05, 0.15, 0.15]] as [number, number, number][]) { ctx.fillStyle = 'rgba(160,210,110,.35)'; ctx.beginPath(); ctx.arc(dx * r, dy * r, rr * r, 0, Math.PI * 2); ctx.fill(); }
      break;
    }
    case 'bush':
      shadowBlob(ctx, r * 0.7);
      for (const [dx, dy] of [[-0.3, 0.05], [0.3, 0.1], [0, -0.25], [0.02, 0.28]]) { ctx.fillStyle = radial(ctx, dx * r, dy * r, r * 0.38, '#7ab04a', '#2f5a1f'); ctx.beginPath(); ctx.arc(dx * r, dy * r, r * 0.38, 0, Math.PI * 2); ctx.fill(); }
      ctx.fillStyle = '#c94a4a'; for (const [dx, dy] of [[-0.25, -0.1], [0.2, 0.2], [0.1, -0.3]]) { ctx.beginPath(); ctx.arc(dx * r, dy * r, r * 0.05, 0, Math.PI * 2); ctx.fill(); }
      break;
    case 'rock': {
      shadowBlob(ctx, r * 0.8);
      const pts = [[-0.7, 0.2], [-0.45, -0.5], [0.25, -0.65], [0.75, -0.05], [0.4, 0.6], [-0.4, 0.58]];
      ctx.fillStyle = radial(ctx, 0, 0, r * 0.8, '#9a958e', '#4a4744');
      ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x * r, y * r) : ctx.moveTo(x * r, y * r))); ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.16)'; ctx.beginPath(); ctx.moveTo(-0.45 * r, -0.5 * r); ctx.lineTo(0.25 * r, -0.65 * r); ctx.lineTo(0.05 * r, -0.05 * r); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = lw; ctx.beginPath(); ctx.moveTo(0.05 * r, -0.05 * r); ctx.lineTo(0.4 * r, 0.6 * r); ctx.stroke();
      break;
    }
    case 'log':
      ctx.rotate(-0.4); shadowBlob(ctx, r * 0.85, 1, 0.35);
      ctx.fillStyle = '#6b4424'; ctx.beginPath(); ctx.roundRect(-r * 0.85, -r * 0.2, r * 1.7, r * 0.4, r * 0.18); ctx.fill();
      ctx.strokeStyle = 'rgba(40,22,10,.5)'; ctx.lineWidth = lw; for (const y of [-0.08, 0.06]) { ctx.beginPath(); ctx.moveTo(-r * 0.7, y * r); ctx.lineTo(r * 0.6, y * r); ctx.stroke(); }
      ctx.fillStyle = '#b08850'; ctx.beginPath(); ctx.ellipse(r * 0.85, 0, r * 0.1, r * 0.2, 0, 0, Math.PI * 2); ctx.fill();
      break;
    case 'mushrooms':
      for (const [dx, dy, rr] of [[-0.25, 0.1, 0.22], [0.2, -0.15, 0.18], [0.15, 0.3, 0.14]] as [number, number, number][]) {
        ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.beginPath(); ctx.ellipse(dx * r + rr * r * 0.2, dy * r + rr * r * 0.3, rr * r, rr * r * 0.8, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = radial(ctx, dx * r, dy * r, rr * r, '#e6584c', '#8e1e1a'); ctx.beginPath(); ctx.arc(dx * r, dy * r, rr * r, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#f5ede0'; ctx.beginPath(); ctx.arc(dx * r - rr * r * 0.3, dy * r - rr * r * 0.2, rr * r * 0.18, 0, Math.PI * 2); ctx.fill();
      }
      break;
    case 'door':
      ctx.fillStyle = '#3d220e'; ctx.fillRect(-0.5 * r, -0.9 * r, r, 1.8 * r);
      ctx.fillStyle = '#7a4a24'; ctx.fillRect(-0.42 * r, -0.82 * r, 0.84 * r, 1.64 * r);
      ctx.strokeStyle = 'rgba(40,22,10,.6)'; ctx.lineWidth = lw; for (const x of [-0.14, 0.14]) { ctx.beginPath(); ctx.moveTo(x * r, -0.82 * r); ctx.lineTo(x * r, 0.82 * r); ctx.stroke(); }
      ctx.fillStyle = '#d4a017'; ctx.beginPath(); ctx.arc(0.26 * r, 0, r * 0.07, 0, Math.PI * 2); ctx.fill();
      break;
    case 'chest':
      shadowBlob(ctx, r * 0.65, 1, 0.7);
      ctx.fillStyle = '#7a4a24'; ctx.beginPath(); ctx.roundRect(-0.6 * r, -0.42 * r, 1.2 * r, 0.84 * r, r * 0.08); ctx.fill();
      ctx.fillStyle = '#93602f'; ctx.fillRect(-0.6 * r, -0.42 * r, 1.2 * r, 0.3 * r);
      ctx.fillStyle = '#c9a24a'; ctx.fillRect(-0.6 * r, -0.14 * r, 1.2 * r, 0.08 * r); for (const x of [-0.45, 0.37]) ctx.fillRect(x * r, -0.42 * r, 0.08 * r, 0.84 * r);
      ctx.fillStyle = '#e7c35a'; ctx.fillRect(-0.07 * r, -0.16 * r, 0.14 * r, 0.2 * r);
      break;
    case 'crate':
      shadowBlob(ctx, r * 0.65, 0.9, 0.9);
      ctx.fillStyle = '#a0763f'; ctx.fillRect(-0.55 * r, -0.55 * r, 1.1 * r, 1.1 * r);
      ctx.strokeStyle = '#5e4020'; ctx.lineWidth = Math.max(1.5, s / 22); ctx.strokeRect(-0.55 * r, -0.55 * r, 1.1 * r, 1.1 * r);
      ctx.beginPath(); ctx.moveTo(-0.55 * r, -0.55 * r); ctx.lineTo(0.55 * r, 0.55 * r); ctx.moveTo(0.55 * r, -0.55 * r); ctx.lineTo(-0.55 * r, 0.55 * r); ctx.stroke();
      break;
    case 'barrel':
      shadowBlob(ctx, r * 0.62);
      ctx.fillStyle = radial(ctx, 0, 0, r * 0.6, '#9a6334', '#4e2e14'); ctx.beginPath(); ctx.arc(0, 0, r * 0.6, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#2f2a26'; ctx.lineWidth = Math.max(1.5, s / 28); for (const rr of [0.58, 0.38]) { ctx.beginPath(); ctx.arc(0, 0, r * rr, 0, Math.PI * 2); ctx.stroke(); }
      break;
    case 'table':
      shadowBlob(ctx, r * 0.85, 1, 0.65);
      ctx.fillStyle = '#7a4e2a'; ctx.beginPath(); ctx.roundRect(-0.8 * r, -0.52 * r, 1.6 * r, 1.04 * r, r * 0.08); ctx.fill();
      ctx.strokeStyle = 'rgba(40,22,10,.45)'; ctx.lineWidth = lw; for (const y of [-0.17, 0.17]) { ctx.beginPath(); ctx.moveTo(-0.8 * r, y * r); ctx.lineTo(0.8 * r, y * r); ctx.stroke(); }
      ctx.fillStyle = '#d9d3c4'; ctx.beginPath(); ctx.arc(-0.35 * r, 0, r * 0.12, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = '#8a6a3a'; ctx.beginPath(); ctx.arc(0.35 * r, 0.05 * r, r * 0.1, 0, Math.PI * 2); ctx.fill();
      break;
    case 'bed':
      shadowBlob(ctx, r * 0.75, 0.7, 1);
      ctx.fillStyle = '#6b4424'; ctx.fillRect(-0.5 * r, -0.9 * r, r, 1.8 * r);
      ctx.fillStyle = '#e8e2d4'; ctx.fillRect(-0.42 * r, -0.82 * r, 0.84 * r, 0.36 * r);
      ctx.fillStyle = '#7c2420'; ctx.fillRect(-0.45 * r, -0.35 * r, 0.9 * r, 1.18 * r);
      ctx.fillStyle = 'rgba(255,255,255,.12)'; ctx.fillRect(-0.45 * r, -0.35 * r, 0.9 * r, 0.12 * r);
      break;
    case 'pillar':
      shadowBlob(ctx, r * 0.65);
      ctx.fillStyle = '#6e6a64'; ctx.beginPath(); ctx.arc(0, 0, r * 0.64, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = radial(ctx, 0, 0, r * 0.52, '#d6d1c8', '#8a857d'); ctx.beginPath(); ctx.arc(0, 0, r * 0.52, 0, Math.PI * 2); ctx.fill();
      break;
    case 'statue':
      shadowBlob(ctx, r * 0.7);
      ctx.fillStyle = '#7d7a74'; ctx.fillRect(-0.62 * r, -0.62 * r, 1.24 * r, 1.24 * r);
      ctx.fillStyle = radial(ctx, 0, -0.08 * r, r * 0.42, '#d8d4cc', '#8e8a82'); ctx.beginPath(); ctx.arc(0, -0.08 * r, r * 0.32, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(0, 0.3 * r, r * 0.3, r * 0.18, 0, 0, Math.PI * 2); ctx.fill();
      break;
    case 'altar':
      shadowBlob(ctx, r * 0.8, 1, 0.6);
      ctx.fillStyle = '#5c5852'; ctx.fillRect(-0.8 * r, -0.45 * r, 1.6 * r, 0.9 * r);
      ctx.fillStyle = '#8f8a82'; ctx.fillRect(-0.72 * r, -0.38 * r, 1.44 * r, 0.76 * r);
      ctx.fillStyle = '#6b1f1a'; ctx.fillRect(-0.25 * r, -0.38 * r, 0.5 * r, 0.76 * r);
      for (const x of [-0.55, 0.55]) { ctx.fillStyle = '#efe4c8'; ctx.fillRect(x * r - r * 0.05, -0.1 * r, r * 0.1, r * 0.2); }
      break;
    case 'well':
      shadowBlob(ctx, r * 0.8);
      ctx.fillStyle = radial(ctx, 0, 0, r * 0.8, '#a39d94', '#5e5a54'); ctx.beginPath(); ctx.arc(0, 0, r * 0.78, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = radial(ctx, 0, 0, r * 0.5, '#1f4a6e', '#081a2a'); ctx.beginPath(); ctx.arc(0, 0, r * 0.5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#4a3018'; ctx.lineWidth = Math.max(2, s / 18); ctx.beginPath(); ctx.moveTo(-0.8 * r, 0); ctx.lineTo(0.8 * r, 0); ctx.stroke();
      break;
    case 'stairs':
      for (let i = 0; i < 6; i++) { const t = i / 5; ctx.fillStyle = `rgb(${Math.round(150 - t * 70)},${Math.round(146 - t * 70)},${Math.round(140 - t * 70)})`; ctx.fillRect(-0.85 * r, (-0.85 + i * 0.283) * r, 1.7 * r, 0.283 * r); }
      ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = lw; for (let i = 1; i < 6; i++) { ctx.beginPath(); ctx.moveTo(-0.85 * r, (-0.85 + i * 0.283) * r); ctx.lineTo(0.85 * r, (-0.85 + i * 0.283) * r); ctx.stroke(); }
      break;
    case 'bones':
      ctx.strokeStyle = '#e8e0cc'; ctx.lineCap = 'round'; ctx.lineWidth = Math.max(2, s / 16);
      for (const [a, x, y] of [[0.5, -0.1, 0.1], [-0.8, 0.2, -0.1], [1.8, 0.05, 0.3]] as [number, number, number][]) { ctx.save(); ctx.translate(x * r, y * r); ctx.rotate(a); ctx.beginPath(); ctx.moveTo(-0.35 * r, 0); ctx.lineTo(0.35 * r, 0); ctx.stroke(); ctx.restore(); }
      ctx.fillStyle = '#efe7d4'; ctx.beginPath(); ctx.arc(-0.35 * r, -0.3 * r, r * 0.2, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#2a2622'; for (const dx of [-0.42, -0.28]) { ctx.beginPath(); ctx.arc(dx * r, -0.32 * r, r * 0.045, 0, Math.PI * 2); ctx.fill(); }
      break;
    case 'campfire': {
      ctx.fillStyle = '#4a4440';
      for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2; ctx.fillStyle = radial(ctx, Math.cos(a) * 0.6 * r, Math.sin(a) * 0.6 * r, r * 0.17, '#8a847c', '#3c3834'); ctx.beginPath(); ctx.arc(Math.cos(a) * 0.6 * r, Math.sin(a) * 0.6 * r, r * 0.17, 0, Math.PI * 2); ctx.fill(); }
      ctx.strokeStyle = '#3a2412'; ctx.lineWidth = Math.max(2, s / 14); ctx.beginPath(); ctx.moveTo(-0.35 * r, -0.2 * r); ctx.lineTo(0.35 * r, 0.2 * r); ctx.moveTo(-0.3 * r, 0.25 * r); ctx.lineTo(0.3 * r, -0.25 * r); ctx.stroke();
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 0.42); g.addColorStop(0, '#fff3b0'); g.addColorStop(0.4, '#ffb22e'); g.addColorStop(1, 'rgba(230,80,20,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, r * 0.42, 0, Math.PI * 2); ctx.fill();
      break;
    }
    case 'torch': {
      ctx.fillStyle = '#3a2412'; ctx.fillRect(-r * 0.07, -r * 0.1, r * 0.14, r * 0.55);
      const g = ctx.createRadialGradient(0, -r * 0.18, 0, 0, -r * 0.18, r * 0.3); g.addColorStop(0, '#fff6c0'); g.addColorStop(0.5, '#ffa52a'); g.addColorStop(1, 'rgba(230,80,20,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, -r * 0.18, r * 0.3, 0, Math.PI * 2); ctx.fill();
      break;
    }
    case 'tent': {
      shadowBlob(ctx, r * 0.9, 1, 0.8);
      ctx.fillStyle = '#8a7350'; ctx.beginPath(); ctx.moveTo(-0.85 * r, 0.7 * r); ctx.lineTo(0, -0.8 * r); ctx.lineTo(0, 0.7 * r); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#b39a6c'; ctx.beginPath(); ctx.moveTo(0.85 * r, 0.7 * r); ctx.lineTo(0, -0.8 * r); ctx.lineTo(0, 0.7 * r); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#5a4630'; ctx.lineWidth = lw; ctx.beginPath(); ctx.moveTo(0, -0.8 * r); ctx.lineTo(0, 0.7 * r); ctx.stroke();
      ctx.fillStyle = '#2a2016'; ctx.beginPath(); ctx.moveTo(-0.18 * r, 0.7 * r); ctx.lineTo(0, 0.25 * r); ctx.lineTo(0.18 * r, 0.7 * r); ctx.closePath(); ctx.fill();
      break;
    }
    case 'brazier': {
      shadowBlob(ctx, r * 0.6);
      ctx.fillStyle = radial(ctx, 0, 0, r * 0.55, '#6d6a66', '#2b2927'); ctx.beginPath(); ctx.arc(0, 0, r * 0.55, 0, Math.PI * 2); ctx.fill();
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 0.42); g.addColorStop(0, '#fff0a0'); g.addColorStop(0.5, '#ff8a1f'); g.addColorStop(1, '#5a1a08');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, r * 0.42, 0, Math.PI * 2); ctx.fill();
      break;
    }
  }
  ctx.restore();
}

/** Light sources a map gives off: [x, y, radius in cells, warmth]. */
function lightsOf(data: MakerData): [number, number, number, string][] {
  const out: [number, number, number, string][] = [];
  for (const s of data.stamps) {
    if (s.kind === 'campfire') out.push([s.x + 0.5, s.y + 0.5, 6, '255,170,70']);
    else if (s.kind === 'torch') out.push([s.x + 0.5, s.y + 0.4, 4, '255,180,90']);
    else if (s.kind === 'brazier') out.push([s.x + 0.5, s.y + 0.5, 5, '255,160,60']);
  }
  // lava glows; sample sparsely so a big lake doesn't add hundreds of lights
  for (let y = 0; y < data.rows; y += 2) for (let x = 0; x < data.cols; x += 2) if (data.tiles[y * data.cols + x] === 'lava') out.push([x + 0.5, y + 0.5, 3.5, '255,110,40']);
  return out;
}

const MOOD_DARK: Record<Mood, { dark: number; tint: string | null }> = {
  day: { dark: 0, tint: null },
  dusk: { dark: 0.25, tint: 'rgba(235,170,190,0.9)' },
  night: { dark: 0.6, tint: 'rgba(150,170,230,0.9)' },
  dungeon: { dark: 0.68, tint: 'rgba(200,190,180,0.9)' },
};

export interface RenderOptions { grid?: boolean; quality?: 'fast' | 'full' }

/** Renders maker data at `cell` px per cell. Returns a canvas. */
export function renderMaker(data: MakerData, cell = 70, opts: RenderOptions = {}): HTMLCanvasElement {
  const W = data.cols * cell, H = data.rows * cell;
  const out = canvas(W, H);
  const ctx = out.getContext('2d')!;
  const full = opts.quality !== 'fast';
  const seed = (data.seed ?? 7) | 0;

  // 1. terrain layers, lowest first
  const present = [...new Set(data.tiles)].filter((k) => TERRAIN[k]).sort((a, b) => TERRAIN[a].z - TERRAIN[b].z);
  const counts = new Map<string, number>(); for (const t of data.tiles) counts.set(t, (counts.get(t) ?? 0) + 1);
  const base = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'grass';
  ctx.fillStyle = ctx.createPattern(texture(TERRAIN[base] ? base : 'void', cell), 'repeat')!;
  ctx.fillRect(0, 0, W, H);
  for (const key of present) {
    if (key === base && present.indexOf(key) === 0) continue;
    const def = TERRAIN[key];
    const mask = terrainMask(data, key, def.organic && full, seed + def.z * 101);
    const layer = maskedLayer(mask, texture(key, cell), W, H);
    if (key === 'rockwall' && full) {
      // rock casts a soft shadow onto the floor beside it
      ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.75)'; ctx.shadowBlur = cell * 0.45; ctx.shadowOffsetX = cell * 0.08; ctx.shadowOffsetY = cell * 0.12;
      ctx.drawImage(layer, 0, 0); ctx.restore();
    } else if (!def.organic && full && key !== 'void') {
      ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.35)'; ctx.shadowBlur = cell * 0.12;
      ctx.drawImage(layer, 0, 0); ctx.restore();
    } else ctx.drawImage(layer, 0, 0);
    if (full && (key === 'water' || key === 'deepwater' || key === 'swamp')) {
      const foam = terrainMask(data, key, true, seed + def.z * 101, [0.3, 0.5]);
      const f = maskedLayer(foam, key === 'swamp' ? 'rgba(160,180,90,.5)' : 'rgba(235,248,255,.55)', W, H);
      ctx.drawImage(f, 0, 0);
    }
    if (full && key === 'lava') {
      const rim = terrainMask(data, key, true, seed + 5, [0.22, 0.52]);
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.drawImage(maskedLayer(rim, 'rgba(255,120,30,.55)', W, H), 0, 0); ctx.restore();
    }
    if (full && key === 'rockwall') {
      // bevel: a bright rim on the lit edge of the rock
      const rim = terrainMask(data, key, true, seed + def.z * 101, [0.4, 0.52]);
      ctx.save(); ctx.globalAlpha = 0.5; ctx.drawImage(maskedLayer(rim, '#7a7068', W, H), -cell * 0.03, -cell * 0.04); ctx.restore();
    }
  }

  // large, soft light-and-shade patches so repeating textures don't read as tiles
  if (full) {
    const lw = data.cols * 2, lh = data.rows * 2;
    const low = canvas(lw, lh), lc = low.getContext('2d')!, img = lc.createImageData(lw, lh);
    for (let y = 0; y < lh; y++) for (let x = 0; x < lw; x++) {
      const n = fbm(x / 6, y / 6, 4096, seed + 77, 3), o = (y * lw + x) * 4, v = n > 0.5 ? 255 : 0;
      img.data[o] = v; img.data[o + 1] = v; img.data[o + 2] = v; img.data[o + 3] = Math.round(Math.abs(n - 0.5) * 2 * 60);
    }
    lc.putImageData(img, 0, 0);
    ctx.save(); ctx.globalCompositeOperation = 'soft-light'; ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'; ctx.drawImage(low, 0, 0, W, H); ctx.restore();
  }

  // 2. grid
  if (opts.grid) {
    ctx.strokeStyle = 'rgba(0,0,0,0.22)'; ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 0; x <= data.cols; x++) { ctx.moveTo(x * cell + 0.5, 0); ctx.lineTo(x * cell + 0.5, H); }
    for (let y = 0; y <= data.rows; y++) { ctx.moveTo(0, y * cell + 0.5); ctx.lineTo(W, y * cell + 0.5); }
    ctx.stroke();
  }

  // 3. walls: cast shadow, then stone body, then highlight
  const walls = data.walls.filter((w) => !w.door && !w.hidden);
  const doors = data.walls.filter((w) => w.door);
  const seg = (w: { x1: number; y1: number; x2: number; y2: number }, dx = 0, dy = 0) => { ctx.moveTo(w.x1 * cell + dx, w.y1 * cell + dy); ctx.lineTo(w.x2 * cell + dx, w.y2 * cell + dy); };
  ctx.lineCap = 'square'; ctx.lineJoin = 'miter';
  if (walls.length) {
    if (full) {
      ctx.save(); ctx.filter = `blur(${cell * 0.14}px)`; ctx.strokeStyle = 'rgba(0,0,0,.55)'; ctx.lineWidth = cell * 0.36;
      ctx.beginPath(); walls.forEach((w) => seg(w, cell * 0.08, cell * 0.12)); ctx.stroke(); ctx.restore();
    }
    ctx.strokeStyle = '#2a2622'; ctx.lineWidth = Math.max(5, cell * 0.26); ctx.beginPath(); walls.forEach((w) => seg(w)); ctx.stroke();
    ctx.strokeStyle = ctx.createPattern(texture('stone', Math.max(8, Math.round(cell / 3))), 'repeat')!; ctx.lineWidth = Math.max(3, cell * 0.18); ctx.beginPath(); walls.forEach((w) => seg(w)); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,.18)'; ctx.lineWidth = Math.max(1, cell * 0.04); ctx.beginPath(); walls.forEach((w) => seg(w, -cell * 0.05, -cell * 0.06)); ctx.stroke();
  }
  ctx.lineCap = 'butt';
  for (const d of doors) {
    const len = Math.hypot(d.x2 - d.x1, d.y2 - d.y1) * cell, ang = Math.atan2(d.y2 - d.y1, d.x2 - d.x1);
    ctx.save(); ctx.translate(d.x1 * cell, d.y1 * cell); ctx.rotate(ang);
    ctx.fillStyle = '#2a2622'; ctx.fillRect(-cell * 0.05, -cell * 0.13, cell * 0.1, cell * 0.26); ctx.fillRect(len - cell * 0.05, -cell * 0.13, cell * 0.1, cell * 0.26);
    if (d.open) {
      ctx.fillStyle = '#7a4a24'; ctx.save(); ctx.rotate(Math.PI / 2.4); ctx.fillRect(0, -cell * 0.06, len * 0.92, cell * 0.12); ctx.restore();
      ctx.strokeStyle = 'rgba(122,74,36,.35)'; ctx.setLineDash([cell * 0.06, cell * 0.06]); ctx.lineWidth = Math.max(1, cell / 50);
      ctx.beginPath(); ctx.arc(0, 0, len * 0.92, 0, Math.PI / 2.4); ctx.stroke(); ctx.setLineDash([]);
    } else {
      ctx.fillStyle = '#5a3418'; ctx.fillRect(cell * 0.05, -cell * 0.09, len - cell * 0.1, cell * 0.18);
      ctx.fillStyle = '#8b5a2b'; ctx.fillRect(cell * 0.07, -cell * 0.07, len - cell * 0.14, cell * 0.1);
      ctx.fillStyle = '#d4a017'; ctx.beginPath(); ctx.arc(len * 0.75, 0, cell * 0.035, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  // 4. props
  for (const s of data.stamps) drawStamp(ctx, s.kind, (s.x + 0.5) * cell, (s.y + 0.5) * cell, cell);

  // 5. lighting
  const mood = data.mood ?? 'day';
  const md = MOOD_DARK[mood];
  const lights = lightsOf(data);
  if (full && md.tint) { ctx.save(); ctx.globalCompositeOperation = 'multiply'; ctx.fillStyle = md.tint; ctx.fillRect(0, 0, W, H); ctx.restore(); }
  if (full && md.dark > 0) {
    const dark = canvas(W, H);
    const d = dark.getContext('2d')!;
    d.fillStyle = `rgba(5,7,14,${md.dark})`; d.fillRect(0, 0, W, H);
    d.globalCompositeOperation = 'destination-out';
    for (const [x, y, rad] of lights) {
      const g = d.createRadialGradient(x * cell, y * cell, 0, x * cell, y * cell, rad * cell);
      g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(0.45, 'rgba(0,0,0,.75)'); g.addColorStop(1, 'rgba(0,0,0,0)');
      d.fillStyle = g; d.fillRect((x - rad) * cell, (y - rad) * cell, rad * 2 * cell, rad * 2 * cell);
    }
    ctx.drawImage(dark, 0, 0);
  }
  if (full && lights.length) {
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (const [x, y, rad, rgb] of lights) {
      const rr = rad * cell * 0.6;
      const g = ctx.createRadialGradient(x * cell, y * cell, 0, x * cell, y * cell, rr);
      g.addColorStop(0, `rgba(${rgb},${mood === 'day' ? 0.18 : 0.32})`); g.addColorStop(1, `rgba(${rgb},0)`);
      ctx.fillStyle = g; ctx.fillRect(x * cell - rr, y * cell - rr, rr * 2, rr * 2);
    }
    ctx.restore();
  }
  if (full) {
    const v = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.75);
    v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,0.22)');
    ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
  }
  return out;
}

export function canvasToBlob(c: HTMLCanvasElement): Promise<Blob> {
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Export failed'))), 'image/png'));
}
