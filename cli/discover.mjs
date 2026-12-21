import { basename, dirname, resolve } from 'node:path'
import { stat, writeFile } from 'node:fs/promises'
import { idPattern, isCargoBin, isGoPackage, isRepository, utf8 } from './catalog.mjs'
import { argumentsOf, scanReadme } from './examples.mjs'
import { validFilename } from '../src/limits.mjs'
import { adapterOptions, optionsFor } from '../src/adapters.mjs'

const adapterCommands = { sqljs: 'sql.js', yaml: 'js-yaml' }

function checkCommand(command) {
  if (command !== undefined && !validFilename(command)) throw Error('Use a simple name for --command.')
}

export async function scan(values) {
  const { readme = 'README.md', command, heading } = values
  checkCommand(command)
  const report = scanReadme(await utf8(readme), command, heading)
  // Keep inputs, outputs and argument values private even in JSON reports.
  const examples = report.examples.map(({ command, line, example }) => ({
    command,
    line,
    hasExpected: example.expected !== undefined,
  }))
  const skipped = report.skipped
  if (values.json) return console.log(JSON.stringify({ readme, examples, skipped }, null, 2))
  const rows = [
    ...examples.map(({ command, line, hasExpected }) => ({
      command,
      line,
      status: hasExpected ? 'documented output' : 'run only',
    })),
    ...skipped.map(({ command, line, reason }) => ({ command, line, status: 'skipped · ' + reason })),
  ]
  for (const { command, line, status } of rows.sort((a, b) => a.line - b.line))
    console.log(readme + ':' + line + ' · ' + command + ' · ' + status)
  const documented = examples.filter((e) => e.hasExpected).length
  console.log(
    'Parsed ' +
      examples.length +
      ' · with output ' +
      documented +
      ' · run only ' +
      (examples.length - documented) +
      ' · skipped ' +
      skipped.length +
      '. Nothing executed.',
  )
  if (!examples.length)
    console.log('Use a fenced shell block with a literal command. Check --command and --heading.')
}

async function isFile(path) {
  try {
    return (await stat(path)).isFile()
  } catch (error) {
    if (error.code !== 'ENOENT' && error.code !== 'ENOTDIR') throw error
    return false
  }
}

