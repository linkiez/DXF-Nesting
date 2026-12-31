/**
 * True-Shape Nesting — Sliding On Real Outlines
 *
 * Exact translation of one outline along an axis until it touches the others. For a shift `t`
 * along the axis, the outline is too close to an obstacle only inside a set of intervals:
 *
 * - a vertex of one outline closer than the clearance to a side of the other (the vertical line
 *   through the vertex cut by the side grown by the clearance), and
 * - two sides crossing (the gap between them over the stretch they share).
 *
 * The closest points of two outlines that do not cross are always a vertex and a side, so the
 * union of those intervals is every shift that breaks the clearance. Nothing here uses convex
 * hulls: a part may enter the recess of another.
 *
 * Constitution II (Reuse Before Rewrite): `../sheet/ringRelation` answers whether two outlines in
 * place respect a distance; it does not say how far one may move. No existing code computes the
 * free shift, so this module adds it and the search keeps `ringRelation` as the final check.
 */

import type { Point2D } from '../types'

/** Slack that tells an interval the outline is leaving from one it is entering. */
const SHIFT_EPSILON = 1e-9

/**
 * How far past the end of a blocked interval the outline stops. Resting exactly on the clearance,
 * rounding would make the next slide, along the neighbour, see it as too close and stay put.
 */
const LANDING_SLACK = 1e-6

/** Outline prepared for sliding: closed (first point repeated at the end), with its box. */
export interface SlideRing {
  readonly xs: Float64Array
  readonly ys: Float64Array
  readonly minX: number
  readonly maxX: number
  readonly minY: number
  readonly maxY: number
}

/** Something the moving outline must keep away from. */
export interface SlideObstacle {
  readonly ring: SlideRing
  /** Smallest distance allowed between the two outlines. */
  readonly clearance: number
  /** The moving outline may sit inside this one (a hole of the stock). */
  readonly hollow?: boolean
}

/** Builds a sliding outline; `swap` exchanges the axes, so the same code slides along x. */
export function toSlideRing(vertices: readonly Point2D[], swap = false): SlideRing {
  const closed =
    vertices.length > 1 &&
    vertices[0].x === vertices[vertices.length - 1].x &&
    vertices[0].y === vertices[vertices.length - 1].y
  const count = closed ? vertices.length : vertices.length + 1
  const xs = new Float64Array(count)
  const ys = new Float64Array(count)
  let minX = Infinity
  let maxX = -Infinity
  let minY = Infinity
  let maxY = -Infinity
  for (let i = 0; i < count; i++) {
    const v = vertices[i % vertices.length]
    const x = swap ? v.y : v.x
    const y = swap ? v.x : v.y
    xs[i] = x
    ys[i] = y
    if (x < minX) minX = x
    if (x > maxX) maxX = x
    if (y < minY) minY = y
    if (y > maxY) maxY = y
  }
  return { xs, ys, minX, maxX, minY, maxY }
}

/** Distance from a point to the line through `a` and `b`, or to `a` when they coincide. */
function distanceToChord(p: Point2D, a: Point2D, b: Point2D): number {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const length = Math.hypot(dx, dy)
  if (length === 0) return Math.hypot(p.x - a.x, p.y - a.y)
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (length * length)))
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy)
}

/** Douglas-Peucker over the open stretch `from..to`, marking the points that stay. */
function markKept(points: readonly Point2D[], from: number, to: number, tolerance: number, kept: boolean[]): void {
  const stack: Array<[number, number]> = [[from, to]]
  while (stack.length > 0) {
    const [start, end] = stack.pop() as [number, number]
    let worst = -1
    let worstDistance = tolerance
    for (let i = start + 1; i < end; i++) {
      const d = distanceToChord(points[i], points[start], points[end])
      if (d > worstDistance) {
        worstDistance = d
        worst = i
      }
    }
    if (worst < 0) continue
    kept[worst] = true
    stack.push([start, worst], [worst, end])
  }
}

/**
 * Drops the points of a closed outline that stay within `tolerance` of the simplified one. Curves
 * drawn with hundreds of short sides slide much faster, and the caller adds the tolerance to the
 * clearance, so the real outline never gets closer than asked.
 *
 * @returns The same array when nothing was dropped.
 */
export function simplifyRing(vertices: readonly Point2D[], tolerance: number): readonly Point2D[] {
  const count = vertices.length - 1
  if (count < 8 || tolerance <= 0) return vertices
  // The farthest point from the first one splits the ring into two open stretches.
  let far = 1
  let farDistance = -1
  for (let i = 1; i < count; i++) {
    const d = Math.hypot(vertices[i].x - vertices[0].x, vertices[i].y - vertices[0].y)
    if (d > farDistance) {
      farDistance = d
      far = i
    }
  }
  const kept: boolean[] = new Array(count + 1).fill(false)
  kept[0] = true
  kept[far] = true
  kept[count] = true
  markKept(vertices, 0, far, tolerance, kept)
  markKept(vertices, far, count, tolerance, kept)
  const result = vertices.filter((_, i) => kept[i])
  return result.length === vertices.length || result.length < 4 ? vertices : result
}

