import type { Point2D } from '../types'
import { EPSILON } from '../config'
import { distance } from '../polygonUtils'
import { leadCandidate, pierceCandidate } from './entries'
import { fitArcs } from './fitArcs'
import { routeDistance, transformedContour } from './geometry'
import { leadIsClear, leadPath, type LeadPath } from './leadPath'
import { scrapFrame, scrapIsLeft, slicePath } from './ring'
import type { CutAction, CutActionMetadata, CutContour, CutProcessProfile, LeadSpec } from './types'

/** One pierce and the motion that follows it, up to the next pierce. */
export interface ContourPiece {
  readonly pierce: Point2D
  readonly actions: readonly CutAction[]
  readonly end: Point2D
  /** False when a lead would damage a part. */
  readonly leadsClear: boolean
}

interface Piece {
  readonly path: readonly Point2D[]
  readonly isLast: boolean
}

/** Number and width of the gaps of a contour; undefined when it is cut in one piece. */
function gapsOf(contour: CutContour, { tabs }: CutProcessProfile): { count: number; width: number } | undefined {
  if (!tabs.enabled || tabs.style !== 'gap' || !contour.isOuter) return undefined
  const { count = 0, width = 0 } = tabs
  return count >= 1 && width > EPSILON ? { count: Math.floor(count), width } : undefined
}

/** Lengths of the contour to cut; the gaps between them are centred on evenly spread points. */
function piecesOf(ring: readonly Point2D[], profile: CutProcessProfile, contour: CutContour): Piece[] {
  const gaps = gapsOf(contour, profile)
  if (!gaps) return [{ path: ring, isLast: true }]
  const { count, width } = gaps
  const perimeter = routeDistance(ring)
  const center = (index: number): number => (perimeter * index) / (count + 1)
  return Array.from({ length: count + 1 }, (_, index) => {
    const isLast = index === count
    const from = index === 0 ? 0 : center(index) + width / 2
    return { path: slicePath(ring, from, isLast ? perimeter : center(index + 1) - width / 2), isLast }
  })
}

function neighbours(ring: readonly Point2D[], at: Point2D): { before: Point2D; after: Point2D } {
  const last = ring.length - 1
  const vertex = ring.findIndex((point) => distance(point, at) <= EPSILON)
  if (vertex === 0 || vertex === last) return { before: ring[last - 1], after: ring[1] }
  if (vertex > 0) return { before: ring[vertex - 1], after: ring[vertex + 1] }
  let best = 1
  let gap = Infinity
  for (let index = 1; index <= last; index += 1) {
    const excess = distance(ring[index - 1], at) + distance(at, ring[index]) - distance(ring[index - 1], ring[index])
    if (excess < gap) {
      gap = excess
      best = index
    }
  }
  return { before: ring[best - 1], after: ring[best] }
}

function leadAt(contour: CutContour, ring: readonly Point2D[], at: Point2D, lead: LeadSpec, kind: 'in' | 'out'): LeadPath {
  if (lead.placement !== 'automatic') {
    const { start, end } = leadCandidate(contour, lead)
    return { points: kind === 'in' ? [start, end] : [end, start] }
  }
  const { before, after } = neighbours(ring, at)
  return leadPath(at, scrapFrame(before, at, after, ring, contour.isOuter), lead, kind)
}

type Motion = Omit<CutAction, 'contourId' | 'partId'>

const cutActions = (path: readonly Point2D[], tolerance: number | undefined): Motion[] =>
  tolerance === undefined
    ? [{ kind: 'cut', points: path }]
    : fitArcs(path, tolerance).map((piece) => ({ kind: 'cut', points: piece.points, ...(piece.curve ? { curve: piece.curve } : {}) }))

/** Contour being cut, with what its leads need. */
interface LeadContext {
  readonly contour: CutContour
  readonly ring: readonly Point2D[]
  readonly others: readonly (readonly Point2D[])[]
  /** Undefined when the contour has no lead. */
  readonly lead: LeadSpec | undefined
}

interface LeadMotion {
  readonly motions: readonly Motion[]
  /** End that is not on the contour; the contour point itself when there is no lead. */
  readonly free: Point2D
  readonly clear: boolean
}

function leadMotion({ contour, ring, others, lead }: LeadContext, at: Point2D, kind: 'in' | 'out'): LeadMotion {
  if (!lead) return { motions: [], free: at, clear: true }
  const path = leadAt(contour, ring, at, lead, kind)
  return {
    motions: [{ kind: kind === 'in' ? 'lead-in' : 'lead-out', points: path.points, ...(path.curve ? { curve: path.curve } : {}) }],
    free: path.points[kind === 'in' ? 0 : 1],
    clear: lead.placement !== 'automatic' || leadIsClear(path, at, ring, contour.isOuter, others),
  }
}

/** Overcut over the start of the contour; empty when the profile has none. */
function overcutPath(ring: readonly Point2D[], { overcut }: CutProcessProfile): Point2D[] {
  const length = overcut.enabled ? overcut.length ?? 0 : 0
  return length > EPSILON ? slicePath(ring, 0, Math.min(length, routeDistance(ring))) : []
}

/** Overcut and lead-out that finish a contour. */
function closing(context: LeadContext, profile: CutProcessProfile, last: Point2D): LeadMotion {
  const overcut = overcutPath(context.ring, profile)
  const exit = leadMotion(context, overcut.at(-1) ?? last, 'out')
  return { ...exit, motions: [...(overcut.length > 0 ? [{ kind: 'overcut' as const, points: overcut }] : []), ...exit.motions] }
}

/**
 * Pierces and motions of one contour, in order: pierce, lead-in, cut, overcut and lead-out.
 *
 * The pierce is at the free end of the lead-in, away from the part. A contour with `gap` tabs gives one piece per uncut
 * length, each one with its own pierce and lead-in; only the last one has overcut and lead-out.
 *
 * @param contour - Contour to cut.
 * @param profile - Effective rules of the contour.
 * @param others - Rings of the other contours of the sheet, that no lead may touch.
 * @param metadata - Process values of the contour; `kerfSide` is added from the direction of the cut unless given.
 * @returns The pieces of the contour.
 */
export function contourPieces(
  contour: CutContour, profile: CutProcessProfile, others: readonly (readonly Point2D[])[], metadata?: CutActionMetadata,
): ContourPiece[] {
  const ring = transformedContour(contour)
  const { lead } = pierceCandidate(contour, profile)
  const context: LeadContext = { contour, ring, others, lead: lead.type !== 'none' && lead.length > EPSILON ? lead : undefined }
  const process: CutActionMetadata = { kerfSide: scrapIsLeft(ring, contour.isOuter) ? 'left' : 'right', ...metadata }
  return piecesOf(ring, profile, contour).map(({ path, isLast }) => {
    const last = path[path.length - 1]
    const entry = leadMotion(context, path[0], 'in')
    const exit = isLast ? closing(context, profile, last) : { motions: [], free: last, clear: true }
    const motions: Motion[] = [
      { kind: 'pierce', points: [entry.free], metadata: process }, ...entry.motions, ...cutActions(path, profile.arcTolerance), ...exit.motions,
    ]
    return {
      pierce: entry.free,
      actions: motions.map((motion) => ({ ...motion, contourId: contour.id, partId: contour.partId })),
      end: exit.free,
      leadsClear: entry.clear && exit.clear,
    }
  })
}
