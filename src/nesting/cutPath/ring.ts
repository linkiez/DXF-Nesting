import type { Point2D } from '../types'
import { EPSILON } from '../config'
import { distance, signedArea } from '../polygonUtils'
import { routeDistance } from './geometry'

const closed = (ring: readonly Point2D[]): Point2D[] => {
  const first = ring[0]
  const last = ring[ring.length - 1]
  const points = ring.map((point) => ({ x: point.x, y: point.y }))
  return first && distance(first, last) > EPSILON ? [...points, { x: first.x, y: first.y }] : points
}

/**
 * Part of a closed ring between two distances measured along it from its first vertex.
 *
 * @param ring - Closed ring.
 * @param from - Start distance.
 * @param to - End distance; not smaller than `from`.
 * @returns The path, with the interpolated ends and every vertex between them.
 */
export function slicePath(ring: readonly Point2D[], from: number, to: number): Point2D[] {
  const points = closed(ring)
  const path: Point2D[] = []
  const push = (point: Point2D): void => {
    if (path.length === 0 || distance(path[path.length - 1], point) > EPSILON) path.push(point)
  }
  let travelled = 0
  for (let index = 1; index < points.length; index += 1) {
    const start = points[index - 1]
    const end = points[index]
    const length = distance(start, end)
    const at = (target: number): Point2D => {
      const ratio = Math.min(1, Math.max(0, (target - travelled) / length))
      return { x: start.x + (end.x - start.x) * ratio, y: start.y + (end.y - start.y) * ratio }
    }
    if (length > EPSILON && travelled + length >= from - EPSILON && travelled <= to + EPSILON) {
      push(at(from))
      push(at(to))
    }
    travelled += length
  }
  return path
}

/**
 * The same closed ring starting at another point of its perimeter, in the same direction.
 *
 * @param ring - Closed ring.
 * @param ratio - New start, from 0 to 1 of the perimeter.
 * @returns A closed ring whose first and last points are the new start.
 */
export function startRingAt(ring: readonly Point2D[], ratio: number): Point2D[] {
  const points = closed(ring)
  const perimeter = routeDistance(points)
  const target = (ratio % 1) * perimeter
  if (target <= EPSILON) return points
  const result = [...slicePath(points, target, perimeter), ...slicePath(points, 0, target).slice(1)]
  result[result.length - 1] = { ...result[0] }
  return result
}

/** Unit frame at a point of a ring: `normal` points to the scrap and `tangent` follows the cut. */
export interface ScrapFrame {
  readonly normal: Point2D
  readonly tangent: Point2D
}

const unit = (from: Point2D, to: Point2D): Point2D => {
  const length = Math.max(distance(from, to), EPSILON)
  return { x: (to.x - from.x) / length, y: (to.y - from.y) / length }
}

/**
 * Whether the scrap is on the left of the cut: the side to which the tool must be offset.
 *
 * @param ring - Closed ring in the direction of the cut.
 * @param isOuter - Whether the ring is the outer contour of a part.
 * @returns True for left, false for right.
 */
export const scrapIsLeft = (ring: readonly Point2D[], isOuter: boolean): boolean => signedArea([...ring]) > 0 !== isOuter

/**
 * Frame of the scrap side where a path starts or ends on a ring.
 *
 * The scrap is inside a hole and outside a part. At a corner the normal is the bisector, so a lead leaves both sides.
 *
 * @param before - Previous point of the ring.
 * @param at - Point where the lead touches the contour.
 * @param after - Next point of the ring.
 * @param ring - Whole ring, used for its direction.
 * @param isOuter - Whether the ring is the outer contour of a part.
 * @returns The unit frame.
 */
export function scrapFrame(before: Point2D, at: Point2D, after: Point2D, ring: readonly Point2D[], isOuter: boolean): ScrapFrame {
  const incoming = unit(before, at)
  const outgoing = unit(at, after)
  const left = scrapIsLeft(ring, isOuter)
  const side = (d: Point2D): Point2D => (left ? { x: -d.y, y: d.x } : { x: d.y, y: -d.x })
  const first = side(incoming)
  const second = side(outgoing)
  const sum = { x: first.x + second.x, y: first.y + second.y }
  const length = Math.hypot(sum.x, sum.y)
  const normal = length <= 1e-6 ? second : { x: sum.x / length, y: sum.y / length }
  return { normal, tangent: left ? { x: normal.y, y: -normal.x } : { x: -normal.y, y: normal.x } }
}

/**
 * Middles of the longest sides of a ring, as ratios of its perimeter.
 *
 * @param ring - Closed ring.
 * @param limit - Largest number of ratios.
 * @returns The ratios, longest side first; ties keep the order of the ring.
 */
export function longestSideMiddles(ring: readonly Point2D[], limit: number): number[] {
  const perimeter = routeDistance(ring)
  let travelled = 0
  return ring.slice(1)
    .map((point, index) => {
      const length = distance(ring[index], point)
      const ratio = (travelled + length / 2) / perimeter
      travelled += length
      return { length, ratio }
    })
    .sort((a, b) => b.length - a.length)
    .slice(0, limit)
    .map((side) => side.ratio)
}
