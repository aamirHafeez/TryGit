#!/usr/bin/env node
import { resolve, join } from 'node:path'
import { parseArgs } from 'node:util'
import { writeFile, readFile } from 'node:fs/promises'
import { loadCatalog, idPattern } from './catalog.mjs'
import { root, build, start } from './build.mjs'
import { validFilename } from '../src/limits.mjs'

const usage = `TryGit · browser playgrounds for command-line tools

  trygit init [--id mytool] [--wasm file | --go ./cmd/mytool | --rust bin]
              [--readme README.md] [--input-file data.txt] [--repo owner/repo]
  trygit check                     Validate the catalog and compile commands
  trygit verify                    Run all examples and check documented output
  trygit dev [--port 5173]         Work on the examples with a local web server
  trygit build [--out dist]        Build a static site with a README badge
               [--compact]         Compress large modules with Zstandard (Node 22.15+ or 24+)
               [--portable]        Also produce a self-contained trygit-offline.html
  trygit serve [--out dist] [--port 4173]

Use --config path to choose a file other than trygit.json.
Both servers listen on 127.0.0.1 unless you set --host.
Only build and verify trusted projects.`

const commands = {
  init: ['config', 'id', 'go', 'rust', 'wasm', 'readme', 'repo', 'input-file'],
  check: ['config'],
  verify: ['config'],
  dev: ['config', 'port', 'host', 'domain'],
  build: ['config', 'out', 'portable', 'compact'],
  serve: ['out', 'port', 'host', 'domain'],
}
async function init(values, config) {
  const id = values.id ?? 'mytool'
  if (!idPattern.test(id))
    throw Error('Use a lowercase tool id with 1–50 letters, numbers, dashes or underscores.')
  if ([values.go, values.rust, values.wasm].filter(Boolean).length > 1)
    throw Error('Choose one source from --go, --rust or --wasm.')
  if (values['input-file'] && !validFilename(values['input-file']))
    throw Error('Use a simple file name for --input-file.')
  const source = values.go
    ? { goPackage: values.go }
    : values.rust
      ? { cargoBin: values.rust }
      : { wasm: values.wasm ?? id + '.wasm' }
  const tool = {
    id,
    description: 'Run ' + id + ' in your browser.',
    repo: values.repo,
    ...source,
    inputFile: values['input-file'],
    readme: values.readme,
    examples: values.readme
      ? undefined
      : [{ title: 'Basic usage', args: values['input-file'] ?? '', input: 'Hello, world!\n' }],
  }
  try {
    await writeFile(config, JSON.stringify({ tools: [tool] }, null, 2) + '\n', { flag: 'wx' })
  } catch (error) {
    if (error.code === 'EEXIST') throw Error(config + ' already exists. Choose another --config path.')
    throw error
  }
  console.log('Created ' + config + '. Edit your examples, then run trygit verify and trygit build.')
}

async function main() {
  const strings = Object.fromEntries(
    Object.values(commands)
      .flat()
      .map((key) => [key, { type: 'string' }]),
  )
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      ...strings,
      compact: { type: 'boolean' },
      portable: { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
      version: { type: 'boolean', short: 'v' },
    },
  })
  const [action] = positionals
  if (values.version)
    return console.log(JSON.parse(await readFile(join(root, 'package.json'), 'utf8')).version)
  if (!action || values.help) return console.log(usage)
  if (!Object.hasOwn(commands, action) || positionals.length !== 1) throw Error(usage)
  for (const [key, value] of Object.entries(values)) {
    if (!commands[action].includes(key))
      throw Error('--' + key + ' is not a ' + action + ' option. See trygit --help.')
    if (typeof value === 'string' && !value.trim()) throw Error('--' + key + ' requires a value.')
  }
  const config = resolve(values.config ?? 'trygit.json')
  const out = resolve(values.out ?? 'dist')
  if (action === 'init') return init(values, config)
  if (action === 'serve') return start(null, config, out, values)
  const catalog = await loadCatalog(config)
  for (const tool of catalog.tools)
    console.log(
      tool.name + ' · ' + tool.examples.length + ' example' + (tool.examples.length === 1 ? '' : 's'),
    )
  switch (action) {
    case 'check':
      return
    case 'verify': {
      const { verify } = await import('./verify.mjs')
      return verify(catalog)
    }
    case 'build':
      return build(catalog, out, values.portable, values.compact)
    case 'dev':
      return start(catalog, config, out, values)
  }
}
main().catch((error) => {
  console.error('trygit: ' + error.message)
  process.exitCode = 1
})
