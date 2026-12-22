#!/usr/bin/env node
import { resolve, join } from 'node:path'
import { parseArgs } from 'node:util'
import { readFile } from 'node:fs/promises'
import { root } from './files.mjs'
import { init, scan } from './discover.mjs'

const usage = `TryGit · browser playgrounds for command-line tools

  trygit scan [--readme README.md] [--command name] [--heading Usage] [--json]
                                   Discover examples and skips without executing them
  trygit init [--auto] [--id mytool] [--command name] [--heading Usage]
              [--wasm file | --go ./cmd/mytool | --rust bin | --runtime marked]
              [--readme README.md] [--input-file data.txt] [--repo owner/repo]
                                   --auto matches commands to conventional project files
  trygit check                     Validate the catalog and compile commands
  trygit verify [--strict-readme]  Run all examples and check documented output
                                   Strict mode rejects skips and missing README output
  trygit dev [--port 5173]         Work on the examples with a local web server
  trygit build [--out dist]        Build a static site with a README badge
               [--compact]         Compress large modules with Zstandard (Node 22.15+ or 24+)
               [--portable]        Also produce a self-contained trygit-offline.html
  trygit serve [--out dist] [--port 4173]

Use --config path to choose a file other than trygit.json.
Both servers listen on 127.0.0.1 unless you set --host.
Only build and verify trusted projects.`

const commands = {
  scan: ['readme', 'command', 'heading', 'json'],
  init: [
    'config',
    'id',
    'command',
    'go',
    'rust',
    'wasm',
    'runtime',
    'readme',
    'repo',
    'input-file',
    'auto',
    'heading',
  ],
  check: ['config'],
  verify: ['config', 'strict-readme'],
  dev: ['config', 'port', 'host', 'domain'],
  build: ['config', 'out', 'portable', 'compact'],
  serve: ['out', 'port', 'host', 'domain'],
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
      auto: { type: 'boolean' },
      json: { type: 'boolean' },
      'strict-readme': { type: 'boolean' },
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
  // A source checkout can inspect a README and generate a config before npm ci.
  if (action === 'scan') return scan(values)
  if (action === 'init') return init(values, config)
  const { build, start } = await import('./build.mjs')
  if (action === 'serve') return start(null, config, out, values)
  const { loadCatalog } = await import('./catalog.mjs')
  const catalog = await loadCatalog(config)
  const strictReadme = values['strict-readme']
  if (!strictReadme) for (const warning of catalog.skipped) console.warn(warning)
  for (const tool of catalog.tools)
    console.log(
      tool.name + ' · ' + tool.examples.length + ' example' + (tool.examples.length === 1 ? '' : 's'),
    )
  switch (action) {
    case 'check':
      return
    case 'verify': {
      const { verify } = await import('./verify.mjs')
      return verify(catalog, { strictReadme })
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
