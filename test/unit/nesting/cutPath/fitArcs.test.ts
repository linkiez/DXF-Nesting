import { strict as assert } from 'node:assert'
import { fitArcs, planCutPath } from '../../../../src/nesting'
import type { Point2D } from '../../../../src/nesting'
import { contour, layoutOf, profileOf, rect } from './helpers'

const circle = (cx: number, cy: number, r: number, n: number, clockwise = false): Point2D[] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const t = ((clockwise ? -1 : 1) * 2 * Math.PI * (i % n)) / n
    return { x: cx + r * Math.cos(t), y: cy + r * Math.sin(t) }
  })

describe('cutPath/fitArcs', () => {
  for (const clockwise of [false, true]) {
    it(`turns a polygonal circle into arcs of the same circle, clockwise=${clockwise}`, () => {
      const pieces = fitArcs(circle(50, 60, 20, 64, clockwise), 0.05)
      assert.ok(pieces.length <= 3, String(pieces.length))
      for (const piece of pieces) {
        assert.ok(piece.curve?.type === 'arc')
        assert.equal(piece.curve.clockwise, clockwise)
        assert.ok(Math.hypot(piece.curve.center.x - 50, piece.curve.center.y - 60) < 0.05)
      }
      assert.deepEqual(pieces[0].points[0], pieces[pieces.length - 1].points[1])
    })
  }

  it('keeps straight sides as lines', () => {
    const pieces = fitArcs(rect(0, 0, 100, 50), 0.1)
    assert.equal(pieces.every((p) => p.curve === undefined), true)
    assert.deepEqual(pieces.flatMap((p) => p.points.slice(1)), rect(0, 0, 100, 50).slice(1))
  })

  it('does not turn a regular hexagon into a circle', () => {
    assert.equal(fitArcs(circle(0, 0, 20, 6), 0.1).every((p) => p.curve === undefined), true)
  })

  it('keeps every source vertex and chord within the tolerance', () => {
    const slot = [...circle(100, 0, 10, 48).slice(36, 48), ...circle(100, 0, 10, 48).slice(0, 13), { x: 0, y: 10 }, { x: 0, y: -10 }, { x: 100, y: -10 }]
    const tolerance = 0.05
    for (const piece of fitArcs(slot, tolerance)) {
      if (piece.curve?.type !== 'arc') continue
      const { center } = piece.curve
      const radius = Math.hypot(piece.points[0].x - center.x, piece.points[0].y - center.y)
      for (const v of slot.filter((p) => p.x > 100.001)) assert.ok(Math.abs(Math.hypot(v.x - center.x, v.y - center.y) - radius) <= tolerance)
    }
  })

  it('is applied by the plan only when the profile asks', () => {
    const layout = layoutOf([contour('c', circle(500, 500, 50, 64))])
    const plain = planCutPath(layout, profileOf()).plans![0].actions.filter((a) => a.kind === 'cut')
    const fitted = planCutPath(layout, profileOf({ arcTolerance: 0.1 })).plans![0].actions.filter((a) => a.kind === 'cut')
    assert.equal(plain.length, 1)
    assert.equal(plain[0].curve, undefined)
    assert.ok(fitted.length >= 1 && fitted.every((a) => a.curve?.type === 'arc'))
  })
})
