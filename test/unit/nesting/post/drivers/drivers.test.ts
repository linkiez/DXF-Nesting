import { strict as assert } from 'node:assert'
import { getMachineDriver, listMachineDrivers, listMachineConfigurations, registerMachineDriver, resolvePostProcessor, toMachineProfile } from '../../../../../src/nesting'
import { validateMachineConfiguration } from '../../../../../src/nesting'
import type { MachineDriver } from '../../../../../src/nesting'
import { criticalPaths } from '../../../../../src/nesting/post/machine/criticalPaths'
import { referencePlan } from '../reference-plan'

const sheet = { width: 1500, height: 3000, margin: 0 }

describe('machine drivers', () => {
  it('has one driver per built-in configuration', () => {
    assert.deepEqual(listMachineDrivers().map((d) => d.configuration.configurationId), listMachineConfigurations().map((c) => c.configurationId))
    assert.equal(getMachineDriver('nope'), undefined)
  })

  for (const driver of listMachineDrivers()) {
    describe(driver.processor.id, () => {
      it('brings a coherent family: processor, configuration, critical values and parameters', () => {
        const { processor, configuration, parameters } = driver
        assert.deepEqual(validateMachineConfiguration(configuration), [])
        assert.equal(resolvePostProcessor(processor.id, processor.revision), processor)
        assert.equal(configuration.processorId, processor.id)
        assert.equal(configuration.processorRevision, processor.revision)
        assert.equal(configuration.machineKind, processor.machineKind)
        assert.deepEqual(criticalPaths(processor.id), driver.criticalPaths)
        assert.equal(new Set(parameters.map((p) => p.key)).size, parameters.length)
      })

      it('describes every process parameter that the processor demands', () => {
        const { processor, configuration, parameters } = driver
        const plan = referencePlan({ metadata: { kerfSide: 'left' } })
        const issues = processor.validate(plan, { profile: toMachineProfile(configuration, { sheet }), linearizedPlan: plan })
        const demanded = new Set(issues.filter((i) => i.code === 'PROCESS_SETTING_REQUIRED' && !i.contourId).map((i) => /"(.+)"/.exec(i.message)![1]))
        assert.deepEqual([...demanded].sort(), parameters.filter((p) => p.scope === 'process' && p.required).map((p) => p.key).sort())
      })
    })
  }

  it('accepts a new machine without any change in the library and refuses a repeated or incoherent one', () => {
    const base = getMachineDriver('talvi-6000w')!
    assert.throws(() => registerMachineDriver(base), /already registered/)
    const processor = { ...base.processor, id: 'shop-laser' }
    assert.throws(() => registerMachineDriver({ ...base, processor }), /does not match/)
    const mine: MachineDriver = { ...base, processor, configuration: { ...base.configuration, configurationId: 'shop-laser', processorId: 'shop-laser' }, criticalPaths: ['units'] }
    const remove = registerMachineDriver(mine)
    try {
      assert.equal(resolvePostProcessor('shop-laser', processor.revision), processor)
      assert.ok(listMachineConfigurations().some((c) => c.configurationId === 'shop-laser'))
      assert.deepEqual(criticalPaths('shop-laser'), ['units'])
    } finally {
      remove()
    }
    assert.equal(getMachineDriver('shop-laser'), undefined)
  })
})
