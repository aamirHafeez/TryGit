import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { test } from 'node:test'
import { loadCatalog } from '../cli/catalog.mjs'
import { init } from '../cli/discover.mjs'

async function fixture(t, files) {
  const cwd = await mkdtemp(join(tmpdir(), 'trygit-docs-'))
  t.after(() => rm(cwd, { recursive: true, force: true }))
  for (const [name, text] of Object.entries(files)) {
    await mkdir(dirname(join(cwd, name)), { recursive: true })
    await writeFile(join(cwd, name), text)
  }
  const cli = resolve('cli/trygit.mjs')
  const run = (...args) => spawnSync(process.execPath, [cli, ...args], { cwd, encoding: 'utf8' })
  const config = join(cwd, 'trygit.json')
  const tool = async () => JSON.parse(await readFile(config, 'utf8')).tools[0]
  return { cwd, run, config, tool }
}
const transcript = (...lines) => ['~~~sh', ...lines, '~~~'].join('\n')

test('a source checkout can scan and initialize before installing dependencies', async (t) => {
  const { cwd, tool } = await fixture(t, {
    'README.md': transcript("$ echo 'hello' | demo", 'HELLO'),
    'demo.wasm': 'never executed',
  })
  for (const dir of ['cli', 'src']) await cp(dir, join(cwd, dir), { recursive: true })
  const run = (...args) => spawnSync(process.execPath, ['cli/trygit.mjs', ...args], { cwd, encoding: 'utf8' })
  const scanned = run('scan', '--json')
  assert.equal(scanned.status, 0, scanned.stderr)
  assert.equal(JSON.parse(scanned.stdout).examples[0].hasExpected, true)
  const created = run('init', '--auto')
  assert.equal(created.status, 0, created.stderr)
  assert.equal((await tool()).wasm, 'demo.wasm')
})

test('scan is read-only, ignores broken configs, and reports metadata without example contents', async (t) => {
  const { cwd, run } = await fixture(t, {
    'trygit.json': 'deliberately broken',
    'guide.md':
      '## Test\n' +
      transcript("$ echo 'input123' | tool private123", 'answer123', '$ tool', '$ tool | cat') +
      '\n## Elsewhere\n' +
      transcript('tool other'),
  })
  const args = ['scan', '--readme', 'guide.md', '--heading', 'Test', '--command', 'tool']
  const result = run(...args, '--json')
  assert.equal(result.status, 0, result.stderr)
  const { examples, skipped } = JSON.parse(result.stdout)
  assert.deepEqual(examples, [
    { command: 'tool', line: 3, hasExpected: true },
    { command: 'tool', line: 5, hasExpected: false },
  ])
  assert.equal(skipped.length, 1)
  assert.equal(skipped[0].line, 6)
  assert.match(skipped[0].reason, /pipe/)
  assert.doesNotMatch(result.stdout, /input123|answer123|private123/)
  const plain = run(...args)
  assert.match(plain.stdout, /guide.md:5 .*run only/)
  assert.match(plain.stdout, /skipped 1\. Nothing executed/)
  assert.deepEqual((await readdir(cwd)).sort(), ['guide.md', 'trygit.json'])
  assert.equal(run('scan', '--config', 'broken').status, 1)
})

test('auto matches conventional projects relative to the config without a compiler or a valid binary', async (t) => {
  for (const [files, field, value] of [
    [{ 'main.go': '', 'go.mod': 'module example.org/demo/v2\n' }, 'goPackage', '.'],
    [{ 'cmd/demo/main.go': '', 'go.mod': 'module example.org/library\n' }, 'goPackage', './cmd/demo'],
    [{ 'Cargo.toml': '[package]\nname = "demo"\n', 'Cargo.lock': '', 'src/main.rs': '' }, 'cargoBin', 'demo'],
    [
      { 'Cargo.toml': '[package]\nname = "foo"\n', 'Cargo.lock': '', 'src/bin/demo.rs': '' },
      'cargoBin',
      'demo',
    ],
    [{ 'demo.wasm': 'uncompiled' }, 'wasm', 'demo.wasm'],
    [{ 'bin/demo.wasm': 'uncompiled' }, 'wasm', 'bin/demo.wasm'],
  ]) {
    const { config, tool } = await fixture(t, {
      'README.md': transcript('npm install', 'demo --help'),
      ...files,
    })
    await init({ auto: true }, config)
    const result = await tool()
    assert.equal(result.id, 'demo')
    assert.equal(result[field], value)
    assert.equal(result.readme, 'README.md')
    assert.equal(result.examples, undefined)
    await assert.rejects(init({ auto: true }, config), /already exists/)
    assert.deepEqual(await tool(), result)
  }
})

