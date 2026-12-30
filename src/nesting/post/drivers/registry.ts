import { registerPostProcessor, unregisterPostProcessor } from '../registry'
import type { MachineDriver } from './types'

const drivers = new Map<string, MachineDriver>()

function assertCoherent({ processor, configuration }: MachineDriver): void {
  const matches = configuration.processorId === processor.id &&
    configuration.processorRevision === processor.revision &&
    configuration.machineKind === processor.machineKind
  if (!matches) throw new Error(`Configuration ${configuration.configurationId} does not match the processor ${processor.id}@${processor.revision}`)
}

/**
 * Register the driver of a machine model and its post-processor.
 *
 * @param driver - Processor, configuration, critical values and parameters.
 * @returns A function that removes the driver.
 * @throws {Error} When the machine is already registered or the parts do not belong together.
 */
export function registerMachineDriver(driver: MachineDriver): () => void {
  const { id, revision } = driver.processor
  if (drivers.has(id)) throw new Error(`Machine driver already registered: ${id}`)
  assertCoherent(driver)
  registerPostProcessor(driver.processor)
  drivers.set(id, driver)
  return () => {
    drivers.delete(id)
    unregisterPostProcessor(id, revision)
  }
}

/**
 * Driver of a post-processor.
 *
 * @param processorId - Processor identifier.
 * @returns The driver, or `undefined` for a processor without one.
 */
export function getMachineDriver(processorId: string): MachineDriver | undefined {
  return drivers.get(processorId)
}

/** List the drivers sorted by the identifier of their configuration. */
export function listMachineDrivers(): readonly MachineDriver[] {
  return [...drivers.values()].sort((a, b) => a.configuration.configurationId.localeCompare(b.configuration.configurationId))
}
