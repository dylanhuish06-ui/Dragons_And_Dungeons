// Seeded procedural battle maps. A MapSpec (from a form, from text, or designed by Claude) becomes MakerData.
import { z } from 'zod';
import type { MakerData, Wall } from '../data/types';

export const MAP_KINDS = ['wilderness', 'dungeon', 'cave', 'interior', 'ruins', 'town'] as const;
export const BIOMES = ['forest', 'plains', 'swamp', 'desert', 'snow', 'mountain'] as const;
export const INTERIORS = ['tavern', 'temple', 'house', 'shop', 'manor'] as const;
export const FEATURES = ['road', 'river', 'pond', 'bridge', 'clearing', 'campfire', 'camp', 'cliffs', 'ruins', 'graveyard', 'altar', 'lava', 'treasure', 'stairs', 'torches', 'pillars'] as const;

const prop = z.object({ kind: z.string(), x: z.number().int(), y: z.number().int() });
const area = z.object({ terrain: z.string(), x: z.number().int(), y: z.number().int(), w: z.number().int().min(1), h: z.number().int().min(1), shape: z.enum(['rect', 'ellipse']).optional() });

export const MapSpecSchema = z.object({
  title: z.string().default('Untitled map'),
  kind: z.enum(MAP_KINDS).default('wilderness'),
  biome: z.enum(BIOMES).optional(),
  interior: z.enum(INTERIORS).optional(),
  cols: z.number().int().min(10).max(60).default(30),
  rows: z.number().int().min(8).max(45).default(20),
  mood: z.enum(['day', 'dusk', 'night', 'dungeon']).optional(),
  density: z.number().min(0).max(1).default(0.5),
  rooms: z.number().int().min(1).max(14).optional(),
  features: z.array(z.string()).default([]),
  areas: z.array(area).default([]),
  props: z.array(prop).default([]),
  notes: z.string().default(''),
  seed: z.number().int().optional(),
});
export type MapSpec = z.infer<typeof MapSpecSchema>;

export interface Generated { data: MakerData; partyStart: { x: number; y: number }; enemySpots: { x: number; y: number }[] }

// ---------- utilities ----------

function rng(seed: number) {
  let a = seed >>> 0 || 1;
  const next = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return { next, int: (lo: number, hi: number) => lo + Math.floor(next() * (hi - lo + 1)), pick: <T,>(xs: readonly T[]) => xs[Math.floor(next() * xs.length)], chance: (p: number) => next() < p };
}
type Rng = ReturnType<typeof rng>;

function valueNoise(seed: number) {
  const h = (x: number, y: number) => { let n = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0; n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967295; };
  const s = (t: number) => t * t * (3 - 2 * t);
  const n1 = (x: number, y: number) => { const xi = Math.floor(x), yi = Math.floor(y), u = s(x - xi), v = s(y - yi); const a = h(xi, yi), b = h(xi + 1, yi), c = h(xi, yi + 1), d = h(xi + 1, yi + 1); return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v; };
  return (x: number, y: number) => (n1(x, y) * 0.6 + n1(x * 2.1, y * 2.1) * 0.3 + n1(x * 4.3, y * 4.3) * 0.1);
}

class Grid {
  tiles: string[];
  stamps: MakerData['stamps'] = [];
  walls: Wall[] = [];
  blocked = new Set<string>(); // cells with a prop or otherwise unusable
  constructor(public cols: number, public rows: number, fill: string) { this.tiles = Array(cols * rows).fill(fill); }
  in(x: number, y: number) { return x >= 0 && y >= 0 && x < this.cols && y < this.rows; }
  get(x: number, y: number) { return this.in(x, y) ? this.tiles[y * this.cols + x] : ''; }
  set(x: number, y: number, t: string) { if (this.in(x, y)) this.tiles[y * this.cols + x] = t; }
  rect(x: number, y: number, w: number, h: number, t: string) { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) this.set(i, j, t); }
  ellipse(cx: number, cy: number, rx: number, ry: number, t: string, noise?: (x: number, y: number) => number) {
    for (let y = Math.floor(cy - ry - 1); y <= cy + ry + 1; y++) for (let x = Math.floor(cx - rx - 1); x <= cx + rx + 1; x++) {
      const d = ((x + 0.5 - cx) / rx) ** 2 + ((y + 0.5 - cy) / ry) ** 2;
      if (d < 1 + (noise ? (noise(x * 0.4, y * 0.4) - 0.5) * 0.8 : 0)) this.set(x, y, t);
    }
  }
  stamp(kind: string, x: number, y: number) {
    const k = `${x},${y}`;
    if (!this.in(x, y) || this.blocked.has(k)) return false;
    this.stamps.push({ id: `g${this.stamps.length}`, kind, x, y }); this.blocked.add(k); return true;
  }
  free(x: number, y: number, allowed: string[]) { return this.in(x, y) && !this.blocked.has(`${x},${y}`) && allowed.includes(this.get(x, y)); }
  /** Walls along every edge between a cell in `inside` and one that isn't. Merged into long runs. */
  outline(inside: (t: string) => boolean, hidden = false) {
    const h: Wall[] = [], v: Wall[] = [];
    for (let y = 0; y <= this.rows; y++) for (let x = 0; x < this.cols; x++) {
      const a = y > 0 && inside(this.get(x, y - 1)), b = y < this.rows && inside(this.get(x, y));
      if (a !== b) h.push({ x1: x, y1: y, x2: x + 1, y2: y });
    }
    for (let x = 0; x <= this.cols; x++) for (let y = 0; y < this.rows; y++) {
      const a = x > 0 && inside(this.get(x - 1, y)), b = x < this.cols && inside(this.get(x, y));
      if (a !== b) v.push({ x1: x, y1: y, x2: x, y2: y + 1 });
    }
    this.walls.push(...merge(h, 'h', hidden), ...merge(v, 'v', hidden));
  }
  toData(mood: MakerData['mood'], seed: number): MakerData { return { cols: this.cols, rows: this.rows, tiles: this.tiles, stamps: this.stamps, walls: this.walls, mood, seed }; }
}

