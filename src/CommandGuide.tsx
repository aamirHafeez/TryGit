import { Modal } from './common'
import type { Tool } from './model'

const guides: Record<string, { hint: string; examples: Array<[string, string]> }> = {
  gojq: {
    hint: 'Enclose your jq filter in single quotes. Use -r for raw strings, -c for compact JSON and --yaml-input to read YAML.',
    examples: [
      ["'.'", 'Pretty-print JSON'],
      ["'map(select(.stars > 1000))'", 'Keep projects over 1,000 stars'],
      ["-r '.[].name'", 'Print one name per line'],
      ["'sort_by(.stars) | reverse'", 'Sort by stars'],
      ["'length'", 'Count items'],
    ],
  },
  gofmt: {
    hint: 'Format Go files or snippets. Input goes to standard input.',
    examples: [
      ['', 'Format the source'],
      ['-s', 'Simplify expressions'],
      ['-d', 'Show a diff (exit 1 means a change)'],
    ],
  },
  prettier: {
    hint: 'Choose a parser for your input. Combine it with --use-tabs, --single-quote, --no-semi or --trailing-comma=none.',
    examples: [
      ['--parser babel --single-quote', 'JavaScript'],
      ['--parser typescript --no-semi', 'TypeScript'],
      ['--parser json', 'JSON'],
      ['--parser html', 'HTML'],
      ['--parser css', 'CSS'],
      ['--parser markdown', 'Markdown'],
      ['--parser yaml', 'YAML'],
    ],
  },
  sqljs: {
    hint: 'Each run starts with an empty SQLite database. Include setup and the query together. JSON preserves large IDs as decimal strings.',
    examples: [
      ['--json', 'Return rows as JSON'],
      ['--csv', 'Return a single result set as CSV'],
    ],
  },
  marked: {
    hint: 'Convert Markdown to HTML source. The optional preview shows basic formatting without loading external content.',
    examples: [
      ['--gfm', 'GitHub-flavored Markdown'],
      ['--gfm --breaks', 'Keep single line breaks'],
      ['--pedantic', 'Original Markdown syntax'],
    ],
  },
  yaml: {
    hint: 'Convert one document at a time. Quote large identifiers to preserve their digits.',
    examples: [
      ['--to-json', 'Convert YAML to JSON'],
      ['--to-yaml', 'Convert JSON to YAML'],
    ],
  },
  terser: {
    hint: 'Combine --compress, --mangle, --module and --beautify to control the output.',
    examples: [
      ['--compress --mangle', 'Compress and shorten names'],
      ['--beautify', 'Reformat compressed code'],
      ['--module --compress', 'Compress a JavaScript module'],
    ],
  },
}
export function guideFor(tool: Tool) {
  if (tool.runtime !== 'wasi') return guides[tool.runtime]
  if (tool.repo === 'itchyny/gojq' && tool.command === 'gojq') return guides.gojq
  if (tool.repo === 'golang/go' && tool.command === 'gofmt') return guides.gofmt
  return {
    hint: tool.inputFile
      ? 'Use ' +
        tool.inputFile +
        ' as a file argument to read a copy of the editor text. Standard input is also available.'
      : 'The tool reads the input editor as standard input. Enter only the arguments that follow the command name.',
    examples: tool.examples.map((e) => [e.args, e.title] as [string, string]),
  }
}

export function CommandGuide({
  tool,
  close,
  useArgs,
}: {
  tool: Tool
  close: () => void
  useArgs: (args: string) => void
}) {
  const { hint, examples: items } = guideFor(tool)
  return (
    <Modal title={tool.name + ' arguments'} close={close}>
      <p>{hint}</p>
      <p className="guide-info">Choose an option to change the command. Your input stays in place.</p>
      <div className="guide-options">
        {items.map(([args, title], i) => (
          <button
            key={i}
            onClick={() => {
              useArgs(args)
              close()
            }}
          >
            <span>{title}</span>
            <code>
              {tool.command} {args}
            </code>
          </button>
        ))}
      </div>
      <p>
        TryGit passes arguments directly to the tool. Shell redirection, command substitution and external
        programs are unavailable.
      </p>
    </Modal>
  )
}
