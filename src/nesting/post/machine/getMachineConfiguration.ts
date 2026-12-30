import { listMachineDrivers } from '../drivers/registry'
import type { MachineConfiguration } from './types'

/**
 * Get the starting configuration of a registered machine by identifier.
 *
 * The result is a deep copy: changing it never changes the driver. No other machine is used as a fallback.
 *
 * @param configurationId - Identifier such as `talvi-6000w`.
 * @returns The configuration, or `undefined` when the identifier is unknown.
 */
export function getMachineConfiguration(configurationId: string): MachineConfiguration | undefined {
  const found = listMachineDrivers().find((driver) => driver.configuration.configurationId === configurationId)?.configuration
  return found ? structuredClone(found) : undefined
}
