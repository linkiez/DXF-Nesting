import type { BoundingBox, Point2D } from '../types'
import type { CutContour } from './types'
import { pointInPolygon } from '../polygonUtils'
import { contourBounds, transformedContour } from './geometry'

/** Placed ring with its bounding box. */
interface PlacedRing {
  ring: Point2D[]
  bounds: BoundingBox
}

/**
 * Whether a placed contour lies inside another one. The parts of a sheet do not overlap, so one point is enough.
 *
 * @param inner - Contour that may be inside.
 * @param outer - Contour around it.
 * @returns `true` when it is inside.
 */
export const isRingInside = (inner: PlacedRing, outer: PlacedRing): boolean =>
  inner.bounds.minX >= outer.bounds.minX && inner.bounds.minY >= outer.bounds.minY &&
  inner.bounds.maxX <= outer.bounds.maxX && inner.bounds.maxY <= outer.bounds.maxY &&
  pointInPolygon(inner.ring[0], outer.ring)

/**
 * Which contours must wait for another one. An outer contour waits for its holes, and a hole waits for the parts placed
 * inside it: after the hole is cut, the material that holds them is loose.
 *
 * @param contours - Contours of one sheet.
 * @returns For each contour, the ids of the contours that can be cut only after it.
 */
export function listWaitingContours(contours: readonly CutContour[]): Map<string, string[]> {
  const waiting = new Map<string, string[]>()
  const add = (first: string, then: string): void => {
    const others = waiting.get(first)
    if (others) others.push(then)
    else waiting.set(first, [then])
  }
  const placed = contours.map((contour) => ({ contour, ring: transformedContour(contour), bounds: contourBounds(contour) }))
  const outers = placed.filter(({ contour }) => contour.isOuter)
  for (const inner of placed) {
    const { contour: hole } = inner
    if (hole.isOuter) continue
    if (hole.parentContourId) add(hole.id, hole.parentContourId)
    for (const outer of outers) {
      if (outer.contour.id !== hole.parentContourId && isRingInside(outer, inner)) add(outer.contour.id, hole.id)
    }
  }
  return waiting
}
