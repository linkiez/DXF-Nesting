import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'

const root = join(__dirname, '../../..')
const run = (command: string, args: string[]) => execFileSync(command, args, { cwd: root, encoding: 'utf8' })

describe('built package', function () {
  this.timeout(120000)

  it('is imported by Node without a bundler, by its own name', () => {
    run(process.execPath, ['build.mjs'])
    const script = "import('@linkiez/dxf-nesting').then((m) => console.log(JSON.stringify([m.listMachineDrivers().length, typeof m.nestTrueShape, typeof m.prepareParts])))"
    const output = run(process.execPath, ['--input-type=module', '-e', script])
    assert.deepEqual(JSON.parse(output.trim().split('\n').at(-1)!), [3, 'function', 'function'])
  })
})
