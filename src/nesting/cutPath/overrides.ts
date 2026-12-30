import type { CutContour, CutLayout, CutProcessProfile } from './types'
import { listWaitingContours } from './dependencies'
import { transformedContour } from './geometry'
import { startRingAt } from './ring'

/**
 * Check the per-contour overrides of a layout.
 *
 * @param layout - Layout to check.
 * @throws {Error} When an override names an unknown contour or has a value out of range.
 */
export function validateOverrides(layout: CutLayout): void {
  const known = new Set(layout.contours.map((contour) => contour.id))
  for (const [id, override] of Object.entries(layout.overrides ?? {})) {
    if (!known.has(id)) throw new Error(`Override of unknown contour ${id}`)
    const { startRatio, order } = override
    if (startRatio !== undefined && !(startRatio >= 0 && startRatio <= 1)) {
      throw new Error(`startRatio of contour ${id} must be between 0 and 1`)
    }
    if (order !== undefined && !Number.isFinite(order)) throw new Error(`order of contour ${id} must be a finite number`)
  }
}

/**
 * Apply the start overrides: each contour gets its placed ring starting at the requested point.
 *
 * @param layout - Layout with overrides; not mutated.
 * @returns The contours to plan.
 */
export function contoursWithStart(layout: CutLayout): CutContour[] {
  return layout.contours.map((contour) => {
    const ratio = layout.overrides?.[contour.id]?.startRatio
    if (ratio === undefined) return contour
    return { ...contour, placement: { ...contour.placement, transformedVertices: startRingAt(transformedContour(contour), ratio) } }
  })
}

/**
 * Process rules of one contour: the profile with the override of the contour on top.
 *
 * @param contour - Contour to cut.
 * @param layout - Layout with the overrides.
 * @param profile - Profile of the sheet.
 * @returns The effective profile.
 */
export function profileOfContour(contour: CutContour, layout: CutLayout, profile: CutProcessProfile): CutProcessProfile {
  const override = layout.overrides?.[contour.id]
  if (!override?.lead && !override?.tabs) return profile
  return {
    ...profile,
    ...(override.lead ? { lead: override.lead, pierce: { clearance: profile.pierce.clearance } } : {}),
    ...(override.tabs ? { tabs: override.tabs } : {}),
  }
}

/**
 * Put the contours with a manual position first, in that order, and keep each one after the contours it waits for.
 *
 * @param ordered - Contours in the order of the strategy.
 * @param layout - Layout with the overrides.
 * @returns The final order.
 */
export function applyManualOrder(ordered: readonly CutContour[], layout: CutLayout): CutContour[] {
  const position = (contour: CutContour): number => layout.overrides?.[contour.id]?.order ?? Infinity
  if (ordered.every((contour) => position(contour) === Infinity)) return [...ordered]
  const wanted = ordered
    .map((contour, index) => ({ contour, index, position: position(contour) }))
    .sort((a, b) => (a.position === b.position ? a.index - b.index : a.position - b.position))
    .map((item) => item.contour)
  const waiting = listWaitingContours(ordered)
  const result: CutContour[] = []
  const done = new Set<string>()
  const add = (contour: CutContour): void => {
    if (done.has(contour.id)) return
    done.add(contour.id)
    for (const other of wanted) if (waiting.get(other.id)?.includes(contour.id)) add(other)
    result.push(contour)
  }
  wanted.forEach(add)
  return result
}
