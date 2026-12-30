import { EPSILON } from '../config'
import type { Violation } from '../edit'
import { violation } from '../edit/violation'
import { angleDistanceMod180 } from '../trueShape/rotations'
import type { OrientationRules, OutlinePlacement } from './types'

const FULL_TURN = 360

const sameAngle = (a: number, b: number): boolean => {
  const difference = (((a - b) % FULL_TURN) + FULL_TURN) % FULL_TURN
  return Math.min(difference, FULL_TURN - difference) < EPSILON
}

/**
 * Checks the angle, the grain and the mirroring of a part.
 *
 * @param partKey - Part, for the messages.
 * @param placement - Angle and mirroring.
 * @param rules - What the part allows.
 * @returns The problems, empty when the orientation is allowed.
 */
export function checkOrientation(
  partKey: string,
  placement: Pick<OutlinePlacement, 'angle' | 'mirrored'>,
  rules: OrientationRules,
): Violation[] {
  const { angle, mirrored } = placement
  const { grainAngle } = rules
  return [
    ...(rules.allowedAngles.some((allowed) => sameAngle(allowed, angle)) ? [] : [violation('ROTATION_NOT_ALLOWED', { partKey, value: angle })]),
    ...(grainAngle !== undefined && angleDistanceMod180(angle, grainAngle) >= EPSILON
      ? [violation('GRAIN_LOCKED', { partKey, limit: grainAngle })]
      : []),
    ...(mirrored && !rules.allowMirror ? [violation('MIRROR_NOT_ALLOWED', { partKey })] : []),
  ]
}
