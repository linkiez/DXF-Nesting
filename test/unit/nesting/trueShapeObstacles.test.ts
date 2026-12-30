import { strict as assert } from 'node:assert'
import { firstValueFrom } from 'rxjs'
import { nestTrueShape } from '../../../src/nesting'
import type { NestRequest, Placement, StockItem } from '../../../src/nesting'
import { isSeparated } from '../../../src/nesting/trueShape'
import { shapeFrom } from '../../resources/nest-fixtures/trueShapeBenchmark'
import { rect } from './cutPath/helpers'

const sheet: StockItem = { id: 's1', kind: 'sheet', width: 100, height: 100 }
const run = (extra: Partial<NestRequest>, quantity = 1) =>
  firstValueFrom(nestTrueShape({ stock: [sheet], parts: [{ shape: shapeFrom('p', rect(0, 0, 40, 40)), quantity }], edgeClearance: 2, partToPartClearance: 3, seed: 1, acceleration: false, ...extra }))

describe('trueShape/obstacles', () => {
  const zone = { id: 'z', outline: rect(0, 0, 50, 100) }

  it('keeps parts out of an exclusion that touches the border', async () => {
    const result = await run({ stock: [{ ...sheet, exclusions: [zone] }] })
    assert.equal(result.placements.length, 1)
    assert.equal(isSeparated(result.placements[0].transformedVertices!, zone.outline, 0), true)
    assert.ok(result.placements[0].bbox.minX > 50)
  })

  it('does not host a part inside an exclusion and does not cover a small one', async () => {
    const all = await run({ stock: [{ ...sheet, exclusions: [{ id: 'z', outline: rect(0, 0, 100, 100) }] }] })
    assert.equal(all.unplaced[0].quantity, 1)
    const dot = await run({ stock: [{ ...sheet, exclusions: [{ id: 'z', outline: rect(20, 20, 2, 2) }] }] })
    assert.equal(isSeparated(dot.placements[0].transformedVertices!, rect(20, 20, 2, 2), 0), true)
  })

  it('treats fixed placements as obstacles and does not count or return them', async () => {
    const ring = rect(2, 2, 40, 40)
    const fixed: Placement[] = [{ shapeId: 'p', sheetId: 's1', instanceIndex: 0, x: 2, y: 2, rotation: 0, bbox: { minX: 2, minY: 2, maxX: 42, maxY: 42, width: 40, height: 40 }, transformedVertices: ring }]
    const result = await run({ fixed }, 3)
    assert.equal(result.placements.length, 3)
    for (const placement of result.placements) assert.equal(isSeparated(placement.transformedVertices!, ring, 3), true)
    assert.equal((await run({ fixed }, 4)).unplaced[0].quantity, 1)
  })

  it('refuses a fixed placement without a known sheet or outline', async () => {
    const bbox = { minX: 0, minY: 0, maxX: 1, maxY: 1, width: 1, height: 1 }
    const result = await run({ fixed: [{ shapeId: 'p', sheetId: 'other', x: 0, y: 0, rotation: 0, bbox }] })
    assert.match(result.unplaced[0].reason, /fixed/)
  })
})
