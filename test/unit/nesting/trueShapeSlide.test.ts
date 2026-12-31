/**
 * Sliding on the real outlines: the free shift along an axis, with clearance, without convex hulls.
 */

import { strict as assert } from 'node:assert'
import {
  lowestFreeShift,
  simplifyRing,
  slideDistance,
  toSlideRing,
  type SlideObstacle,
} from '../../../src/nesting/trueShape/slide'
import type { Point2D } from '../../../src/nesting/types'
import { circleToPolygon } from '../../../src/nesting/polygonUtils'
import { polygonDistance } from '../../../src/nesting/trueShape/bounds'
import { rect } from './cutPath/helpers'

const ring = (points: number[][]): Point2D[] => [...points, points[0]].map(([x, y]) => ({ x, y }))
const obstacle = (vertices: Point2D[], clearance: number, hollow = false): SlideObstacle => ({
  ring: toSlideRing(vertices),
  clearance,
  hollow,
})
const close = (actual: number, expected: number): void =>
  assert.ok(Math.abs(actual - expected) < 1e-4, `${actual} is not ${expected}`)

/** An L: 60 wide and 60 high, 20 thick, with the recess at the upper right. */
const L = ring([[0, 0], [60, 0], [60, 20], [20, 20], [20, 60], [0, 60]])

describe('trueShape/slide', () => {
  it('finds no shift when nothing is in the way', () => {
    assert.equal(lowestFreeShift(toSlideRing(rect(0, 0, 10, 10)), 0, 0, [], 100), 0)
  })

  it('stops a square past another one at the clearance', () => {
    const shift = lowestFreeShift(toSlideRing(rect(0, 0, 10, 10)), 0, 0, [obstacle(rect(0, 0, 10, 10), 3)], 100)
    close(shift as number, 13)
  })

  it('keeps the clearance around a corner, not only straight ahead', () => {
    // The moving square passes beside the corner of the fixed one, 2 away along x.
    const shift = lowestFreeShift(toSlideRing(rect(0, 0, 10, 10)), 12, 0, [obstacle(rect(0, 0, 10, 10), 5)], 100) as number
    close(shift, 10 + Math.sqrt(5 * 5 - 2 * 2))
    const moved = rect(12, shift, 10, 10)
    close(polygonDistance(moved, rect(0, 0, 10, 10)), 5)
  })

  it('lets a part into the recess of an L, where a convex hull would refuse it', () => {
    const shift = lowestFreeShift(toSlideRing(rect(0, 0, 20, 20)), 30, 0, [obstacle(L, 5)], 100)
    close(shift as number, 25)
  })

  it('answers null when the column has no free place within the limit', () => {
    assert.equal(lowestFreeShift(toSlideRing(rect(0, 0, 10, 10)), 0, 0, [obstacle(rect(0, 0, 10, 50), 2)], 40), null)
  })

  it('does not rest a part inside a solid outline', () => {
    const shift = lowestFreeShift(toSlideRing(rect(0, 0, 4, 4)), 48, 48, [obstacle(rect(0, 0, 100, 100), 2)], 200)
    close(shift as number, 54)
  })

  it('lets a part stay inside a hollow outline, away from its contour', () => {
    const hole = obstacle(rect(0, 0, 100, 100), 2, true)
    assert.equal(lowestFreeShift(toSlideRing(rect(0, 0, 4, 4)), 48, 48, [hole], 200), 0)
    close(slideDistance(toSlideRing(rect(0, 0, 4, 4)), 48, 48, [hole], 48), 46)
  })

  it('slides a part down until it touches, and to the border when free', () => {
    const square = toSlideRing(rect(0, 0, 10, 10))
    close(slideDistance(square, 0, 80, [obstacle(rect(0, 0, 10, 10), 3)], 80), 67)
    assert.equal(slideDistance(square, 40, 80, [obstacle(rect(0, 0, 10, 10), 3)], 80), 80)
  })

  it('slides along a neighbour it rests against', () => {
    const square = toSlideRing(rect(0, 0, 10, 10))
    const wall = obstacle(rect(0, 0, 10, 100), 3)
    // Resting at the clearance beside the wall, it still goes all the way down.
    close(slideDistance(square, 13.000001, 50, [wall], 50), 50)
  })

  it('slides along x with the axes exchanged', () => {
    const square = toSlideRing(rect(0, 0, 10, 10), true)
    const fixed: SlideObstacle = { ring: toSlideRing(rect(0, 0, 30, 10), true), clearance: 4 }
    close(lowestFreeShift(square, 0, 0, [fixed], 100) as number, 34)
  })

  it('thins a curve within the tolerance and leaves straight outlines as they are', () => {
    const square = rect(0, 0, 10, 10)
    assert.equal(simplifyRing(square, 0.1), square)
    const circle = circleToPolygon(0, 0, 30, 360)
    const thinned = simplifyRing(circle, 0.1)
    assert.ok(thinned.length < circle.length / 4)
    for (const p of circle) {
      const nearest = Math.min(...thinned.slice(1).map((end, i) => {
        const start = thinned[i]
        const [dx, dy] = [end.x - start.x, end.y - start.y]
        const t = Math.max(0, Math.min(1, ((p.x - start.x) * dx + (p.y - start.y) * dy) / (dx * dx + dy * dy)))
        return Math.hypot(p.x - start.x - t * dx, p.y - start.y - t * dy)
      }))
      assert.ok(nearest <= 0.1 + 1e-9)
    }
  })
})
