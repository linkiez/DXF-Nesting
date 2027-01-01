import type { BoundingBox, Point2D } from '../types'
import { EPSILON } from '../config'
import { computeBoundingBox } from '../polygonUtils'
import {
  rapidRouteDistance,
  routeDistance,
  transformedContour,
} from './geometry'
import { contourPieces, type ContourPiece } from './contourActions'
import { pierceCandidate, tabCandidates } from './entries'
import { isRingInside } from './dependencies'
import { applyManualOrder, contoursWithStart, profileOfContour, validateOverrides } from './overrides'
import { longestSideMiddles, startRingAt } from './ring'
import { sequenceContours } from './sequence'
import {
  validateCutGeometry,
  validateCutLayout,
  validateCutProcessProfile,
  sharedEdge,
  validatePiercePoint,
  validateRapidOverCutParts,
  validateRapidRoute,
} from './validate'
import type {
  ContourOverride,
  CutAction,
  CutContour,
  CutLayout,
  CutPlan,
  CutPlanResult,
  CutProcessProfile,
  CutPathProblem,
  CutPlanStats,
  LeadSpec,
} from './types'

/** Bound on the alternative starts tried for one contour. */
const MAXIMUM_START_TRIES = 24

const copyPoint = (point: Point2D): Point2D => ({ x: point.x, y: point.y })

function action(
  kind: CutAction['kind'],
  points: readonly Point2D[],
  contour?: CutContour,
  metadata?: CutAction['metadata'],
): CutAction {
  return {
    kind,
    points: points.map(copyPoint),
    ...(contour
      ? { contourId: contour.id, partId: contour.partId }
      : {}),
    ...(metadata ? { metadata } : {}),
  }
}

function actionStats(actions: readonly CutAction[]): CutPlanStats {
  let cutLength = 0
  let rapidLength = 0
  let pierceCount = 0
  let tabCount = 0
  for (const item of actions) {
    const length = routeDistance(item.points)
    if (item.kind === 'cut' || item.kind === 'lead-in' || item.kind === 'lead-out' ||
        item.kind === 'overcut') cutLength += length
    if (item.kind === 'rapid') rapidLength += length
    if (item.kind === 'pierce') pierceCount += 1
    if (item.kind === 'tab') tabCount += 1
  }
  return { cutLength, rapidLength, pierceCount, tabCount }
}

function boundsProblem(
  point: Point2D,
  sheet: CutLayout['sheets'][number],
  contour?: CutContour,
): CutPathProblem | undefined {
  if (
    point.x >= -EPSILON && point.y >= -EPSILON &&
    point.x <= sheet.width + EPSILON && point.y <= sheet.height + EPSILON
  ) return undefined
  return {
    code: 'OUT_OF_BOUNDS',
    severity: 'error',
    message: `Move point (${point.x}, ${point.y}) inside sheet ${sheet.id} bounds.`,
    sheetId: sheet.id,
    partId: contour?.partId,
    contourId: contour?.id,
  }
}

/** Rings close enough to a contour for its leads to reach them. */
function nearbyRings(
  contour: CutContour, contours: readonly CutContour[], rings: ReadonlyMap<string, readonly Point2D[]>,
  boxes: ReadonlyMap<string, BoundingBox>, reach: number,
): (readonly Point2D[])[] {
  const box = boxes.get(contour.id)!
  return contours.filter((item) => {
    if (item.id === contour.id || item.sheetId !== contour.sheetId) return false
    const other = boxes.get(item.id)!
    return other.minX <= box.maxX + 2 * reach && other.maxX >= box.minX - 2 * reach &&
      other.minY <= box.maxY + 2 * reach && other.maxY >= box.minY - 2 * reach
  }).map((item) => rings.get(item.id) ?? [])
}

/** Outer contours still to cut that a rapid to `contour` should not cross; the one around it has to be crossed. */
const uncutParts = (
  contour: CutContour, contours: readonly CutContour[], completed: ReadonlySet<string>, isAround: (item: CutContour) => boolean,
): CutContour[] =>
  contours.filter((item) =>
    item.id !== contour.id &&
    item.isOuter &&
    !completed.has(item.id) &&
    !(completed.size > 0 && (item.id === contour.parentContourId || isAround(item))),
  )

const isOrigin = (point: Point2D): boolean => point.x === 0 && point.y === 0

const withPolicy = (problem: CutPathProblem, { clearance }: CutProcessProfile): CutPathProblem =>
  clearance.rapidPolicy === 'warn' ? { ...problem, severity: 'warning' } : problem

const leadProblem = (contour: CutContour): CutPathProblem => ({
  code: 'LEAD_CROSSES_GEOMETRY',
  severity: 'error',
  message: `Lead for contour ${contour.id} cannot fit without crossing geometry or leaving the sheet.`,
  sheetId: contour.sheetId,
  partId: contour.partId,
  contourId: contour.id,
})

