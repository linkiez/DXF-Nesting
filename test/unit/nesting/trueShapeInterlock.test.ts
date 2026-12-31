/**
 * Material use on real outlines: parts enter the recesses of one another, each orientation is
 * compared, and what is left of the stock stays in one piece at the far end.
 */

import { strict as assert } from 'node:assert'
import { firstValueFrom } from 'rxjs'
import { checkSheet, nestTrueShape } from '../../../src/nesting'
import type { NestRequest, NestResponse, Point2D, StockItem } from '../../../src/nesting'
import { fitVariants } from '../../../src/nesting/trueShape/fit'
import { shapeFrom } from '../../resources/nest-fixtures/trueShapeBenchmark'
import { rect } from './cutPath/helpers'

const ring = (points: number[][]): Point2D[] => [...points, points[0]].map(([x, y]) => ({ x, y }))

/** An L: 60 wide and 60 high, 20 thick. */
const L = ring([[0, 0], [60, 0], [60, 20], [20, 20], [20, 60], [0, 60]])
const triangle = ring([[0, 0], [60, 0], [0, 40]])
/** A U open at the top: 60 wide, 40 high, 10 thick. */
const U = ring([[0, 0], [60, 0], [60, 40], [50, 40], [50, 10], [10, 10], [10, 40], [0, 40]])

const EDGE = 2
const GAP = 2

const nest = (stock: StockItem, parts: NestRequest['parts']): Promise<NestResponse> =>
  firstValueFrom(nestTrueShape({ stock: [stock], parts, edgeClearance: EDGE, partToPartClearance: GAP, seed: 1, acceleration: false }))

/** The same rule the screen and the server apply to a sheet. */
const violations = (stock: StockItem, response: NestResponse) =>
  checkSheet({
    sheet: { width: stock.width, height: stock.height },
    parts: response.placements.map((placement, index) => ({ key: String(index), rings: [placement.transformedVertices as Point2D[]] })),
    edgeClearance: EDGE,
    partToPartClearance: GAP,
  })

describe('trueShape/interlock', () => {
  it('fits two L parts into each other where their boxes would not fit', async () => {
    // Box beside box needs 2 + 60 + 2 + 60 + 2 = 126 along the sheet; one L inside the other needs 86.
    const stock: StockItem = { id: 's', kind: 'sheet', width: 66, height: 90 }
    const response = await nest(stock, [{ shape: shapeFrom('l', L), quantity: 2 }])

    assert.deepEqual(response.unplaced, [])
    assert.equal(response.placements.length, 2)
    assert.deepEqual(violations(stock, response), [])
  })

  it('pairs two triangles along their long sides', async () => {
    const stock: StockItem = { id: 's', kind: 'sheet', width: 70, height: 46 }
    const response = await nest(stock, [{ shape: shapeFrom('t', triangle), quantity: 2 }])

    assert.equal(response.placements.length, 2)
    assert.deepEqual(violations(stock, response), [])
    assert.ok(response.utilization > 70)
  })

  it('puts a small part inside the opening of a U', async () => {
    // The opening is 40 x 30; the square takes 20 x 20 of it, and there is no room beside the U.
    const stock: StockItem = { id: 's', kind: 'sheet', width: 64, height: 44 }
    const response = await nest(stock, [
      { shape: shapeFrom('u', U), quantity: 1 },
      { shape: shapeFrom('q', rect(0, 0, 20, 20)), quantity: 1 },
    ])

    assert.deepEqual(response.unplaced, [])
    assert.deepEqual(violations(stock, response), [])
  })

  it('never returns a sheet that breaks a border or a clearance', async () => {
    const stock: StockItem = { id: 's', kind: 'sheet', width: 400, height: 250 }
    const response = await nest(stock, [
      { shape: shapeFrom('l', L), quantity: 8 },
      { shape: shapeFrom('t', triangle), quantity: 10 },
      { shape: shapeFrom('u', U), quantity: 6 },
      { shape: shapeFrom('q', rect(0, 0, 25, 15)), quantity: 12 },
    ])

    assert.ok(response.placements.length > 30)
    assert.deepEqual(violations(stock, response), [])
  })

  it('gathers the parts at one end of the longer side and leaves the rest in one piece', async () => {
    const parts = [{ shape: shapeFrom('q', rect(0, 0, 20, 20)), quantity: 4 }]
    const wide = await nest({ id: 's', kind: 'sheet', width: 200, height: 100 }, parts)
    const tall = await nest({ id: 's', kind: 'sheet', width: 100, height: 200 }, parts)

    // Four squares in one column across the shorter side: 2 + 20 of the longer one.
    assert.ok(Math.max(...wide.placements.map(({ bbox }) => bbox.maxX)) < 22.01)
    assert.ok(Math.max(...tall.placements.map(({ bbox }) => bbox.maxY)) < 22.01)
  })

  it('tries each distinct outline once: a square has one orientation and a rectangle two', () => {
    const turns = [0, 90, 180, 270]
    assert.equal(fitVariants(shapeFrom('q', rect(0, 0, 20, 20)), turns).length, 1)
    assert.deepEqual(fitVariants(shapeFrom('r', rect(0, 0, 30, 20)), turns).map(({ rotation }) => rotation), [0, 90])
    assert.equal(fitVariants(shapeFrom('l', L), turns).length, 4)
  })
})