/** Scratch interval shared by the span helpers; the search is single-threaded. */
const SPAN = new Float64Array(2)

/** Grows the interval in `span` to cover `lo..hi`. */
function widen(span: Float64Array, lo: number, hi: number): void {
  if (lo < span[0]) span[0] = lo
  if (hi > span[1]) span[1] = hi
}

/** Part of the line at horizontal distance `d` from an end of the side that is closer than `c` to it. */
function capSpan(d: number, y: number, c: number, span: Float64Array): void {
  if (Math.abs(d) >= c) return
  const h = Math.sqrt(c * c - d * d)
  widen(span, y - h, y + h)
}

/** Points of the line whose foot falls on the slanted side `a-b` and whose distance to it is below `c`. */
function bandSpan(px: number, ax: number, ay: number, bx: number, by: number, c: number, span: Float64Array): void {
  const da = px - ax
  const dx = bx - ax
  const dy = by - ay
  const length = Math.hypot(dx, dy)
  const k = da * dy
  const one = ay + (k - c * length) / dx
  const other = ay + (k + c * length) / dx
  let from = Math.min(one, other)
  let to = Math.max(one, other)
  if (dy === 0) {
    if (px < Math.min(ax, bx) || px > Math.max(ax, bx)) return
  } else {
    const start = ay - (da * dx) / dy
    const end = ay + (length * length - da * dx) / dy
    from = Math.max(from, Math.min(start, end))
    to = Math.min(to, Math.max(start, end))
  }
  if (from < to) widen(span, from, to)
}

/**
 * Stretch of the vertical line `x = px` closer than `c` to the side `a-b`. The side grown by `c`
 * is convex, so the stretch is one interval; written to `span`, it returns false when empty.
 */
function nearSpan(px: number, ax: number, ay: number, bx: number, by: number, c: number, span: Float64Array): boolean {
  span[0] = Infinity
  span[1] = -Infinity
  const da = px - ax
  capSpan(da, ay, c, span)
  capSpan(px - bx, by, c, span)
  if (bx !== ax) bandSpan(px, ax, ay, bx, by, c, span)
  else if (Math.abs(da) < c && by !== ay) widen(span, Math.min(ay, by), Math.max(ay, by))
  return span[1] > span[0]
}

/** Writes the interval between the two values; false when it is empty. */
function setSpan(span: Float64Array, one: number, other: number): boolean {
  span[0] = Math.min(one, other)
  span[1] = Math.max(one, other)
  return span[1] > span[0]
}

/** Height of the line through the two points at `x`. */
function lineY(x: number, x1: number, y1: number, x2: number, y2: number): number {
  return y1 + ((x - x1) * (y2 - y1)) / (x2 - x1)
}

/** Whether `x` is strictly between the two values. */
function between(x: number, a: number, b: number): boolean {
  return x > Math.min(a, b) && x < Math.max(a, b)
}

/**
 * Shifts along y for which the moving side `e` crosses the fixed side `f`; false when they never
 * do. Sides that only run along each other or meet at an end do not cross.
 */
function crossSpan(
  e1x: number, e1y: number, e2x: number, e2y: number,
  f1x: number, f1y: number, f2x: number, f2y: number,
  span: Float64Array,
): boolean {
  if (e1x === e2x) {
    if (f1x === f2x || !between(e1x, f1x, f2x)) return false
    const yf = lineY(e1x, f1x, f1y, f2x, f2y)
    return setSpan(span, yf - e1y, yf - e2y)
  }
  if (f1x === f2x) {
    if (!between(f1x, e1x, e2x)) return false
    const ye = lineY(f1x, e1x, e1y, e2x, e2y)
    return setSpan(span, f1y - ye, f2y - ye)
  }
  const left = Math.max(Math.min(e1x, e2x), Math.min(f1x, f2x))
  const right = Math.min(Math.max(e1x, e2x), Math.max(f1x, f2x))
  if (!(left < right)) return false
  return setSpan(
    span,
    lineY(left, f1x, f1y, f2x, f2y) - lineY(left, e1x, e1y, e2x, e2y),
    lineY(right, f1x, f1y, f2x, f2y) - lineY(right, e1x, e1y, e2x, e2y),
  )
}

/** Where the blocked shifts go, and the only shifts that matter. */
interface BlockedSink {
  from: number
  to: number
  out: number[]
}

