import { gloryStarGs3015Configuration } from '../machine/gloryStarGs3015'
import { gloryStarGs3015 } from '../processors/glorystar-gs3015'
import { COMMON_CRITICAL_PATHS } from './commonCriticalPaths'
import type { MachineDriver } from './types'

/** GloryStar GS3015 laser. */
export const gloryStarGs3015Driver: MachineDriver = {
  processor: gloryStarGs3015,
  configuration: gloryStarGs3015Configuration,
  criticalPaths: [
    ...COMMON_CRITICAL_PATHS,
    'dialect.headDownMaxDistance', 'dialect.jumpMaxDistance', 'dialect.heightOffCode', 'dialect.heightOnCode',
    'dialect.smallContourClass', 'dialect.regulatorOffQuality', 'dialect.arcMinimumSweep',
    'dialect.thickMaterialGroups', 'dialect.thickMinThickness',
  ],
  parameters: [
    { key: 'feed', scope: 'process', type: 'number', required: true, unit: 'mm/min' },
    { key: 'piercingType', scope: 'process', type: 'number', required: true },
    { key: 'thickness', scope: 'process', type: 'number', required: true, unit: 'mm' },
    { key: 'quality', scope: 'contour', type: 'text', required: true },
    { key: 'materialGroup', scope: 'contour', type: 'text', required: false },
    { key: 'contourClass', scope: 'contour', type: 'text', required: false },
  ],
}
