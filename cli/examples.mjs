import { checkInput, validFilename } from '../src/limits.mjs'

// Parse a small, literal subset of shell syntax. Never invoke a shell.
export function argumentsOf(line) {
  if (typeof line !== 'string' || line.includes('\0')) throw Error('Expected plain text arguments.')
  const words = []
  let value = '',
    quote = '',
    active = false
  const flush = () => {
    if (active) words.push(value)
    value = ''
    active = false
  }
  for (let i = 0; i < line.length; i++) {
    const char = line[i]
    if (!quote && /\s/.test(char)) {
      flush()
      continue
    }
    active = true
    if (char === quote) {
      quote = ''
    } else if (!quote && (char === "'" || char === '"')) {
      quote = char
    } else if (char === '\\' && quote !== "'") {
      if (++i === line.length) throw Error('Incomplete escape sequence.')
      if (quote === '"' && !/["\\$`]/.test(line[i])) value += '\\'
      value += line[i]
    } else {
      if (!quote && /[|;&<>]/.test(char))
        throw Error('Quote the expression. Shell operators are unsupported.')
      if (quote !== "'" && /[$`]/.test(char))
        throw Error('Use single quotes for literal dollar signs and backticks.')
      value += char
    }
  }
  if (quote) throw Error('Close the ' + quote + ' quote in the command.')
  flush()
  return words
}

function decodeFormat(format, value) {
  let used = false,
    out = ''
  for (let i = 0; i < format.length; i++) {
    const c = format[i]
    if (c === '\\') {
      const escape = format[++i]
      if (!escape || !'nrt\\'.includes(escape)) return
      out += { n: '\n', t: '\t', r: '\r', '\\': '\\' }[escape]
    } else if (c === '%') {
      const next = format[++i]
      if (next === '%') out += '%'
      else if (next === 's' && value !== undefined && !used) {
        used = true
        out += value
      } else return
    } else out += c
  }
  return (value === undefined) === !used ? out : undefined
}

// Retain the arguments as written, but only split at unquoted shell operators.
// This lets us report both sides of an unsupported pipeline without treating
// "tool" inside a quoted jq expression, input string or comment as a command.
function splitCommand(line, lines, index) {
  const parts = [],
    operators = []
  let start = 0,
    quote = '',
    inWord = false
  for (let i = 0; i < line.length; i++) {
    const c = line[i]
    if (c === '\\' && quote !== "'") {
      // Only an unescaped backslash in the command can consume another line.
      // A backslash in a comment must not hide the next command or its output.
      if (i === line.length - 1 && index + 1 < lines.length && !/^\s*\$\s+/.test(lines[index + 1])) {
        const next = lines[++index].replace(/^\s*>\s+/, '')
        line = line.slice(0, i) + next
        i--
        continue
      }
      i++
      inWord = true
    } else if (c === quote) quote = ''
    else if (!quote && (c === "'" || c === '"')) {
      quote = c
      inWord = true
    } else if (!quote && c === '#' && !inWord) {
      line = line.slice(0, i)
      break
    } else if (!quote && /[|;&]/.test(c)) {
      parts.push(line.slice(start, i).trim())
      if (line[i + 1] === c && c !== ';') {
        i++
        operators.push(c + c)
      } else operators.push(c)
      start = i + 1
      inWord = false
    } else if (!quote) inWord = !/\s/.test(c)
  }
  parts.push(line.slice(start).trim())
  return { parts, operators, index }
}

const producerHint = 'Use echo or printf with a quoted literal as the only input pipe.'
function readInput(source) {
  if (
    !/^(?:echo\s+(?:-n\s+)?|printf\s+)(?:'[^']*'|"(?:\\.|[^"\\])*")(?:\s+(?:'[^']*'|"(?:\\.|[^"\\])*"))?$/.test(
      source,
    )
  )
    throw Error(producerHint)
  const [verb, arg, value] = argumentsOf(source)
  if (verb === 'printf') {
    const input = decodeFormat(arg, value)
    if (input === undefined)
      throw Error('Use a literal printf format with at most one %s and a quoted value.')
    return input
  }
  if (arg === '-n' && value !== undefined) return value
  if (arg.startsWith('-') || value !== undefined) throw Error(producerHint)
  return arg + '\n'
}

function parseBlock(lines, firstLine, filter, report, allowBare, closed) {
  const transcript = lines.some((line) => /^\s*\$\s+/.test(line))
  if (!transcript && !allowBare) return
  let current
  for (let i = 0; i < lines.length; i++) {
    const prompt = lines[i].match(/^\s*\$\s+(.*)$/)
    if (transcript && !prompt) {
      if (current) current.output.push(lines[i])
      continue
    }
    const line = (prompt?.[1] ?? lines[i]).trim()
    const number = firstLine + i
    current = undefined
    if (!line || line.startsWith('#')) continue
    const { parts, operators, index } = splitCommand(line, lines, i)
    i = index
    const tokens = parts.map((part) => part.match(/^(?:\.\/)?([\w.-]{1,128})(?=\s|[<>]|$)/)?.[1])
    const producer = operators[0] === '|' && /^(echo|printf)$/.test(tokens[0])
    const names = new Set(
      tokens.filter(
        (name, index) => (!producer || index > 0) && validFilename(name) && (!filter || name === filter),
      ),
    )
    if (!names.size) continue
    try {
      if (!closed) throw Error('Close the shell code fence.')
      if (operators.length && (!producer || operators.length !== 1)) {
        throw Error(
          operators.length === 1 && operators[0] === '|'
            ? producerHint
            : 'Use one command without chains or extra pipes.',
        )
      }
      const command = tokens.at(-1)
      const input = producer ? readInput(parts[0]) : ''
      const args = parts.at(-1).replace(/^\S+/, '').trim()
      if (/^(?:\.\/)?[\w.-]+[<>]/.test(parts.at(-1)))
        throw Error('Redirection is unsupported. Use a literal input pipe.')
      argumentsOf(args)
      checkInput(input, args)
      current = { command, line: number, outputLine: firstLine + i + 1, args, input, output: [] }
      report.examples.push(current)
    } catch (error) {
      for (const command of names) report.skipped.push({ command, line: number, reason: error.message })
    }
  }
}

// Source locations belong to diagnostics, never to the generated catalog.
// An omitted command discovers candidates. Only a matching runtime can verify one.
/**
 * @typedef {{title: string, input: string, args: string, expected?: string}} Transcript
 * @param {string} markdown
 * @returns {{examples: Array<{command: string, line: number, outputLine: number, example: Transcript}>,
 *            skipped: Array<{command: string, line: number, reason: string}>}}
 */
export function scanReadme(markdown, command = '', heading = '') {
  const report = { examples: [], skipped: [] }
  let inSection = !heading,
    level = 0,
    fence = '',
    indent = 0,
    language = '',
    lines = [],
    firstLine = 0
  function finish(closed) {
    if (inSection && /^(sh|shell|bash|console|zsh|terminal|shell-session)?$/i.test(language)) {
      parseBlock(lines, firstLine, command, report, /^(sh|shell|bash|zsh)$/i.test(language), closed)
    }
    fence = ''
    lines = []
  }
  const source = markdown
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
  for (const [index, line] of source.entries()) {
    if (fence) {
      const close = line.trim()
      if (close.length >= fence.length && close[0] === fence[0] && /^(?:`+|~+)$/.test(close)) {
        finish(true)
      } else if (inSection) {
        lines.push(line.slice(Math.min(indent, line.match(/^\s*/)[0].length)))
      }
      continue
    }
    const header = line.match(/^\s{0,3}(#{1,6})\s+(.+?)(?:\s+#+)?\s*$/)
    if (heading && header && (!inSection || header[1].length <= level)) {
      inSection = header[2].toLowerCase() === heading.toLowerCase()
      if (inSection) level = header[1].length
    }
    const start = line.match(/^(\s*)(`{3,}|~{3,})\s*(\S*)/)
    if (start) {
      indent = start[1].length
      fence = start[2]
      language = start[3]
      firstLine = index + 2
    }
  }
  if (fence) finish(false)
  const counts = new Map()
  const examples = report.examples.map(({ command, line, outputLine, output, args, input }) => {
    const count = (counts.get(command) ?? 0) + 1
    counts.set(command, count)
    const example = { title: 'README example ' + count, args, input }
    while (output.at(-1) === '') output.pop()
    const expected = output.join('\n')
    if (expected) example.expected = expected
    return { command, line, outputLine, example }
  })
  return { examples, skipped: report.skipped }
}

export function extractExamples(markdown, name, heading = '') {
  return scanReadme(markdown, name, heading).examples.map(({ example }) => example)
}
