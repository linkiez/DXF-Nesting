/**
 * True-Shape Nesting — Bounded Search
 *
 * Global-yield search (FR-005) over alternative orderings and placements. The bound is a
 * deterministic count of candidate evaluations derived from the input size (never wall-clock,
 * FR-007). Within the budget the best arrangement by material use — placed part area divided by
 * consumed stock area (FR-006) — wins; ties fall back to the strategy order, which is stable.
 */

import type {
  NestableShape,
  OptimizationObjective,
  PartRequest,
  Placement,
  Point2D,
  SortStrategy,
  StockItem,
} from '../types'
import { computeBoundingBox } from '../polygonUtils'
import { FIT_POLICIES, fitVariants, SheetFit, type FitPolicy } from './fit'
import { DEFAULT_OBJECTIVE_WEIGHTS, EPSILON } from '../config'
import { scoreLayout, type LayoutMetrics } from '../optimization/objective'

/** Deterministic iteration budget. Wall-clock time is never a term. */
export class SearchBudget {
  private used = 0

  constructor(private readonly limit: number) {}

  /** Returns false once the budget is exhausted. */
  tick(): boolean {
    if (this.used >= this.limit) return false
    this.used++
    return true
  }

  get iterations(): number {
    return this.used
  }

  get exhausted(): boolean {
    return this.used >= this.limit
  }
}

interface Instance {
  shape: NestableShape
  rotations: number[]
  instanceIndex: number
}

export interface Arrangement {
  placements: Placement[]
  placedVertices: Map<string, Point2D[]>
  placedArea: number
  consumedArea: number
  travelLength: number
  /**
   * How much of the stock used was reached, as the sum over the items of the fraction of the
   * longer side the parts extend to. Smaller leaves a larger remnant in one piece.
   */
  extent: number
}

/**
 * Layout metrics on a comparable 0–100 scale, higher-is-better. The single deterministic input to
 * the weighted score (FR-001); nothing here reads wall-clock time.
 */
function arrangementMetrics(
  result: Arrangement,
  stock: StockItem[],
): LayoutMetrics {
  const usedIds = new Set(result.placements.map((p) => p.sheetId))
  const usedSheets = usedIds.size

  let remnantConsumed = 0
  for (const item of stock) {
    if (usedIds.has(item.id) && item.kind === 'remnant') {
      remnantConsumed += item.width * item.height
    }
  }

  return {
    materialUse: materialUse(result.placedArea, result.consumedArea),
    travel: 100 / (1 + result.travelLength / 100),
    sheetCount: usedSheets > 0 ? 100 / usedSheets : 0,
    remnant:
      result.consumedArea > 0
        ? (remnantConsumed / result.consumedArea) * 100
        : 0,
  }
}

function sortInstances(instances: Instance[], strategy: SortStrategy): Instance[] {
  const sorted = [...instances]
  switch (strategy) {
    case 'area-desc':
      sorted.sort((a, b) => b.shape.area - a.shape.area)
      break
    case 'area-asc':
      sorted.sort((a, b) => a.shape.area - b.shape.area)
      break
    case 'perimeter-desc':
      sorted.sort((a, b) => b.shape.perimeter - a.shape.perimeter)
      break
    case 'none':
      break
  }
  return sorted
}

/** Material area of the stock items an arrangement actually consumes. */
function consumedAreaOf(placements: Placement[], stock: StockItem[]): number {
  const used = new Set(placements.map((p) => p.sheetId))
  return stock
    .filter((item) => used.has(item.id))
    .reduce((sum, item) => sum + item.width * item.height, 0)
}

/**
 * FR-005 stock-selection dimension: the caller's order is a preference, not a priority, so the
 * search also evaluates smallest-first and largest-first orderings and keeps the better yield.
 */
const STOCK_ORDERS = ['input', 'area-desc', 'area-asc'] as const

function orderStock(stock: StockItem[], order: (typeof STOCK_ORDERS)[number]): StockItem[] {
  if (order === 'input') return stock
  const sorted = [...stock]
  if (order === 'area-asc') {
    sorted.sort((a, b) => a.width * a.height - b.width * b.height)
  } else {
    sorted.sort((a, b) => b.width * b.height - a.width * a.height)
  }
  return sorted
}

/** One full pass is identified by the order of the parts, of the stock and by the fit policy. */
interface PassPlan {
  instances: Instance[]
  stock: StockItem[]
  policy: FitPolicy
}

/**
 * One deterministic pass: every instance goes to the first stock item that accepts it, at the
 * best resting place the policy finds there.
 */
