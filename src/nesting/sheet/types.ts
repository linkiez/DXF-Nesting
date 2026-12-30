import type { Point2D, StockSheet } from '../types'

/** Position of a part: mirrored first, then turned; `x` and `y` are the lower left corner of its box. */
export interface OutlinePlacement {
  readonly x: number
  readonly y: number
  readonly angle: number
  readonly mirrored: boolean
}

/** Outline of a part in its own coordinates. */
export interface PartOutline {
  readonly outer: readonly Point2D[]
  readonly holes: readonly (readonly Point2D[])[]
}

/** Part already in sheet coordinates, with the outer ring first. */
export interface SheetPart {
  readonly key: string
  readonly rings: readonly Point2D[][]
}

/** Sheet to check. */
export interface SheetCheckRequest {
  readonly sheet: Pick<StockSheet, 'width' | 'height' | 'exclusions'>
  readonly parts: readonly SheetPart[]
  readonly edgeClearance: number
  readonly partToPartClearance: number
  /** Checks only these parts, against all the others. */
  readonly only?: ReadonlySet<string>
}

/** How a part may be placed. `grainAngle` is present only when the grain is locked. */
export interface OrientationRules {
  readonly allowedAngles: readonly number[]
  readonly allowMirror: boolean
  readonly grainAngle?: number
}