function merge(segs: Wall[], dir: 'h' | 'v', hidden: boolean): Wall[] {
  const key = (w: Wall) => (dir === 'h' ? w.y1 * 10000 + w.x1 : w.x1 * 10000 + w.y1);
  const sorted = [...segs].sort((a, b) => key(a) - key(b));
  const out: Wall[] = [];
  for (const s of sorted) {
    const last = out[out.length - 1];
    if (last && dir === 'h' && last.y1 === s.y1 && last.x2 === s.x1) last.x2 = s.x2;
    else if (last && dir === 'v' && last.x1 === s.x1 && last.y2 === s.y1) last.y2 = s.y2;
    else out.push({ ...s, ...(hidden ? { hidden: true } : {}) });
  }
  return out;
}

/** Removes wall pieces where a door goes (so the door replaces the wall there). */
function cutDoor(walls: Wall[], d: Wall): Wall[] {
  const out: Wall[] = [];
  for (const w of walls) {
    if (w.door) { out.push(w); continue; }
    const horiz = w.y1 === w.y2 && d.y1 === d.y2 && w.y1 === d.y1;
    const vert = w.x1 === w.x2 && d.x1 === d.x2 && w.x1 === d.x1;
    if (horiz) {
      const [a, b] = [Math.min(w.x1, w.x2), Math.max(w.x1, w.x2)], [c, e] = [Math.min(d.x1, d.x2), Math.max(d.x1, d.x2)];
      if (e <= a || c >= b) { out.push(w); continue; }
      if (a < c) out.push({ ...w, x1: a, x2: c });
      if (e < b) out.push({ ...w, x1: e, x2: b });
    } else if (vert) {
      const [a, b] = [Math.min(w.y1, w.y2), Math.max(w.y1, w.y2)], [c, e] = [Math.min(d.y1, d.y2), Math.max(d.y1, d.y2)];
      if (e <= a || c >= b) { out.push(w); continue; }
      if (a < c) out.push({ ...w, y1: a, y2: c });
      if (e < b) out.push({ ...w, y1: e, y2: b });
    } else out.push(w);
  }
  return out;
}

/** A meandering path from one map edge to the other, `width` cells wide. Returns the centre line. */
function meander(g: Grid, r: Rng, noise: (x: number, y: number) => number, horizontal: boolean, width: number, terrain: string, avoid: string[] = []): [number, number][] {
  const line: [number, number][] = [];
  const len = horizontal ? g.cols : g.rows, span = horizontal ? g.rows : g.cols;
  const base = span * (0.3 + r.next() * 0.4), amp = span * 0.22, phase = r.next() * 10;
  for (let t = 0; t < len; t++) {
    const c = base + (noise(t / 7 + phase, phase) - 0.5) * 2 * amp;
    for (let k = -Math.floor((width - 1) / 2); k <= Math.ceil((width - 1) / 2); k++) {
      const s = Math.round(c) + k, [x, y] = horizontal ? [t, s] : [s, t];
      if (!avoid.includes(g.get(x, y))) g.set(x, y, terrain);
    }
    line.push(horizontal ? [t, Math.round(c)] : [Math.round(c), t]);
  }
  // fill diagonal steps so the path stays connected
  for (let i = 1; i < line.length; i++) {
    const [ax, ay] = line[i - 1], [bx, by] = line[i];
    const steps = Math.abs(horizontal ? by - ay : bx - ax);
    for (let s = 1; s < steps; s++) {
      const x = horizontal ? bx : ax + Math.sign(bx - ax) * s, y = horizontal ? ay + Math.sign(by - ay) * s : by;
      for (let k = -Math.floor((width - 1) / 2); k <= Math.ceil((width - 1) / 2); k++) {
        const [px, py] = horizontal ? [x, y + k] : [x + k, y];
        if (!avoid.includes(g.get(px, py))) g.set(px, py, terrain);
      }
    }
  }
  return line;
}

function scatter(g: Grid, r: Rng, kinds: string[], count: number, allowed: string[], minGap = 1) {
  let placed = 0, tries = 0;
  while (placed < count && tries++ < count * 30) {
    const x = r.int(0, g.cols - 1), y = r.int(0, g.rows - 1);
    if (!g.free(x, y, allowed)) continue;
    let near = false;
    for (const s of g.stamps) if (Math.abs(s.x - x) < minGap && Math.abs(s.y - y) < minGap) { near = true; break; }
    if (near) continue;
    if (g.stamp(r.pick(kinds), x, y)) placed++;
  }
}

function freeCells(g: Grid, allowed: string[]): [number, number][] {
  const out: [number, number][] = [];
  for (let y = 0; y < g.rows; y++) for (let x = 0; x < g.cols; x++) if (g.free(x, y, allowed)) out.push([x, y]);
  return out;
}

