import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect } from 'expect'

/** A path, or paths by condition, at any depth. */
type Target = string | { [condition: string]: Target }

interface Manifest {
  main: string
  types: string
  files: string[]
  exports: Record<string, Target>
}

const manifest = JSON.parse(readFileSync(join(process.cwd(), 'package.json'), 'utf8')) as Manifest
const listPaths = (target: Target): string[] => (typeof target === 'string' ? [target] : Object.values(target).flatMap(listPaths))
const entries = [manifest.main, manifest.types, ...Object.values(manifest.exports).flatMap(listPaths)]

describe('package entries', () => {
  it('declares only paths inside the published folders', () => {
    const outside = entries.filter((entry) => !manifest.files.includes(entry.split('/')[1]))

    expect(outside).toEqual([])
  })

  it('points at files that exist once the library is built', () => {
    if (!existsSync(join(process.cwd(), 'lib'))) return
    const missing = entries.filter((entry) => !existsSync(join(process.cwd(), entry)))

    expect(missing).toEqual([])
  })
})
