import { strict as assert } from 'node:assert'
import { planCutPath, pointInPolygon } from '../../../../src/nesting'
import type { CutAction } from '../../../../src/nesting'
import { contour, layoutOf, profileOf, rect } from './helpers'

const of = (actions: readonly CutAction[], id: string, kind: string) => actions.filter((a) => a.contourId === id && a.kind === kind)

describe('cutPath/leads', () => {
  const outer = rect(100, 100, 100, 100)
  const hole = rect(130, 130, 40, 40)
  const layout = layoutOf([contour('h', hole, 'o'), contour('o', outer)])

  for (const direction of ['as drawn', 'reversed']) {
    it(`pierces in the scrap: inside a hole and outside a part, ${direction}`, () => {
      const turn = <T>(ring: T[]) => (direction === 'reversed' ? [...ring].reverse() : ring)
      const result = planCutPath(layoutOf([contour('h', turn(hole), 'o'), contour('o', turn(outer))]), profileOf())
      assert.equal(result.valid, true, JSON.stringify(result.problems))
      const actions = result.plans![0].actions
      assert.equal(pointInPolygon(of(actions, 'h', 'pierce')[0].points[0], hole), true)
      assert.equal(pointInPolygon(of(actions, 'o', 'pierce')[0].points[0], outer), false)
    })
  }

  it('travels to the start of the lead, pierces there and then enters the contour', () => {
    const actions = planCutPath(layout, profileOf()).plans![0].actions
    const kinds = actions.filter((a) => a.contourId === 'h').map((a) => a.kind)
    assert.deepEqual(kinds, ['rapid', 'pierce', 'lead-in', 'cut', 'lead-out'])
    const [rapid] = of(actions, 'h', 'rapid')
    const [pierce] = of(actions, 'h', 'pierce')
    const [lead] = of(actions, 'h', 'lead-in')
    const [cut] = of(actions, 'h', 'cut')
    assert.deepEqual(rapid.points[1], pierce.points[0])
    assert.deepEqual(lead.points[0], pierce.points[0])
    assert.deepEqual(lead.points[1], cut.points[0])
  })

  it('starts the next rapid where the previous contour really ended', () => {
    const actions = planCutPath(layout, profileOf()).plans![0].actions
    const out = of(actions, 'h', 'lead-out')[0]
    assert.deepEqual(of(actions, 'o', 'rapid')[0].points[0], out.points[out.points.length - 1])
  })

  const tight = [contour('a', rect(100, 100, 50, 50)), contour('b', rect(40, 90, 57, 70))]

  it('looks for another start when the lead would enter a neighbour part', () => {
    const result = planCutPath(layoutOf(tight), profileOf())
    assert.equal(result.valid, true, JSON.stringify(result.problems))
    assert.equal(pointInPolygon(of(result.plans![0].actions, 'a', 'pierce')[0].points[0], rect(40, 90, 57, 70)), false)
  })

  it('refuses the start fixed by the user when the lead would enter a neighbour part', () => {
    const result = planCutPath(layoutOf(tight, { overrides: { a: { startRatio: 0.875 } } }), profileOf())
    assert.equal(result.valid, false)
    assert.ok(result.problems.some((p) => p.code === 'LEAD_CROSSES_GEOMETRY' && p.contourId === 'a'))
  })

  it('refuses a lead longer than the hole', () => {
    const result = planCutPath(layout, profileOf({ lead: { type: 'straight', length: 60, angle: 90, placement: 'automatic' } }))
    assert.ok(result.problems.some((p) => p.code === 'LEAD_CROSSES_GEOMETRY' && p.contourId === 'h'))
  })

  describe('with shorten', () => {
    const lead = { type: 'straight', length: 5, angle: 90, placement: 'automatic', shorten: true } as const
    const small = layoutOf([contour('h', rect(130, 130, 3, 3), 'o'), contour('o', outer)])

    it('shortens the lead of a small hole to its middle at most and says so', () => {
      const result = planCutPath(small, profileOf({ lead }))

      assert.equal(result.valid, true, JSON.stringify(result.problems))
      assert.deepEqual(result.problems.map(({ code, severity, contourId, leadLength }) => ({ code, severity, contourId, leadLength })), [
        { code: 'LEAD_SHORTENED', severity: 'warning', contourId: 'h', leadLength: 1.5 },
      ])
      const [entry] = of(result.plans![0].actions, 'h', 'lead-in')
      assert.ok(Math.abs(Math.hypot(entry.points[1].x - entry.points[0].x, entry.points[1].y - entry.points[0].y) - 1.5) < 1e-9)
    })

    it('does not pierce close to the opposite side of a hole where the lead fits', () => {
      const narrow = layoutOf([contour('h', rect(130, 130, 6, 40), 'o'), contour('o', outer)])

      assert.deepEqual(planCutPath(narrow, profileOf()).problems.filter((p) => p.contourId === 'h' && p.severity === 'error'), [])
      assert.deepEqual(planCutPath(narrow, profileOf({ lead })).problems.map((p) => p.leadLength), [3])
    })

    it('keeps the length asked where it fits', () => {
      assert.deepEqual(planCutPath(layout, profileOf({ lead })).problems, planCutPath(layout, profileOf()).problems)
    })

    it('still refuses the small hole when it is not asked', () => {
      assert.ok(planCutPath(small, profileOf()).problems.some((p) => p.code === 'LEAD_CROSSES_GEOMETRY' && p.contourId === 'h'))
    })
  })

  it('writes an arc lead as a curve tangent to the contour', () => {
    const actions = planCutPath(layout, profileOf({ lead: { type: 'arc', length: 5, angle: 90, placement: 'automatic' } })).plans![0].actions
    const [lead] = of(actions, 'h', 'lead-in')
    assert.equal(lead.curve?.type, 'arc')
    assert.equal(pointInPolygon(lead.points[0], hole), true)
  })
})
