// The browser worker and CLI verifier execute these same adapters. Keep Node globals
// out of this file. The browser provides the URL to the bundled SQLite binary.
import { byteLength, checkOutput, outputLimit } from './limits.mjs'
import { formatCode } from './formatter.mjs'
import { loadAsset } from './assets.mjs'

export const adapterOptions = {
  prettier: ['--single-quote', '--no-semi', '--use-tabs', '--trailing-comma=none'],
  sqljs: ['--json', '--csv'],
  yaml: ['--to-json', '--to-yaml'],
  marked: ['--gfm', '--breaks', '--pedantic'],
  terser: ['--compress', '--mangle', '--beautify', '--module'],
}
export const parserLanguages = {
  babel: 'js',
  typescript: 'ts',
  json: 'json',
  html: 'html',
  css: 'css',
  markdown: 'markdown',
  yaml: 'yaml',
}
export function optionsFor(runtime, argv) {
  const args = [...argv]
  let parser = 'babel'
  if (runtime === 'prettier') {
    const i = args.findIndex((s) => s === '--parser' || s.startsWith('--parser='))
    if (i >= 0) parser = args[i] === '--parser' ? args.splice(i, 2)[1] : args.splice(i, 1)[0].slice(9)
    if (!Object.hasOwn(parserLanguages, parser))
      throw Error('Choose a parser with --parser ' + Object.keys(parserLanguages).join(', ') + '.')
  }
  const allowed = adapterOptions[runtime]
  if (!allowed) throw Error('Unsupported runtime ' + runtime + '.')
  for (const arg of args)
    if (!allowed.includes(arg)) {
      throw Error('Unknown option ' + arg + '. Supported options include ' + allowed.join(', ') + '.')
    }
  if (['sqljs', 'yaml'].includes(runtime) && args.length > 1)
    throw Error('Choose one format, ' + allowed.join(' or ') + '.')
  return { parser, args }
}