const has = (spec: MapSpec, f: string) => spec.features.includes(f);

// ---------- generators ----------

function wilderness(spec: MapSpec, r: Rng, g: Grid): { walkable: string[] } {
  const noise = valueNoise(spec.seed ?? 1);
  const biome = spec.biome ?? 'forest';
  const ground = { forest: 'grass', plains: 'grass', swamp: 'grass', desert: 'sand', snow: 'snow', mountain: 'dirt' }[biome];
  g.tiles.fill(ground);
  // ground variation
  for (let y = 0; y < g.rows; y++) for (let x = 0; x < g.cols; x++) {
    const n = noise(x / 6, y / 6);
    if (biome === 'swamp' && n > 0.56) g.set(x, y, n > 0.66 ? 'water' : 'swamp');
    else if ((biome === 'plains' || biome === 'forest') && n > 0.68) g.set(x, y, 'dirt');
    else if (biome === 'desert' && n > 0.7) g.set(x, y, 'dirt');
    else if (biome === 'mountain' && n > 0.62) g.set(x, y, 'rockwall');
  }
  const horizontal = g.cols >= g.rows;
  let river: [number, number][] = [];
  if (has(spec, 'river')) river = meander(g, r, valueNoise((spec.seed ?? 1) + 5), !horizontal, Math.max(2, Math.round(Math.min(g.cols, g.rows) / 9)), 'water');
  if (has(spec, 'pond')) g.ellipse(r.int(4, g.cols - 5), r.int(4, g.rows - 5), r.int(3, 5), r.int(2, 4), 'water', noise);
  if (has(spec, 'lava')) g.ellipse(r.int(4, g.cols - 5), r.int(4, g.rows - 5), r.int(3, 5), r.int(2, 4), 'lava', noise);
  if (has(spec, 'cliffs')) { const y0 = r.chance(0.5) ? 0 : g.rows - 3; for (let x = 0; x < g.cols; x++) { const d = 2 + Math.round(noise(x / 4, 9) * 3); for (let k = 0; k < d; k++) g.set(x, y0 === 0 ? k : g.rows - 1 - k, 'rockwall'); } }
  let road: [number, number][] = [];
  if (has(spec, 'road') || has(spec, 'bridge')) road = meander(g, r, valueNoise((spec.seed ?? 1) + 9), horizontal, 2, 'dirt', ['rockwall']);
  if (river.length && road.length) {
    // a wooden bridge wherever the road meets the river
    for (const [x, y] of road) for (let k = -1; k <= 1; k++) {
      const [px, py] = horizontal ? [x, y + k] : [x + k, y];
      if (k !== 1 && g.get(px, py) === 'water') g.set(px, py, 'wood');
    }
  }
  if (has(spec, 'clearing') || has(spec, 'campfire') || has(spec, 'camp')) {
    const cx = Math.round(g.cols / 2 + (r.next() - 0.5) * g.cols * 0.2), cy = Math.round(g.rows / 2 + (r.next() - 0.5) * g.rows * 0.2);
    g.ellipse(cx, cy, 4, 3, ground === 'grass' ? 'dirt' : ground, noise);
    for (let y = cy - 3; y <= cy + 3; y++) for (let x = cx - 4; x <= cx + 4; x++) g.blocked.add(`${x},${y}`);
    g.blocked.delete(`${cx},${cy}`);
    if (has(spec, 'campfire') || has(spec, 'camp')) { g.stamp('campfire', cx, cy); for (const [dx, dy] of [[-2, 0], [2, 0], [0, -2]]) { g.blocked.delete(`${cx + dx},${cy + dy}`); g.stamp('log', cx + dx, cy + dy); } }
    if (has(spec, 'camp')) for (const [dx, dy] of [[-3, -2], [3, -2], [-3, 2], [3, 2]]) { g.blocked.delete(`${cx + dx},${cy + dy}`); g.stamp(r.pick(['tent', 'tent', 'crate', 'barrel']), cx + dx, cy + dy); }
  }
  if (has(spec, 'ruins')) ruinsPatch(g, r, Math.round(g.cols * 0.2), Math.round(g.rows * 0.2));
  if (has(spec, 'graveyard')) {
    const x0 = r.int(2, g.cols - 9), y0 = r.int(2, g.rows - 7);
    for (let y = y0; y < y0 + 5; y += 2) for (let x = x0; x < x0 + 7; x += 2) g.stamp(r.chance(0.7) ? 'statue' : 'bones', x, y);
  }
  // vegetation
  const soft = ['grass', 'dirt', 'snow', 'sand', 'swamp'];
  const avoidRoad = new Set(road.map(([x, y]) => `${x},${y}`));
  for (const [x, y] of road) for (let k = -2; k <= 2; k++) g.blocked.add(horizontal ? `${x},${y + k}` : `${x + k},${y}`);
  const treeShare = { forest: 0.16, plains: 0.04, swamp: 0.07, desert: 0.0, snow: 0.1, mountain: 0.04 }[biome] * (0.4 + spec.density * 1.2);
  const cells = freeCells(g, soft);
  for (const [x, y] of cells) {
    if (avoidRoad.has(`${x},${y}`)) continue;
    const n = noise(x / 5 + 40, y / 5);
    if (r.next() < treeShare * (0.4 + n * 1.4)) g.stamp(biome === 'desert' ? 'rock' : 'tree', x, y);
  }
  scatter(g, r, biome === 'desert' ? ['rock', 'bones'] : biome === 'swamp' ? ['mushrooms', 'log', 'bush'] : ['bush', 'rock', 'log'], Math.round(g.cols * g.rows * 0.025 * (0.5 + spec.density)), soft, 2);
  return { walkable: [...soft, 'stone', 'wood', 'cobble'] };
}

