import { expect } from 'expect'
import { checkOrientation, checkSheet, placeOutline } from '../../../../src/nesting'
import type { Point2D, SheetPart } from '../../../../src/nesting'

const ring = (...points: [number, number][]): Point2D[] => points.map(([x, y]) => ({ x, y }))
const box = (x: number, y: number, w: number, h: number): Point2D[] => ring([x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y])
const part = (key: string, ...rings: Point2D[][]): SheetPart => ({ key, rings })
const check = (parts: SheetPart[], extra: Partial<Parameters<typeof checkSheet>[0]> = {}) =>
  checkSheet({ sheet: { width: 1000, height: 500 }, parts, edgeClearance: 10, partToPartClearance: 5, ...extra })
const codes = (...args: Parameters<typeof check>) => check(...args).map(({ code }) => code)

const L = ring([20, 20], [120, 20], [120, 40], [40, 40], [40, 120], [20, 120], [20, 20])

describe('checkSheet', () => {
  it('accepts parts exactly at the limits', () => {
    expect(codes([part('a', box(10, 10, 100, 100)), part('b', box(115, 10, 100, 100))])).toEqual([])
  })

  it('reports each pair once, with both parts', () => {
    expect(check([part('a', box(10, 10, 100, 100)), part('b', box(60, 10, 100, 100))])).toMatchObject([
      { code: 'OVERLAP', partKey: 'a', otherPartKey: 'b' },
    ])
  })

  for (const [name, other] of [
    ['the same place', box(10, 10, 100, 100)],
    ['inside', box(30, 30, 20, 20)],
    ['sharing two sides', box(10, 10, 50, 100)],
    ['crossing like a plus sign', box(40, 5, 20, 200)],
  ] as const) {
    it(`refuses a part in ${name}`, () => {
      expect(codes([part('a', box(10, 10, 100, 100)), part('b', other)], { edgeClearance: 0 })).toEqual(['OVERLAP'])
    })
  }

  it('allows touching parts only without clearance', () => {
    const touching = [part('a', box(10, 10, 100, 100)), part('b', box(110, 10, 100, 100))]
    expect(codes(touching, { partToPartClearance: 0 })).toEqual([])
    expect(codes(touching)).toEqual(['SPACING_TOO_SMALL'])
  })

  it('accepts a part inside the corner of an L, where the convex hulls overlap', () => {
    expect(codes([part('a', L), part('b', box(50, 50, 60, 60))])).toEqual([])
    expect(codes([part('a', L), part('b', box(43, 50, 60, 60))])).toEqual(['SPACING_TOO_SMALL'])
  })

  it('accepts a part inside the hole of another, with clearance', () => {
    const frame = part('a', box(10, 10, 200, 200), box(30, 30, 160, 160))
    expect(codes([frame, part('b', box(50, 50, 50, 50))])).toEqual([])
    expect(codes([frame, part('b', box(32, 50, 50, 50))])).toEqual(['SPACING_TOO_SMALL'])
    expect(codes([frame, part('b', box(20, 50, 50, 50))])).toEqual(['OVERLAP'])
  })

  it('refuses the border and the exclusion zones', () => {
    expect(codes([part('a', box(9, 10, 100, 100))])).toEqual(['OUTSIDE_USABLE_AREA'])
    expect(codes([part('a', box(891, 10, 100, 100))])).toEqual(['OUTSIDE_USABLE_AREA'])
    const exclusions = [{ id: 'z', outline: ring([100, 100], [200, 100], [200, 200], [100, 200]) }]
    expect(check([part('a', box(50, 50, 80, 80))], { sheet: { width: 1000, height: 500, exclusions } })).toMatchObject([
      { code: 'FORBIDDEN_ZONE', partKey: 'a', zoneId: 'z' },
    ])
    expect(codes([part('a', box(210, 50, 80, 80))], { sheet: { width: 1000, height: 500, exclusions } })).toEqual([])
  })

  it('checks only the chosen parts, against all the others', () => {
    const parts = [part('a', box(10, 10, 100, 100)), part('b', box(60, 10, 100, 100)), part('c', box(0, 300, 50, 50))]
    expect(check(parts, { only: new Set(['b']) })).toMatchObject([{ code: 'OVERLAP', partKey: 'b', otherPartKey: 'a' }])
  })

  it('checks 400 round parts in less than a second', () => {
    const circle = (cx: number, cy: number) =>
      Array.from({ length: 65 }, (_, i) => ({ x: cx + 10 * Math.cos((Math.PI * (i % 64)) / 32), y: cy + 10 * Math.sin((Math.PI * (i % 64)) / 32) }))
    const parts = Array.from({ length: 400 }, (_, i) => part(`p${i}`, circle(30 + (i % 38) * 25, 30 + Math.floor(i / 38) * 25)))
    const start = performance.now()
    expect(codes(parts)).toEqual([])
    expect(performance.now() - start).toBeLessThan(1000)
  })
})

describe('placeOutline', () => {
  const outline = { outer: ring([0, 0], [100, 0], [100, 50], [0, 50]), holes: [ring([10, 10], [20, 10], [20, 20], [10, 20])] }

  it('turns, then puts the lower left corner of the outer box at the position', () => {
    const [outer, hole] = placeOutline(outline, { x: 5, y: 7, angle: 90, mirrored: false })
    expect(Math.min(...outer.map(({ x }) => x))).toBeCloseTo(5)
    expect(Math.max(...outer.map(({ x }) => x))).toBeCloseTo(55)
    expect(Math.min(...outer.map(({ y }) => y))).toBeCloseTo(7)
    expect(Math.max(...outer.map(({ y }) => y))).toBeCloseTo(107)
    expect(Math.min(...hole.map(({ x }) => x))).toBeCloseTo(5 + 30)
    expect(Math.min(...hole.map(({ y }) => y))).toBeCloseTo(7 + 10)
  })

  it('mirrors before turning and keeps every ring closed and counter-clockwise', () => {
    const rings = placeOutline(outline, { x: 0, y: 0, angle: 0, mirrored: true })
    expect(Math.min(...rings[1].map(({ x }) => x))).toBeCloseTo(80)
    for (const placed of rings) {
      expect(placed[0]).toEqual(placed.at(-1))
      const area = placed.slice(1).reduce((sum, p, i) => sum + placed[i].x * p.y - p.x * placed[i].y, 0)
      expect(area).toBeGreaterThan(0)
    }
  })
})

describe('checkOrientation', () => {
  const rules = { allowedAngles: [0, 90], allowMirror: false }

  for (const [placement, given, expected] of [
    [{ angle: 90, mirrored: false }, rules, []],
    [{ angle: 360, mirrored: false }, rules, []],
    [{ angle: 45, mirrored: false }, rules, ['ROTATION_NOT_ALLOWED']],
    [{ angle: 0, mirrored: true }, rules, ['MIRROR_NOT_ALLOWED']],
    [{ angle: 90, mirrored: false }, { ...rules, grainAngle: 0 }, ['GRAIN_LOCKED']],
    [{ angle: 180, mirrored: false }, { ...rules, allowedAngles: [0, 180], grainAngle: 0 }, []],
  ] as const) {
    it(`judges ${JSON.stringify([placement, given])}`, () => {
      expect(checkOrientation('a', placement, given).map(({ code }) => code)).toEqual(expected)
    })
  }
})
