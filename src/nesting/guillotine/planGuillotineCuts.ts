import { EPSILON } from '../config'
import type {
  GuillotineOffcut, GuillotinePart, GuillotinePlacement, GuillotineRequest, GuillotineResult, GuillotineSheetPlan, GuillotineStep,
  GuillotineStock,
} from './types'

type Axis = 'x' | 'y'

interface Rect {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

/** Binary tree of cuts: a node is cut in two, holds a part or is left over. */
interface Piece extends Rect {
  cut?: { axis: Axis; at: number; first: Piece; second: Piece }
  part?: { part: GuillotinePart; rotated: boolean }
}

/** One way of filling a sheet; several are tried and the best use of material wins. */
interface Policy {
  readonly compare: (a: GuillotinePart, b: GuillotinePart) => number
  readonly firstAxis: Axis | 'larger-rest'
}

const area = (item: { width: number; height: number }): number => item.width * item.height
const longest = (part: GuillotinePart): number => Math.max(part.width, part.height)
const shortest = (part: GuillotinePart): number => Math.min(part.width, part.height)

const POLICIES: readonly Policy[] = [
  (a: GuillotinePart, b: GuillotinePart) => area(b) - area(a),
  (a: GuillotinePart, b: GuillotinePart) => longest(b) - longest(a) || shortest(b) - shortest(a),
  (a: GuillotinePart, b: GuillotinePart) => shortest(b) - shortest(a) || longest(b) - longest(a),
].flatMap((compare) => (['larger-rest', 'x', 'y'] as const).map((firstAxis) => ({ compare, firstAxis })))

const same = (a: number, b: number): boolean => Math.abs(a - b) <= EPSILON

const cutLength = (piece: Rect, axis: Axis): number => (axis === 'x' ? piece.height : piece.width)

function split(piece: Piece, axis: Axis, at: number): [Piece, Piece] {
  const { x, y, width, height } = piece
  const pair: [Piece, Piece] = axis === 'x'
    ? [{ x, y, width: at, height }, { x: x + at, y, width: width - at, height }]
    : [{ x, y, width, height: at }, { x, y: y + at, width, height: height - at }]
  piece.cut = { axis, at, first: pair[0], second: pair[1] }
  return pair
}

/** Cuts, in order, that free a `width` x `height` corner; undefined when one is longer than the machine. */
function cutsFor(piece: Rect, width: number, height: number, first: Axis, maximum: number): { axis: Axis; at: number }[] | undefined {
  const needed = [
    ...(same(width, piece.width) ? [] : [{ axis: 'x' as const, at: width }]),
    ...(same(height, piece.height) ? [] : [{ axis: 'y' as const, at: height }]),
  ]
  if (needed.length === 2 && first === 'y') needed.reverse()
  let current: { width: number; height: number } = piece
  for (const { axis, at } of needed) {
    if (cutLength({ x: 0, y: 0, ...current }, axis) > maximum + EPSILON) return undefined
    current = axis === 'x' ? { width: at, height: current.height } : { width: current.width, height: at }
  }
  return needed
}

function axisOrder(piece: Rect, width: number, height: number, policy: Policy): Axis[] {
  if (policy.firstAxis !== 'larger-rest') return policy.firstAxis === 'x' ? ['x', 'y'] : ['y', 'x']
  const restWhenX = Math.max((piece.width - width) * piece.height, width * (piece.height - height))
  const restWhenY = Math.max((piece.height - height) * piece.width, height * (piece.width - width))
  return restWhenX >= restWhenY ? ['x', 'y'] : ['y', 'x']
}

function fit(piece: Rect, part: GuillotinePart, policy: Policy, maximum: number) {
  const sides = [{ width: part.width, height: part.height, rotated: false }]
  if (part.allowRotation !== false && !same(part.width, part.height)) sides.push({ width: part.height, height: part.width, rotated: true })
  const options = sides
    .filter((side) => side.width <= piece.width + EPSILON && side.height <= piece.height + EPSILON)
    .sort((a, b) => Math.min(piece.width - a.width, piece.height - a.height) - Math.min(piece.width - b.width, piece.height - b.height))
  for (const side of options) {
    for (const axis of axisOrder(piece, side.width, side.height, policy)) {
      const cuts = cutsFor(piece, side.width, side.height, axis, maximum)
      if (cuts) return { cuts, rotated: side.rotated }
    }
  }
  return undefined
}

function fillSheet(stock: GuillotineStock, left: ReadonlyMap<string, number>, parts: readonly GuillotinePart[], policy: Policy, maximum: number) {
  const root: Piece = { x: 0, y: 0, width: stock.width, height: stock.height }
  const remaining = new Map(left)
  const order = [...parts].sort(policy.compare)
  const open: Piece[] = [root]
  let used = 0
  while (open.length > 0) {
    open.sort((a, b) => area(a) - area(b) || a.y - b.y || a.x - b.x)
    const piece = open.shift()!
    for (const part of order) {
      const quantity = remaining.get(part.id) ?? 0
      const found = quantity > 0 ? fit(piece, part, policy, maximum) : undefined
      if (!found) continue
      let current = piece
      for (const { axis, at } of found.cuts) {
        const [strip, rest] = split(current, axis, at)
        open.push(rest)
        current = strip
      }
      current.part = { part, rotated: found.rotated }
      remaining.set(part.id, quantity - 1)
      used += area(part)
      break
    }
  }
  return { root, remaining, used }
}

/** Number the pieces and order the cuts so that the piece in the machine is finished in one direction before it is turned. */
function describe(stock: GuillotineStock, root: Piece, used: number, counters: Map<string, number>): GuillotineSheetPlan {
  const placements: GuillotinePlacement[] = []
  const steps: GuillotineStep[] = []
  const offcuts: GuillotineOffcut[] = []
  let nextId = 0
  const newId = (): string => `P${(nextId += 1)}`
  const visit = (piece: Piece, pieceId: string, facing: Axis | undefined): void => {
    const { x, y, width, height, cut, part } = piece
    if (cut) {
      const produces: [string, string] = [newId(), newId()]
      steps.push({
        order: steps.length + 1, pieceId, axis: cut.axis, backstop: cut.at, length: cutLength(piece, cut.axis),
        turn: facing !== undefined && facing !== cut.axis, produces,
      })
      visit(cut.second, produces[1], cut.axis)
      visit(cut.first, produces[0], cut.axis)
    } else if (part) {
      const instanceIndex = counters.get(part.part.id) ?? 0
      counters.set(part.part.id, instanceIndex + 1)
      placements.push({ partId: part.part.id, instanceIndex, pieceId, x, y, width, height, rotated: part.rotated })
    } else {
      offcuts.push({ pieceId, x, y, width, height })
    }
  }
  const rootPieceId = newId()
  visit(root, rootPieceId, undefined)
  return { sheetId: stock.id, rootPieceId, placements, steps, offcuts, utilization: (used / area(stock)) * 100 }
}

const isPositive = (value: number): boolean => Number.isFinite(value) && value > 0

function validateList(items: readonly { id: string; width: number; height: number }[]): void {
  for (const item of items) if (!isPositive(item.width) || !isPositive(item.height)) throw new Error(`Size of ${item.id} must be positive`)
  if (new Set(items.map((item) => item.id)).size !== items.length) throw new Error('Identifiers must be unique')
}

function validate({ stock, parts, maxCutLength = Infinity }: GuillotineRequest): void {
  validateList(stock)
  validateList(parts)
  const wrong = parts.find((part) => !Number.isInteger(part.quantity) || part.quantity <= 0)
  if (wrong) throw new Error(`Quantity of ${wrong.id} must be a positive integer`)
  if (!(maxCutLength > 0)) throw new Error('maxCutLength must be positive')
}

/**
 * Arrange rectangles for a shear and give the cuts in the order of execution.
 *
 * Every cut goes from edge to edge of the piece that holds it. The stock is used in the order received; a sheet without
 * any part is not returned. The same request always gives the same result.
 *
 * @param request - Stock, parts and the longest cut of the machine.
 * @returns One plan per used sheet and the parts that did not fit.
 * @throws {Error} When a size, quantity or identifier is not valid.
 */
export function planGuillotineCuts(request: GuillotineRequest): GuillotineResult {
  validate(request)
  const maximum = request.maxCutLength ?? Infinity
  const counters = new Map<string, number>()
  const sheets: GuillotineSheetPlan[] = []
  let left: ReadonlyMap<string, number> = new Map(request.parts.map((part) => [part.id, part.quantity]))
  for (const stock of request.stock) {
    const best = POLICIES
      .map((policy) => fillSheet(stock, left, request.parts, policy, maximum))
      .reduce((winner, candidate) => (candidate.used > winner.used + EPSILON ? candidate : winner))
    if (best.used <= EPSILON) continue
    sheets.push(describe(stock, best.root, best.used, counters))
    left = best.remaining
  }
  const unplaced = request.parts
    .filter((part) => (left.get(part.id) ?? 0) > 0)
    .map((part) => ({ partId: part.id, quantity: left.get(part.id)!, reason: 'no stock left holds the part within the maximum cut length' }))
  return { sheets, unplaced }
}
