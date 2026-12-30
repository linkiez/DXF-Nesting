import { getMachineDriver } from '../drivers/registry'

/**
 * Paths of the configuration values that gate the release of a processor's programs.
 *
 * @param processorId - Processor identifier.
 * @returns Dotted paths of its driver; empty for a processor without one.
 */
export function criticalPaths(processorId: string): readonly string[] {
  return getMachineDriver(processorId)?.criticalPaths ?? []
}
