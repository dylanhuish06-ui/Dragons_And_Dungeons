import { generateMap, specFromText, MAP_KINDS, MapSpecSchema } from './generate';
import { TERRAIN, STAMPS } from './render';
import { computeVisible } from '../battle-map/vision';

describe('procedural maps', () => {
  for (const kind of MAP_KINDS) {
    it(`builds a valid ${kind} map`, () => {
      const g = generateMap({ kind, seed: 42, features: ['road', 'river', 'campfire', 'treasure'] });
      const d = g.data;
      expect(d.tiles).toHaveLength(d.cols * d.rows);
      for (const t of d.tiles) expect(TERRAIN[t]).toBeDefined();
      for (const s of d.stamps) { expect(STAMPS as readonly string[]).toContain(s.kind); expect(s.x).toBeGreaterThanOrEqual(0); expect(s.y).toBeLessThan(d.rows); }
      expect(new Set(d.stamps.map((s) => `${s.x},${s.y}`)).size).toBe(d.stamps.length); // one prop per cell
      for (const w of d.walls) for (const v of [w.x1, w.x2]) expect(v).toBeLessThanOrEqual(d.cols);
      expect(g.partyStart.x).toBeLessThan(d.cols);
      expect(d.stamps.length).toBeGreaterThan(0);
    });
  }

  it('is repeatable with the same seed and different with another', () => {
    const a = generateMap({ kind: 'dungeon', seed: 7 }), b = generateMap({ kind: 'dungeon', seed: 7 }), c = generateMap({ kind: 'dungeon', seed: 8 });
    expect(JSON.stringify(a.data)).toBe(JSON.stringify(b.data));
    expect(JSON.stringify(a.data)).not.toBe(JSON.stringify(c.data));
  });

  it('makes dungeons with doors whose rooms connect, and caves you can walk through', () => {
    const d = generateMap({ kind: 'dungeon', seed: 3, cols: 36, rows: 24 }).data;
    expect(d.walls.some((w) => w.door)).toBe(true);
    const cave = generateMap({ kind: 'cave', seed: 5 });
    const open = cave.data.tiles.filter((t) => t !== 'rockwall').length;
    expect(open).toBeGreaterThan(cave.data.cols * cave.data.rows * 0.25);
    expect(cave.data.walls.every((w) => w.hidden)).toBe(true);
    // rock walls block sight inside the cave
    const seen = computeVisible([{ ...cave.partyStart, size: 1 }], cave.data.walls, cave.data.cols, cave.data.rows, null);
    expect(seen.size).toBeLessThan(cave.data.cols * cave.data.rows);
  });

  it('applies designer areas and props on top', () => {
    const g = generateMap({ kind: 'wilderness', seed: 1, areas: [{ terrain: 'lava', x: 2, y: 2, w: 3, h: 2 }], props: [{ kind: 'altar', x: 10, y: 10 }] });
    expect(g.data.tiles[2 * g.data.cols + 2]).toBe('lava');
    expect(g.data.stamps.find((s) => s.x === 10 && s.y === 10)?.kind).toBe('altar');
  });

  it('reads plain descriptions', () => {
    const s = specFromText('A moonlit goblin camp in the forest beside a river, with a campfire');
    expect(s).toMatchObject({ kind: 'wilderness', biome: 'forest', mood: 'night' });
    expect(s.features).toEqual(expect.arrayContaining(['camp', 'river', 'campfire']));
    expect(specFromText('torchlit crypt with an altar and treasure').kind).toBe('dungeon');
    expect(specFromText('the Leaky Bucket tavern').interior).toBe('tavern');
    expect(specFromText('a small cave with a pool').cols).toBe(20);
  });

  it('rejects nonsense specs from outside', () => {
    expect(() => MapSpecSchema.parse({ kind: 'spaceship' })).toThrow();
    expect(MapSpecSchema.parse({ cols: 40 }).rows).toBe(20);
  });
});