function ruinsPatch(g: Grid, r: Rng, cx: number, cy: number) {
  const w = r.int(6, 9), h = r.int(5, 7);
  const x0 = Math.max(1, Math.min(g.cols - w - 1, cx)), y0 = Math.max(1, Math.min(g.rows - h - 1, cy));
  for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) if (r.chance(0.8)) g.set(x, y, 'stone');
  const sides: Wall[] = [{ x1: x0, y1: y0, x2: x0 + w, y2: y0 }, { x1: x0, y1: y0 + h, x2: x0 + w, y2: y0 + h }, { x1: x0, y1: y0, x2: x0, y2: y0 + h }, { x1: x0 + w, y1: y0, x2: x0 + w, y2: y0 + h }];
  for (const s of sides) {
    // broken wall: keep random runs
    const len = Math.max(Math.abs(s.x2 - s.x1), Math.abs(s.y2 - s.y1));
    let t = 0;
    while (t < len) {
      const run = r.int(1, 3);
      if (r.chance(0.6)) g.walls.push(s.y1 === s.y2 ? { x1: s.x1 + t, y1: s.y1, x2: Math.min(s.x2, s.x1 + t + run), y2: s.y1 } : { x1: s.x1, y1: s.y1 + t, x2: s.x1, y2: Math.min(s.y2, s.y1 + t + run) });
      t += run + r.int(1, 2);
    }
  }
  for (const [px, py] of [[x0 + 1, y0 + 1], [x0 + w - 2, y0 + 1], [x0 + 1, y0 + h - 2], [x0 + w - 2, y0 + h - 2]]) if (r.chance(0.7)) g.stamp(r.chance(0.7) ? 'pillar' : 'rock', px, py);
  g.stamp('statue', x0 + Math.floor(w / 2), y0 + Math.floor(h / 2));
}

interface Room { x: number; y: number; w: number; h: number }
const center = (rm: Room) => [rm.x + Math.floor(rm.w / 2), rm.y + Math.floor(rm.h / 2)] as const;

function placeRooms(g: Grid, r: Rng, count: number, minW: number, maxW: number, margin = 1): Room[] {
  const rooms: Room[] = [];
  for (let tries = 0; tries < 400 && rooms.length < count; tries++) {
    const w = r.int(minW, maxW), h = r.int(minW, Math.max(minW, maxW - 1));
    const x = r.int(1, g.cols - w - 1), y = r.int(1, g.rows - h - 1);
    if (x < 1 || y < 1) continue;
    if (rooms.some((o) => x < o.x + o.w + margin + 1 && x + w + margin + 1 > o.x && y < o.y + o.h + margin + 1 && y + h + margin + 1 > o.y)) continue;
    rooms.push({ x, y, w, h });
  }
  return rooms;
}

function connect(rooms: Room[]): [Room, Room][] {
  // Prim's minimum spanning tree on room centres, plus one extra loop for interest
  if (rooms.length < 2) return [];
  const inTree = [rooms[0]], edges: [Room, Room][] = [];
  const d = (a: Room, b: Room) => { const [ax, ay] = center(a), [bx, by] = center(b); return Math.abs(ax - bx) + Math.abs(ay - by); };
  while (inTree.length < rooms.length) {
    let best: [Room, Room] | null = null, bd = Infinity;
    for (const a of inTree) for (const b of rooms) if (!inTree.includes(b) && d(a, b) < bd) { bd = d(a, b); best = [a, b]; }
    edges.push(best!); inTree.push(best![1]);
  }
  if (rooms.length > 3) edges.push([rooms[rooms.length - 1], rooms[1]]);
  return edges;
}

function lpath(ax: number, ay: number, bx: number, by: number, horizFirst: boolean): [number, number][] {
  const out: [number, number][] = [];
  let x = ax, y = ay;
  out.push([x, y]);
  const stepX = () => { while (x !== bx) { x += Math.sign(bx - x); out.push([x, y]); } };
  const stepY = () => { while (y !== by) { y += Math.sign(by - y); out.push([x, y]); } };
  if (horizFirst) { stepX(); stepY(); } else { stepY(); stepX(); }
  return out;
}

