import { mkdtemp, readFile, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, resolve, join, relative } from 'node:path'
import { spawnSync } from 'node:child_process'
import { scanReadme, argumentsOf } from './examples.mjs'
import {
  checkInput,
  checkOutput,
  moduleLimit,
  validFilename,
  normalizeLines,
  normalizedOutput,
} from '../src/limits.mjs'
import { validateModule } from '../src/wasm.mjs'
import { optionsFor, adapterOptions } from '../src/adapters.mjs'
import { createWasi } from '../src/wasi.mjs'

export const idPattern = /^[a-z0-9][a-z0-9_-]{0,49}$/
const languages = ['text', 'json', 'js', 'ts', 'sql', 'markdown', 'html', 'go', 'yaml', 'css', 'csv', 'rust']
const isText = (v) => typeof v === 'string'
export const isRepository = (v) => isText(v) && /^[\w-]+\/(?!\.{1,2}$)[\w.-]+$/.test(v)
export const isGoPackage = (pkg) =>
  isText(pkg) && /^(\.|\.\/[a-zA-Z0-9_./-]+)$/.test(pkg) && !pkg.split('/').includes('..')
export const isCargoBin = (bin) => isText(bin) && /^[a-zA-Z0-9_][\w-]*$/.test(bin)
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const required = (condition, message) => {
  if (!condition) throw Error(message)
}
const language = (value) => value === undefined || languages.includes(value)
export const utf8 = async (path) =>
  normalizeLines(new TextDecoder('utf-8', { fatal: true }).decode(await readFile(path)))
async function readModule(path) {
  required((await stat(path)).size <= moduleLimit, 'WebAssembly modules can be up to 64 MiB.')
  return readFile(path)
}
export function validateWasi(buffer) {
  const module = validateModule(new WebAssembly.Module(buffer))
  const { wasi } = createWasi([], '')
  for (const imp of WebAssembly.Module.imports(module))
    required(typeof wasi.wasiImport[imp.name] === 'function', 'Unsupported WASI call ' + imp.name)
}

async function compileGo(pkg, cwd) {
  required(isGoPackage(pkg), 'goPackage must be . or a local ./path')
  const temp = await mkdtemp(join(tmpdir(), 'trygit-go-'))
  try {
    const output = join(temp, 'command.wasm')
    const result = spawnSync(
      'go',
      ['build', '-buildvcs=false', '-trimpath', '-ldflags=-s -w', '-o', output, pkg],
      {
        cwd,
        stdio: 'inherit',
        env: { ...process.env, GOOS: 'wasip1', GOARCH: 'wasm', CGO_ENABLED: '0' },
      },
    )
    if (result.error || result.status !== 0)
      throw Error('Go build failed for ' + pkg + '. Check your Go toolchain and module.')
    return await readModule(output)
  } finally {
    await rm(temp, { recursive: true, force: true })
  }
}

async function compileRust(bin, cwd) {
  required(isCargoBin(bin), 'cargoBin must name a binary target.')
  // Read Cargo's artifact messages instead of assuming target/ is in the current project.
  const result = spawnSync(
    'cargo',
    [
      'build',
      '--release',
      '--locked',
      '--target',
      'wasm32-wasip1',
      '--bin',
      bin,
      '--message-format=json-render-diagnostics',
    ],
    {
      cwd,
      stdio: ['ignore', 'pipe', 'inherit'],
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
    },
  )
  if (result.error || result.status !== 0)
    throw Error(
      'Cargo build failed for ' + bin + '. Check Cargo.lock and run rustup target add wasm32-wasip1.',
    )
  for (const line of result.stdout.trim().split('\n').reverse()) {
    if (!line.startsWith('{')) continue
    const message = JSON.parse(line)
    if (message.reason === 'compiler-artifact' && message.target?.name === bin && message.executable)
      return readModule(message.executable)
  }
  throw Error('Cargo did not emit a WASI command for ' + bin + '.')
}

function validateExample(item, runtime, index) {
  const tag = 'Example ' + (index + 1)
  required(
    isObject(item) && [item.title, item.input, item.args].every(isText) && item.title.trim(),
    tag + ' needs a title, input and args.',
  )
  const { title, args, input, inputLang, outputLang, expected, readme } = item
  required(language(inputLang) && language(outputLang), tag + ' has an unknown editor language.')
  required(!/[\r\n]/.test(args), tag + ' needs single-line arguments.')
  required(expected === undefined || isText(expected), tag + ' expected output must be a string.')
  try {
    checkInput(input, args)
    if (expected !== undefined) checkOutput(expected)
    const argv = argumentsOf(args)
    if (runtime !== 'wasi') optionsFor(runtime, argv)
  } catch (e) {
    throw Error(tag + ' (' + title + '): ' + e.message)
  }
  return {
    title,
    args,
    input: normalizeLines(input),
    inputLang,
    outputLang,
    readme: readme === true || undefined,
    expected: expected === undefined ? undefined : normalizedOutput(expected),
  }
}

