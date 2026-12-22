import { scanReadme } from '../cli/examples.mjs'
import { initialTool } from '../cli/config.mjs'
import { byteLength, inputLimit, validFilename } from '../src/limits.mjs'

declare const __README_SAMPLE__: string

const get = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const text = get<HTMLTextAreaElement>('markdown')
const heading = get<HTMLInputElement>('scan-heading')
const file = get<HTMLInputElement>('scan-file')
const command = get<HTMLSelectElement>('scan-command')
const layout = get<HTMLSelectElement>('layout')
const inputFile = get<HTMLInputElement>('virtual-name')
const save = get<HTMLButtonElement>('save-config')
const status = get('scan-status')
const note = get('config-note')
const results = get('scan-results')
const lines = get('scan-lines')
const configure = get('configure')
type Row = { line: number; expected?: boolean; reason?: string }
const commands = new Map<string, Row[]>()
let readme = 'README.md'
let revision = 0

function invalidate(message: string) {
  revision++
  commands.clear()
  results.hidden = true
  command.replaceChildren()
  lines.replaceChildren()
  save.disabled = true
  note.textContent = ''
  status.textContent = message
}

function config() {
  const name = command.value
  const sources: Record<string, Record<string, string>> = {
    root: { goPackage: '.' },
    cmd: { goPackage: './cmd/' + name },
    rust: { cargoBin: name },
    wasm: { wasm: name + '.wasm' },
  }
  try {
    const tool = initialTool(name, sources[layout.value], {
      readme,
      heading: heading.value.trim() || undefined,
      inputFile: inputFile.value || undefined,
    })
    note.textContent =
      'Save next to ' + readme + '. Review the config and run trygit verify before publishing.'
    save.disabled = false
    return JSON.stringify({ tools: [tool] }, null, 2) + '\n'
  } catch (error) {
    save.disabled = true
    note.textContent = error instanceof Error ? error.message : 'Check the command and file name.'
    return undefined
  }
}

function review() {
  const name = command.value
  const rows = commands.get(name) ?? []
  const documented = rows.filter((row) => row.expected).length
  const skipped = rows.filter((row) => row.reason).length
  const bare = rows.length - documented - skipped
  status.textContent = documented + ' with output · ' + bare + ' run only · ' + skipped + ' skipped'
  lines.replaceChildren()
  // A large document should not create thousands of focusable elements.
  for (const row of rows.slice(0, 30)) {
    const li = document.createElement('li')
    const link = document.createElement('button')
    link.type = 'button'
    link.textContent = 'Line ' + row.line
    link.addEventListener('click', () => {
      const source = text.value.split('\n')
      const start = source.slice(0, row.line - 1).join('\n').length + (row.line > 1 ? 1 : 0)
      text.focus()
      text.setSelectionRange(start, start + source[row.line - 1].length)
    })
    const label = document.createElement('span')
    label.textContent = row.reason ? 'Skipped. ' + row.reason : row.expected ? 'Expected output' : 'Run only'
    li.append(link, label)
    lines.append(li)
  }
  if (rows.length > 30) {
    const tail = document.createElement('li')
    tail.textContent = 'Showing the first 30 of ' + rows.length + '. Use trygit scan for the full list.'
    lines.append(tail)
  }
  lines.scrollTop = 0
  configure.hidden = !documented && !bare
  layout.options[1].text = 'Go · cmd/' + name
  layout.options[2].text = 'Rust · ' + name
  layout.options[3].text = 'WASI · ' + name + '.wasm'
  if (!configure.hidden) config()
}

function scan() {
  invalidate('Use a fenced shell block with a literal command. Try the sample for the supported syntax.')
  if (text.value.length > inputLimit || byteLength(text.value) > inputLimit) {
    status.textContent = 'Use a README up to 1 MiB or paste a smaller section.'
    return
  }
  const section = heading.value.trim()
  if (section) status.textContent = 'No commands found here. Enter the heading text without the # signs.'
  const { examples, skipped } = scanReadme(text.value, '', section)
  function add(name: string, row: Row) {
    const rows = commands.get(name) ?? []
    rows.push(row)
    commands.set(name, rows)
  }
  for (const item of examples)
    add(item.command, { line: item.line, expected: item.example.expected !== undefined })
  for (const item of skipped) add(item.command, { line: item.line, reason: item.reason })
  if (!commands.size) return
  if (commands.size > 100) {
    invalidate('More than 100 commands found. Paste a smaller section or use trygit scan locally.')
    return
  }
  // Lead with commands that have output, ahead of installation instructions.
  let preferred = '',
    best = -1
  for (const [name, rows] of commands) {
    rows.sort((a, b) => a.line - b.line)
    command.add(new Option(name + ' (' + rows.length + ')', name))
    const count = rows.filter((item) => item.expected).length
    if (count > best) {
      best = count
      preferred = name
    }
  }
  command.value = preferred
  results.hidden = false
  review()
}

function load(source: string, name = 'README.md') {
  readme = name
  text.value = source
  heading.value = ''
  layout.selectedIndex = 0
  inputFile.value = ''
  scan()
}

get('open-readme').addEventListener('click', () => file.click())
file.addEventListener('change', async () => {
  const selected = file.files?.[0]
  if (!selected) return
  file.value = ''
  invalidate('Reading README…')
  const request = revision
  if (selected.size > inputLimit) return invalidate('Choose a README up to 1 MiB.')
  if (!validFilename(selected.name))
    return invalidate('Choose a simple file name like README.md or paste the text.')
  try {
    const source = new TextDecoder('utf-8', { fatal: true }).decode(await selected.arrayBuffer())
    if (request !== revision) return
    if (source.includes('\0')) throw Error()
    load(source, selected.name)
  } catch {
    if (request === revision) invalidate('Choose a UTF-8 Markdown file.')
  }
})
for (const field of [text, heading])
  field.addEventListener('input', () => invalidate('Scan the edited text to update the results.'))
heading.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && !event.isComposing) scan()
})
get('find').addEventListener('click', scan)
get('sample').addEventListener('click', () => load(__README_SAMPLE__))
get('clear').addEventListener('click', () => {
  text.value = ''
  heading.value = ''
  readme = 'README.md'
  inputFile.value = ''
  invalidate('Paste Markdown or open a README file to begin.')
  text.focus()
})
command.addEventListener('change', review)
layout.addEventListener('change', config)
inputFile.addEventListener('input', config)
save.addEventListener('click', () => {
  const data = config()
  if (!data) return
  const url = URL.createObjectURL(new Blob([data], { type: 'application/json' }))
  const link = document.createElement('a')
  link.href = url
  link.download = 'trygit.json'
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
})

get('scan-link').hidden = false
get('scan').hidden = false
load(__README_SAMPLE__)
