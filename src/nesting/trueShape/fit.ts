/**
 * True-Shape Nesting — Best Place Of A Part On A Stock Item
 *
 * Every part is pushed toward one end of the stock item, along its longer side, and then toward
 * the border across it, sliding on the real outlines until it touches what is already there
 * (`./slide`). Each orientation is tried from each row left by the parts in place, and the best
 * resting place wins. The far end of the item stays free, in one piece.
 *
 * The slide runs on outlines with their curves thinned and a matching extra clearance; the place
 * found is then confirmed on the full outlines by the same predicates as before (`./bounds`,
 * `./separation`), which stay the only authority on what is a valid placement.
 */

import type { NestableShape, Point2D, StockItem } from '../types'
import { computeBoundingBox, rotatePolygon } from '../polygonUtils'
import { EPSILON } from '../config'
import { isWithinBounds } from './bounds'
import { isSeparatedFromAll } from './separation'
import { candidatePositions } from './candidates'
import {
  lowestFreeShift,
  simplifyRing,
  slideDistance,
  toSlideRing,
  type SlideObstacle,
  type SlideRing,
} from './slide'

/** Largest distance between a curve and its thinned version used for sliding, in mm. */
const SLIDE_TOLERANCE = 0.1

/** Distance that keeps a sliding part from touching an exclusion, as in `./candidates`. */
const EXCLUSION_GAP = 0.001

/** Slide passes across and along before the part is taken as resting. */
const MAX_SETTLE_PASSES = 6

/** Gap added to a row opened right past a part, so the next part does not graze it. */
const ROW_GAP = 1e-6

/** Shift below which a slide pass did not move the part. */
const SETTLED = 1e-7

/**
 * What decides between two resting places: `front` keeps the far end of the part closest to the
 * start of the item; `origin` fills the gap closest to the start, whatever the part then reaches.
 */
export type FitPolicy = 'front' | 'origin'

export const FIT_POLICIES: readonly FitPolicy[] = ['front', 'origin']

/** Counts work units; `tick` answers false once the bound is reached. */
export interface FitBudget {
  tick(): boolean
  readonly exhausted: boolean
}

/** One orientation of a shape, with its lower-left corner at the origin. */
export interface FitVariant {
  readonly rotation: number
  readonly vertices: readonly Point2D[]
  readonly width: number
  readonly height: number
  /** Thinned outline for sliding along y, and the same with the axes exchanged for x. */
  readonly ring: SlideRing
  readonly swapped: SlideRing
  /** Extra clearance that covers the thinning; 0 when no point was dropped. */
  readonly slack: number
}

/** A valid resting place. */
export interface FitCandidate {
  readonly variant: FitVariant
  readonly x: number
  readonly y: number
  readonly vertices: Point2D[]
}

const variantCache = new WeakMap<NestableShape, Map<string, FitVariant[]>>()

function buildVariant(shape: NestableShape, rotation: number): FitVariant {
  const rotated = rotatePolygon(shape.vertices, shape.centroid, rotation)
  const box = computeBoundingBox(rotated)
  const vertices = rotated.map((v) => ({ x: v.x - box.minX, y: v.y - box.minY }))
  const thinned = simplifyRing(vertices, SLIDE_TOLERANCE)
  return {
    rotation,
    vertices,
    width: box.maxX - box.minX,
    height: box.maxY - box.minY,
    ring: toSlideRing(thinned),
    swapped: toSlideRing(thinned, true),
    slack: thinned === vertices ? 0 : SLIDE_TOLERANCE,
  }
}

/** Same outline in the same place: a square turned 90° gives nothing new to try. */
const signature = ({ vertices }: FitVariant): string =>
  [...new Set(vertices.map((v) => `${v.x.toFixed(4)},${v.y.toFixed(4)}`))].sort().join(';')

/**
 * Orientations of a shape worth trying, in the order of `rotations`, without the ones that draw
 * the same outline again.
 */