const shortLeadWarning = (contour: CutContour, leadLength: number): CutPathProblem => ({
  code: 'LEAD_SHORTENED',
  severity: 'warning',
  message: `Lead for contour ${contour.id} was shortened to ${leadLength} to fit.`,
  sheetId: contour.sheetId,
  partId: contour.partId,
  contourId: contour.id,
  leadLength,
})

const halfWidth = ({ shape: { bbox } }: CutContour): number => Math.min(bbox.width, bbox.height) / 2

const passesMiddle = (contour: CutContour, lead: LeadSpec): boolean => !contour.isOuter && lead.length > halfWidth(contour) + EPSILON

/** Shorter leads to try, longest first. */
function shorterLengths(contour: CutContour, lead: LeadSpec): number[] {
  if (!lead.shorten || lead.placement !== 'automatic' || lead.type === 'none') return []
  const longest = passesMiddle(contour, lead) ? halfWidth(contour) : lead.length / 2
  // Rounded down, so that the length said to the user is the one used.
  return [longest, longest / 2, longest / 4]
    .map((length) => Math.floor(length * 100) / 100)
    .filter((length) => length > 0)
}

/** Pieces with the longest lead that fits; the ones of the lead asked, not clear, when none does. */
function fittingPieces(
  contour: CutContour, rules: CutProcessProfile, others: readonly (readonly Point2D[])[], sheet: CutLayout['sheets'][number],
  override: ContourOverride | undefined,
): { pieces: ContourPiece[]; problem?: CutPathProblem } {
  const { lead } = pierceCandidate(contour, rules)
  const lengths = shorterLengths(contour, lead)
  const asked = clearPieces(contour, rules, others, sheet, override)
  if (asked.clear && !(lengths.length > 0 && passesMiddle(contour, lead))) return { pieces: asked.pieces }
  for (const length of lengths) {
    const shorter = { ...rules, lead: { ...lead, length }, pierce: { clearance: rules.pierce.clearance } }
    const { pieces, clear } = clearPieces(contour, shorter, others, sheet, override)
    if (clear) return { pieces, problem: shortLeadWarning(contour, length) }
  }
  return asked.clear ? { pieces: asked.pieces } : { pieces: asked.pieces, problem: leadProblem(contour) }
}

/**
 * Pieces of a contour with every lead in the scrap and inside the sheet.
 *
 * When the leads do not fit at the start of the contour, the middle of its longest sides are tried in order, unless the
 * caller fixed the start.
 */
function clearPieces(
  contour: CutContour, rules: CutProcessProfile, others: readonly (readonly Point2D[])[], sheet: CutLayout['sheets'][number],
  override: ContourOverride | undefined,
): { pieces: ContourPiece[]; clear: boolean } {
  const fits = (pieces: readonly ContourPiece[]): boolean =>
    pieces.every((piece) => piece.leadsClear && !piece.actions.some((item) => item.points.some((point) => boundsProblem(point, sheet))))
  const pieces = contourPieces(contour, rules, others, override?.metadata)
  if (fits(pieces) || override?.startRatio !== undefined) return { pieces, clear: fits(pieces) }
  const ring = transformedContour(contour)
  for (const ratio of longestSideMiddles(ring, MAXIMUM_START_TRIES)) {
    const moved = { ...contour, placement: { ...contour.placement, transformedVertices: startRingAt(ring, ratio) } }
    const candidate = contourPieces(moved, rules, others, override?.metadata)
    if (fits(candidate)) return { pieces: candidate, clear: true }
  }
  return { pieces, clear: false }
}