test('an ambiguous or unsupported project needs explicit source and command choices before writing', async (t) => {
  const { run, config, tool, cwd } = await fixture(t, {
    'README.md': transcript('demo', 'other'),
    'demo.wasm': 'one',
    'other.wasm': 'two',
  })
  assert.match(run('init', '--auto').stderr, /Multiple sources/)
  for (const options of [
    { auto: true, command: 'missing' },
    { auto: true, wasm: 'new.wasm' },
    { heading: 'Commands' },
    { go: '../bad' },
    { repo: 'bad' },
    { runtime: 'unknown' },
    { runtime: 'marked', 'input-file': 'x.txt' },
    { command: 'a/b' },
    { runtime: 'marked', go: '.' },
  ])
    await assert.rejects(init(options, config))
  assert.ok(!(await readdir(cwd)).includes('trygit.json'))
  assert.equal(run('init', '--auto', '--command', 'other').status, 0)
  assert.equal((await tool()).wasm, 'other.wasm')
  const missing = await fixture(t, {
    'README.md': transcript('demo'),
    'Cargo.toml': '[package]\nname = "demo"',
    'src/main.rs': '',
  })
  await assert.rejects(init({ auto: true }, missing.config), /Cargo.lock/)
  await init({ auto: true, rust: 'bin', command: 'demo' }, missing.config)
  assert.equal((await missing.tool()).cargoBin, 'bin')
})

test('a partial README warns by default, and strict mode catches both skips and run-only cases', async (t) => {
  const good = ["$ echo '# Ready' | marked", '<h1>Ready</h1>']
  const { run, cwd, config } = await fixture(t, {
    'README.md': '## Usage\n' + transcript(...good, '$ marked', '$ marked | cat'),
  })
  const result = run('init', '--auto', '--runtime', 'marked', '--heading', 'Usage')
  assert.equal(result.status, 0, result.stderr)
  const basic = run('verify')
  assert.equal(basic.status, 0, basic.stderr)
  assert.match(basic.stdout, /Ran 2 examples. Matched 1 documented output/)
  assert.match(basic.stderr, /README\.md:6 .*skipped marked/)
  const strict = run('verify', '--strict-readme')
  assert.equal(strict.status, 1)
  assert.match(strict.stderr, /README\.md:5 .*needs documented output/)
  assert.match(strict.stderr, /README\.md:6 .*skipped marked/)
  const catalog = await loadCatalog(config)
  const json = catalog.files.get('catalog.json')
  assert.doesNotMatch(json, /README\.md|trygit-docs-|outputLine|skipped/)
  await writeFile(join(cwd, 'README.md'), '## Usage\n' + transcript(...good))
  assert.equal(run('verify', '--strict-readme').status, 0)
  await writeFile(config, JSON.stringify({ tools: [{ id: 'demo', runtime: 'marked' }] }))
  assert.match(run('verify', '--strict-readme').stderr, /Configure at least one readme/)
})

test('verification reports every mismatching output at its source line and keeps stdout private', async (t) => {
  const { run, config } = await fixture(t, {
    'README.md': transcript(
      "$ printf '# A\\n# Private\\n' | marked \\",
      '> --gfm',
      '<h1>A</h1>',
      'wrong one',
      "$ echo 'hidden' | marked",
      'wrong two',
    ),
  })
  await init({ auto: true, runtime: 'marked' }, config)
  const result = run('verify', '--strict-readme')
  assert.equal(result.status, 1)
  assert.match(result.stderr, /README\.md:5 .*disagrees.*line 2/)
  assert.match(result.stderr, /README\.md:7 .*disagrees.*line 1/)
  assert.match(result.stderr, /2 of 2 examples differed/)
  assert.doesNotMatch(result.stderr, /Private|hidden|wrong one|wrong two/)
})

test('case-sensitive command tokens work with safe URL ids and explicit adapter flags', async (t) => {
  const { config, tool } = await fixture(t, { 'doc.md': transcript('Foo.Bar --gfm') })
  await init({ auto: true, command: 'Foo.Bar', runtime: 'marked', readme: 'doc.md' }, config)
  assert.equal((await tool()).command, 'Foo.Bar')
  assert.equal((await tool()).id, 'foo-bar')
  assert.equal((await loadCatalog(config)).tools[0].examples[0].args, '--gfm')
  const invalid = await fixture(t, { 'README.md': transcript('marked --bad') })
  await assert.rejects(init({ auto: true, runtime: 'marked' }, invalid.config), /Unknown option/)
})
