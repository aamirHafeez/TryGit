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

// Only parse literal input producers. Quoted jq expressions can themselves contain
// pipes. The remainder of the line stays intact for the editable command field.
function readCommand(line, name) {
  let command = line,
    input = ''
  const prefix = line.match(
    /^(echo|printf)\s+(?:-n\s+)?(?:'[^']*'|"(?:\\.|[^"\\])*")(?:\s+(?:'[^']*'|"(?:\\.|[^"\\])*"))?\s*\|\s*/,
  )
  if (prefix) {
    const [verb, arg, value] = argumentsOf(prefix[0].slice(0, prefix[0].lastIndexOf('|')))
    if (verb === 'printf') {
      input = decodeFormat(arg, value)
      if (input === undefined) return
    } else if (arg === '-n' && value !== undefined) {
      input = value
    } else {
      if (arg.startsWith('-') || value !== undefined) return
      input = arg + '\n'
    }
    command = command.slice(prefix[0].length)
  }
  const token = command.match(/^\S+/)?.[0]
  if (token !== name && token !== './' + name) return
  const args = command.slice(token.length).trim()
  argumentsOf(args)
  return { args, input }
}

function parseBlock(lines, name, results, allowBare) {
  const transcript = lines.some((line) => /^\s*\$\s+/.test(line))
  if (!transcript && !allowBare) return
  let current
  for (let i = 0; i < lines.length; i++) {
    const prompt = lines[i].match(/^\s*\$\s+(.+)$/)
    if (transcript && !prompt) {
      if (current) current.expected += lines[i] + '\n'
      continue
    }
    let line = (prompt?.[1] ?? lines[i]).trim()
    current = undefined
    if (!line || line.startsWith('#')) continue
    while (/(?:^|[^\\])(?:\\\\)*\\$/.test(line) && i + 1 < lines.length && !/^\s*\$\s+/.test(lines[i + 1])) {
      line = line.slice(0, -1) + lines[++i].replace(/^\s*(?:>\s+)?/, '')
    }
    try {
      const info = readCommand(line, name)
      if (!info) continue
      current = { title: 'README example ' + (results.length + 1), ...info, expected: '' }
      results.push(current)
    } catch {
      // Skip malformed lines and unsupported shell operators. No command runs here.
    }
  }
}

export function extractExamples(markdown, name, heading = '') {
  const results = []
  let inSection = !heading,
    level = 0,
    fence = '',
    indent = 0,
    language = '',
    lines = []
  for (const line of markdown
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .split('\n')) {
    if (fence) {
      const close = line.trim()
      if (close.length >= fence.length && close[0] === fence[0] && /^(?:`+|~+)$/.test(close)) {
        if (inSection && /^(sh|shell|bash|console|zsh|terminal|shell-session)?$/i.test(language)) {
          parseBlock(lines, name, results, /^(sh|shell|bash|zsh)$/i.test(language))
        }
        fence = ''
        lines = []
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
    }
  }
  return results.map(({ expected, ...example }) => {
    const text = expected.replace(/\n+$/, '')
    return text ? { ...example, expected: text } : example
  })
}
