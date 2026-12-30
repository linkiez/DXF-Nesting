import type { Point2D } from '../types'
import { EPSILON } from '../config'
import { distance } from '../polygonUtils'
import type { CutCurve } from './types'

/** Straight run or arc of a fitted path. */
export interface FittedPiece {
  readonly points: readonly Point2D[]
  readonly curve?: Extract<CutCurve, { type: 'arc' }>
}

const MINIMUM_POINTS = 5
const MAXIMUM_SWEEP = Math.PI * 1.75

interface Circle {
  readonly center: Point2D
  readonly radius: number
}

function circleThrough(a: Point2D, b: Point2D, c: Point2D): Circle | undefined {
  const bx = b.x - a.x
  const by = b.y - a.y
  const cx = c.x - a.x
  const cy = c.y - a.y
  const cross = 2 * (bx * cy - by * cx)
  if (Math.abs(cross) <= EPSILON) return undefined
  const b2 = bx * bx + by * by
  const c2 = cx * cx + cy * cy
  const center = { x: a.x + (cy * b2 - by * c2) / cross, y: a.y + (bx * c2 - cx * b2) / cross }
  return { center, radius: distance(center, a) }
}

/** Signed sweep of consecutive points about a center, or undefined when the direction changes. */
function sweepOf(points: readonly Point2D[], center: Point2D): number | undefined {
  let total = 0
  for (let index = 1; index < points.length; index += 1) {
    const from = points[index - 1]
    const to = points[index]
    const cross = (from.x - center.x) * (to.y - center.y) - (from.y - center.y) * (to.x - center.x)
    const dot = (from.x - center.x) * (to.x - center.x) + (from.y - center.y) * (to.y - center.y)
    const step = Math.atan2(cross, dot)
    if (Math.abs(step) <= EPSILON || step * total < 0) return undefined
    total += step
  }
  return total
}

function arcOver(points: readonly Point2D[], tolerance: number): FittedPiece | undefined {
  const last = points[points.length - 1]
  const circle = circleThrough(points[0], points[Math.floor(points.length / 2)], last)
  if (!circle) return undefined
  const { center, radius } = circle
  if (points.some((point) => Math.abs(distance(point, center) - radius) > tolerance)) return undefined
  const chordsFit = points.slice(1).every((point, index) => {
    const middle = { x: (point.x + points[index].x) / 2, y: (point.y + points[index].y) / 2 }
    return Math.abs(radius - distance(middle, center)) <= tolerance
  })
  const sweep = chordsFit ? sweepOf(points, center) : undefined
  if (sweep === undefined || Math.abs(sweep) > MAXIMUM_SWEEP) return undefined
  return { points: [points[0], last], curve: { type: 'arc', center, clockwise: sweep < 0 } }
}

/**
 * Replace runs of short segments with arcs, keeping every source vertex and segment within the tolerance.
 *
 * An arc needs at least five points and sweeps at most 315 degrees, so a full circle becomes two arcs or more. The ends
 * of the path never move.
 *
 * @param path - Open or closed path.
 * @param tolerance - Largest distance between the path and the arc.
 * @returns The pieces in order; each one starts where the previous one ends.
 */
export function fitArcs(path: readonly Point2D[], tolerance: number): FittedPiece[] {
  const pieces: FittedPiece[] = []
  let line: Point2D[] = path.length > 0 ? [path[0]] : []
  const flush = (next: Point2D): void => {
    if (line.length > 1) pieces.push({ points: line })
    line = [next]
  }
  let index = 0
  while (index < path.length - 1) {
    let best: FittedPiece | undefined
    let end = index + MINIMUM_POINTS - 1
    for (; end < path.length; end += 1) {
      const arc = arcOver(path.slice(index, end + 1), tolerance)
      if (!arc) break
      best = arc
    }
    if (best) {
      flush(path[end - 1])
      pieces.push(best)
      index = end - 1
    } else {
      line.push(path[index + 1])
      index += 1
    }
  }
  if (line.length > 1) pieces.push({ points: line })
  return pieces
}