function runArrangement(
  { instances, stock, policy }: PassPlan,
  edgeClearance: number,
  partToPartClearance: number,
  budget: SearchBudget,
  fixed: readonly Placement[],
): Arrangement {
  const placements: Placement[] = []
  const placedVertices = new Map<string, Point2D[]>()
  const sheets = new Map<string, SheetFit>()
  // Parts only pile up, so a shape with no place on an item has none there for its other copies.
  const full = new Map<string, Set<string>>()
  let placedArea = 0
  let travelLength = 0

  for (const item of stock) {
    const kept = fixed.flatMap((placement) =>
      placement.sheetId === item.id && placement.transformedVertices ? [placement.transformedVertices] : [],
    )
    sheets.set(item.id, new SheetFit(item, edgeClearance, partToPartClearance, kept))
    full.set(item.id, new Set())
  }
  const finish = (): Arrangement => ({
    placements,
    placedVertices,
    placedArea,
    consumedArea: consumedAreaOf(placements, stock),
    travelLength,
    extent: stock.reduce((sum, item) => sum + (sheets.get(item.id)?.extent ?? 0), 0),
  })

  for (const instance of instances) {
    const variants = fitVariants(instance.shape, instance.rotations)
    const tried = `${instance.shape.id}|${instance.rotations.join(',')}`

    for (const item of stock) {
      const refused = full.get(item.id) as Set<string>
      if (refused.has(tried)) continue
      const sheet: SheetFit | undefined = sheets.get(item.id)
      if (!sheet) continue
      const found = sheet.find(variants, policy, budget)
      if (!found) {
        if (budget.exhausted) return finish()
        refused.add(tried)
        continue
      }
      sheet.place(found)
      placements.push({
        shapeId: instance.shape.id,
        sheetId: item.id,
        instanceIndex: instance.instanceIndex,
        x: found.x,
        y: found.y,
        rotation: found.variant.rotation,
        bbox: computeBoundingBox(found.vertices),
        transformedVertices: found.vertices,
      })
      placedVertices.set(`${instance.shape.id}#${instance.instanceIndex}`, found.vertices)
      placedArea += Math.abs(instance.shape.area)
      travelLength += Math.abs(instance.shape.perimeter)
      break
    }
  }

  return finish()
}

/**
 * FR-006 yield metric: placed part area divided by consumed stock area, as a percentage.
 */
export function materialUse(placedArea: number, consumedArea: number): number {
  if (consumedArea <= 0) return 0
  return (placedArea / consumedArea) * 100
}

/** Deterministic empty arrangement: the starting point of every best-so-far comparison. */
function emptyArrangement(): Arrangement {
  return {
    placements: [],
    placedVertices: new Map(),
    placedArea: 0,
    consumedArea: 0,
    travelLength: 0,
    extent: 0,
  }
}

/** Expands part requests into one instance per requested unit (shared by both search paths). */
function buildInstances(
  requests: Array<{ request: PartRequest; rotations: number[] }>,
): Instance[] {
  const instances: Instance[] = []
  requests.forEach(({ request, rotations }) => {
    for (let i = 0; i < request.quantity; i++) {
      instances.push({ shape: request.shape, rotations, instanceIndex: i })
    }
  })
  return instances
}

/** What the `better` rule compares of an arrangement, besides its score. */
type Standing = Pick<Arrangement, 'placedArea' | 'consumedArea' | 'extent'>

/**
 * The single `better` rule shared by the synchronous and asynchronous searches: a higher score
 * wins; within `EPSILON` the larger placed area wins, then the smaller consumed area, then the
 * arrangement that reaches less far into the stock. Stable and independent of candidate identity.
 */
function isBetter(score: number, next: Standing, best: Standing & { score: number }): boolean {
  if (score > best.score + EPSILON) return true
  if (Math.abs(score - best.score) > EPSILON) return false
  if (next.placedArea !== best.placedArea) return next.placedArea > best.placedArea
  if (next.consumedArea !== best.consumedArea) return next.consumedArea < best.consumedArea
  return next.extent < best.extent - EPSILON
}

/** Applies `isBetter` in enumeration order and returns the winning arrangement. */
function pickBest(
  candidates: Array<{ arrangement: Arrangement; metrics: LayoutMetrics }>,
  scores: number[],
): Arrangement {
  let best = emptyArrangement()
  let bestState = { score: -1, placedArea: -1, consumedArea: Infinity, extent: Infinity }

  candidates.forEach(({ arrangement }, index) => {
    const score = scores[index] ?? -1
    if (isBetter(score, arrangement, bestState)) {
      bestState = { score, ...arrangement }
      best = arrangement
    }
  })

  return best
}

