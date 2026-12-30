import { listMachineDrivers } from '../drivers/registry'
import type { MachineConfigurationSummary } from './types'

/**
 * List the configurations of the registered machines in a deterministic order.
 *
 * @returns Summaries sorted by identifier.
 */
export function listMachineConfigurations(): readonly MachineConfigurationSummary[] {
  return listMachineDrivers()
    .map((driver) => driver.configuration)
    .map(({ configurationId, name, machineKind, processorId, processorRevision, revision }) => ({
      configurationId, name, machineKind, processorId, processorRevision, revision,
    }))
}
