import { EPSILON } from '../config'
import { computeBoundingBox, pointInPolygon } from '../polygonUtils'
import type { Point2D } from '../types'

type Ring = readonly Point2D[]

const cross = (o: Point2D, a: Point2D, b: Point2D): number => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x)

function toSegment(p: Point2D, a: Point2D, b: Point2D): number {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const length = dx * dx + dy * dy
  const t = length === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / length))
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy)
}

const toRing = (p: Point2D, ring: Ring): number => {
  let best = Infinity
  for (let i = 1; i < ring.length; i++) best = Math.min(best, toSegment(p, ring[i - 1], ring[i]))
  return best
}

const strictlyInside = (p: Point2D, ring: Ring): boolean => pointInPolygon(p, ring as Point2D[]) && toRing(p, ring) > EPSILON

/** Sides that cross in the middle of both, and not only touch. */
function crosses(a: Point2D, b: Point2D, c: Point2D, d: Point2D): boolean {
  const scale = EPSILON * (Math.hypot(b.x - a.x, b.y - a.y) + Math.hypot(d.x - c.x, d.y - c.y))
  const [c1, c2, c3, c4] = [cross(a, b, c), cross(a, b, d), cross(c, d, a), cross(c, d, b)]
  return Math.min(Math.abs(c1), Math.abs(c2), Math.abs(c3), Math.abs(c4)) > scale && c1 > 0 !== c2 > 0 && c3 > 0 !== c4 > 0
}

interface Side {
  readonly start: Point2D
  readonly end: Point2D
  readonly minX: number
  readonly maxX: number
  readonly minY: number
  readonly maxY: number
}

type Box = Pick<Side, 'minX' | 'maxX' | 'minY' | 'maxY'>

/** Whether two boxes are farther apart than `reach`. */
const apart = (a: Box, b: Box, reach: number): boolean =>
  a.minX - b.maxX > reach || b.minX - a.maxX > reach || a.minY - b.maxY > reach || b.minY - a.maxY > reach

/** Sides of a ring close enough to the other ring to matter. */
function sidesNear(ring: Ring, other: Ring, reach: number): Side[] {
  const box = computeBoundingBox(other as Point2D[])
  return ring.slice(1).map((end, index) => {
    const start = ring[index]
    return {
      start, end,
      minX: Math.min(start.x, end.x), maxX: Math.max(start.x, end.x),
      minY: Math.min(start.y, end.y), maxY: Math.max(start.y, end.y),
    }
  }).filter((side) => !apart(side, box, reach))
}

/** Shortest distance between the sides, up to `limit`, or `null` when they cross. */
function sideDistance(a: Ring, b: Ring, limit: number): number | null {
  const others = sidesNear(b, a, limit)
  let best = limit
  for (const side of sidesNear(a, b, limit)) {
    for (const other of others) {
      if (apart(side, other, best)) continue
      const { start: p, end: q } = side
      const { start: r, end: s } = other
      if (crosses(p, q, r, s)) return null
      best = Math.min(best, toSegment(p, r, s), toSegment(q, r, s), toSegment(r, p, q), toSegment(s, p, q))
    }
  }
  return best
}

/** Points in the middle of each stretch of the sides of `a` between the places where `b` touches them. */
function stretchMiddles(a: Ring, b: Ring): Point2D[] {
  return a.slice(1).flatMap((end, index) => {
    const start = a[index]
    const [dx, dy] = [end.x - start.x, end.y - start.y]
    const length = dx * dx + dy * dy
    if (length === 0) return []
    const cuts = b
      .filter((p) => toSegment(p, start, end) <= EPSILON)
      .map((p) => ((p.x - start.x) * dx + (p.y - start.y) * dy) / length)
      .filter((t) => t > 0 && t < 1)
    const stops = [0, ...cuts.sort((s, t) => s - t), 1]
    return stops.slice(1).map((stop, i) => {
      const t = (stops[i] + stop) / 2
      return { x: start.x + t * dx, y: start.y + t * dy }
    })
  })
}

const sameRing = (a: Ring, b: Ring): boolean =>
  [...a, ...stretchMiddles(a, b)].every((p) => toRing(p, b) <= EPSILON) && [...b, ...stretchMiddles(b, a)].every((p) => toRing(p, a) <= EPSILON)

/**
 * How two closed rings stand to each other, on their real outlines and not on their convex hulls.
 *
 * @param a - First ring.
 * @param b - Second ring.
 * @param limit - Distance that already is enough; the search stops being exact above it.
 * @returns `overlaps` when they share area, `within` when `a` is inside `b`, and the distance between their sides.
 */
export function ringRelation(a: Ring, b: Ring, limit: number): { overlaps: boolean; within: boolean; distance: number } {
  const distance = sideDistance(a, b, limit + 1)
  if (distance === null) return { overlaps: true, within: false, distance: 0 }
  if (distance > EPSILON) {
    const within = pointInPolygon(a[0], b as Point2D[])
    return { overlaps: within || pointInPolygon(b[0], a as Point2D[]), within, distance }
  }
  const inside = (points: Point2D[], ring: Ring): boolean => points.some((p) => strictlyInside(p, ring))
  const aInB = inside([...a, ...stretchMiddles(a, b)], b)
  const bInA = inside([...b, ...stretchMiddles(b, a)], a)
  return { overlaps: aInB || bInA || sameRing(a, b), within: aInB && !bInA, distance }
}