export function fitVariants(shape: NestableShape, rotations: readonly number[]): FitVariant[] {
  const key = rotations.join(',')
  let byRotations = variantCache.get(shape)
  if (!byRotations) {
    byRotations = new Map()
    variantCache.set(shape, byRotations)
  }
  let variants = byRotations.get(key)
  if (!variants) {
    const seen = new Set<string>()
    variants = rotations
      .map((rotation) => buildVariant(shape, rotation))
      .filter((variant) => {
        const drawn = signature(variant)
        if (seen.has(drawn)) return false
        seen.add(drawn)
        return true
      })
    byRotations.set(key, variants)
  }
  return variants
}

interface Box {
  minX: number
  maxX: number
  minY: number
  maxY: number
}

/** Result of one row for one orientation, with the area the slide went through. */
interface RowResult {
  readonly path: Box
  readonly candidate: FitCandidate | null
}

function translateRing(ring: SlideRing, dx: number, dy: number): SlideRing {
  return {
    xs: ring.xs.map((x) => x + dx),
    ys: ring.ys.map((y) => y + dy),
    minX: ring.minX + dx,
    maxX: ring.maxX + dx,
    minY: ring.minY + dy,
    maxY: ring.maxY + dy,
  }
}

/** Best place found so far and what it ranks. */
interface Pick {
  best: FitCandidate | null
  rank: [number, number, number] | null
}

/** Parts in place on one stock item, and the search for the next resting place. */
export class SheetFit {
  /** Full outlines in place, for the final check. */
  readonly placed: Point2D[][] = []
  /** Farthest point reached along the longer side, as a fraction of it. */
  extent = 0

  private readonly alongX: boolean
  private readonly lengthU: number
  private readonly lengthV: number
  /** Obstacles for sliding along the longer side (u) and across it (v). */
  private readonly obstaclesU: SlideObstacle[] = []
  private readonly obstaclesV: SlideObstacle[] = []
  private readonly anchors: number[]
  private readonly rows = new Map<FitVariant, Map<number, RowResult>>()
  /**
   * Where the free place of each row started last time. Parts only pile up, so it never comes
   * back: the next search of the row starts there instead of at the border.
   */
  private readonly floors = new Map<FitVariant, Map<number, number>>()
  private readonly boxes: Box[] = []
  private readonly reach: number

  constructor(
    private readonly item: StockItem,
    private readonly edgeClearance: number,
    private readonly partClearance: number,
    fixed: readonly Point2D[][],
  ) {
    this.alongX = item.width >= item.height
    this.lengthU = this.alongX ? item.width : item.height
    this.lengthV = this.alongX ? item.height : item.width
    this.anchors = [edgeClearance]
    this.reach = Math.max(partClearance, edgeClearance) + 2 * SLIDE_TOLERANCE + 1e-3
    for (const hole of item.holes ?? []) this.addObstacle(hole.vertices, edgeClearance, true)
    for (const zone of item.exclusions ?? []) this.addObstacle(zone.outline, EXCLUSION_GAP, false)
    for (const vertices of fixed) {
      this.placed.push(vertices)
      this.boxes.push(computeBoundingBox(vertices))
      this.addObstacle(vertices, partClearance, false)
      this.addAnchors(computeBoundingBox(vertices))
    }
  }

  private addObstacle(vertices: readonly Point2D[], clearance: number, hollow: boolean): void {
    this.pushObstacle(toSlideRing(vertices), toSlideRing(vertices, true), clearance, hollow)
  }

  private pushObstacle(ring: SlideRing, swapped: SlideRing, clearance: number, hollow: boolean): void {
    this.obstaclesV.push({ ring: this.alongX ? ring : swapped, clearance, hollow })
    this.obstaclesU.push({ ring: this.alongX ? swapped : ring, clearance, hollow })
  }

