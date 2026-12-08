import { readFile } from 'node:fs/promises'
import { expect } from 'expect'

describe('ERP contract package', () => {
  it('ships Zod as a runtime dependency', async () => {
    const packageJson = JSON.parse(
      await readFile(new URL('../../../../package.json', import.meta.url), 'utf8'),
    ) as { dependencies?: Record<string, string> }

    expect(packageJson.dependencies?.zod).toBeDefined()
  })
})
