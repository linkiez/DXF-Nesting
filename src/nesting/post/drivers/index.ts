/**
 * Machine drivers: one object per machine model with everything that depends on the machine.
 *
 * @module nesting/post/drivers
 */

import { gloryStarGs3015Driver } from './gloryStarGs3015Driver'
import { hyperthermHpr400xdaDriver } from './hyperthermHpr400xdaDriver'
import { registerMachineDriver } from './registry'
import { talvi6000wDriver } from './talvi6000wDriver'

export { getMachineDriver, listMachineDrivers, registerMachineDriver } from './registry'
export type { MachineDriver, MachineParameter } from './types'

for (const driver of [talvi6000wDriver, hyperthermHpr400xdaDriver, gloryStarGs3015Driver]) registerMachineDriver(driver)
