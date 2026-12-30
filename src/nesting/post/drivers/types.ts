import type { MachineConfiguration } from '../machine/types'
import type { PostProcessor } from '../types'

/** Value that the operator or the vendor table gives to a program, described so that a form can be built from it. */
export interface MachineParameter {
  /** Name read by the processor: a process setting or a metadata key of the contour. */
  readonly key: string
  /** `process` applies to the whole program and `contour` to each contour. */
  readonly scope: 'process' | 'contour'
  readonly type: 'number' | 'text' | 'boolean'
  readonly required: boolean
  readonly unit?: 'mm' | 'mm/min' | 's' | 'V' | '%'
}

/**
 * Everything the system needs to know about one machine model (Abstract Factory).
 *
 * A new machine is a new driver and one registration; no other file of the library changes.
 */
export interface MachineDriver {
  /** Strategy that validates the plan and writes the program. */
  readonly processor: PostProcessor
  /** Starting configuration, with the evidence of each value. */
  readonly configuration: MachineConfiguration
  /** Dotted paths of the configuration values that must be approved before a release. */
  readonly criticalPaths: readonly string[]
  readonly parameters: readonly MachineParameter[]
}