  /** Rows a new part opens: flush with the part and right past it. */
  private addAnchors(box: Box, slack = 0): void {
    const [from, to] = this.alongX ? [box.minY, box.maxY] : [box.minX, box.maxX]
    for (const value of [from, to + this.partClearance + slack + ROW_GAP]) {
      if (!this.anchors.some((anchor) => Math.abs(anchor - value) <= EPSILON)) this.anchors.push(value)
    }
    this.anchors.sort((a, b) => a - b)
  }

  private toPoint(u: number, v: number): Point2D {
    return this.alongX ? { x: u, y: v } : { x: v, y: u }
  }

  /** Slides one orientation into the row at `row` and lets it settle. */
  private settle(variant: FitVariant, row: number): RowResult {
    const margin = this.edgeClearance
    const [sizeU, sizeV] = this.alongX ? [variant.width, variant.height] : [variant.height, variant.width]
    // A thinned outline needs its extra clearance from the part the row was opened past.
    const anchor = Math.min(row + variant.slack, Math.max(row, this.lengthV - margin - sizeV))
    const [ringU, ringV] = this.alongX ? [variant.swapped, variant.ring] : [variant.ring, variant.swapped]
    const path = { minX: margin, maxX: margin + sizeU, minY: anchor, maxY: anchor + sizeV }
    const grow = (u: number, v: number): void => {
      path.minX = Math.min(path.minX, u)
      path.maxX = Math.max(path.maxX, u + sizeU)
      path.minY = Math.min(path.minY, v)
      path.maxY = Math.max(path.maxY, v + sizeV)
    }
    let floors = this.floors.get(variant)
    if (!floors) {
      floors = new Map()
      this.floors.set(variant, floors)
    }
    const floor = floors.get(row) ?? margin
    const room = this.lengthU - margin - sizeU - floor
    const shift = lowestFreeShift(ringU, anchor, floor, this.obstaclesU, room + EPSILON, variant.slack)
    if (shift === null) {
      floors.set(row, this.lengthU)
      path.maxX = this.lengthU
      return { path, candidate: null }
    }
    let u = floor + shift
    let v = anchor
    floors.set(row, u)
    grow(u, v)
    for (let pass = 0; pass < MAX_SETTLE_PASSES; pass++) {
      const down = slideDistance(ringV, u, v, this.obstaclesV, v - margin, variant.slack)
      v -= down
      const back = slideDistance(ringU, v, u, this.obstaclesU, u - margin, variant.slack)
      u -= back
      grow(u, v)
      if (down < SETTLED && back < SETTLED) break
    }
    const origin = this.toPoint(u, v)
    return { path, candidate: this.confirm(variant, origin.x, origin.y) }
  }

  /** The place on the full outlines, or `null` when it breaks a border or a clearance. */
  private confirm(variant: FitVariant, x: number, y: number): FitCandidate | null {
    const vertices = variant.vertices.map((p) => ({ x: p.x + x, y: p.y + y }))
    if (!isWithinBounds(vertices, this.item, this.edgeClearance)) return null
    const reach = this.partClearance
    const near = this.placed.filter((_, i) => {
      const box = this.boxes[i]
      return (
        box.minX - reach < x + variant.width && box.maxX + reach > x &&
        box.minY - reach < y + variant.height && box.maxY + reach > y
      )
    })
    if (!isSeparatedFromAll(vertices, near, this.partClearance)) return null
    return { variant, x, y, vertices }
  }

  /** Key of a place under a policy: smaller is better, compared left to right. */
  private rank({ variant, x, y }: FitCandidate, policy: FitPolicy): [number, number, number] {
    const [u, v] = this.alongX ? [x, y] : [y, x]
    const sizeU = this.alongX ? variant.width : variant.height
    return policy === 'front' ? [u + sizeU, v, u] : [u, v, u + sizeU]
  }