function dungeon(spec: MapSpec, r: Rng, g: Grid): { walkable: string[]; rooms: Room[] } {
  g.tiles.fill('rockwall');
  const count = spec.rooms ?? Math.max(3, Math.round((g.cols * g.rows) / 90));
  const rooms = placeRooms(g, r, count, 4, Math.max(5, Math.round(Math.min(g.cols, g.rows) / 2.6)));
  const floor = 'stone';
  for (const rm of rooms) g.rect(rm.x, rm.y, rm.w, rm.h, floor);
  const corridor = 'cobble';
  const doorCandidates: Wall[] = [];
  for (const [a, b] of connect(rooms)) {
    const [ax, ay] = center(a), [bx, by] = center(b);
    const path = lpath(ax, ay, bx, by, r.chance(0.5));
    let prevInRoom = true;
    for (let i = 0; i < path.length; i++) {
      const [x, y] = path[i];
      const inRoom = rooms.some((rm) => x >= rm.x && x < rm.x + rm.w && y >= rm.y && y < rm.y + rm.h);
      if (!inRoom) g.set(x, y, g.get(x, y) === floor ? floor : corridor);
      if (i > 0 && inRoom !== prevInRoom) {
        const [px, py] = path[i - 1];
        const door: Wall = px === x ? { x1: x, y1: Math.max(y, py), x2: x + 1, y2: Math.max(y, py) } : { x1: Math.max(x, px), y1: y, x2: Math.max(x, px), y2: y + 1 };
        doorCandidates.push(door);
      }
      prevInRoom = inRoom;
    }
  }
  g.outline((t) => t === floor || t === corridor);
  // invisible walls between room floor and corridor openings are not needed; doors on some openings
  for (const d of doorCandidates) if (r.chance(0.55)) { g.walls = cutDoor(g.walls, d); g.walls.push({ ...d, door: true, open: false }); }
  // furnish
  const big = [...rooms].sort((a, b) => b.w * b.h - a.w * a.h);
  if (big[0] && (has(spec, 'pillars') || big[0].w * big[0].h > 30)) { const rm = big[0]; for (const [x, y] of [[rm.x + 1, rm.y + 1], [rm.x + rm.w - 2, rm.y + 1], [rm.x + 1, rm.y + rm.h - 2], [rm.x + rm.w - 2, rm.y + rm.h - 2]]) g.stamp('pillar', x, y); }
  if (big[0] && has(spec, 'altar')) { const [x, y] = center(big[0]); g.stamp('altar', x, y); g.stamp('brazier', x - 1, y - 1); g.stamp('brazier', x + 1, y - 1); }
  const last = rooms[rooms.length - 1];
  if (last && (has(spec, 'treasure') || r.chance(0.6))) { g.stamp('chest', last.x + last.w - 2, last.y + 1); g.stamp('chest', last.x + 1, last.y + 1); }
  if (rooms[0] && (has(spec, 'stairs') || r.chance(0.7))) g.stamp('stairs', rooms[0].x + 1, rooms[0].y + 1);
  for (const rm of rooms) {
    if (has(spec, 'torches') || spec.density > 0.3) { g.stamp('torch', rm.x, rm.y + Math.floor(rm.h / 2)); g.stamp('torch', rm.x + rm.w - 1, rm.y + Math.floor(rm.h / 2)); }
    const n = Math.round(rm.w * rm.h * 0.06 * (0.5 + spec.density));
    for (let i = 0; i < n; i++) { const x = r.int(rm.x, rm.x + rm.w - 1), y = r.int(rm.y, rm.y + rm.h - 1); g.stamp(r.pick(['barrel', 'crate', 'bones', 'rock']), x, y); }
  }
  if (has(spec, 'lava') && rooms[1]) { const rm = rooms[1]; g.ellipse(rm.x + rm.w / 2, rm.y + rm.h / 2, rm.w / 3, rm.h / 3, 'lava'); }
  if (has(spec, 'pond') && rooms[2]) { const rm = rooms[2]; g.ellipse(rm.x + rm.w / 2, rm.y + rm.h / 2, rm.w / 3, rm.h / 3, 'water'); }
  return { walkable: [floor, corridor], rooms };
}

function cave(spec: MapSpec, r: Rng, g: Grid): { walkable: string[] } {
  let cells = Array.from({ length: g.cols * g.rows }, (_, i) => { const x = i % g.cols, y = Math.floor(i / g.cols); return x === 0 || y === 0 || x === g.cols - 1 || y === g.rows - 1 ? 1 : r.chance(0.44) ? 1 : 0; });
  for (let step = 0; step < 5; step++) {
    const next = cells.slice();
    for (let y = 1; y < g.rows - 1; y++) for (let x = 1; x < g.cols - 1; x++) {
      let n = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (dx || dy) n += cells[(y + dy) * g.cols + x + dx];
      next[y * g.cols + x] = n >= 5 ? 1 : n <= 3 ? 0 : cells[y * g.cols + x];
    }
    cells = next;
  }
  // keep the biggest open region
  const seen = new Int32Array(cells.length).fill(-1);
  let bestId = -1, bestSize = 0;
  for (let i = 0, id = 0; i < cells.length; i++) {
    if (cells[i] || seen[i] >= 0) continue;
    const stack = [i]; seen[i] = id; let size = 0;
    while (stack.length) { const c = stack.pop()!; size++; const x = c % g.cols, y = Math.floor(c / g.cols); for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + dx, ny = y + dy, ni = ny * g.cols + nx; if (g.in(nx, ny) && !cells[ni] && seen[ni] < 0) { seen[ni] = id; stack.push(ni); } } }
    if (size > bestSize) { bestSize = size; bestId = id; }
    id++;
  }
  for (let i = 0; i < cells.length; i++) g.tiles[i] = !cells[i] && seen[i] === bestId ? 'cave' : 'rockwall';
  const noise = valueNoise((spec.seed ?? 1) + 3);
  for (let y = 0; y < g.rows; y++) for (let x = 0; x < g.cols; x++) if (g.get(x, y) === 'cave') {
    const n = noise(x / 5, y / 5);
    if (has(spec, 'lava') && n > 0.7) g.set(x, y, 'lava');
    else if ((has(spec, 'pond') || has(spec, 'river') || spec.density > 0.6) && n < 0.24) g.set(x, y, 'water');
  }
  g.outline((t) => t !== 'rockwall', true);
  scatter(g, r, ['rock', 'mushrooms', 'bones', 'rock'], Math.round(bestSize * 0.06 * (0.5 + spec.density)), ['cave'], 2);
  if (has(spec, 'campfire') || has(spec, 'camp')) { const c = freeCells(g, ['cave']); const [x, y] = c[Math.floor(c.length / 2)] ?? [5, 5]; g.stamp('campfire', x, y); }
  if (has(spec, 'treasure')) { const c = freeCells(g, ['cave']); const [x, y] = c[c.length - 1] ?? [5, 5]; g.stamp('chest', x, y); }
  return { walkable: ['cave'] };
}

