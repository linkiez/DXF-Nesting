import { strict as assert } from 'node:assert'
import { proposeRemnants } from '../../../../src/nesting'
import type { RemnantProposal } from '../../../../src/nesting'
import { rect } from '../cutPath/helpers'

const overlap = (a: RemnantProposal, b: RemnantProposal) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
const base = { sheet: { width: 3000, height: 1500 }, clearance: 10, minimumSide: 200, minimumArea: 100000 }

describe('remnants/proposeRemnants', () => {
  it('proposes the free strip after the last part', () => {
    const [first] = proposeRemnants({ ...base, outlines: [rect(10, 10, 1000, 1480)] })
    assert.deepEqual(first, { x: 1020, y: 0, width: 1980, height: 1500, area: 1980 * 1500 })
  })

  it('never overlaps parts, zones or other proposals and stays in the sheet', () => {
    const outlines = Array.from({ length: 40 }, (_, i) => rect(30 + ((i * 677) % 2500), 30 + ((i * 311) % 1200), 90, 120))
    const exclusions = [{ id: 'z', outline: rect(2700, 0, 300, 400) }]
    const list = proposeRemnants({ ...base, sheet: { ...base.sheet, exclusions }, outlines, minimumSide: 100, minimumArea: 20000 })
    assert.ok(list.length > 1)
    list.forEach((item, i) => {
      assert.ok(item.x >= 0 && item.y >= 0 && item.x + item.width <= 3000 && item.y + item.height <= 1500)
      assert.ok(Math.min(item.width, item.height) >= 100 && item.area >= 20000)
      for (const outline of [...outlines, exclusions[0].outline]) {
        assert.equal(overlap(item, { x: outline[0].x, y: outline[0].y, width: outline[2].x - outline[0].x, height: outline[2].y - outline[0].y, area: 0 }), false)
      }
      for (const other of list.slice(i + 1)) assert.equal(overlap(item, other), false)
    })
  })

  it('proposes nothing below the minimum side or area', () => {
    assert.deepEqual(proposeRemnants({ ...base, outlines: [rect(0, 0, 2850, 1500)] }), [])
  })

  it('refuses values out of range', () => {
    assert.throws(() => proposeRemnants({ ...base, clearance: -1, outlines: [] }), /clearance/)
  })
})