/**
 * Enumerates the strategy × stock-order × fit-policy candidate arrangements under the
 * deterministic budget. The budget (a count of rows tried) is the only bound; wall-clock time is
 * never a term. Stock orders and part orders that come out the same are tried once.
 */
function enumerateCandidates(
  instances: Instance[],
  stock: StockItem[],
  edgeClearance: number,
  partToPartClearance: number,
  budget: SearchBudget,
  strategies: SortStrategy[],
  fixed: readonly Placement[],
): Array<{ arrangement: Arrangement; metrics: LayoutMetrics }> {
  const candidates: Array<{ arrangement: Arrangement; metrics: LayoutMetrics }> = []
  const orders = new Map<string, StockItem[]>()
  for (const stockOrder of STOCK_ORDERS) {
    const ordered = orderStock(stock, stockOrder)
    const key = ordered.map((item) => item.id).join('\u0000')
    if (!orders.has(key)) orders.set(key, ordered)
  }

  const sequences = new Set<string>()
  for (const strategy of strategies) {
    const sorted = sortInstances(instances, strategy)
    // Two strategies that put the parts in the same order would only repeat the same passes.
    const sequence = sorted.map(({ shape, instanceIndex }) => `${shape.id}#${instanceIndex}`).join('\u0000')
    if (sequences.has(sequence)) continue
    sequences.add(sequence)
    for (const orderedStock of orders.values()) {
      for (const policy of FIT_POLICIES) {
        if (budget.exhausted) return candidates
        const arrangement = runArrangement(
          { instances: sorted, stock: orderedStock, policy },
          edgeClearance,
          partToPartClearance,
          budget,
          fixed,
        )
        candidates.push({ arrangement, metrics: arrangementMetrics(arrangement, orderedStock) })
      }
    }
  }

  return candidates
}

/**
 * Async scoring seam: an accelerator proposes one score per candidate arrangement, while the CPU
 * keeps selection, tie-break and validation authority (FR-004/FR-006).
 */
export interface AsyncScorer {
  score(metrics: readonly LayoutMetrics[]): Promise<number[]>
}

/**
 * Runs the bounded global-yield search over the supplied orderings and keeps the best
 * arrangement. Ties resolve to the earlier strategy in `strategies`, which is a stable order.
 */
export function searchBestArrangement(
  requests: Array<{ request: PartRequest; rotations: number[] }>,
  stock: StockItem[],
  edgeClearance: number,
  partToPartClearance: number,
  budgetLimit: number,
  strategies: SortStrategy[],
  weights: OptimizationObjective = DEFAULT_OBJECTIVE_WEIGHTS,
  fixed: readonly Placement[] = [],
): { arrangement: Arrangement; iterations: number } {
  const budget = new SearchBudget(budgetLimit)
  const candidates = enumerateCandidates(
    buildInstances(requests),
    stock,
    edgeClearance,
    partToPartClearance,
    budget,
    strategies,
    fixed,
  )
  const scores = candidates.map((candidate) => scoreLayout(candidate.metrics, weights))
  return { arrangement: pickBest(candidates, scores), iterations: budget.iterations }
}

/**
 * Async counterpart of `searchBestArrangement`. Without a scorer the CPU scores inline, so the
 * result is identical to the synchronous baseline; with a scorer the accelerator only proposes
 * scores and the CPU still selects the winner.
 */
export async function searchBestArrangementAsync(
  requests: Array<{ request: PartRequest; rotations: number[] }>,
  stock: StockItem[],
  edgeClearance: number,
  partToPartClearance: number,
  budgetLimit: number,
  strategies: SortStrategy[],
  weights: OptimizationObjective = DEFAULT_OBJECTIVE_WEIGHTS,
  scorer?: AsyncScorer,
  fixed: readonly Placement[] = [],
): Promise<{ arrangement: Arrangement; iterations: number }> {
  const budget = new SearchBudget(budgetLimit)
  const candidates = enumerateCandidates(
    buildInstances(requests),
    stock,
    edgeClearance,
    partToPartClearance,
    budget,
    strategies,
    fixed,
  )
  const scores = scorer
    ? await scorer.score(candidates.map((candidate) => candidate.metrics))
    : candidates.map((candidate) => scoreLayout(candidate.metrics, weights))
  if (
    scores.length !== candidates.length ||
    scores.some((score) => !Number.isFinite(score))
  ) {
    throw new Error('Accelerated scorer returned invalid candidate scores')
  }
  return { arrangement: pickBest(candidates, scores), iterations: budget.iterations }
}
