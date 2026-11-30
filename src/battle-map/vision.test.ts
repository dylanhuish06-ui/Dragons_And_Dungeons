import { computeVisible, distToWall } from './vision';

describe('line of sight', () => {
  it('sees an open room completely', () => {
    const v = computeVisible([{ x: 2, y: 2, size: 1 }], [], 5, 5, null);
    expect(v.size).toBe(25);
  });
  it('a wall hides what is behind it', () => {
    // vertical wall along x=3 from y=0 to y=5
    const v = computeVisible([{ x: 1, y: 2, size: 1 }], [{ x1: 3, y1: 0, x2: 3, y2: 5 }], 6, 5, null);
    expect(v.has('2,2')).toBe(true);
    expect(v.has('3,2')).toBe(false);
    expect(v.has('5,0')).toBe(false);
  });
  it('closed doors block and open doors do not', () => {
    const walls = [{ x1: 3, y1: 0, x2: 3, y2: 2 }, { x1: 3, y1: 2, x2: 3, y2: 3, door: true, open: false }, { x1: 3, y1: 3, x2: 3, y2: 5 }];
    expect(computeVisible([{ x: 1, y: 2, size: 1 }], walls, 6, 5, null).has('4,2')).toBe(false);
    walls[1].open = true;
    expect(computeVisible([{ x: 1, y: 2, size: 1 }], walls, 6, 5, null).has('4,2')).toBe(true);
  });
  it('no peeking through the corner where two walls meet', () => {
    // L-shaped corner at (3,3): wall along x=3 (y 0..3) and along y=3 (x 3..6)
    const walls = [{ x1: 3, y1: 0, x2: 3, y2: 3 }, { x1: 3, y1: 3, x2: 6, y2: 3 }];
    const v = computeVisible([{ x: 1, y: 1, size: 1 }], walls, 6, 6, null);
    expect(v.has('4,1')).toBe(false); // inside the walled-off corner room
    expect(v.has('4,4')).toBe(true); // around the outside
  });
  it('respects sight range', () => {
    const v = computeVisible([{ x: 10, y: 10, size: 1 }], [], 21, 21, 3);
    expect(v.has('13,10')).toBe(true);
    expect(v.has('15,10')).toBe(false);
  });
  it('measures distance to a wall', () => {
    expect(distToWall(1, 1, { x1: 0, y1: 0, x2: 4, y2: 0 })).toBe(1);
  });
});