function cell(value) {
  if (typeof value === 'bigint') {
    const number = Number(value)
    // Keep identifiers outside the JS safe integer range exact in JSON consumers.
    return Number.isSafeInteger(number) ? number : value.toString()
  }
  if (value instanceof Uint8Array) {
    if (value.length > outputLimit / 2) throw Error('Blob exceeds the output limit.')
    return "X'" + Array.from(value, (b) => b.toString(16).padStart(2, '0')).join('') + "'"
  }
  if (typeof value === 'number' && !Number.isFinite(value)) return String(value)
  return value
}
function csvRow(cells) {
  return cells
    .map((value) => {
      const str = String(value ?? '')
      return /[",\r\n]/.test(str) ? '"' + str.replaceAll('"', '""') + '"' : str
    })
    .join(',')
}

let sqlEngine
async function sql(input, args, sqlAsset, started) {
  if (!sqlEngine) {
    const [{ default: init }, url] = await loadAsset(Promise.all([import('sql.js'), sqlAsset?.()]))
    sqlEngine = await loadAsset(init(url ? { locateFile: () => url } : undefined))
  }
  started()
  const db = new sqlEngine.Database()
  const csv = args.includes('--csv')
  let size = 0
  const sets = []
  function count(text) {
    size += byteLength(text) + 1
    if (size > outputLimit) throw Error('Results exceed 2 MiB. Use LIMIT or select fewer columns.')
    return text
  }
  try {
    // Stream results out row-by-row. db.exec builds the complete result in memory
    // before a size limit can be enforced and converts integers to doubles by default.
    for (const stmt of db.iterateStatements(input)) {
      const rows = []
      let columns
      while (stmt.step()) {
        if (!columns) {
          columns = stmt.getColumnNames()
          if (csv) {
            if (sets.length) throw Error('CSV supports a single result set. Use --json for multiple queries.')
            rows.push(count(csvRow(columns)))
          } else if (new Set(columns).size !== columns.length) {
            throw Error('Alias duplicate column names or use --csv.')
          }
        }
        const values = stmt.get(null, { useBigInt: true }).map(cell)
        if (csv) rows.push(count(csvRow(values)))
        else {
          const item = Object.fromEntries(columns.map((key, i) => [key, values[i]]))
          rows.push(count(JSON.stringify(item, null, 2)))
        }
      }
      if (!columns) {
        columns = stmt.getColumnNames()
        if (!columns.length) continue
        if (csv) {
          if (sets.length) throw Error('CSV supports a single result set. Use --json for multiple queries.')
          rows.push(count(csvRow(columns)))
        }
      }
      if (csv) sets.push(rows.join('\n'))
      else sets.push(rows.length ? '[\n' + rows.join(',\n').replace(/^/gm, '  ') + '\n]' : '[]')
    }
    if (!sets.length) return { output: 'Statement executed. No rows returned.', language: 'text' }
    const output = sets.length === 1 ? sets[0] : '[\n' + sets.join(',\n').replace(/^/gm, '  ') + '\n]'
    return { output, language: csv ? 'csv' : 'json' }
  } finally {
    db.close()
  }
}

function validateNumber(key, value) {
  if (
    typeof value === 'number' &&
    (!Number.isFinite(value) || (Number.isInteger(value) && !Number.isSafeInteger(value)))
  ) {
    throw Error(
      'This number cannot be converted exactly. Quote large integers and non-finite values to preserve them.',
    )
  }
  return value
}
async function yaml(input, args, started) {
  const { dump, load } = await loadAsset(import('js-yaml'))
  started()
  if (args.includes('--to-yaml')) {
    return { output: dump(JSON.parse(input, validateNumber)), language: 'yaml' }
  }
  // YAML can reuse nodes via aliases. Bound the expanded JSON, too.
  let nodes = 0,
    size = 0
  const parsed = load(input, { maxDepth: 100, maxAliases: 100 })
  const output = JSON.stringify(
    parsed ?? null,
    (key, value) => {
      size += key.length + (typeof value === 'string' ? value.length : 0)
      if (++nodes > 200000 || size > outputLimit)
        throw Error('Expanded YAML is too large. Reduce aliases or input size.')
      return validateNumber(key, value)
    },
    2,
  )
  return { output, language: 'json' }
}

/** @param {(() => Promise<string>) | undefined} [sqlAsset] */
export async function runAdapter(runtime, input, argv, sqlAsset, started = () => {}) {
  const options = optionsFor(runtime, argv)
  const { args } = options
  let result
  // Vite replaces these booleans at build time. Node has no import.meta.env
  // and can verify every adapter, independent of the last site built.
  switch (runtime) {
    case 'prettier':
      if (import.meta.env?.TRYGIT_PRETTIER === false) break
      result = {
        output: await formatCode(input, options, started),
        language: parserLanguages[options.parser],
      }
      break
    case 'sqljs':
      if (import.meta.env?.TRYGIT_SQLJS === false) break
      result = await sql(input, args, sqlAsset, started)
      break
    case 'yaml':
      if (import.meta.env?.TRYGIT_YAML === false) break
      result = await yaml(input, args, started)
      break
    case 'marked': {
      if (import.meta.env?.TRYGIT_MARKED === false) break
      const { marked } = await loadAsset(import('marked'))
      started()
      const output = await marked.parse(input, {
        // Preserve the CLI's default. Disabling GFM also disables --breaks.
        gfm: args.includes('--gfm') || marked.defaults.gfm,
        breaks: args.includes('--breaks'),
        pedantic: args.includes('--pedantic'),
      })
      result = { output, language: 'html' }
      break
    }
    case 'terser': {
      if (import.meta.env?.TRYGIT_TERSER === false) break
      const { minify } = await loadAsset(import('terser'))
      started()
      const out = await minify(input, {
        compress: args.includes('--compress'),
        mangle: args.includes('--mangle'),
        module: args.includes('--module'),
        format: { beautify: args.includes('--beautify') },
      })
      result = { output: out.code ?? '', language: 'js' }
      break
    }
  }
  if (!result) throw Error('Unsupported runtime ' + runtime)
  checkOutput(result.output)
  return { ...result, code: 0, stderr: '' }
}
