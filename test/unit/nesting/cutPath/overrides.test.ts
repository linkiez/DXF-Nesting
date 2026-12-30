import { strict as assert } from 'node:assert'
import { planCutPath, routeDistance } from '../../../../src/nesting'
import type { ContourOverride, CutLayout } from '../../../../src/nesting'
import { contour, layoutOf, profileOf, rect } from './helpers'

const order = (layout: CutLayout, strategy: 'input' | 'nearest-neighbour' | 'stable-2-opt' = 'input') =>
  planCutPath(layout, profileOf({ sequence: { strategy }, clearance: { contour: 0, tab: 0, keptMaterial: 0, rapidPolicy: 'warn' } }))
    .plans![0].actions.filter((a) => a.kind === 'pierce').map((a) => a.contourId)

const parts = () => [
  contour('a-hole', rect(130, 130, 40, 40), 'a'), contour('a', rect(100, 100, 100, 100)),
  contour('b', rect(300, 100, 100, 100)), contour('c', rect(500, 100, 100, 100)),
]
const withOverrides = (overrides: Record<string, ContourOverride>) => layoutOf(parts(), { overrides })

describe('cutPath/overrides', () => {
  it('never cuts the outer contour before its hole, in any strategy', () => {
    const many = Array.from({ length: 6 }, (_, i) => {
      const x = 50 + ((i * 370) % 900)
      const y = 50 + ((i * 530) % 900)
      return [contour(`p${i}h`, rect(x + 15, y + 15, 20, 20), `p${i}`), contour(`p${i}`, rect(x, y, 50, 50))]
    }).flat()
    for (const strategy of ['input', 'nearest-neighbour', 'stable-2-opt'] as const) {
      const list = order(layoutOf(many), strategy)
      for (let i = 0; i < 6; i += 1) assert.ok(list.indexOf(`p${i}h`) < list.indexOf(`p${i}`), `${strategy} p${i}`)
    }
  })

  it('follows the manual order and keeps holes before the outer contour', () => {
    assert.deepEqual(order(withOverrides({ c: { order: 1 }, a: { order: 2 }, b: { order: 3 } })), ['c', 'a-hole', 'a', 'b'])
  })

  it('moves the start of the cut along the contour', () => {
    const plan = planCutPath(withOverrides({ b: { startRatio: 0.125 } }), profileOf()).plans![0]
    const cut = plan.actions.find((a) => a.kind === 'cut' && a.contourId === 'b')!
    assert.deepEqual(cut.points[0], { x: 350, y: 100 })
    assert.deepEqual(cut.points[cut.points.length - 1], { x: 350, y: 100 })
    assert.equal(routeDistance(cut.points), 400)
  })

  it('changes the lead of one contour only', () => {
    const plan = planCutPath(withOverrides({ b: { lead: { type: 'none', length: 0, angle: 0, placement: 'automatic' } } }), profileOf()).plans![0]
    assert.equal(plan.actions.some((a) => a.kind === 'lead-in' && a.contourId === 'b'), false)
    assert.equal(plan.actions.some((a) => a.kind === 'lead-in' && a.contourId === 'c'), true)
  })

  it('leaves real gaps for micro-joints, with one pierce per piece of the contour', () => {
    const tabs = { enabled: true, width: 2, count: 2, style: 'gap' as const }
    const plan = planCutPath(withOverrides({ b: { tabs } }), profileOf()).plans![0]
    const own = plan.actions.filter((a) => a.contourId === 'b')
    assert.equal(own.filter((a) => a.kind === 'pierce').length, 3)
    assert.equal(own.filter((a) => a.kind === 'tab').length, 0)
    const length = own.filter((a) => a.kind === 'cut').reduce((sum, a) => sum + routeDistance(a.points), 0)
    assert.ok(Math.abs(length - 396) < 1e-6, String(length))
  })

  it('refuses an override of an unknown contour and a ratio outside 0 to 1', () => {
    assert.throws(() => planCutPath(withOverrides({ nope: { order: 1 } }), profileOf()), /nope/)
    assert.throws(() => planCutPath(withOverrides({ b: { startRatio: 1.5 } }), profileOf()), /startRatio/)
  })

  it('reports a rapid over an uncut part as an error by default and as a warning when asked', () => {
    const row = layoutOf([contour('a', rect(100, 100, 50, 50)), contour('b', rect(500, 100, 50, 50)), contour('m', rect(300, 60, 50, 200))])
    const none = { type: 'none', length: 0, angle: 0, placement: 'automatic' } as const
    const reject = planCutPath(row, profileOf({ lead: none }))
    assert.equal(reject.valid, false)
    const warn = planCutPath(row, profileOf({ lead: none, clearance: { contour: 0, tab: 0, keptMaterial: 0, rapidPolicy: 'warn' } }))
    assert.equal(warn.valid, true)
    assert.ok(warn.problems.some((p) => p.code === 'RAPID_OVER_PART' && p.severity === 'warning'))
  })
})

describe('cutPath/pierce metadata', () => {
  it('gives the kerf side from the direction of the cut and copies the values of the contour', () => {
    const plan = planCutPath(withOverrides({ b: { metadata: { quality: 2 } } }), profileOf()).plans![0]
    const pierce = (id: string) => plan.actions.find((a) => a.kind === 'pierce' && a.contourId === id)!.metadata
    assert.deepEqual(pierce('a'), { kerfSide: 'right' })
    assert.deepEqual(pierce('a-hole'), { kerfSide: 'left' })
    assert.deepEqual(pierce('b'), { kerfSide: 'right', quality: 2 })
  })

  it('cuts what is inside a hole of another part before the hole, in any strategy and manual order', () => {
    const nested = [
      contour('big-hole', rect(100, 100, 400, 400), 'big'), contour('big', rect(50, 50, 500, 500)),
      contour('small-hole', rect(230, 230, 20, 20), 'small'), contour('small', rect(200, 200, 100, 100)),
    ]
    const expected = ['small-hole', 'small', 'big-hole', 'big']
    for (const strategy of ['input', 'nearest-neighbour', 'stable-2-opt'] as const) {
      assert.deepEqual(order(layoutOf(nested), strategy), expected, strategy)
    }
    assert.deepEqual(order(layoutOf(nested, { overrides: { 'big-hole': { order: 1 } } })), expected)
  })
})
