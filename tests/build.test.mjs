import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdtemp, writeFile, readFile, readdir, mkdir, rm, symlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { spawnSync } from 'node:child_process'
import { validateOutput, publishBuild } from '../cli/build.mjs'
import { loadCatalog } from '../cli/catalog.mjs'
import { verify } from '../cli/verify.mjs'

async function workspace(t, base = tmpdir()) {
  const dir = await mkdtemp(join(base, 'trygit-test-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  return dir
}
test('never target the current project, hidden directories, symbolic links, or user files', async (t) => {
  const cwd = await workspace(t)
  for (const path of [cwd, join(cwd, '..'), join(cwd, 'a', '.state', 'pages'), join(cwd, 'node_modules')])
    await assert.rejects(validateOutput(path, [], cwd))
  const dir = join(cwd, 'output')
  await mkdir(dir)
  const data = join(dir, 'notes.txt')
  await writeFile(data, 'important')
  await assert.rejects(validateOutput(dir, [], cwd), /empty/)
  await assert.rejects(validateOutput(data, [], cwd), /real directory/)
  const link = join(cwd, 'link')
  await symlink(dir, link, 'junction')
  await assert.rejects(validateOutput(join(link, 'site'), [], cwd), /symbolic links/)
  await assert.rejects(validateOutput(dir, [data], cwd), /source file/)
  assert.equal(await readFile(data, 'utf8'), 'important')
})
test('a failed build keeps the last successful site and cleans the staging directory', async (t) => {
  const base = await workspace(t, process.cwd())
  const out = join(base, 'public')
  const path = join(out, 'index.html')
  await publishBuild(out, [], (stage) => writeFile(join(stage, 'index.html'), 'first'))
  await assert.rejects(
    publishBuild(out, [], async (stage) => {
      await writeFile(join(stage, 'index.html'), 'incomplete')
      throw Error('example build error')
    }),
    /example build error/,
  )
  assert.equal(await readFile(path, 'utf8'), 'first')
  assert.deepEqual(await readdir(base), ['public'])
  await publishBuild(out, [], (stage) => writeFile(join(stage, 'index.html'), 'second'))
  assert.equal(await readFile(path, 'utf8'), 'second')
})
test('init can scaffold Rust and file input, and flags are checked per command', async (t) => {
  const cwd = await workspace(t)
  const cli = resolve('cli/trygit.mjs')
  const run = (...args) => spawnSync(process.execPath, [cli, ...args], { cwd, encoding: 'utf8' })
  assert.equal(run('init', '--id', 'words', '--rust', 'words', '--input-file', 'story.txt').status, 0)
  const [tool] = JSON.parse(await readFile(join(cwd, 'trygit.json'), 'utf8')).tools
  assert.equal(tool.cargoBin, 'words')
  assert.equal(tool.examples[0].args, tool.inputFile)
  assert.match(run('check', '--portable').stderr, /not a check option/)
  assert.match(run('init', '--rust', 'x', '--go', '.').stderr, /Choose one source/)
  assert.equal(run('--version').stdout.trim(), JSON.parse(await readFile('package.json', 'utf8')).version)
})
test('strict validation rejects unusable examples before publication', async (t) => {
  const cwd = await workspace(t)
  const path = join(cwd, 'trygit.json')
  const valid = { id: 'demo', runtime: 'terser' }
  const example = { title: 'Demo', args: '', input: '' }
  for (const updates of [
    { wasm: 'x.wasm' },
    { runtime: 'unknown' },
    { inputLang: 'unknown' },
    { command: 'a b' },
    { inputFile: 'notes.txt' },
    { heading: 'Usage' },
    { examples: [{ ...example, args: '--no-such-flag' }] },
    { examples: [{ ...example, args: "'unterminated" }] },
    { examples: [{ ...example, expected: 4 }] },
    { examples: [{ ...example, input: 'x'.repeat(1024 * 1024 + 1) }] },
    { runtime: 'wasi', goPackage: '../main' },
    { runtime: 'wasi', cargoBin: '../main' },
  ]) {
    await writeFile(path, JSON.stringify({ tools: [{ ...valid, ...updates }] }))
    await assert.rejects(loadCatalog(path), /demo:/)
  }
  await writeFile(path, '\ufeff' + JSON.stringify({ tools: [{ ...valid, comments: 'keep private' }] }))
  const c = await loadCatalog(path)
  assert.ok(!c.files.get('catalog.json').includes('keep private'))
})
test('project and tool repositories are optional GitHub slugs', async (t) => {
  const path = join(await workspace(t), 'trygit.json')
  const tools = [{ id: 'demo', runtime: 'marked', repo: 'example/markdown.js' }]
  const load = async (repository, items = tools) => {
    await writeFile(path, JSON.stringify({ tools: items, repository }))
    return JSON.parse((await loadCatalog(path)).files.get('catalog.json'))
  }
  assert.equal(Object.hasOwn(await load(), 'repository'), false)
  const valid = await load('my-org/site.example')
  assert.equal(valid.repository, 'my-org/site.example')
  assert.equal(valid.tools[0].repo, 'example/markdown.js')
  for (const value of [null, '', 'project', 'a/..', 'a/.', 'b/x/y', 'https://github.com/a/b', 'a/b?edit']) {
    await assert.rejects(load(value), /GitHub owner\/repo/)
    await assert.rejects(load(undefined, [{ ...tools[0], repo: value }]), /GitHub owner\/repo/)
  }
})
test('verification runs examples without reference output and checks adapter output line by line', async (t) => {
  const ex = { title: 'Header', input: '# Hi', args: '--gfm' }
  const verifyExamples = (examples) =>
    verify({ tools: [{ runtime: 'marked', examples, name: 'Markdown' }], files: new Map() })
  const log = t.mock.method(console, 'log', () => {})
  await verifyExamples([{ ...ex, expected: '<h1>Hi</h1>' }])
  assert.equal(log.mock.calls.at(-1).arguments[0], 'Ran 1 example. Matched 1 documented output.')
  assert.deepEqual(await verifyExamples([ex, { ...ex, expected: '<h1>Hi</h1>' }]), { count: 2, compared: 1 })
  assert.equal(log.mock.calls.at(-1).arguments[0], 'Ran 2 examples. Matched 1 documented output.')
  await assert.rejects(verifyExamples([{ ...ex, expected: '<h1>Other</h1>' }]), /line 1/)
  await assert.rejects(
    verify({
      tools: [{ name: 'invalid', runtime: 'sqljs', examples: [{ ...ex, input: 'bad sql', args: '' }] }],
      files: new Map(),
    }),
    /invalid: Header/,
  )
})
