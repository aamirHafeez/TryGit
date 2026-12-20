import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { loadCatalog, validateWasi } from '../cli/catalog.mjs'
import { extractExamples } from '../cli/examples.mjs'
import { runWasi } from '../src/wasi.mjs'
import { verify } from '../cli/verify.mjs'

async function scratch(t) {
  const temp = await mkdtemp(join(tmpdir(), 'trygit-test-'))
  t.after(() => rm(temp, { recursive: true, force: true }))
  return temp
}
test('reject invalid WASM and command interfaces', () => {
  assert.throws(() => validateWasi(new Uint8Array([42])))
  assert.throws(() => validateWasi(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0])), /Missing WASI export/)
})
test('reject duplicate tools, invalid IDs and ambiguous sources', async (t) => {
  const file = join(await scratch(t), 'trygit.json')
  const good = { id: 'example', runtime: 'marked' }
  for (const tools of [
    [good, good],
    [{ id: '../bad' }],
    [{ id: 'a', wasm: 'a', goPackage: '.' }],
    [{ id: 'a', repo: 'owner/../a' }],
    [],
  ]) {
    await writeFile(file, JSON.stringify({ tools }))
    await assert.rejects(loadCatalog(file))
  }
})
test('initialization creates a usable project and refuses to overwrite a config', async (t) => {
  const cwd = await scratch(t)
  const cli = resolve('cli/trygit.mjs')
  const init = () =>
    spawnSync(process.execPath, [cli, 'init', '--id', 'gojq', '--wasm', resolve('tools/gojq.wasm')], { cwd })
  assert.equal(init().status, 0)
  assert.equal(init().status, 1)
  const { tools, files } = await loadCatalog(join(cwd, 'trygit.json'))
  assert.equal(tools.length, 1)
  assert.ok(files.has('bin/gojq.wasm'))
  assert.ok(!files.get('catalog.json').includes(cwd))
})
test('the TryGit badge points to the documented example and all six gojq transcripts match', async () => {
  const { tools, files } = await loadCatalog('trygit.json')
  const tool = tools[0]
  const examples = tool.examples.filter((e) => e.readme)
  assert.equal(examples.length, 6)
  const readme = await readFile('README.md', 'utf8')
  const badge = readme.match(/<a href="([^"]+)"><img src="src\/badge\.svg"/)
  assert.ok(badge, 'The TryGit README needs a runnable badge')
  const url = new URL(badge[1])
  const preset = tool.examples.find((_, index) => url.hash === '#' + tool.id + '/' + index)
  assert.ok(preset?.readme, 'The badge must open an upstream README example')
  const { args, input, expected } = preset
  assert.deepEqual(
    extractExamples(readme, tool.command).map(({ args, input, expected }) => ({ args, input, expected })),
    [{ args, input, expected }],
  )
  await verify({ tools: [tool], files })
  const mismatch = { ...tool, examples: [{ ...examples[0], expected: 'incorrect' }] }
  await assert.rejects(verify({ tools: [mismatch], files }), /disagrees/)
})
test('a compiled Go formatter can be reused after a failure', async () => {
  const module = await WebAssembly.compile(await readFile('tools/gofmt.wasm'))
  const failure = await runWasi(module, ['gofmt'], 'package //')
  assert.notEqual(failure.code, 0)
  assert.ok(failure.stderr.length)
  const success = await runWasi(module, ['gofmt'], 'package sample\nfunc main(){}')
  assert.equal(success.output, 'package sample\n\nfunc main() {}\n')
})

test('every catalog preset matches its independently checked reference result', async () => {
  const { references } = await import('./reference.mjs')
  const catalog = await loadCatalog('trygit.json')
  let total = 0
  for (const tool of catalog.tools) {
    assert.equal(tool.examples.length, references[tool.id]?.length, tool.id + ' needs reference results')
    for (const [i, example] of tool.examples.entries()) {
      const expected = references[tool.id][i]
      if (example.expected !== undefined) assert.equal(example.expected, expected, example.title)
      example.expected = expected
      total++
    }
  }
  assert.deepEqual(await verify(catalog), { count: total, compared: total })
})
