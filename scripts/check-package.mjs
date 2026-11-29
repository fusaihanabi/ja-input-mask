import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const npmCli = process.env.npm_execpath
assert.ok(npmCli, 'Run via npm run check:package')
const project = fileURLToPath(new URL('../', import.meta.url))
const tsc = fileURLToPath(new URL('../node_modules/typescript/bin/tsc', import.meta.url))
const temporaryRoot = await realpath(tmpdir())
const consumer = await realpath(await mkdtemp(join(temporaryRoot, 'ja-input-mask-package-')))
assert.equal(dirname(consumer), temporaryRoot)
const node = (args, cwd) => execFileSync(process.execPath, args, { cwd, encoding: 'utf8' })
// The temporary pack and install still need to write files during a publish dry run.
const npm = (args, cwd) => node([npmCli, '--dry-run=false', ...args], cwd)

try {
  const [pack] = JSON.parse(npm(['pack', '--json', '--pack-destination', consumer], project))
  const files = new Set(pack.files.map(({ path }) => path))
  for (const file of ['dist/index.js', 'dist/index.d.ts', 'dist/landline-data.js', 'dist/core.js',
    'dist/core.d.ts', 'dist/dom.js', 'dist/dom.d.ts', 'README.md', 'README.en.md', 'CHANGELOG.md',
    'LICENSE', 'NOTICE', 'docs/API.md', 'examples/PostalField.tsx', 'examples/PostalField.vue']) {
    assert.ok(files.has(file), `Missing packed file: ${file}`)
  }
  assert.ok([...files].every((path) => /^(dist\/|docs\/|examples\/|README|CHANGELOG|LICENSE|NOTICE|package\.json)/u.test(path)))
  await writeFile(join(consumer, 'package.json'), '{"private":true,"type":"module"}\n')
  npm(['install', '--offline', '--ignore-scripts', '--no-audit', '--no-fund', join(consumer, pack.filename)], consumer)
  const installed = JSON.parse(await readFile(join(consumer, 'node_modules/ja-input-mask/package.json'), 'utf8'))
  assert.deepEqual(installed.dependencies ?? {}, {})
  node(['--input-type=module', '--eval', `
    import assert from 'node:assert/strict'
    import { maskPostalCode } from 'ja-input-mask'
    import { maskPhoneNumber } from 'ja-input-mask/core'
    import { attachInputMask } from 'ja-input-mask/dom'
    assert.equal(maskPostalCode('１２３４５６７'), '123-4567')
    assert.equal(maskPhoneNumber('0422243456'), '0422-24-3456')
    assert.equal(typeof attachInputMask, 'function')
  `], consumer)
  await writeFile(join(consumer, 'core.mts'), `
    import { applyInputMask, type MaskResult } from 'ja-input-mask/core'
    const result: MaskResult = applyInputMask({ value: '123' }, 'postalCode')
    export const formatted: string = result.value
  `)
  await writeFile(join(consumer, 'browser.mts'), `
    import { attachInputMask, type InputMaskController } from 'ja-input-mask/dom'
    export const controller: InputMaskController = attachInputMask(document.createElement('input'), {
      mask: { preset: 'yen', allowNegative: false },
    })
  `)
  const typecheck = ['--module', 'NodeNext', '--target', 'ES2022', '--noEmit', '--strict']
  node([tsc, ...typecheck, '--lib', 'ES2022', 'core.mts'], consumer)
  node([tsc, ...typecheck, '--lib', 'ES2022,DOM', 'browser.mts'], consumer)
  console.log(`${pack.filename}: ${files.size} files, ${pack.size} B packed, ${pack.unpackedSize} B unpacked`)
} finally {
  await rm(consumer, { recursive: true, force: true })
}
