import assert from 'node:assert'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { firstValueFrom } from 'rxjs'
import { prepareParts } from '../../../src/nesting/pro/partPrep'

type Pair = [number, number]

const FIXTURES = join(__dirname, '../../resources/nest-fixtures')

const line = (start: Pair, end: Pair, index: number) => ({
  type: 'LINE',
  handle: `L${index}`,
  layer: '0',
  start: { x: start[0], y: start[1] },
  end: { x: end[0], y: end[1] },
})

const outline = (points: Pair[]) => points.map((point, index) => line(point, points[(index + 1) % points.length], index))

const prepare = (dxf: string | { entities: unknown[] }, joinOpenPaths = true) =>
  firstValueFrom(prepareParts(dxf, { unit: 'mm', tolerance: 0.05, cutWidthAllowance: 0, joinOpenPaths }))

const RECTANGLE: Pair[] = [[0, 0], [200, 0], [200, 150], [0, 150]]

describe('prepareParts with joinOpenPaths', () => {
  it('makes one contour of loose lines, in any order and direction', async () => {
    const [bottom, right, top, left] = outline(RECTANGLE)
    const flipped = { ...top, start: top.end, end: top.start }

    const { parts, issues } = await prepare({ entities: [bottom, flipped, left, right] })

    assert.deepEqual(issues, [])
    assert.equal(parts.length, 1)
    assert.ok(Math.abs(parts[0].area - 30000) < 0.01)
  })

  it('accepts ends that meet within the tolerance only', async () => {
    const near = outline(RECTANGLE)
    near[1].end = { x: 200, y: 149.97 }
    const far = outline(RECTANGLE)
    far[1].end = { x: 200, y: 149 }

    assert.equal((await prepare({ entities: near })).parts.length, 1)
    const refused = await prepare({ entities: far })
    assert.equal(refused.parts.length, 0)
    assert.deepEqual(refused.issues.map(({ code }) => code), Array(4).fill('OPEN_BOUNDARY'))
  })

  it('still reports a loose line inside the part', async () => {
    const { parts, issues } = await prepare({ entities: [...outline(RECTANGLE), line([20, 20], [80, 20], 9)] })

    assert.equal(parts.length, 1)
    assert.deepEqual(issues.map(({ code, source }) => [code, source.handle]), [['OPEN_BOUNDARY', 'L9']])
  })

  it('keeps the behaviour of before when it is not asked', async () => {
    assert.equal((await prepare({ entities: outline(RECTANGLE) }, false)).parts.length, 0)
  })

  for (const [name, holes] of [['LPEL-3200', 2], ['LPEL-1530', 1]] as const) {
    it(`reads ${name}, drawn with lines and arcs`, async () => {
      const { parts, issues } = await prepare(readFileSync(join(FIXTURES, `${name}.dxf`), 'utf8'))

      assert.deepEqual(issues, [])
      assert.equal(parts.length, 1)
      assert.equal(parts[0].holes.length, holes)
    })
  }

  it('drops a line without length instead of calling it an open outline', async () => {
    const { parts, issues } = await prepare({ entities: [...outline(RECTANGLE), line([0, 0], [0, 0], 9)] })

    assert.deepEqual(issues, [])
    assert.equal(parts.length, 1)
  })

  it('says where the geometry it refused is', async () => {
    const { issues } = await prepare({ entities: [...outline(RECTANGLE), line([20, 70], [180, 70], 9)] })

    assert.equal(issues.length, 1)
    assert.equal(issues[0].code, 'OPEN_BOUNDARY')
    assert.deepEqual(issues[0].bbox, { minX: 20, minY: 70, maxX: 180, maxY: 70 })
  })

  it('ignores the windows of the paper layout', async () => {
    const viewport = { type: 'VIEWPORT', handle: 'V1', layer: '0' }

    assert.deepEqual((await prepare({ entities: [...outline(RECTANGLE), viewport] })).issues, [])
  })
})
