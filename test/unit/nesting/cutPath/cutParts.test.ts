import { strict as assert } from 'node:assert'
import { planCutPath } from '../../../../src/nesting'
import type { CutProcessProfile } from '../../../../src/nesting'
import { contour, layoutOf, profileOf, rect } from './helpers'

const row = () => [
  contour('a', rect(100, 100, 50, 50)), contour('m', rect(300, 60, 50, 200)), contour('b', rect(500, 100, 50, 50)),
]
const warn = { contour: 0, tab: 0, keptMaterial: 0, rapidPolicy: 'warn' } as const
const overCut = (order: string[], extra: Partial<CutProcessProfile> = {}, contours = row()) =>
  planCutPath(
    layoutOf(contours, { overrides: Object.fromEntries(order.map((id, index) => [id, { order: index + 1 }])) }),
    profileOf({ clearance: warn, ...extra }),
  ).problems.filter(({ code }) => code === 'RAPID_OVER_CUT_PART')

describe('cutPath/rapid over cut parts', () => {
  it('warns when the head goes over a part that is already cut, and names that part', () => {
    const found = overCut(['m', 'a', 'b'])
    assert.deepEqual(found.map(({ contourId, severity }) => [contourId, severity]), [['m', 'warning']])
  })

  it('names every cut part of each rapid', () => {
    // m to n leaves from the left of m and goes over it; n to a goes over both.
    const contours = [...row(), contour('n', rect(400, 60, 50, 200))]
    assert.deepEqual(overCut(['m', 'n', 'a', 'b'], {}, contours).map(({ contourId }) => contourId).sort(), ['m', 'm', 'n'])
  })

  it('says nothing when only parts still to cut are on the way', () => {
    assert.deepEqual(overCut(['a', 'b', 'm']), [])
  })

  it('says nothing for a part still held by gaps', () => {
    assert.deepEqual(overCut(['m', 'a', 'b'], { tabs: { enabled: true, style: 'gap', count: 2, width: 1 } }), [])
  })

  it('does not take leaving the edge of the part just cut as going over it', () => {
    const lead = { type: 'none', length: 0, angle: 0, placement: 'automatic' } as const
    const two = [contour('right', rect(300, 100, 50, 50)), contour('left', rect(100, 100, 50, 50))]
    assert.deepEqual(overCut(['right', 'left'], { lead }, two), [])
  })

  it('is a warning also when rapids over uncut parts are refused', () => {
    const found = overCut(['m', 'a', 'b'], { clearance: { contour: 0, tab: 0, keptMaterial: 0 } })
    assert.deepEqual(found.map(({ severity }) => severity), ['warning'])
  })
})