function generateActions(
  layout: CutLayout,
  profile: CutProcessProfile,
  contours: readonly CutContour[],
): { actions: CutAction[]; problems: CutPathProblem[] } {
  const actions: CutAction[] = []
  const problems: CutPathProblem[] = []
  const sheets = new Map(layout.sheets.map((sheet) => [sheet.id, sheet]))
  let current = layout.startPoint ?? { x: 0, y: 0 }
  const completed = new Set<string>()
  const loose: CutContour[] = []
  const rings = new Map(contours.map((contour) => [contour.id, transformedContour(contour)]))
  const boxes = new Map([...rings].map(([id, ring]) => [id, computeBoundingBox(ring)]))
  for (const contour of contours) {
    const sheet = sheets.get(contour.sheetId)
    if (!sheet) continue
    const rules = profileOfContour(contour, layout, profile)
    const others = nearbyRings(contour, contours, rings, boxes, pierceCandidate(contour, rules).lead.length)
    const place = ({ id }: CutContour) => ({ ring: rings.get(id)!, bounds: boxes.get(id)! })
    const isAround = (item: CutContour): boolean => isRingInside(place(contour), place(item))
    const { pieces, problem } = fittingPieces(contour, rules, others, sheet, layout.overrides?.[contour.id])
    if (problem) problems.push(problem)
    pieces.forEach((piece, index) => {
      actions.push(action('rapid', [current, piece.pierce], contour), ...piece.actions)
      const isFirstMove = layout.startPoint !== undefined && isOrigin(current) && isOrigin(layout.startPoint)
      const rapidProblem = index > 0 || isFirstMove
        ? undefined
        : validateRapidRoute(current, piece.pierce, uncutParts(contour, contours, completed, isAround), profile.clearance.keptMaterial)
      problems.push(...[
        validatePiercePoint(piece.pierce, contour, layout, profile.pierce.clearance),
        rapidProblem && withPolicy(rapidProblem, profile),
        ...validateRapidOverCutParts(current, piece.pierce, loose),
        boundsProblem(current, sheet, contour),
        boundsProblem(piece.pierce, sheet, contour),
      ].filter((problem) => problem !== undefined))
      current = piece.end
    })
    if (rules.tabs.enabled && contour.isOuter) {
      const width = rules.tabs.width ?? 0
      const count = Math.max(0, Math.floor(rules.tabs.count ?? 0))
      if (width > contour.shape.perimeter / Math.max(1, count * 2) + EPSILON) {
        problems.push({
          code: 'TAB_TOO_WIDE',
          severity: 'error',
          message: `Tabs for contour ${contour.id} are wider than the available contour spacing.`,
          sheetId: contour.sheetId,
          partId: contour.partId,
          contourId: contour.id,
        })
      }
      if (rules.tabs.style !== 'gap') {
        for (const tab of tabCandidates(contour, width, count)) {
          actions.push(action('tab', [tab.point], contour))
        }
      }
    }
    completed.add(contour.id)
    if (contour.isOuter && pieces.length === 1) loose.push(contour)
  }
  if (profile.commonLine.enabled && profile.commonLine.candidates) {
    const contoursById = new Map(contours.map((contour) => [contour.id, contour]))
    for (const candidate of profile.commonLine.candidates) {
      const first = contoursById.get(candidate.firstContourId)
      const second = contoursById.get(candidate.secondContourId)
      if (!first || !second) continue
      const segment = sharedEdge(first, second, profile.commonLine.tolerance)
      if (!segment) continue
      actions.push(action('common-line', segment, undefined, {
        firstContourId: first.id,
        secondContourId: second.id,
      }))
    }
  }
  actions.push(action('end', [current]))
  return { actions, problems }
}

/** Create a deterministic machine-independent cut plan and structured findings. */
export function planCutPath(
  layout: CutLayout,
  profile: CutProcessProfile,
): CutPlanResult {
  validateCutLayout(layout)
  validateCutProcessProfile(profile)
  validateOverrides(layout)
  const contours = contoursWithStart(layout)
  const grouped = layout.sheets.map((sheet) => ({
    sheet,
    contours: contours.filter((contour) => contour.sheetId === sheet.id),
  }))
  const allProblems: CutPathProblem[] = []
  const plans: CutPlan[] = []
  let selectedPlan: CutPlan | undefined
  for (const group of grouped) {
    const budget = profile.sequence.budget ??
      Math.max(1, Math.floor(
        (profile.sequence.budgetFactor ?? 2) *
        group.contours.length * group.contours.length,
      ))
    const ordered = applyManualOrder(sequenceContours(
      group.contours,
      profile.sequence.strategy,
      layout.startPoint ?? { x: 0, y: 0 },
      budget,
    ), layout)
    const generated = generateActions(layout, profile, ordered)
    const geometryProblems = validateCutGeometry(layout, ordered, profile)
    const problems = [...geometryProblems, ...generated.problems]
    allProblems.push(...problems)
    const stats = actionStats(generated.actions)
    const optimizedRapidLength = rapidRouteDistance(
      ordered,
      layout.startPoint ?? { x: 0, y: 0 },
    )
    const plan: CutPlan = {
      sheetId: group.sheet.id,
      actions: generated.actions,
      stats,
      baselineRapidLength: rapidRouteDistance(
        group.contours,
        layout.startPoint ?? { x: 0, y: 0 },
      ),
      optimizedRapidLength,
    }
    plans.push(plan)
    selectedPlan ??= plan
  }
  const optimizedRapidLength = plans.reduce(
    (total, plan) => total + plan.optimizedRapidLength,
    0,
  )
  const planBaselineRapidLength = plans.reduce(
    (total, plan) => total + plan.baselineRapidLength,
    0,
  )
  const metrics = {
    baselineRapidLength: planBaselineRapidLength,
    optimizedRapidLength,
    improvementRatio: planBaselineRapidLength <= EPSILON
      ? 0
      : (planBaselineRapidLength - optimizedRapidLength) / planBaselineRapidLength,
  }
  const valid = allProblems.every((problem) => problem.severity !== 'error')
  return {
    valid,
    ...(valid && selectedPlan ? { plan: selectedPlan } : {}),
    ...(valid ? { plans } : {}),
    problems: allProblems,
    metrics,
  }
}

export { sequenceContours }