function interior(spec: MapSpec, r: Rng, g: Grid): { walkable: string[] } {
  const type = spec.interior ?? 'tavern';
  const outside = type === 'temple' || type === 'manor' ? 'grass' : 'cobble';
  g.tiles.fill(outside);
  const floor = type === 'temple' ? 'stone' : 'wood';
  const bx = 2, by = 2, bw = g.cols - 4, bh = g.rows - 4;
  g.rect(bx, by, bw, bh, floor);
  g.outline((t) => t === floor);
  // front door in the middle of the bottom wall
  const fx = bx + Math.floor(bw / 2);
  const front: Wall = { x1: fx, y1: by + bh, x2: fx + 1, y2: by + bh };
  g.walls = cutDoor(g.walls, front); g.walls.push({ ...front, door: true, open: true });
  if (type === 'temple') {
    for (let x = bx + 2; x < bx + bw - 2; x += 3) { g.stamp('pillar', x, by + 2); g.stamp('pillar', x, by + bh - 3); }
    const ax = fx, ay = by + 1; g.stamp('altar', ax, ay); g.stamp('brazier', ax - 2, ay); g.stamp('brazier', ax + 2, ay);
    for (let y = by + 4; y < by + bh - 3; y += 2) for (const x of [fx - 3, fx - 2, fx + 2, fx + 3]) g.stamp('table', x, y);
    g.stamp('statue', bx + 1, by + 1); g.stamp('statue', bx + bw - 2, by + 1);
  } else {
    // back rooms behind a partition with doors
    const split = by + Math.max(3, Math.round(bh * 0.35));
    const part: Wall = { x1: bx, y1: split, x2: bx + bw, y2: split };
    g.walls.push(part);
    const rooms = type === 'house' ? 2 : 3;
    for (let i = 1; i < rooms; i++) g.walls.push({ x1: bx + Math.round((bw * i) / rooms), y1: by, x2: bx + Math.round((bw * i) / rooms), y2: split });
    for (let i = 0; i < rooms; i++) {
      const dx = bx + Math.round((bw * (i + 0.5)) / rooms);
      const d: Wall = { x1: dx, y1: split, x2: dx + 1, y2: split };
      g.walls = cutDoor(g.walls, d); g.walls.push({ ...d, door: true, open: r.chance(0.4) });
      const x0 = bx + Math.round((bw * i) / rooms);
      if (type === 'shop' && i === 0) { g.stamp('crate', x0 + 1, by + 1); g.stamp('barrel', x0 + 2, by + 1); g.stamp('crate', x0 + 1, by + 2); }
      else if (i === rooms - 1 && type !== 'house') { g.stamp('stairs', x0 + 1, by + 1); g.stamp('barrel', x0 + 2, by + 1); }
      else { g.stamp('bed', x0 + 1, by + 1); g.stamp('chest', x0 + 2, by + 1); }
    }
    const hallTop = split + 1;
    if (type === 'tavern') {
      for (let x = bx + 1; x < bx + Math.round(bw * 0.35); x++) g.stamp('table', x, hallTop); // the bar
      g.stamp('barrel', bx, hallTop + 1); g.stamp('barrel', bx, hallTop + 2);
      g.stamp('brazier', bx + bw - 1, hallTop + 1);
      for (let y = hallTop + 2; y < by + bh - 1; y += 3) for (let x = bx + Math.round(bw * 0.4); x < bx + bw - 1; x += 3) g.stamp('table', x, y);
    } else if (type === 'shop') {
      for (let x = bx + 2; x < bx + bw - 2; x++) g.stamp('table', x, hallTop + 1);
      scatter(g, r, ['crate', 'barrel', 'chest'], 8, [floor], 1);
    } else if (type === 'manor') {
      for (let x = bx + 3; x < bx + bw - 3; x += 4) g.stamp('statue', x, by + bh - 2);
      g.stamp('table', fx - 1, hallTop + 2); g.stamp('table', fx, hallTop + 2); g.stamp('table', fx + 1, hallTop + 2);
      g.stamp('brazier', bx + 1, hallTop + 1); g.stamp('brazier', bx + bw - 2, hallTop + 1);
    } else {
      g.stamp('table', fx, hallTop + 2); g.stamp('brazier', bx + 1, hallTop + 1); g.stamp('barrel', bx + bw - 2, by + bh - 2);
    }
    if (has(spec, 'torches') || spec.mood === 'night') for (let x = bx + 2; x < bx + bw - 1; x += 5) g.stamp('torch', x, by + bh - 1);
  }
  scatter(g, r, outside === 'grass' ? ['tree', 'bush'] : ['barrel', 'crate'], Math.round((g.cols + g.rows) * 0.4 * spec.density), [outside], 2);
  return { walkable: [floor, outside] };
}

