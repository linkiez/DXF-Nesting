import type { CutContour, CutLayout, CutProcessProfile, Point2D } from '../../../../src/nesting'
import { computeArea, computeBoundingBox, computeCentroid, computePerimeter } from '../../../../src/nesting'

/** Closed rectangle as a counter-clockwise ring. */
export const rect = (x: number, y: number, w: number, h: number): Point2D[] =>
  [[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]].map(([a, b]) => ({ x: a, y: b }))

/** Contour whose vertices are already in sheet coordinates. */
export function contour(id: string, vertices: Point2D[], parentContourId?: string): CutContour {
  const bbox = computeBoundingBox(vertices)
  return {
    id,
    partId: parentContourId ?? id,
    sheetId: 's',
    shape: {
      id, layer: '0', vertices, bbox, area: Math.abs(computeArea(vertices)), perimeter: computePerimeter(vertices),
      centroid: computeCentroid(vertices), allowedRotations: [0], kerf: 0, isHole: parentContourId !== undefined,
    },
    placement: { shapeId: id, x: bbox.minX, y: bbox.minY, rotation: 0, bbox, sheetId: 's', transformedVertices: vertices },
    isOuter: parentContourId === undefined,
    ...(parentContourId ? { parentContourId } : {}),
  }
}

/** Layout of one 1000 x 1000 sheet. */
export const layoutOf = (contours: CutContour[], extra: Partial<CutLayout> = {}): CutLayout => ({
  sheets: [{ id: 's', kind: 'sheet', width: 1000, height: 1000 }], contours, startPoint: { x: 0, y: 0 }, ...extra,
})

/** Profile with a straight automatic lead and no other rule. */
export const profileOf = (extra: Partial<CutProcessProfile> = {}): CutProcessProfile => ({
  sequence: { strategy: 'input' },
  lead: { type: 'straight', length: 5, angle: 90, placement: 'automatic' },
  pierce: { clearance: 0 },
  tabs: { enabled: false },
  overcut: { enabled: false },
  clearance: { contour: 0, tab: 0, keptMaterial: 0 },
  commonLine: { enabled: false, tolerance: 0.1 },
  ...extra,
})
