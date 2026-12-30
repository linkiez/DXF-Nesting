import { strict as assert } from 'node:assert'
import { planGuillotineCuts } from '../../../../src/nesting'
import type { GuillotineRequest, GuillotineSheetPlan } from '../../../../src/nesting'

const request = (extra: Partial<GuillotineRequest> = {}): GuillotineRequest => ({
  stock: [{ id: 's1', width: 3000, height: 1200 }],
  parts: [{ id: 'a', width: 500, height: 300, quantity: 6 }, { id: 'b', width: 700, height: 400, quantity: 3 }, { id: 'c', width: 210, height: 95, quantity: 11 }],
  ...extra,
})

/** Performs the steps on real rectangles, as the operator would, and returns the pieces left on the floor. */
function execute(plan: GuillotineSheetPlan, width: number, height: number): Map<string, { width: number; height: number }> {
  const pieces = new Map([[plan.rootPieceId, { width, height }]])
  plan.steps.forEach((step, index) => {
    assert.equal(step.order, index + 1)
    const piece = pieces.get(step.pieceId)
    assert.ok(piece, `step ${step.order} cuts a piece that does not exist`)
    const along = step.axis === 'x' ? piece.width : piece.height
    assert.equal(step.length, step.axis === 'x' ? piece.height : piece.width, 'the cut goes from edge to edge')
    assert.ok(step.backstop > 0 && step.backstop < along)
    pieces.delete(step.pieceId)
    const [strip, rest] = step.produces
    pieces.set(strip, step.axis === 'x' ? { width: step.backstop, height: piece.height } : { width: piece.width, height: step.backstop })
    pieces.set(rest, step.axis === 'x' ? { width: piece.width - step.backstop, height: piece.height } : { width: piece.width, height: piece.height - step.backstop })
  })
  return pieces
}

describe('guillotine/planGuillotineCuts', () => {
  it('produces exactly the requested parts when the steps are executed', () => {
    const input = request()
    const result = planGuillotineCuts(input)
    assert.deepEqual(result.unplaced, [])
    const [sheet] = result.sheets
    const pieces = execute(sheet, 3000, 1200)
    for (const part of input.parts) {
      const own = sheet.placements.filter((p) => p.partId === part.id)
      assert.equal(own.length, part.quantity)
      for (const placement of own) {
        const piece = pieces.get(placement.pieceId)!
        assert.deepEqual([piece.width, piece.height].sort((a, b) => a - b), [part.width, part.height].sort((a, b) => a - b))
        assert.deepEqual(piece, { width: placement.width, height: placement.height })
      }
    }
    assert.equal(pieces.size, sheet.placements.length + sheet.offcuts.length)
  })

  it('respects the maximum cut length', () => {
    const result = planGuillotineCuts(request({ maxCutLength: 1300 }))
    assert.ok(result.sheets[0].steps.length > 0)
    for (const step of result.sheets[0].steps) assert.ok(step.length <= 1300)
  })

  it('does not turn a part that has to keep its direction', () => {
    const parts = [{ id: 'g', width: 1100, height: 200, quantity: 4, allowRotation: false }]
    const result = planGuillotineCuts(request({ parts }))
    assert.equal(result.sheets[0].placements.every((p) => !p.rotated && p.width === 1100), true)
  })

  it('goes to the next sheet and reports what does not fit', () => {
    const stock = [{ id: 's1', width: 1000, height: 1000 }, { id: 's2', width: 1000, height: 1000 }]
    const result = planGuillotineCuts({ stock, parts: [{ id: 'q', width: 900, height: 900, quantity: 3 }, { id: 'huge', width: 2000, height: 10, quantity: 1 }] })
    assert.deepEqual(result.sheets.map((s) => s.sheetId), ['s1', 's2'])
    assert.deepEqual(result.unplaced.map((u) => [u.partId, u.quantity]), [['q', 1], ['huge', 1]])
  })

  it('needs no cut for a part of the size of the sheet', () => {
    const result = planGuillotineCuts({ stock: [{ id: 's', width: 100, height: 50 }], parts: [{ id: 'p', width: 100, height: 50, quantity: 1 }] })
    assert.equal(result.sheets[0].steps.length, 0)
    assert.equal(result.sheets[0].placements[0].pieceId, result.sheets[0].rootPieceId)
  })

  it('marks when the operator turns the piece and is deterministic', () => {
    const first = planGuillotineCuts(request())
    assert.deepEqual(planGuillotineCuts(request()), first)
    assert.equal(first.sheets[0].steps[0].turn, false)
    assert.ok(first.sheets[0].steps.some((s) => s.turn))
  })

  it('refuses sizes that are not positive', () => {
    assert.throws(() => planGuillotineCuts(request({ parts: [{ id: 'x', width: 0, height: 1, quantity: 1 }] })), /x/)
  })
})
