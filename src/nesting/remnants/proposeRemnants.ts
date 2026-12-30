import type { Point2D, StockSheet } from '../types'
import { EPSILON } from '../config'
import { computeBoundingBox } from '../polygonUtils'

/** What is left of a sheet and the smallest piece worth keeping. */
export interface RemnantRequest {
  readonly sheet: Pick<StockSheet, 'width' | 'height' | 'exclusions'>
  /** Placed outer contours, in sheet coordinates. */
  readonly outlines: readonly (readonly Point2D[])[]
  /** Distance kept from every part. */
  readonly clearance: number
  readonly minimumSide: number
  readonly minimumArea: number
}

/** Rectangle of usable material, in sheet coordinates. */
export interface RemnantProposal {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
  readonly area: number
}

interface Box {
  minX: number
  minY: number
  maxX: number
  maxY: number
}

const uniqueSorted = (values: readonly number[]): number[] =>
  [...values].sort((a, b) => a - b).filter((value, index, list) => index === 0 || value - list[index - 1] > EPSILON)

function isBetter(candidate: RemnantProposal, best: RemnantProposal | undefined): boolean {
  if (!best || candidate.area > best.area + EPSILON) return true
  if (candidate.area < best.area - EPSILON) return false
  return candidate.y < best.y - EPSILON || (Math.abs(candidate.y - best.y) <= EPSILON && candidate.x < best.x - EPSILON)
}

/** Rectangles that end at `top` over columns that are free from `bottoms[column]`; the classic histogram sweep. */
function rectanglesUnder(top: number, xs: readonly number[], bottoms: readonly number[]): RemnantProposal[] {
  const found: RemnantProposal[] = []
  const stack: { bottom: number; x: number }[] = []
  for (let column = 0; column < xs.length; column += 1) {
    const bottom = bottoms[column] ?? Infinity
    let x = xs[column]
    while ((stack.at(-1)?.bottom ?? Infinity) < bottom) {
      const open = stack.pop()!
      const width = xs[column] - open.x
      const height = top - open.bottom
      found.push({ x: open.x, y: open.bottom, width, height, area: width * height })
      x = open.x
    }
    if (stack.at(-1)?.bottom !== bottom) stack.push({ bottom, x })
  }
  return found
}

const isWorthKeeping = ({ width, height, area }: RemnantProposal, { minimumSide, minimumArea }: RemnantRequest): boolean =>
  Math.min(width, height) >= minimumSide - EPSILON && area >= minimumArea - EPSILON

/** Largest free rectangle that satisfies the minimums, over the grid of the obstacle edges. */
function largestFree(blocked: readonly Box[], request: RemnantRequest): RemnantProposal | undefined {
  const { width, height } = request.sheet
  const xs = uniqueSorted([0, width, ...blocked.flatMap((box) => [box.minX, box.maxX])])
  const ys = uniqueSorted([0, height, ...blocked.flatMap((box) => [box.minY, box.maxY])])
  let bottoms = new Array<number>(xs.length - 1).fill(0)
  let best: RemnantProposal | undefined
  for (let row = 0; row < ys.length - 1; row += 1) {
    const top = ys[row + 1]
    const y = (ys[row] + top) / 2
    const covering = blocked.filter((box) => box.minY < y && box.maxY > y)
    bottoms = bottoms.map((bottom, column) => {
      const x = (xs[column] + xs[column + 1]) / 2
      return covering.some((box) => box.minX < x && box.maxX > x) ? top : bottom
    })
    for (const candidate of rectanglesUnder(top, xs, bottoms)) {
      if (isWorthKeeping(candidate, request) && isBetter(candidate, best)) best = candidate
    }
  }
  return best
}

/**
 * Rectangles worth keeping from a cut sheet, largest first.
 *
 * Parts and zones count by their bounding box, so a proposal never contains cut material. Proposals do not overlap.
 *
 * @param request - Sheet, placed contours, clearance and minimums.
 * @returns The proposals; empty when nothing reaches the minimums.
 * @throws {Error} When a number is negative or not finite.
 */
export function proposeRemnants(request: RemnantRequest): RemnantProposal[] {
  for (const key of ['clearance', 'minimumSide', 'minimumArea'] as const) {
    if (!(Number.isFinite(request[key]) && request[key] >= 0)) throw new Error(`${key} must be a non-negative finite number`)
  }
  const { width, height, exclusions = [] } = request.sheet
  const clip = (box: Box): Box => ({
    minX: Math.max(0, box.minX), minY: Math.max(0, box.minY), maxX: Math.min(width, box.maxX), maxY: Math.min(height, box.maxY),
  })
  const inflate = (outline: readonly Point2D[], by: number): Box => {
    const box = computeBoundingBox([...outline])
    return clip({ minX: box.minX - by, minY: box.minY - by, maxX: box.maxX + by, maxY: box.maxY + by })
  }
  const blocked = [
    ...request.outlines.map((outline) => inflate(outline, request.clearance)),
    ...exclusions.map((zone) => inflate(zone.outline, 0)),
  ]
  const result: RemnantProposal[] = []
  for (let found = largestFree(blocked, request); found && found.area > EPSILON; found = largestFree(blocked, request)) {
    result.push(found)
    blocked.push({ minX: found.x, minY: found.y, maxX: found.x + found.width, maxY: found.y + found.height })
  }
  return result
}