/** Keeps the blocked shifts `lo..hi` when they touch the shifts that matter. */
function pushBlocked(sink: BlockedSink, lo: number, hi: number): void {
  if (hi > sink.from && lo < sink.to) sink.out.push(lo, hi)
}

/** Whether the line `x = px` stays `c` or more to one side of both ends of a side. */
function aside(px: number, c: number, ax: number, bx: number): boolean {
  return px + c <= Math.min(ax, bx) || px - c >= Math.max(ax, bx)
}

/**
 * Shifts that bring one corner closer than `c` to the sides of an outline placed at `ox, oy`.
 * With `cornerMoves` the corner is of the moving outline; otherwise the sides are.
 */
function cornerNearSides(
  px: number, py: number,
  sides: SlideRing, ox: number, oy: number,
  c: number, cornerMoves: boolean, sink: BlockedSink,
): void {
  const { xs, ys } = sides
  for (let j = 0; j < xs.length - 1; j++) {
    const ax = xs[j] + ox
    const bx = xs[j + 1] + ox
    if (aside(px, c, ax, bx)) continue
    if (!nearSpan(px, ax, ys[j] + oy, bx, ys[j + 1] + oy, c, SPAN)) continue
    if (cornerMoves) pushBlocked(sink, SPAN[0] - py, SPAN[1] - py)
    else pushBlocked(sink, py - SPAN[1], py - SPAN[0])
  }
}

/** Shifts that bring any corner of one outline closer than `c` to the sides of the other. */
function cornersNearSides(
  corners: SlideRing, cx: number, cy: number,
  sides: SlideRing, ox: number, oy: number,
  c: number, cornerMoves: boolean, sink: BlockedSink,
): void {
  const { xs, ys } = corners
  const left = sides.minX + ox
  const right = sides.maxX + ox
  for (let i = 0; i < xs.length - 1; i++) {
    const px = xs[i] + cx
    if (px + c <= left || px - c >= right) continue
    cornerNearSides(px, ys[i] + cy, sides, ox, oy, c, cornerMoves, sink)
  }
}

/** Shifts for which one moving side crosses a side of the fixed outline. */
function sideCrossings(
  e1x: number, e1y: number, e2x: number, e2y: number,
  fixed: SlideRing, sink: BlockedSink,
): void {
  const { xs, ys } = fixed
  const eMin = Math.min(e1x, e2x)
  const eMax = Math.max(e1x, e2x)
  for (let j = 0; j < xs.length - 1; j++) {
    const f1x = xs[j]
    const f2x = xs[j + 1]
    if (eMax <= Math.min(f1x, f2x) || eMin >= Math.max(f1x, f2x)) continue
    if (crossSpan(e1x, e1y, e2x, e2y, f1x, ys[j], f2x, ys[j + 1], SPAN)) pushBlocked(sink, SPAN[0], SPAN[1])
  }
}

/** Shifts for which a side of the moving outline crosses a side of the fixed one. */
function collectCrossings(moving: SlideRing, ox: number, oy: number, fixed: SlideRing, sink: BlockedSink): void {
  const { xs, ys } = moving
  for (let i = 0; i < xs.length - 1; i++) {
    const e1x = xs[i] + ox
    const e2x = xs[i + 1] + ox
    if (Math.max(e1x, e2x) <= fixed.minX || Math.min(e1x, e2x) >= fixed.maxX) continue
    sideCrossings(e1x, ys[i] + oy, e2x, ys[i + 1] + oy, fixed, sink)
  }
}

/**
 * Appends to `out`, as `lo, hi` pairs, the shifts along y that put the moving outline (already at
 * `ox, oy`) closer than the clearance to the obstacle. Only shifts inside `from..to` matter.
 */
function collectBlocked(
  moving: SlideRing, ox: number, oy: number,
  { ring: fixed, clearance }: SlideObstacle,
  extra: number,
  from: number, to: number,
  out: number[],
): void {
  const c = clearance + extra
  if (moving.minX + ox - c >= fixed.maxX || moving.maxX + ox + c <= fixed.minX) return
  // The whole obstacle is out of reach of every shift asked for.
  if (moving.minY + oy + from - c >= fixed.maxY || moving.maxY + oy + to + c <= fixed.minY) return

  const sink: BlockedSink = { from, to, out }
  if (c > 0) {
    cornersNearSides(moving, ox, oy, fixed, 0, 0, c, true, sink)
    cornersNearSides(fixed, 0, 0, moving, ox, oy, c, false, sink)
  }
  collectCrossings(moving, ox, oy, fixed, sink)
}

/** Whether the point is strictly inside the outline (ray casting). */
function inside(px: number, py: number, ring: SlideRing, ox: number, oy: number): boolean {
  const { xs, ys } = ring
  let result = false
  for (let i = 0, j = xs.length - 2; i < xs.length - 1; j = i++) {
    const yi = ys[i] + oy
    const yj = ys[j] + oy
    if (yi > py !== yj > py && px < ((xs[j] - xs[i]) * (py - yi)) / (yj - yi) + xs[i] + ox) result = !result
  }
  return result
}

