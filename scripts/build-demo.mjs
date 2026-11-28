import { copyFile, cp, mkdir, writeFile } from 'node:fs/promises'

const output = new URL('../.pages/', import.meta.url)
await mkdir(output, { recursive: true })
await cp(new URL('../demo/', import.meta.url), output, { recursive: true })
await cp(new URL('../dist/', import.meta.url), new URL('./lib/', output), {
  recursive: true, filter: (path) => !path.endsWith('.d.ts'),
})
await copyFile(new URL('../NOTICE', import.meta.url), new URL('./NOTICE.txt', output))
await copyFile(new URL('../LICENSE', import.meta.url), new URL('./LICENSE.txt', output))
await copyFile(new URL('../docs/API.md', import.meta.url), new URL('./api.md', output))
await writeFile(new URL('./.nojekyll', output), '')
