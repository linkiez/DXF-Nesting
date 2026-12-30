import { bboxesOverlapWithMargin } from '../collision'
import { EPSILON } from '../config'
import type { Violation } from '../edit'
import { violation } from '../edit/violation'
import { computeBoundingBox, ensureClosed } from '../polygonUtils'
import type { BoundingBox } from '../types'
import { ringRelation } from './ringRelation'
import type { SheetCheckRequest, SheetPart } from './types'

interface BoxedPart extends SheetPart {
  readonly box: BoundingBox
}

/** Relation of two parts; a part inside the hole of the other does not overlap it. */
function relate(a: SheetPart, b: SheetPart, clearance: number): { overlaps: boolean; distance: number } {
  const outer = ringRelation(a.rings[0], b.rings[0], clearance)
  if (!outer.overlaps) return outer
  for (const [inner, host] of [[a, b], [b, a]]) {
    for (const hole of host.rings.slice(1)) {
      const inHole = ringRelation(inner.rings[0], hole, clearance)
      if (inHole.within) return { overlaps: false, distance: inHole.distance }
    }
  }
  return { overlaps: true, distance: 0 }
}

function pairViolation(a: SheetPart, b: SheetPart, clearance: number): Violation[] {
  const { overlaps, distance } = relate(a, b, clearance)
  const context = { partKey: a.key, otherPartKey: b.key }
  if (overlaps) return [violation('OVERLAP', context)]
  return distance < clearance - EPSILON ? [violation('SPACING_TOO_SMALL', { ...context, value: distance, limit: clearance })] : []
}

function placeViolations(part: BoxedPart, { sheet, edgeClearance }: SheetCheckRequest): Violation[] {
  const { box, key } = part
  const usable = box.minX >= edgeClearance - EPSILON && box.minY >= edgeClearance - EPSILON &&
    box.maxX <= sheet.width - edgeClearance + EPSILON && box.maxY <= sheet.height - edgeClearance + EPSILON
  const zones = (sheet.exclusions ?? []).filter(({ id, outline }) => relate(part, { key: id, rings: [ensureClosed(outline)] }, 0).overlaps)
  return [
    ...(usable ? [] : [violation('OUTSIDE_USABLE_AREA', { partKey: key })]),
    ...zones.map(({ id }) => violation('FORBIDDEN_ZONE', { partKey: key, zoneId: id })),
  ]
}

/**
 * Checks the parts of a sheet on their real outlines: border, exclusion zones, overlap and distance. The same rule serves
 * who edits on the screen and who validates before generating the program.
 *
 * @param request - Sheet, parts in sheet coordinates and distances.
 * @returns The problems; each pair of parts appears once.
 */
export function checkSheet(request: SheetCheckRequest): Violation[] {
  const { only, partToPartClearance: clearance } = request
  const parts: BoxedPart[] = request.parts.map((part) => ({ ...part, box: computeBoundingBox(part.rings[0]) }))
  const chosen = only ? parts.filter(({ key }) => only.has(key)) : parts
  const checked = new Set<string>()
  return chosen.flatMap((part) => {
    checked.add(part.key)
    const near = parts.filter((other) => !checked.has(other.key) && bboxesOverlapWithMargin(part.box, other.box, clearance + EPSILON))
    return [...placeViolations(part, request), ...near.flatMap((other) => pairViolation(part, other, clearance))]
  })
}