function town(spec: MapSpec, r: Rng, g: Grid): { walkable: string[] } {
  g.tiles.fill('grass');
  const sx = Math.round(g.cols / 2) + r.int(-2, 2), sy = Math.round(g.rows / 2) + r.int(-2, 2);
  g.rect(0, sy - 1, g.cols, 3, 'cobble'); g.rect(sx - 1, 0, 3, g.rows, 'cobble');
  g.ellipse(sx + 0.5, sy + 0.5, 4, 3.5, 'cobble');
  g.stamp('well', sx, sy);
  // buildings in the four quadrants
  const quads: Room[] = [{ x: 1, y: 1, w: sx - 4, h: sy - 4 }, { x: sx + 3, y: 1, w: g.cols - sx - 4, h: sy - 4 }, { x: 1, y: sy + 3, w: sx - 4, h: g.rows - sy - 4 }, { x: sx + 3, y: sy + 3, w: g.cols - sx - 4, h: g.rows - sy - 4 }];
  const doors: Wall[] = [];
  for (const q of quads) {
    if (q.w < 4 || q.h < 3) continue;
    const w = Math.max(4, q.w - r.int(0, 2)), h = Math.max(3, q.h - r.int(0, 1));
    g.rect(q.x, q.y, w, h, 'wood');
    const dx = q.x + Math.floor(w / 2);
    doors.push(q.y < sy ? { x1: dx, y1: q.y + h, x2: dx + 1, y2: q.y + h } : { x1: dx, y1: q.y, x2: dx + 1, y2: q.y });
    g.stamp(r.pick(['table', 'bed', 'chest', 'barrel']), q.x + 1, q.y + 1);
  }
  g.outline((t) => t === 'wood');
  for (const d of doors) { g.walls = cutDoor(g.walls, d); g.walls.push({ ...d, door: true, open: r.chance(0.5) }); }
  scatter(g, r, ['barrel', 'crate'], 8, ['cobble'], 2);
  scatter(g, r, ['tree', 'bush'], Math.round(g.cols * g.rows * 0.02), ['grass'], 2);
  if (spec.mood === 'night' || spec.mood === 'dusk' || has(spec, 'torches')) for (const [x, y] of [[sx - 3, sy - 2], [sx + 3, sy + 2], [sx - 3, sy + 2], [sx + 3, sy - 2]]) g.stamp('torch', x, y);
  return { walkable: ['cobble', 'grass', 'wood'] };
}

/** Builds a map from a spec. Same spec + same seed = same map. */
export function generateMap(input: Partial<MapSpec>): Generated {
  const spec = MapSpecSchema.parse(input);
  const seed = spec.seed ?? Math.floor(Math.random() * 1e9);
  spec.seed = seed;
  const r = rng(seed);
  const g = new Grid(spec.cols, spec.rows, 'grass');
  let walkable: string[];
  let rooms: Room[] = [];
  switch (spec.kind) {
    case 'dungeon': ({ walkable, rooms } = dungeon(spec, r, g)); break;
    case 'cave': ({ walkable } = cave(spec, r, g)); break;
    case 'interior': ({ walkable } = interior(spec, r, g)); break;
    case 'town': ({ walkable } = town(spec, r, g)); break;
    case 'ruins': { ({ walkable } = wilderness({ ...spec, features: [...spec.features.filter((f) => f !== 'ruins')] }, r, g)); for (let i = 0; i < Math.max(2, Math.round(spec.cols * spec.rows / 250)); i++) ruinsPatch(g, r, r.int(1, spec.cols - 10), r.int(1, spec.rows - 8)); break; }
    default: ({ walkable } = wilderness(spec, r, g));
  }
  // designer touches: explicit areas and props (from a form or from Claude)
  for (const a of spec.areas) {
    if (a.shape === 'ellipse') g.ellipse(a.x + a.w / 2, a.y + a.h / 2, a.w / 2, a.h / 2, a.terrain);
    else g.rect(a.x, a.y, a.w, a.h, a.terrain);
  }
  for (const p of spec.props) { g.blocked.delete(`${p.x},${p.y}`); g.stamps = g.stamps.filter((s) => !(s.x === p.x && s.y === p.y)); g.stamp(p.kind, p.x, p.y); }
  const mood = spec.mood ?? (spec.kind === 'dungeon' || spec.kind === 'cave' ? 'dungeon' : 'day');
  // where to put the party and the enemies
  const open = freeCells(g, walkable);
  const byX = [...open].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  let partyStart = byX[Math.min(byX.length - 1, Math.floor(byX.length * 0.05))] ?? [1, 1];
  let far = byX.slice(Math.floor(byX.length * 0.65));
  if (rooms.length > 1) { const [ax, ay] = center(rooms[0]); partyStart = [ax, ay]; const last = rooms[rooms.length - 1]; far = open.filter(([x, y]) => x >= last.x && x < last.x + last.w && y >= last.y && y < last.y + last.h); }
  const enemySpots = far.filter((_, i) => i % Math.max(1, Math.floor(far.length / 8)) === 0).slice(0, 8).map(([x, y]) => ({ x, y }));
  return { data: g.toData(mood, seed), partyStart: { x: partyStart[0], y: partyStart[1] }, enemySpots };
}

// ---------- plain-language specs ----------

