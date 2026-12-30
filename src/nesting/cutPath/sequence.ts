import type { Point2D } from '../types'
import { EPSILON } from '../config'
import { distance } from '../polygonUtils'
import { transformedContour } from './geometry'
import type { CutContour, CutSequenceStrategy } from './types'

interface IndexedContour {
  contour: CutContour
  index: number
  entry: Point2D
}

const entryPoint = (contour: CutContour): Point2D =>
  transformedContour(contour)[0] ?? { x: 0, y: 0 }

const compareStable = (a: IndexedContour, b: IndexedContour): number =>
  a.contour.id.localeCompare(b.contour.id) || a.index - b.index

/** Counts the holes still to cut of each outer contour, so that a contour is known to be free without a search. */
class HoleCounter {
  private readonly pending = new Map<string, number>()

  constructor(contours: readonly CutContour[]) {
    for (const { parentContourId: parent } of contours) {
      if (parent) this.pending.set(parent, (this.pending.get(parent) ?? 0) + 1)
    }
  }

  isFree(contour: CutContour): boolean {
    return !contour.isOuter || (this.pending.get(contour.id) ?? 0) === 0
  }

  finish(contour: CutContour): void {
    const parent = contour.parentContourId
    if (parent) this.pending.set(parent, (this.pending.get(parent) ?? 0) - 1)
  }
}

type Compare = (a: IndexedContour, b: IndexedContour, current: Point2D) => number

const firstBy = (items: readonly IndexedContour[], compare: Compare, current: Point2D): IndexedContour =>
  items.reduce((best, item) => (compare(item, best, current) < 0 ? item : best))

/** Take contours one by one, always the first free one by `compare`; the current entry point is given to it. */
function takeInOrder(contours: readonly CutContour[], startPoint: Point2D, compare: Compare): CutContour[] {
  const holes = new HoleCounter(contours)
  let remaining = contours.map((contour, index) => ({ contour, index, entry: entryPoint(contour) }))
  const ordered: CutContour[] = []
  let current = startPoint
  while (remaining.length > 0) {
    const free = remaining.filter((item) => holes.isFree(item.contour))
    const next = firstBy(free.length > 0 ? free : remaining, compare, current)
    ordered.push(next.contour)
    current = next.entry
    holes.finish(next.contour)
    remaining = remaining.filter((item) => item !== next)
  }
  return ordered
}

const safeOrder = (contours: readonly CutContour[]): CutContour[] => takeInOrder(contours, { x: 0, y: 0 }, compareStable)

const nearestNeighbour = (contours: readonly CutContour[], startPoint: Point2D): CutContour[] =>
  takeInOrder(contours, startPoint, (a, b, current) =>
    distance(current, a.entry) - distance(current, b.entry) || compareStable(a, b))

/** A hole must be cut while its part is still held by the sheet: before the outer contour. */
function orderIsSafe(contours: readonly CutContour[]): boolean {
  const finished = new Set<string>()
  for (const contour of contours) {
    if (contour.parentContourId && finished.has(contour.parentContourId)) return false
    finished.add(contour.id)
  }
  return true
}

function twoOpt(
  initial: readonly CutContour[],
  startPoint: Point2D,
  budget: number,
): CutContour[] {
  const result = [...initial]
  const entries = new Map(initial.map((contour) => [contour.id, entryPoint(contour)]))
  let steps = 0
  let improved = true
  const routeLength = (items: readonly CutContour[]): number => {
    let total = 0
    let current = startPoint
    for (const item of items) {
      const next = entries.get(item.id) ?? entryPoint(item)
      total += distance(current, next)
      current = next
    }
    return total
  }
  while (improved && steps < budget) {
    improved = false
    const currentLength = routeLength(result)
    for (let first = 0; first < result.length - 1 && steps < budget; first += 1) {
      for (let second = first + 1; second < result.length && steps < budget; second += 1) {
        steps += 1
        const candidate = [
          ...result.slice(0, first),
          ...result.slice(first, second + 1).reverse(),
          ...result.slice(second + 1),
        ]
        if (!orderIsSafe(candidate)) continue
        if (routeLength(candidate) + EPSILON < currentLength) {
          result.splice(0, result.length, ...candidate)
          improved = true
          break
        }
      }
      if (improved) break
    }
  }
  return result
}

/** Return a deterministic, dependency-safe contour order. */
export function sequenceContours(
  contours: readonly CutContour[],
  strategy: CutSequenceStrategy,
  startPoint: Point2D = { x: 0, y: 0 },
  budget = Math.max(1, contours.length * contours.length * 2),
): CutContour[] {
  const safe = safeOrder(contours)
  if (strategy === 'input') return safe
  const nearest = nearestNeighbour(safe, startPoint)
  return strategy === 'stable-2-opt'
    ? twoOpt(nearest, startPoint, Math.max(0, Math.floor(budget)))
    : nearest
}