/** Whether, with the boundaries apart, one outline holds the other. */
function nested(moving: SlideRing, ox: number, oy: number, { ring: fixed, hollow }: SlideObstacle): boolean {
  if (moving.minX + ox >= fixed.maxX || moving.maxX + ox <= fixed.minX) return false
  if (moving.minY + oy >= fixed.maxY || moving.maxY + oy <= fixed.minY) return false
  if (!hollow && inside(moving.xs[0] + ox, moving.ys[0] + oy, fixed, 0, 0)) return true
  return inside(fixed.xs[0], fixed.ys[0], moving, ox, oy)
}

/** Order of the `lo, hi` pairs by `lo`. */
function orderPairs(pairs: readonly number[]): Uint32Array {
  const order = new Uint32Array(pairs.length / 2)
  for (let i = 0; i < order.length; i++) order[i] = i
  return order.sort((a, b) => pairs[2 * a] - pairs[2 * b])
}

/** Shift being tried and the next blocked interval to look at. */
interface Climb {
  shift: number
  next: number
}

/** Raises the shift past every blocked interval that covers it. */
function climb(blocked: readonly number[], order: Uint32Array, state: Climb): void {
  for (; state.next < order.length; state.next++) {
    const at = 2 * order[state.next]
    if (blocked[at + 1] <= state.shift) continue
    if (blocked[at] >= state.shift - SHIFT_EPSILON) return
    state.shift = blocked[at + 1] + LANDING_SLACK
  }
}

/** Highest end among the `lo, hi` pairs; `-Infinity` when there is none. */
function highestEnd(pairs: readonly number[]): number {
  let highest = -Infinity
  for (let i = 1; i < pairs.length; i += 2) if (pairs[i] > highest) highest = pairs[i]
  return highest
}

/**
 * Smallest shift along +y, from 0 up to `maxShift`, that leaves the moving outline clear of every
 * obstacle: the lowest free place of that column, even under an overhang.
 *
 * @param moving - Outline to place.
 * @param ox - Where its origin is along x.
 * @param oy - Where its origin starts along y.
 * @param obstacles - What it must keep away from.
 * @param maxShift - Largest shift accepted.
 * @param extra - Added to the clearance of every obstacle.
 * @returns The shift, or `null` when the column has no free place.
 */
export function lowestFreeShift(
  moving: SlideRing, ox: number, oy: number,
  obstacles: readonly SlideObstacle[],
  maxShift: number,
  extra = 0,
): number | null {
  if (maxShift < 0) return null
  const blocked: number[] = []
  for (const obstacle of obstacles) collectBlocked(moving, ox, oy, obstacle, extra, 0, maxShift, blocked)
  const order = orderPairs(blocked)

  const state: Climb = { shift: 0, next: 0 }
  for (;;) {
    climb(blocked, order, state)
    if (state.shift > maxShift) return null
    const at = oy + state.shift
    if (!obstacles.some((obstacle) => nested(moving, ox, at, obstacle))) return state.shift
    // Held inside another outline: the way out is past the next boundary above.
    if (state.next >= order.length) return null
    state.shift = blocked[2 * order[state.next] + 1] + LANDING_SLACK
  }
}

/**
 * How far the moving outline, free where it is, can go toward −y before touching something.
 *
 * @param moving - Outline to slide.
 * @param ox - Where its origin is along x.
 * @param oy - Where its origin is along y.
 * @param obstacles - What it must keep away from.
 * @param maxDrop - Room down to the border.
 * @param extra - Added to the clearance of every obstacle.
 * @returns The distance, between 0 and `maxDrop`.
 */
export function slideDistance(
  moving: SlideRing, ox: number, oy: number,
  obstacles: readonly SlideObstacle[],
  maxDrop: number,
  extra = 0,
): number {
  if (maxDrop <= 0) return 0
  // What stops it is almost always right there: look close first, and farther only when free.
  let reach = Math.min(maxDrop, Math.max(moving.maxY - moving.minY, 1))
  for (;;) {
    const blocked: number[] = []
    for (const obstacle of obstacles) collectBlocked(moving, ox, oy, obstacle, extra, -reach, 0, blocked)
    const stop = highestEnd(blocked)
    // An interval reaching above the start means it is not free here: it stays.
    if (stop > SHIFT_EPSILON) return 0
    if (stop !== -Infinity) return Math.max(0, Math.min(maxDrop, -stop - LANDING_SLACK))
    if (reach >= maxDrop) return maxDrop
    reach = Math.min(maxDrop, reach * 4)
  }
}
