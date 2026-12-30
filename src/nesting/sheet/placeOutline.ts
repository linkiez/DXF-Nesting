import { computeBoundingBox, ensureClosed, normalizeWinding, rotatePoint } from '../polygonUtils'
import type { Point2D } from '../types'
import type { OutlinePlacement, PartOutline } from './types'

const ORIGIN = { x: 0, y: 0 }

/**
 * Puts the outline of a part on the sheet: mirrors it, turns it and moves the lower left corner of its box to the position.
 *
 * @param outline - Outline in the coordinates of the part.
 * @param placement - Position on the sheet.
 * @returns The rings in sheet coordinates, closed and counter-clockwise, with the outer one first.
 * @example
 * ```ts
 * const [outer, ...holes] = placeOutline(outline, { x: 10, y: 10, angle: 90, mirrored: false })
 * ```
 */
export function placeOutline(outline: PartOutline, placement: OutlinePlacement): Point2D[][] {
  const turn = ({ x, y }: Point2D): Point2D => rotatePoint({ x: placement.mirrored ? -x : x, y }, ORIGIN, placement.angle)
  const rings = [outline.outer, ...outline.holes].map((ring) => normalizeWinding(ensureClosed(ring.map(turn))))
  const { minX, minY } = computeBoundingBox(rings[0])
  return rings.map((ring) => ring.map(({ x, y }) => ({ x: x - minX + placement.x, y: y - minY + placement.y })))
}
