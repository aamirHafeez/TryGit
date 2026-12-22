import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowUpRight,
  ChevronDown,
  CircleCheck,
  CircleAlert,
  CircleHelp,
  Copy,
  Download,
  Link2,
  Maximize2,
  Minimize2,
  Play,
  RotateCcw,
  ShieldCheck,
  Square,
  Upload,
  SquareTerminal,
  ListFilter,
  LoaderCircle,
  Braces,
  X,
  Table2,
  Eye,
  CodeXml,
  Trash2,
} from 'lucide-react'
import { MarkGithubIcon } from '@primer/octicons-react'
import { argumentsOf } from '../cli/examples.mjs'
import { initialTool } from '../cli/config.mjs'
import { Editor } from './Editor'
import { WasmIcon } from './Icons'
import { CommandGuide } from './CommandGuide'
import { HtmlPreview, TablePreview } from './ResultPreview'
import {
  copy,
  download,
  IconButton,
  shortcut,
  Modal,
  Surface,
  portable,
  openDialog,
  type Notice,
} from './common'
import { byteLength, checkInput, inputLimit, normalizeLines, normalizedOutput } from './limits.mjs'
import { extension, labels, type Drafts, type Lang, type Tool } from './model'
import { useRunner, type WorkerSlot } from './useRunner'

type Panel = 'input' | 'output'
type Props = {
  tool: Tool
  index: number
  select: (idx: number) => void
  notify: Notice
  share: () => void
  drafts: Drafts
  slot: WorkerSlot
  remove: () => void
}
function languages(tool: Tool, defaultInput: Lang, defaultOutput: Lang, args: string): [Lang, Lang] {
  let flags: string[]
  try {
    flags = argumentsOf(args)
  } catch {
    return [defaultInput, defaultOutput]
  }
  const has = (flag: string) => flags.includes(flag)
  if (tool.runtime === 'yaml') return has('--to-yaml') ? ['json', 'yaml'] : ['yaml', 'json']
  if (tool.runtime === 'prettier') {
    const parser = has('--parser')
      ? flags[flags.indexOf('--parser') + 1]
      : flags.find((f) => f.startsWith('--parser='))?.slice(9)
    const lang = (
      {
        babel: 'js',
        typescript: 'ts',
        html: 'html',
        css: 'css',
        json: 'json',
        yaml: 'yaml',
        markdown: 'markdown',
      } as Record<string, Lang>
    )[parser ?? 'babel']
    if (lang && typeof lang === 'string') return [lang, lang]
  }
  if (tool.repo === 'itchyny/gojq') {
    const option = (flag: string) => flags.some((v) => /^-[A-Za-z]+$/.test(v) && v.includes(flag))
    const input = has('--yaml-input') ? 'yaml' : has('--raw-input') || option('R') ? 'text' : tool.inputLang
    const output = has('--yaml-output')
      ? 'yaml'
      : has('--raw-output') || has('--join-output') || option('r') || option('j')
        ? 'text'
        : tool.outputLang
    return [input, output]
  }
  return [defaultInput, defaultOutput]
}