async function readTool(tool, base, { files, sources, locations, skipped }) {
  const {
    id,
    name = id,
    version = '',
    description = '',
    repo,
    command = id,
    runtime = 'wasi',
    inputLang = 'text',
    outputLang = 'text',
    inputFile,
  } = tool
  required(
    [name, version, description, command].every(isText) && validFilename(command) && name.trim(),
    'Use a display name and a simple command token.',
  )
  required(repo === undefined || isRepository(repo), 'Expected a GitHub owner/repo.')
  required(language(inputLang) && language(outputLang), 'Unknown editor language.')
  const buildSources = ['wasm', 'goPackage', 'cargoBin'].filter((key) => tool[key] !== undefined)
  if (runtime === 'wasi') {
    required(buildSources.length === 1, 'Choose exactly one of wasm, goPackage or cargoBin.')
    required(inputFile === undefined || validFilename(inputFile), 'inputFile must be a simple file name.')
  } else {
    required(isText(runtime) && Object.hasOwn(adapterOptions, runtime), 'Unsupported runtime ' + runtime)
    required(
      !buildSources.length && inputFile === undefined,
      'Browser adapters cannot specify a WASI source or inputFile.',
    )
  }
  required(tool.examples === undefined || Array.isArray(tool.examples), 'examples must be an array.')
  required(
    tool.readmeExamples === undefined || Array.isArray(tool.readmeExamples),
    'readmeExamples must be an array.',
  )
  const items = [...(tool.examples ?? [])]
  const positions = new Map()
  if (tool.readme !== undefined) {
    required(
      isText(tool.readme) && tool.readme.trim() && (tool.heading === undefined || isText(tool.heading)),
      'Check readme and heading.',
    )
    const path = resolve(base, tool.readme)
    sources.add(path)
    const { examples: parsed, skipped: ignored } = scanReadme(await utf8(path), command, tool.heading)
    const file = relative(process.cwd(), path) || tool.readme
    const diagnostics = ignored.map(
      ({ line, reason }) => file + ':' + line + ' · skipped ' + command + '. ' + reason,
    )
    required(
      parsed.length,
      'No supported examples in ' +
        tool.readme +
        ' for ' +
        command +
        '. ' +
        (diagnostics[0] ?? 'Check the command, heading and shell fences with trygit scan.'),
    )
    for (const diagnostic of diagnostics) skipped.push(diagnostic)
    required(
      (tool.readmeExamples?.length ?? 0) <= parsed.length,
      'More README overrides than matching examples.',
    )
    parsed.forEach(({ example: item, line, outputLine }, i) => {
      const meta = tool.readmeExamples?.[i] ?? {}
      required(isObject(meta), 'Each README override must be an object.')
      positions.set(items.length, { file, line, outputLine })
      items.push({
        ...item,
        title: meta.title ?? item.title,
        inputLang: meta.inputLang,
        outputLang: meta.outputLang,
        readme: true,
      })
    })
  } else required(!tool.heading && !tool.readmeExamples, 'Set readme when using heading or readmeExamples.')
  if (!items.length) items.push({ title: 'Blank input', input: '', args: '' })
  const examples = items.map((item, i) => {
    const position = positions.get(i)
    try {
      const example = validateExample(item, runtime, i)
      if (position) locations.set(example, position)
      return example
    } catch (error) {
      if (!position) throw error
      throw Error(position.file + ':' + position.line + ' · ' + error.message)
    }
  })
  let wasm
  if (runtime === 'wasi') {
    let bytes
    if (tool.wasm !== undefined) {
      required(isText(tool.wasm) && tool.wasm.trim(), 'wasm requires a path.')
      const path = resolve(base, tool.wasm)
      sources.add(path)
      bytes = await readModule(path)
    } else
      bytes =
        tool.goPackage !== undefined
          ? await compileGo(tool.goPackage, base)
          : await compileRust(tool.cargoBin, base)
    validateWasi(bytes)
    wasm = 'bin/' + id + '.wasm'
    files.set(wasm, bytes)
  }
  return {
    id,
    name,
    version,
    description,
    repo,
    command,
    runtime,
    inputLang,
    outputLang,
    inputFile,
    examples,
    wasm,
  }
}

export async function loadCatalog(path) {
  const config = JSON.parse(await utf8(path))
  required(Array.isArray(config?.tools) && config.tools.length, 'Expected a non-empty tools array.')
  const { repository } = config
  required(
    repository === undefined || isRepository(repository),
    'Expected a GitHub owner/repo for repository.',
  )
  const base = dirname(resolve(path))
  const files = new Map(),
    ids = new Set(),
    sources = new Set([resolve(path)])
  const tools = []
  // Keep file paths and diagnostic data out of the portable and hosted catalogs.
  const context = { files, sources, locations: new Map(), skipped: [] }
  for (const tool of config.tools) {
    const id = tool?.id
    required(isText(id) && idPattern.test(id) && !ids.has(id), 'Invalid or duplicate tool id ' + id)
    ids.add(id)
    try {
      tools.push(await readTool(tool, base, context))
    } catch (error) {
      throw Error(id + ': ' + error.message, { cause: error })
    }
  }
  files.set('catalog.json', JSON.stringify({ repository, tools }))
  return { repository, tools, ...context }
}
