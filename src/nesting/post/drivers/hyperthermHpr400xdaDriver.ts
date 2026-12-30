import { hyperthermHpr400xdaConfiguration } from '../machine/hyperthermHpr400xda'
import { hyperthermEdgeProHpr400xda } from '../processors/hypertherm-edge-pro-hpr400xda'
import { COMMON_CRITICAL_PATHS } from './commonCriticalPaths'
import type { MachineDriver, MachineParameter } from './types'

const number = (key: string, required: boolean, unit?: MachineParameter['unit']): MachineParameter =>
  ({ key, scope: 'process', type: 'number', required, ...(unit ? { unit } : {}) })
const flag = (key: string): MachineParameter => ({ key, scope: 'process', type: 'boolean', required: false })

/** Hypertherm EDGE Pro HPR400XDa plasma. The process values are the columns of the vendor cut chart. */
export const hyperthermHpr400xdaDriver: MachineDriver = {
  processor: hyperthermEdgeProHpr400xda,
  configuration: hyperthermHpr400xdaConfiguration,
  criticalPaths: [
    ...COMMON_CRITICAL_PATHS,
    'dialect.station', 'dialect.plasmaProcess', 'dialect.axisPreset', 'dialect.highDefinitionKey', 'dialect.chartOrder',
  ],
  parameters: [
    number('kerf', true, 'mm'),
    number('torchType', true), number('materialType', true), number('current', true), number('shieldGas', true), number('thickness', true),
    number('cuttingSurface', false),
    number('feed', false, 'mm/min'), number('leadInFeed', false, 'mm/min'),
    number('arcVoltage', false, 'V'), number('pierceTime', false, 's'), number('pierceHeightFactor', false, '%'),
    number('cutHeight', false, 'mm'), number('transferHeightFactor', false, '%'), number('cutHeightDelay', false, 's'),
    number('kerfDetectTime', false, 's'), number('earlyStop', false, 's'),
    flag('trueHole'), flag('m50n'), flag('rt'), flag('hs'),
    { key: 'highDefinition', scope: 'contour', type: 'boolean', required: false },
  ],
}