const WORDS: [RegExp, (s: Partial<MapSpec>) => void][] = [
  [/\b(cave|cavern|grotto|underdark|tunnel|mine)s?\b/, (s) => { s.kind = 'cave'; }],
  [/\b(dungeon|crypt|tomb|catacomb|vault|sewer|prison|keep|lair)s?\b/, (s) => { s.kind = 'dungeon'; }],
  [/\b(tavern|inn|pub|alehouse)\b/, (s) => { s.kind = 'interior'; s.interior = 'tavern'; }],
  [/\b(temple|shrine|church|chapel|monastery)\b/, (s) => { s.kind = 'interior'; s.interior = 'temple'; }],
  [/\b(shop|store|market stall|smithy|forge)\b/, (s) => { s.kind = 'interior'; s.interior = 'shop'; }],
  [/\b(manor|mansion|hall|castle hall|throne)\b/, (s) => { s.kind = 'interior'; s.interior = 'manor'; }],
  [/\b(house|cottage|hut|cabin)\b/, (s) => { s.kind = 'interior'; s.interior = 'house'; }],
  [/\b(town|village|square|street|market|city)\b/, (s) => { s.kind = 'town'; }],
  [/\b(ruin|ruins|ruined|abandoned fort)\b/, (s) => { s.kind = s.kind ?? 'ruins'; }],
  [/\b(forest|woods|woodland|grove|jungle)\b/, (s) => { s.biome = 'forest'; }],
  [/\b(field|plains|meadow|grassland|farm)\b/, (s) => { s.biome = 'plains'; }],
  [/\b(swamp|marsh|bog|fen)\b/, (s) => { s.biome = 'swamp'; }],
  [/\b(desert|dunes|sand|badlands)\b/, (s) => { s.biome = 'desert'; }],
  [/\b(snow|winter|frozen|tundra|ice)\b/, (s) => { s.biome = 'snow'; }],
  [/\b(mountain|cliff|canyon|pass|rocky|hills)\b/, (s) => { s.biome = 'mountain'; }],
  [/\b(night|midnight|moonlit|dark)\b/, (s) => { s.mood = 'night'; }],
  [/\b(dusk|sunset|evening|twilight)\b/, (s) => { s.mood = 'dusk'; }],
  [/\b(small|tight|cramped)\b/, (s) => { s.cols = 20; s.rows = 14; }],
  [/\b(large|big|huge|sprawling)\b/, (s) => { s.cols = 40; s.rows = 28; }],
  [/\b(dense|overgrown|thick|cluttered)\b/, (s) => { s.density = 0.85; }],
  [/\b(sparse|open|empty|bare)\b/, (s) => { s.density = 0.2; }],
];
const FEATURE_WORDS: [RegExp, string][] = [
  [/\b(road|path|trail|track)\b/, 'road'], [/\b(river|stream|creek|brook)\b/, 'river'], [/\b(pond|lake|pool|spring)\b/, 'pond'], [/\bbridge\b/, 'bridge'],
  [/\b(clearing|glade)\b/, 'clearing'], [/\b(campfire|fire pit|bonfire)\b/, 'campfire'], [/\b(camp|encampment|bandit camp|goblin camp)\b/, 'camp'],
  [/\b(cliff|cliffs|ravine|ledge)\b/, 'cliffs'], [/\b(graveyard|cemetery|graves|barrow)\b/, 'graveyard'], [/\b(altar|ritual|shrine)\b/, 'altar'],
  [/\b(lava|magma|volcanic|fire pit)\b/, 'lava'], [/\b(treasure|hoard|loot|chest)\b/, 'treasure'], [/\b(stairs|stairway|staircase)\b/, 'stairs'],
  [/\b(torch|torches|torchlit)\b/, 'torches'], [/\b(pillar|pillars|columns)\b/, 'pillars'], [/\b(ruin|ruins|ruined)\b/, 'ruins'],
];

/** Reads a plain description ("goblin camp in a moonlit forest by a river") into a spec. */
export function specFromText(text: string, base: Partial<MapSpec> = {}): MapSpec {
  const t = text.toLowerCase();
  const s: Partial<MapSpec> = { features: [], ...base };
  for (const [re, f] of WORDS) if (re.test(t)) f(s);
  const feats = new Set(s.features);
  for (const [re, f] of FEATURE_WORDS) if (re.test(t)) feats.add(f);
  s.features = [...feats];
  if (!s.kind) s.kind = 'wilderness';
  if (s.kind === 'wilderness' && !s.biome) s.biome = 'forest';
  if (!s.title) {
    const core = text.trim().replace(/\s+/g, ' ').split(/,|\.|;| with | beside | near | where /i)[0].replace(/^(a|an|the)\s+/i, '');
    s.title = (core.charAt(0).toUpperCase() + core.slice(1)).slice(0, 40) || 'Untitled map';
  }
  s.notes = s.notes || text.trim();
  return MapSpecSchema.parse(s);
}

/** One-line description of a spec, for cards and lists. */
export function describeSpec(s: MapSpec): string {
  const what = s.kind === 'interior' ? (s.interior ?? 'building') : s.kind === 'wilderness' ? `${s.biome ?? 'forest'}` : s.kind;
  const feats = s.features.length ? ` with ${s.features.join(', ')}` : '';
  return `${what}${feats} · ${s.cols}×${s.rows} · ${s.mood ?? (s.kind === 'dungeon' || s.kind === 'cave' ? 'underground' : 'day')}`;
}