  /**
   * Best resting place for one of the orientations given.
   *
   * @param variants - Orientations allowed, in order of preference on a draw.
   * @param policy - What decides between two places.
   * @param budget - Bound of the search; each row tried counts one.
   * @returns The place, or `null` when none fits or the bound was reached.
   */
  find(variants: readonly FitVariant[], policy: FitPolicy, budget: FitBudget): FitCandidate | null {
    const pick: Pick = { best: null, rank: null }
    for (const variant of variants) {
      if (!this.offerRows(variant, policy, budget, pick)) return null
      if (!this.offerHoles(variant, policy, budget, pick)) return null
    }
    return pick.best
  }

  /** Keeps the candidate when it ranks before the best so far. */
  private offer(candidate: FitCandidate | null, policy: FitPolicy, pick: Pick): void {
    if (!candidate) return
    const rank = this.rank(candidate, policy)
    if (pick.rank) {
      const best = pick.rank
      const at = rank.findIndex((value, i) => Math.abs(value - best[i]) > EPSILON)
      if (at < 0 || rank[at] > best[at]) return
    }
    pick.best = candidate
    pick.rank = rank
  }

  /** Rows already settled for the orientation. */
  private rowsOf(variant: FitVariant): Map<number, RowResult> {
    let rows = this.rows.get(variant)
    if (!rows) {
      rows = new Map()
      this.rows.set(variant, rows)
    }
    return rows
  }

  /** Offers the resting place of every row; false when the bound of the search was reached. */
  private offerRows(variant: FitVariant, policy: FitPolicy, budget: FitBudget, pick: Pick): boolean {
    const sizeV = this.alongX ? variant.height : variant.width
    const last = this.lengthV - this.edgeClearance - sizeV
    const rows = this.rowsOf(variant)
    for (const anchor of [...this.anchors.filter((value) => value < last - EPSILON), last]) {
      if (anchor < this.edgeClearance - EPSILON) continue
      let row = rows.get(anchor)
      if (!row) {
        if (!budget.tick()) return false
        row = this.settle(variant, anchor)
        rows.set(anchor, row)
      }
      this.offer(row.candidate, policy, pick)
    }
    return true
  }

  /**
   * Inside a hole of the stock no slide from the border arrives: the grid of the holes still
   * does. False when the bound of the search was reached.
   */
  private offerHoles(variant: FitVariant, policy: FitPolicy, budget: FitBudget, pick: Pick): boolean {
    if (!this.item.holes?.length) return true
    for (const position of candidatePositions(
      this.placed, this.edgeClearance, this.partClearance, this.item.holes, this.item.exclusions,
    )) {
      if (!budget.tick()) return false
      this.offer(this.confirm(variant, position.x, position.y), policy, pick)
    }
    return true
  }

  /** Puts the part in place: it becomes an obstacle and opens new rows. */
  place({ variant, x, y, vertices }: FitCandidate): void {
    const box = { minX: x, maxX: x + variant.width, minY: y, maxY: y + variant.height }
    this.placed.push(vertices)
    this.boxes.push(box)
    this.pushObstacle(
      translateRing(variant.ring, x, y),
      translateRing(variant.swapped, y, x),
      this.partClearance + variant.slack,
      false,
    )
    this.addAnchors(box, variant.slack)
    const [minU, maxU, minV, maxV] = this.alongX
      ? [box.minX, box.maxX, box.minY, box.maxY]
      : [box.minY, box.maxY, box.minX, box.maxX]
    this.extent = Math.max(this.extent, maxU / this.lengthU)
    // A row whose slide never came near the new part would be found again exactly as it is.
    for (const rows of this.rows.values()) {
      for (const [anchor, { path }] of rows) {
        const apart =
          path.minX - this.reach >= maxU || path.maxX + this.reach <= minU ||
          path.minY - this.reach >= maxV || path.maxY + this.reach <= minV
        if (!apart) rows.delete(anchor)
      }
    }
  }
}
