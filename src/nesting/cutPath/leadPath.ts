import type { Point2D } from '../types'
import { degToRad, distance, pointInPolygon } from '../polygonUtils'
import { segmentsIntersect } from './geometry'
import type { ScrapFrame } from './ring'
import type { CutCurve, LeadSpec } from './types'

/** Path of a lead: its two ends and the curve when it is an arc. */
export interface LeadPath {
  readonly points: readonly [Point2D, Point2D]
  readonly curve?: CutCurve
}

const ARC_SAMPLES = 12

/**
 * Build a lead on the scrap side of a contour.
 *
 * A straight lead makes `angle` degrees with the cut (90 is perpendicular). An arc lead is tangent to the contour, has
 * `length` as radius and `angle` as sweep.
 *
 * @param at - Point of the contour where the lead starts or ends.
 * @param frame - Scrap frame at that point.
 * @param lead - Lead rules; `placement` is not read.
 * @param kind - `in` ends at the contour and `out` leaves it.
 * @returns The path in the travel direction.
 */
export function leadPath(at: Point2D, frame: ScrapFrame, lead: LeadSpec, kind: 'in' | 'out'): LeadPath {
  const { normal, tangent } = frame
  const angle = degToRad(lead.angle)
  const along = kind === 'in' ? -1 : 1
  const move = (alongTangent: number, alongNormal: number): Point2D => ({
    x: at.x + tangent.x * alongTangent + normal.x * alongNormal,
    y: at.y + tangent.y * alongTangent + normal.y * alongNormal,
  })
  const free = lead.type === 'arc'
    ? move(along * Math.sin(angle) * lead.length, (1 - Math.cos(angle)) * lead.length)
    : move(along * Math.cos(angle) * lead.length, Math.sin(angle) * lead.length)
  const points: [Point2D, Point2D] = kind === 'in' ? [free, { ...at }] : [{ ...at }, free]
  if (lead.type !== 'arc') return { points }
  const clockwise = tangent.x * normal.y - tangent.y * normal.x < 0
  return { points, curve: { type: 'arc', center: move(0, lead.length), clockwise } }
}

/** Points that follow the lead closely enough to check it against the contours. */
function sample(path: LeadPath, at: Point2D): Point2D[] {
  const free = distance(path.points[0], at) > distance(path.points[1], at) ? path.points[0] : path.points[1]
  if (path.curve?.type !== 'arc') {
    return [free, { x: free.x + (at.x - free.x) * 0.999, y: free.y + (at.y - free.y) * 0.999 }]
  }
  const { center } = path.curve
  const start = Math.atan2(free.y - center.y, free.x - center.x)
  let sweep = Math.atan2(at.y - center.y, at.x - center.x) - start
  while (sweep > Math.PI) sweep -= 2 * Math.PI
  while (sweep < -Math.PI) sweep += 2 * Math.PI
  const radius = distance(at, center)
  return Array.from({ length: ARC_SAMPLES }, (_, index) => {
    const angle = start + (sweep * index) / ARC_SAMPLES
    return { x: center.x + radius * Math.cos(angle), y: center.y + radius * Math.sin(angle) }
  })
}

const crosses = (path: readonly Point2D[], ring: readonly Point2D[]): boolean =>
  path.slice(1).some((point, index) =>
    ring.some((vertex, position) => segmentsIntersect(path[index], point, vertex, ring[(position + 1) % ring.length])))

/**
 * Whether a lead stays in the scrap: on the right side of its own contour and without touching any other.
 *
 * @param path - Lead to check.
 * @param at - Point where it touches the contour.
 * @param own - Ring being cut.
 * @param isOuter - Whether the ring is the outer contour of a part.
 * @param others - Rings of the other contours of the sheet.
 * @returns True when the lead damages no part.
 */
export function leadIsClear(
  path: LeadPath, at: Point2D, own: readonly Point2D[], isOuter: boolean, others: readonly (readonly Point2D[])[],
): boolean {
  const points = sample(path, at)
  if (points.some((point) => pointInPolygon(point, [...own]) === isOuter)) return false
  if (crosses(points, own)) return false
  return !others.some((ring) => crosses(points, ring))
}
