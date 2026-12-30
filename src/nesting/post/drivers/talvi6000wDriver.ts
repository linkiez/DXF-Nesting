import { talvi6000wConfiguration } from '../machine/talvi6000w'
import { talvi6000w } from '../processors/talvi-6000w'
import { COMMON_CRITICAL_PATHS } from './commonCriticalPaths'
import type { MachineDriver } from './types'

/** Talvi 6000 W laser: power, speed, gas and focus stay in the recipe of the controller, chosen by the process of each contour. */
export const talvi6000wDriver: MachineDriver = {
  processor: talvi6000w,
  configuration: talvi6000wConfiguration,
  criticalPaths: [
    ...COMMON_CRITICAL_PATHS,
    'processMapping', 'dialect.lastDistance', 'dialect.distanceDecimals', 'dialect.sizeDecimals', 'dialect.arcMinimumSweep',
  ],
  parameters: [{ key: 'process', scope: 'contour', type: 'text', required: true }],
}