export function Playground({ tool, index, select, notify, share, drafts, slot, remove }: Props) {
  const example = tool.examples[index]
  const draftId = tool.id + '/' + index
  const [draft] = useState(() => drafts.get(draftId))
  const [args, setArgs] = useState(draft?.args ?? example.args)
  const [input, setInput] = useState(draft?.input ?? example.input)
  const [expanded, expand] = useState<Panel | null>(null)
  const opener = useRef<Panel | null>(null)
  const expandInput = useRef<HTMLButtonElement>(null)
  const expandOutput = useRef<HTMLButtonElement>(null)
  useLayoutEffect(() => {
    if (!expanded && opener.current) {
      const button = opener.current === 'input' ? expandInput : expandOutput
      button.current?.focus({ preventScroll: true })
      opener.current = null
    }
  }, [expanded])
  function toggle(panel: Panel) {
    if (expanded) expand(null)
    else {
      opener.current = panel
      expand(panel)
    }
  }
  const [modal, show] = useState<'guide' | 'export' | 'remove' | 'compare' | null>(null)
  const [drag, setDrag] = useState(false)
  const [preview, setPreview] = useState(false)
  const file = useRef<HTMLInputElement>(null)
  const focus = useRef<HTMLTextAreaElement>(null)
  const fileJob = useRef(0)
  const { query, result, phase, run, clear, stop } = useRunner(tool, slot, draft)
  const running = phase !== 'idle'
  const modified = args !== example.args || input !== example.input
  const stale = !!query && (query.args !== args || query.input !== input)
  const error = result && result.code !== 0
  const output = result
    ? error
      ? [result.stderr, result.output].filter(Boolean).join('\n') || 'Exited with code ' + result.code
      : result.output
    : ''
  const display = useMemo(() => normalizedOutput(output), [output])
  const counters = useMemo(() => {
    let lines = input ? 1 : 0
    for (let i = 0; i < input.length; i++) if (input.charCodeAt(i) === 10) lines++
    const bytes = byteLength(input)
    return { lines, bytes }
  }, [input])
  const [lang, outputLanguage] = useMemo(
    () => languages(tool, example.inputLang ?? tool.inputLang, example.outputLang ?? tool.outputLang, args),
    [tool, example, args],
  )
  const outLang: Lang = error ? 'text' : (result?.language ?? outputLanguage)
  const wasm = tool.runtime === 'wasi' || tool.runtime === 'sqljs'
  const viewable =
    !error &&
    !!output &&
    output.length < 256 * 1024 &&
    (outLang === 'html' || (outLang === 'json' && /^\s*\[/.test(output)))
  const match =
    !modified && !running && !stale && result && !error && example.expected != null
      ? display === example.expected
      : null
  const status = phase === 'loading' ? 'Loading tool…' : 'Running…'

  // This component is keyed by tool and example. Only deliberately edited inputs
  // are remembered, in memory, for the lifetime of this tab.
  useLayoutEffect(() => {
    if (modified)
      drafts.set(draftId, {
        args,
        input,
        result: !stale && result && output.length < 256 * 1024 ? result : undefined,
      })
    else drafts.delete(draftId)
  }, [modified, drafts, draftId, args, input, result, output, stale])
  useEffect(() => {
    if (!tool.local && !draft) run({ args: example.args, input: example.input })
    return () => {
      fileJob.current++
    }
  }, [tool, draft, example, run])

  function execute() {
    if (running) return
    if (expanded === 'input') expand('output')
    run({ args, input })
  }
  function changeInput(text: string) {
    fileJob.current++
    setInput(text)
  }
  function reset() {
    changeInput(example.input)
    setArgs(example.args)
    setPreview(false)
    if (tool.local) clear()
    else run({ args: example.args, input: example.input })
    notify('Example reset')
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.isComposing || document.querySelector('dialog[open]:not(.focus-dialog)')) return
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault()
        e.stopPropagation()
        if (!running && !e.repeat) execute()
      }
    }
    window.addEventListener('keydown', key, true)
    return () => window.removeEventListener('keydown', key, true)
  })
  async function upload(f?: File) {
    if (!f) return
    const token = ++fileJob.current
    if (f.size > inputLimit) return notify('Input files can be up to 1 MiB.')
    try {
      const text = new TextDecoder('utf-8', { fatal: true }).decode(await f.arrayBuffer())
      if (token !== fileJob.current) return
      if (text.includes('\0')) throw Error()
      setInput(normalizeLines(text))
      notify('Input loaded. Run to see the result.')
    } catch {
      if (token === fileJob.current) notify('Choose a UTF-8 text file.')
    }
  }

  const command = (
    <div className="command">
      <div className="command-line">
        <SquareTerminal size={20} />
        <strong title={tool.command}>{tool.command}</strong>
        <div className="arguments">
          <span aria-hidden="true">{args.slice(0, 512) || ' '}</span>
          <textarea
            ref={focus}
            rows={1}
            spellCheck={false}
            autoComplete="off"
            autoCapitalize="off"
            autoCorrect="off"
            aria-label="Command arguments"
            value={args}
            onChange={(e) => setArgs(e.target.value.replace(/[\r\n]+/g, ' '))}
            placeholder="Add arguments…"
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                e.preventDefault()
                if (!e.repeat && !e.metaKey && !e.ctrlKey) execute()
              }
            }}
          />
        </div>
      </div>
      {!expanded && (
        <IconButton label="Command options" onClick={openDialog(() => show('guide'))}>
          <CircleHelp />
        </IconButton>
      )}
      <button className="run" onClick={running ? stop : execute} aria-keyshortcuts="Control+Enter Meta+Enter">
        {running ? (
          <>
            <Square size={14} fill="currentColor" />
            Stop
          </>
        ) : (
          <>
            <Play size={15} fill="currentColor" />
            Run<kbd aria-hidden="true">{shortcut} ↵</kbd>
          </>
        )}
      </button>
    </div>
  )

  const inputPanel = (
    <section
      className={'pane input' + (drag ? ' drag' : '') + (expanded ? ' expanded' : '')}
      aria-label="Input panel"
      onDragOver={(e) => {
        if (!Array.from(e.dataTransfer.types).includes('Files')) return
        e.preventDefault()
        setDrag(true)
      }}
      onDragLeave={(e) => {
        if (!(e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget))) setDrag(false)
      }}
      onDrop={(e) => {
        setDrag(false)
        if (!e.dataTransfer.files.length) return
        e.preventDefault()
        if (e.dataTransfer.files.length !== 1) notify('Drop one input file at a time.')
        else upload(e.dataTransfer.files[0])
      }}
    >
      <div className="pane-top">
        <h2>Input</h2>
        <span className="lang">{labels[lang]}</span>
        {tool.inputFile && (
          <span className="file-label" title={tool.inputFile}>
            {tool.inputFile}
          </span>
        )}
        <div className="spacer" />
        <input
          ref={file}
          type="file"
          hidden
          onChange={(e) => {
            upload(e.target.files?.[0])
            e.target.value = ''
          }}
        />
        <IconButton label="Upload input file" onClick={() => file.current?.click()}>
          <Upload />
        </IconButton>
        <IconButton label="Copy input" disabled={!input} onClick={() => copy(input, notify, 'Input copied')}>
          <Copy />
        </IconButton>
        <IconButton
          ref={expandInput}
          label={expanded ? 'Restore input' : 'Expand input'}
          onClick={() => toggle('input')}
        >
          {expanded ? <Minimize2 /> : <Maximize2 />}
        </IconButton>
      </div>
      <Editor
        name="Input"
        lang={lang}
        value={input}
        onChange={changeInput}
        hint="Type or drop a text file here…"
      />
      {drag && (
        <div className="drop">
          <Upload />
          Drop a text file here
        </div>
      )}
    </section>
  )

  const canSave = !!output && !running && !stale
  const outputPanel = (
    <section
      className={
        'pane output' + (expanded ? ' expanded' : '') + (error ? ' failed' : '') + (stale ? ' stale' : '')
      }
      aria-label="Output panel"
    >
      <div className="pane-top">
        <h2>Output</h2>
        <div className="status" aria-live="polite" aria-atomic="true">
          {running ? (
            <>
              <LoaderCircle className="spin" />
              {status.slice(0, -1)}
            </>
          ) : stale ? (
            <span>Outdated</span>
          ) : error ? (
            <span className="red">
              <CircleAlert />
              {result.code < 0
                ? 'Stopped by user.' === result.stderr
                  ? 'Stopped'
                  : 'Error'
                : 'Exit ' + result.code}
            </span>
          ) : result ? (
            <span className="green">
              <CircleCheck />
              <span className="sr-only">Completed in </span>
              {result.ms || '<1'} ms
            </span>
          ) : null}
        </div>
        <div className="spacer" />
        {viewable && (
          <IconButton
            label={preview ? 'View source' : outLang === 'html' ? 'Preview HTML' : 'View as table'}
            onClick={() => setPreview(!preview)}
            pressed={preview}
          >
            {preview ? <CodeXml /> : outLang === 'html' ? <Eye /> : <Table2 />}
          </IconButton>
        )}
        <IconButton
          label="Download output"
          disabled={!canSave}
          onClick={() => download(output, tool.id + '-output.' + extension(outLang))}
        >
          <Download />
        </IconButton>
        <IconButton
          label="Copy output"
          disabled={!canSave}
          onClick={() => copy(output, notify, 'Output copied')}
        >
          <Copy />
        </IconButton>
        <IconButton
          ref={expandOutput}
          label={expanded ? 'Restore output' : 'Expand output'}
          onClick={() => toggle('output')}
        >
          {expanded ? <Minimize2 /> : <Maximize2 />}
        </IconButton>
      </div>
      {preview && viewable ? (
        outLang === 'html' ? (
          <HtmlPreview value={display} />
        ) : (
          <TablePreview value={display} />
        )
      ) : (
        <Editor
          name="Output"
          lang={outLang}
          value={display}
          hint={running ? status : result ? 'No output' : 'Run the command to see output.'}
        />
      )}
      {!error && result?.stderr && <pre className="stderr">{result.stderr}</pre>}
      {match !== null && (
        <div className={'comparison ' + (match ? 'green' : 'red')}>
          {match ? <CircleCheck size={15} /> : <X size={15} />}
          {match ? (
            'Matches ' + (example.readme ? 'README' : 'expected') + ' output'
          ) : (
            <button onClick={openDialog(() => show('compare'))}>Output differs · Show expected</button>
          )}
        </div>
      )}
    </section>
  )

  return (
    <div className="workspace">
      <span id="editor-keys" className="sr-only">
        Press Escape then Tab to leave the editor. Control or Command plus Enter runs the tool.
      </span>
      {modal === 'export' && tool.local && (
        <ExportConfig tool={tool} args={args} input={input} close={() => show(null)} />
      )}
      {modal === 'guide' && (
        <CommandGuide
          tool={tool}
          close={() => show(null)}
          useArgs={(value) => {
            setArgs(value)
            requestAnimationFrame(() => focus.current?.focus())
          }}
        />
      )}
      {modal === 'compare' && (
        <Modal title="Expected output" close={() => show(null)}>
          <pre>{example.expected}</pre>
        </Modal>
      )}
      {modal === 'remove' && (
        <Modal title={'Remove ' + tool.name + '?'} close={() => show(null)}>
          <p>This clears the local tool and its drafts from this tab. Files on your device are unchanged.</p>
          <button className="primary" onClick={remove}>
            Remove local tool
          </button>
        </Modal>
      )}
      <section className="hero" aria-label="About this tool">
        <div className="hero-art" />
        <div className="hero-text">
          <div className="title">
            <h1>{tool.name}</h1>
            {tool.version && <span className="version">v{tool.version}</span>}
          </div>
          {tool.description && <p>{tool.description}</p>}
          <div className="meta">
            {tool.repo && (
              <>
                <a href={'https://github.com/' + tool.repo} target="_blank" rel="noreferrer">
                  <MarkGithubIcon size={16} />
                  {tool.repo}
                  <ArrowUpRight size={14} />
                </a>
                <i />
              </>
            )}
            {wasm ? (
              <span>
                <WasmIcon />
                WebAssembly
              </span>
            ) : (
              <span>
                <Braces size={16} />
                JavaScript
              </span>
            )}
            {tool.local && (
              <button className="plain" onClick={openDialog(() => show('remove'))}>
                <Trash2 />
                Remove
              </button>
            )}
          </div>
        </div>
      </section>
      <div className="actions">
        <label className="example">
          <span className="example-label">Example</span>
          <span className="select-wrap">
            <ListFilter size={17} />
            <span>{example.title}</span>
            {modified && <b className="edit-indicator" title="Edited in this tab" />}
            <ChevronDown size={16} />
            <select aria-label="Example" value={index} onChange={(e) => select(Number(e.target.value))}>
              {tool.examples.map((ex, i) => (
                <option value={i} key={i}>
                  {ex.title}
                  {ex.readme ? ' · README' : ''}
                  {(i === index ? modified : drafts.has(tool.id + '/' + i)) ? ' · Edited' : ''}
                </option>
              ))}
            </select>
          </span>
        </label>
        <div className="action-group">
          <button className="plain" aria-label="Reset" title="Reset this example" onClick={reset}>
            <RotateCcw />
            <span>Reset</span>
          </button>
          {tool.local ? (
            <>
              <i />
              <button
                className="plain"
                aria-label="Export config"
                title="Export config"
                onClick={openDialog(() => show('export'))}
              >
                <Download />
                <span>Export config</span>
              </button>
            </>
          ) : (
            !portable && (
              <>
                <i />
                <button
                  className="plain"
                  aria-label="Share"
                  title="Share original example"
                  onClick={openDialog(share)}
                >
                  <Link2 />
                  <span>Share</span>
                </button>
              </>
            )
          )}
        </div>
      </div>
      {expanded ? (
        <Surface title={tool.name + ' editor'} className="focus-dialog" close={() => expand(null)}>
          <div className="focus-container">
            <div className="focus-tabs">
              <strong>{tool.name}</strong>
              <button aria-pressed={expanded === 'input'} onClick={() => expand('input')}>
                Input
              </button>
              <button aria-pressed={expanded === 'output'} onClick={() => expand('output')}>
                Output
              </button>
              <div className="spacer" />
              <IconButton label="Close editor" onClick={() => expand(null)}>
                <X />
              </IconButton>
            </div>
            {command}
            {expanded === 'input' ? inputPanel : outputPanel}
          </div>
        </Surface>
      ) : (
        <>
          {command}
          <div className="panes">
            {inputPanel}
            {outputPanel}
          </div>
        </>
      )}
      <footer>
        <span>
          <ShieldCheck size={16} />
          Runs locally in your browser
        </span>
        <span className="footer-right">
          {counters.bytes > inputLimit
            ? 'Input exceeds 1 MiB'
            : stale
              ? 'Run to update output'
              : (modified ? 'Edited in this tab · ' : '') +
                counters.lines +
                (counters.lines === 1 ? ' line · ' : ' lines · ') +
                counters.bytes.toLocaleString() +
                (counters.bytes === 1 ? ' byte' : ' bytes')}
        </span>
      </footer>
    </div>
  )
}
function ExportConfig({
  tool,
  args,
  input,
  close,
}: {
  tool: Tool
  args: string
  input: string
  close: () => void
}) {
  const [scope, setScope] = useState<'linked' | 'preset' | 'edited'>(
    tool.localReadme ? 'linked' : tool.examples[0].readme ? 'preset' : 'edited',
  )
  const examples =
    scope === 'linked'
      ? undefined
      : scope === 'preset'
        ? tool.examples
        : [{ title: 'Basic usage', args, input }]
  const config = initialTool(
    tool.command,
    { wasm: tool.local!.name },
    {
      readme: scope === 'linked' ? tool.localReadme : undefined,
      inputFile: tool.inputFile,
    },
  )
  let message = ''
  try {
    for (const item of examples ?? []) {
      argumentsOf(item.args)
      checkInput(item.input, item.args)
    }
  } catch (e) {
    message = String(e)
  }
  const json = JSON.stringify({ tools: [{ ...config, name: tool.name, examples }] }, null, 2) + '\n'
  return (
    <Modal title="Export playground" close={close}>
      {tool.examples[0].readme && (
        <div className="tabbar">
          {tool.localReadme && (
            <button
              aria-pressed={scope === 'linked'}
              className={scope === 'linked' ? 'active' : ''}
              onClick={() => setScope('linked')}
            >
              Link README
            </button>
          )}
          <button
            aria-pressed={scope === 'preset'}
            className={scope === 'preset' ? 'active' : ''}
            onClick={() => setScope('preset')}
          >
            Copy examples
          </button>
          <button
            aria-pressed={scope === 'edited'}
            className={scope === 'edited' ? 'active' : ''}
            onClick={() => setScope('edited')}
          >
            Current input
          </button>
        </div>
      )}
      {scope === 'linked' ? (
        <p>
          Save next to <code>{tool.local!.name}</code> and <code>{tool.localReadme}</code>. TryGit reads the
          README again on every verify and build. The config contains only file references and tool settings.
        </p>
      ) : (
        <p>
          Save next to <code>{tool.local!.name}</code>. This includes a copy of the selected data. Later
          README edits will have no effect.
        </p>
      )}
      <pre className="config-preview">{json}</pre>
      {message && <p className="red">{message}</p>}
      <button className="primary" disabled={!!message} onClick={() => download(json, 'trygit.json')}>
        <Download />
        Download trygit.json
      </button>
      <p>
        Run <code>trygit verify</code> before building. Only publish examples you intend to share.
      </p>
    </Modal>
  )
}
