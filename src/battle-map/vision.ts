// Line of sight on a square grid. Walls run between grid points; closed doors block, open doors don't.
import type { MapRecord, Wall } from '../data/types';

import type { Scene, Token } from '../data/types';

/** Whether players should see this token on the player screen. */
export function playersSee(scene: Scene, t: Token): boolean {
  if (t.hidden) return false;
  if (!scene.fog.enabled) return true;
  if (scene.fog.mode === 'vision') return t.kind === 'pc' || (scene.fog.visible ?? []).includes(`${t.x},${t.y}`);
  return scene.fog.revealed.includes(`${t.x},${t.y}`);
}

/** Grid size in cells for a map (or the default blank grid). */
export function gridDims(map: MapRecord | undefined): { cols: number; rows: number } {
  if (!map) return { cols: 20, rows: 14 };
  return { cols: Math.max(1, Math.ceil((map.width - map.offsetX) / map.gridSize)), rows: Math.max(1, Math.ceil((map.height - map.offsetY) / map.gridSize)) };
}

export interface Viewer { x: number; y: number; size: number }

/** All walls of a map: Map Maker walls plus walls drawn on the battle map. */
export function wallsOf(map: MapRecord | undefined): Wall[] {
  if (!map) return [];
  return map.makerData ? map.makerData.walls : (map.walls ?? []);
}

/** Where a map's walls are stored: in its Map Maker data, or on the map record for uploaded images. */
export function wallPatch(map: MapRecord, walls: Wall[]): Partial<MapRecord> {
  return map.makerData ? { makerData: { ...map.makerData, walls } } : { walls };
}

const blocks = (w: Wall) => !(w.door && w.open);

/** True when segment a→b touches segment c→d (touching counts, so rays can't slip through wall corners). */
function hits(ax: number, ay: number, bx: number, by: number, cx: number, cy: number, dx: number, dy: number): boolean {
  const d1 = (dx - cx) * (ay - cy) - (dy - cy) * (ax - cx);
  const d2 = (dx - cx) * (by - cy) - (dy - cy) * (bx - cx);
  const d3 = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
  const d4 = (bx - ax) * (dy - ay) - (by - ay) * (dx - ax);
  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) return true;
  const on = (px: number, py: number, qx: number, qy: number, rx: number, ry: number) =>
    Math.min(px, qx) - 1e-9 <= rx && rx <= Math.max(px, qx) + 1e-9 && Math.min(py, qy) - 1e-9 <= ry && ry <= Math.max(py, qy) + 1e-9;
  if (Math.abs(d1) < 1e-9 && on(cx, cy, dx, dy, ax, ay)) return true;
  if (Math.abs(d2) < 1e-9 && on(cx, cy, dx, dy, bx, by)) return true;
  if (Math.abs(d3) < 1e-9 && on(ax, ay, bx, by, cx, cy)) return true;
  if (Math.abs(d4) < 1e-9 && on(ax, ay, bx, by, dx, dy)) return true;
  return false;
}

const SAMPLES: [number, number][] = [[0.5, 0.5], [0.12, 0.12], [0.88, 0.12], [0.12, 0.88], [0.88, 0.88]];

/**
 * Cells ("x,y") that any viewer can see. `rangeCells` null means unlimited.
 * A cell counts as seen if a clear line runs from the viewer's centre to its centre or one of its corners.
 */
export function computeVisible(viewers: Viewer[], walls: Wall[], cols: number, rows: number, rangeCells: number | null): Set<string> {
  const seen = new Set<string>();
  const blocking = walls.filter(blocks);
  for (const v of viewers) {
    const ox = v.x + v.size / 2, oy = v.y + v.size / 2;
    const r = rangeCells ?? Math.max(cols, rows);
    const x0 = Math.max(0, Math.floor(ox - r - 1)), x1 = Math.min(cols - 1, Math.ceil(ox + r));
    const y0 = Math.max(0, Math.floor(oy - r - 1)), y1 = Math.min(rows - 1, Math.ceil(oy + r));
    // walls near this viewer only
    const near = blocking.filter((w) => Math.max(w.x1, w.x2) >= x0 - 1 && Math.min(w.x1, w.x2) <= x1 + 1 && Math.max(w.y1, w.y2) >= y0 - 1 && Math.min(w.y1, w.y2) <= y1 + 1);
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const key = `${x},${y}`;
        if (seen.has(key)) continue;
        if (x >= v.x && x < v.x + v.size && y >= v.y && y < v.y + v.size) { seen.add(key); continue; }
        if (rangeCells !== null && Math.hypot(x + 0.5 - ox, y + 0.5 - oy) > rangeCells + 0.5) continue;
        for (const [sx, sy] of SAMPLES) {
          const tx = x + sx, ty = y + sy;
          let clear = true;
          for (const w of near) { if (hits(ox, oy, tx, ty, w.x1, w.y1, w.x2, w.y2)) { clear = false; break; } }
          if (clear) { seen.add(key); break; }
        }
      }
    }
  }
  return seen;
}

/** Distance (in grid units) from point p to wall w, for click-to-erase and door toggling. */
export function distToWall(px: number, py: number, w: Wall): number {
  const dx = w.x2 - w.x1, dy = w.y2 - w.y1;
  const len2 = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((px - w.x1) * dx + (py - w.y1) * dy) / len2));
  return Math.hypot(px - (w.x1 + t * dx), py - (w.y1 + t * dy));
}
