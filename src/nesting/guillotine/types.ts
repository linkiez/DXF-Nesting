/** Rectangular part to shear. */
export interface GuillotinePart {
  readonly id: string
  readonly width: number
  readonly height: number
  readonly quantity: number
  /** Default true; false keeps the direction of the sheet. */
  readonly allowRotation?: boolean
}

/** Whole rectangular piece of stock, in the order of use. */
export interface GuillotineStock {
  readonly id: string
  readonly width: number
  readonly height: number
}

/** Parts, stock and limits of a shear job. */
export interface GuillotineRequest {
  readonly stock: readonly GuillotineStock[]
  readonly parts: readonly GuillotinePart[]
  /** Longest cut of the machine. */
  readonly maxCutLength?: number
}

/** Part obtained from a piece. */
export interface GuillotinePlacement {
  readonly partId: string
  readonly instanceIndex: number
  readonly pieceId: string
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
  readonly rotated: boolean
}

/** One cut from edge to edge of a piece. */
export interface GuillotineStep {
  /** Starts at 1. */
  readonly order: number
  readonly pieceId: string
  /** `x` cuts parallel to the height, at a width; `y` cuts parallel to the width, at a height. */
  readonly axis: 'x' | 'y'
  /** Distance from the backstop to the blade: the size of the first piece produced. */
  readonly backstop: number
  readonly length: number
  /** The operator turns the piece before this cut. */
  readonly turn: boolean
  /** Piece against the backstop and the remaining piece. */
  readonly produces: readonly [string, string]
}

/** Piece that is left without a part. */
export interface GuillotineOffcut {
  readonly pieceId: string
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

/** Cutting sequence of one sheet. */
export interface GuillotineSheetPlan {
  readonly sheetId: string
  readonly rootPieceId: string
  readonly placements: readonly GuillotinePlacement[]
  readonly steps: readonly GuillotineStep[]
  readonly offcuts: readonly GuillotineOffcut[]
  /** Percentage of the sheet that became parts. */
  readonly utilization: number
}

/** Result of a shear job. */
export interface GuillotineResult {
  readonly sheets: readonly GuillotineSheetPlan[]
  readonly unplaced: readonly { readonly partId: string; readonly quantity: number; readonly reason: string }[]
}
