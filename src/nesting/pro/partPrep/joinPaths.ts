import type { RawContour } from './extract'

type Point = [number, number]

interface End {
  path: number
  atStart: boolean
  point: Point
}

const distance = (a: Point, b: Point): number => Math.hypot(a[0] - b[0], a[1] - b[1])

/** Ends of the open paths, found by place: a cell is as large as the tolerance, so a match is at most one cell away. */
class EndIndex {
  private readonly cells = new Map<string, End[]>()

  constructor(
    paths: readonly RawContour[],
    private readonly tolerance: number,
  ) {
    paths.forEach(({ vertices }, path) => {
      this.add({ path, atStart: true, point: vertices[0] })
      this.add({ path, atStart: false, point: vertices[vertices.length - 1] })
    })
  }

  /** The nearest end of a path still free; the order of the drawing decides a draw. */
  nearest(point: Point, isFree: (path: number) => boolean): End | undefined {
    const [found] = this.around(point)
      .filter(({ path }) => isFree(path))
      .map((end) => ({ end, gap: distance(point, end.point) }))
      .filter(({ gap }) => gap <= this.tolerance)
      .sort((a, b) => a.gap - b.gap || a.end.path - b.end.path)
    return found?.end
  }

  private around(point: Point): End[] {
    const [column, row] = this.cellOf(point)
    const near = [-1, 0, 1]
    return near.flatMap((x) => near.flatMap((y) => this.cells.get(`${column + x}:${row + y}`) ?? []))
  }

  private add(end: End): void {
    const key = this.cellOf(end.point).join(':')
    this.cells.set(key, [...(this.cells.get(key) ?? []), end])
  }

  private cellOf([x, y]: Point): [number, number] {
    return [Math.floor(x / this.tolerance), Math.floor(y / this.tolerance)]
  }
}

/** A line drawn over a single point is a slip of the drawing, not an outline left open. */
const hasLength = (vertices: readonly Point[], tolerance: number): boolean =>
  vertices.some((point) => distance(point, vertices[0]) > tolerance)

/** Follows the ends from one path until they come back to its start; `null` when they do not. */
function closeChain(
  open: readonly RawContour[],
  start: number,
  index: EndIndex,
  used: ReadonlySet<number>,
  tolerance: number,
): { chain: Set<number>; vertices: Point[] } | null {
  const chain = new Set([start])
  const vertices = open[start].vertices.slice()
  const isFree = (path: number) => !used.has(path) && !chain.has(path)
  const isClosed = () => chain.size > 1 && distance(vertices[vertices.length - 1], vertices[0]) <= tolerance

  while (!isClosed()) {
    const next = index.nearest(vertices[vertices.length - 1], isFree)
    if (!next) return null
    chain.add(next.path)
    const piece = open[next.path].vertices
    vertices.push(...(next.atStart ? piece.slice(1) : piece.slice(0, -1).reverse()))
  }
  vertices[vertices.length - 1] = [vertices[0][0], vertices[0][1]]

  return { chain, vertices }
}

/**
 * Joins the open paths whose ends meet into closed contours: most drawings have their outlines made of loose lines and arcs.
 * What does not close stays as it was drawn, so each open entity is still reported; one without length is dropped.
 *
 * @param contours - Contours of the drawing, in its order.
 * @param tolerance - Largest distance between two ends that meet.
 * @returns The contours; a joined one keeps the source of its first path.
 */
export function joinPaths(contours: readonly RawContour[], tolerance: number): RawContour[] {
  const open = contours.filter(({ closed, vertices }) => !closed && hasLength(vertices, tolerance))
  const index = new EndIndex(open, tolerance)
  const used = new Set<number>()
  const joined: RawContour[] = []

  open.forEach(({ source }, start) => {
    const closed = used.has(start) ? null : closeChain(open, start, index, used, tolerance)
    if (!closed) return
    closed.chain.forEach((path) => used.add(path))
    joined.push({ source, vertices: closed.vertices, closed: true })
  })

  return [...contours.filter(({ closed }) => closed), ...joined, ...open.filter((_, path) => !used.has(path))]
}