// Look for narrow, conventional layouts. Do not invoke cargo, go, a shell, or a
// project's own code to discover a command. Ambiguity must leave the tree intact.
async function discover(base, names) {
  const file = (name) => isFile(resolve(base, name))
  const matches = []
  const go = await file('go.mod')
  const cargo = (await file('Cargo.toml')) && (await file('Cargo.lock'))
  let goRoot, cargoRoot
  if (go && (await file('main.go'))) {
    const module = (await utf8(resolve(base, 'go.mod'))).match(/^module\s+([^\s"]+)/m)?.[1]
    goRoot = module
      ?.replace(/\/v(?:[2-9]|\d{2,})$/, '')
      .split('/')
      .at(-1)
  }
  if (cargo && (await file('src/main.rs'))) {
    const manifest = await utf8(resolve(base, 'Cargo.toml'))
    const pkg = manifest.split(/^\s*\[package\]\s*$/m)[1]?.split(/^\s*\[/m)[0]
    if (!/^\s*autobins\s*=\s*false/m.test(pkg ?? ''))
      cargoRoot = pkg?.match(/^\s*name\s*=\s*["']([\w-]+)["']/m)?.[1]
  }
  for (const command of names) {
    if (goRoot === command) matches.push({ command, source: { goPackage: '.' } })
    if (go && (await file('cmd/' + command + '/main.go')))
      matches.push({ command, source: { goPackage: './cmd/' + command } })
    if (cargo && isCargoBin(command) && (cargoRoot === command || (await file('src/bin/' + command + '.rs'))))
      matches.push({ command, source: { cargoBin: command } })
    for (const wasm of [command + '.wasm', 'bin/' + command + '.wasm']) {
      if (await file(wasm)) matches.push({ command, source: { wasm } })
    }
  }
  if (matches.length !== 1) {
    const why = matches.length
      ? 'Multiple sources match: ' + matches.map((m) => m.command).join(', ') + '.'
      : 'No matching Go, Rust (with Cargo.lock) or WASI source found.'
    throw Error(why + ' Use --command and --go, --rust, --wasm or --runtime to choose explicitly.')
  }
  return matches[0]
}

function explicitSource({ go, rust, wasm, runtime }) {
  if ([go, rust, wasm, runtime].filter(Boolean).length > 1)
    throw Error('Choose one source from --go, --rust, --wasm or --runtime.')
  if (go && !isGoPackage(go)) throw Error('Use . or a local ./path for --go.')
  if (rust && !isCargoBin(rust)) throw Error('Use a Cargo binary name for --rust.')
  if (runtime && !Object.hasOwn(adapterOptions, runtime))
    throw Error('Choose a --runtime from ' + Object.keys(adapterOptions).join(', ') + '.')
  if (go) return { goPackage: go }
  if (rust) return { cargoBin: rust }
  if (wasm) return { wasm }
  if (runtime) return { runtime }
}

export async function init(values, config) {
  const { auto, repo, heading, runtime } = values
  const base = dirname(config)
  let command = values.command ?? values.id
  let source = explicitSource(values)
  const readme = values.readme ?? (auto ? 'README.md' : undefined)
  if (heading && !readme) throw Error('Use --heading with --readme or --auto.')
  if (repo && !isRepository(repo)) throw Error('Use owner/repo for --repo.')
  if (values['input-file'] && (!validFilename(values['input-file']) || runtime))
    throw Error('Use a simple file name for --input-file with a WASI command.')
  if (runtime) command ??= adapterCommands[runtime] ?? runtime
  checkCommand(command)
  if (auto) {
    const report = scanReadme(await utf8(resolve(base, readme)), command, heading)
    const names = [...new Set(report.examples.map((e) => e.command))]
    if (!names.length) throw Error('No matching README examples. Use trygit scan to check the syntax.')
    if (!source) {
      const match = await discover(base, names)
      command = match.command
      source = match.source
    } else if (!command) {
      const hint = values.rust ?? (values.wasm ? basename(values.wasm, '.wasm') : basename(values.go))
      command = names.includes(hint) ? hint : names.length === 1 ? names[0] : undefined
      if (!command) throw Error('Multiple README commands. Choose one with --command.')
    }
    const matches = report.examples.filter((e) => e.command === command)
    if (runtime) for (const { example } of matches) optionsFor(runtime, argumentsOf(example.args))
    for (const skip of report.skipped.filter((s) => s.command === command))
      console.warn(readme + ':' + skip.line + ' · skipped ' + command + '. ' + skip.reason)
    console.log(
      command +
        ' · ' +
        matches.length +
        ' parsed · ' +
        matches.filter((e) => e.example.expected !== undefined).length +
        ' with output.',
    )
  }
  const id =
    values.id ??
    (command
      ? command
          .toLowerCase()
          .replaceAll('.', '-')
          .replace(/^[-_]+/, '')
      : 'mytool')
  if (!idPattern.test(id))
    throw Error('Use a lowercase tool id with 1–50 letters, numbers, dashes or underscores.')
  const tool = {
    id,
    command: command && command !== id ? command : undefined,
    description: 'Run ' + (command ?? id) + ' in your browser.',
    repo,
    ...(source ?? { wasm: id + '.wasm' }),
    inputFile: values['input-file'],
    readme,
    heading,
    examples: readme
      ? undefined
      : [{ title: 'Basic usage', args: values['input-file'] ?? '', input: 'Hello, world!\n' }],
  }
  try {
    await writeFile(config, JSON.stringify({ tools: [tool] }, null, 2) + '\n', { flag: 'wx' })
  } catch (error) {
    if (error.code === 'EEXIST') throw Error(config + ' already exists. Choose another --config path.')
    throw error
  }
  console.log('Created ' + config + '. Review the config, then run trygit verify and trygit build.')
}
