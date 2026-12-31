/**
 * True-Shape Nesting — Separation
 *
 * Pairwise separation predicate (FR-002): no two placed instances may overlap, and their
 * boundaries must stay at least `partToPartClearance` apart. Bounding boxes are the broad
 * phase; the precise test is `ringRelation`, on the real outlines and not on their convex hulls,
 * so a part may sit in the recess of another. It is the same rule `checkSheet` applies.
 */

import type { BoundingBox, Point2D } from '../types'
import { EPSILON } from '../config'
import { bboxesOverlapWithMargin } from '../collision'
import { computeBoundingBox, ensureClosed } from '../polygonUtils'
import { ringRelation } from '../sheet/ringRelation'

function separatedBoxed(
  a: Point2D[],
  bboxA: BoundingBox,
  b: Point2D[],
  clearance: number,
): boolean {
  if (!bboxesOverlapWithMargin(bboxA, computeBoundingBox(b), clearance)) return true
  const { overlaps, distance } = ringRelation(ensureClosed(a), ensureClosed(b), clearance)
  return !overlaps && distance >= clearance - EPSILON
}

/** True when two instances respect `clearance` — no overlap and no closer than the clearance. */
export function isSeparated(
  a: Point2D[],
  b: Point2D[],
  clearance: number,
): boolean {
  return separatedBoxed(a, computeBoundingBox(a), b, clearance)
}

/** True when `candidate` respects `clearance` against every already-placed instance. */
export function isSeparatedFromAll(
  candidate: Point2D[],
  placed: Point2D[][],
  clearance: number,
): boolean {
  const bbox = computeBoundingBox(candidate)
  for (const other of placed) {
    if (!separatedBoxed(candidate, bbox, other, clearance)) return false
  }
  return true
}
