import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'

const root = join(__dirname, '../../..')
const run = (command: string, args: string[]) => execFileSync(command, args, { cwd: root, encoding: 'utf8' })
const PRINT = '(m) => console.log(JSON.stringify([m.listMachineDrivers().length, typeof m.nestTrueShape, typeof m.prepareParts]))'

describe('built package', function () {
  this.timeout(120000)

  before(() => {
    run(process.execPath, ['build.mjs'])
  })

  for (const [name, args] of [
    ['imported', ['--input-type=module', '-e', `import('@linkiez/dxf-nesting').then(${PRINT})`]],
    ['required', ['--input-type=commonjs', '-e', `(${PRINT})(require('@linkiez/dxf-nesting'))`]],
  ] as const) {
    it(`is ${name} by Node without a bundler, by its own name`, () => {
      const output = run(process.execPath, [...args])
      assert.deepEqual(JSON.parse(output.trim().split('\n').at(-1)!), [3, 'function', 'function'])
    })
  }
})
