import badgeImage from './badge.svg?inline'
import { useState, useEffect, useRef } from 'react'
import { BookOpen, Check, Copy, Download, FileCode2, Link2 } from 'lucide-react'
import { scanReadme } from '../cli/examples.mjs'
import { copy, download, Modal, portable, shortcut, type Notice } from './common'
import { validFilename, inputLimit, moduleLimit, checkInput } from './limits.mjs'
import { getModule } from './modules'
import { guideFor } from './CommandGuide'
import type { Tool } from './model'

export type DialogKind = 'docs' | 'add' | 'share' | 'publish' | 'keys'
export function Dialogs({
  kind,
  repository,
  close,
  add,
  tool,
  link,
  notify,
}: {
  kind: DialogKind
  repository?: string
  close: () => void
  add: (tool: Tool) => void
  tool: Tool
  link: string
  notify: Notice
}) {
  const [wasm, setWasm] = useState<File>()
  const [readme, setReadme] = useState<File>()
  const [name, setName] = useState('')
  const [fileName, setFileName] = useState('')
  const pending = useRef<AbortController | null>(null)
  useEffect(() => () => pending.current?.abort(), [])
  const [error, setError] = useState('')
  const [tab, setTab] = useState(kind === 'publish' ? 'Publish' : 'Playground')
  const [busy, setBusy] = useState(false)
  const source = !portable && import.meta.env.VITE_SOURCE_ZIP
  const offline = !portable && import.meta.env.VITE_OFFLINE_HTML
  async function load() {
    if (!wasm || !validFilename(name))
      return setError(
        'Choose a module and a command name using letters, numbers, dots, dashes or underscores.',
      )
    if (fileName && !validFilename(fileName))
      return setError('Use a simple virtual file name such as data.txt.')
    if (wasm.size > moduleLimit || (readme?.size ?? 0) > inputLimit)
      return setError('Choose a module under 64 MiB and a README under 1 MiB.')
    setBusy(true)
    const controller = new AbortController()
    pending.current = controller
    setError('')
    try {
      const source = readme
        ? new TextDecoder('utf-8', { fatal: true }).decode(await readme.arrayBuffer())
        : ''
      const { examples: parsed, skipped } = scanReadme(source, name)
      const examples = parsed.map(({ example }) => ({ ...example, readme: true }))
      if (readme && !examples.length)
        throw Error(
          skipped.length
            ? 'Line ' + skipped[0].line + '. ' + skipped[0].reason
            : 'No supported examples found. Check the command name or omit the README.',
        )
      for (const e of examples) checkInput(e.input, e.args)
      await getModule(wasm, controller.signal)
      if (controller.signal.aborted) return
      add({
        id: 'local-' + Date.now(),
        name,
        command: name,
        local: wasm,
        localReadme: readme && validFilename(readme.name) ? readme.name : undefined,
        inputFile: fileName || undefined,
        description:
          'Local WASI command · ' + wasm.name + (skipped.length ? ' · ' + skipped.length + ' skipped' : ''),
        runtime: 'wasi',
        inputLang: 'text',
        outputLang: 'text',
        examples: examples.length ? examples : [{ title: 'Blank input', input: '', args: '' }],
      })
    } catch (e) {
      if (controller.signal.aborted) return
      setError(
        e instanceof Error && e.name === 'CompileError'
          ? 'Invalid WebAssembly module. Choose a WASI Preview 1 command.'
          : e instanceof Error
            ? e.message
            : String(e),
      )
    } finally {
      setBusy(false)
    }
  }
  if (kind === 'add')
    return (
      <Modal title="Add a local tool" close={close}>
        <p>
          Open a trusted WASI Preview 1 command from your computer. It stays in this tab until you reload.
          TryGit starts a local command only when you press Run.
        </p>
        <fieldset disabled={busy}>
          <label>
            WebAssembly module
            <input
              type="file"
              accept=".wasm,application/wasm"
              onChange={(e) => {
                const f = e.target.files?.[0]
                setWasm(f)
                setName(f?.name.replace(/\.wasm$/i, '') ?? '')
                setError('')
              }}
            />
          </label>
          <label>
            Command name
            <input placeholder="mytool" value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <label>
            README with examples (optional)
            <input type="file" accept=".md,.txt" onChange={(e) => setReadme(e.target.files?.[0])} />
          </label>
          <details>
            <summary>Read input as a file</summary>
            <label>
              Virtual file name
              <input placeholder="data.txt" value={fileName} onChange={(e) => setFileName(e.target.value)} />
            </label>
            <p>
              Pass this name in your command arguments to read the input as a file. Leave it blank for
              standard input only.
            </p>
          </details>
        </fieldset>
        <p>
          Use fenced shell examples in your README. TryGit parses literal arguments without starting a shell.
        </p>
        {error && (
          <p role="alert" className="red">
            {error}
          </p>
        )}
        <button className="primary" disabled={busy || !wasm} onClick={load}>
          <FileCode2 />
          {busy ? 'Checking…' : 'Open playground'}
        </button>
      </Modal>
    )
  if (kind === 'share') {
    const badge =
      '[![Try ' +
      tool.name +
      ' in your browser](' +
      new URL('badge.svg', document.baseURI).href +
      ')](' +
      link +
      ')'
    return (
      <Modal title="Share this example" close={close}>
        <p>
          This link opens the original {tool.name} example. Your edits and uploaded files stay on this device.
        </p>
        <label>
          Example link
          <input readOnly onFocus={(e) => e.target.select()} value={link} />
        </label>
        <button className="primary" onClick={() => copy(link, notify, 'Link copied')}>
          <Link2 />
          Copy link
        </button>
        <hr />
        <h3>README badge</h3>
        <p>Use the link from your public deployment when adding this badge to a repository.</p>
        <img src={badgeImage} alt="Try in browser" />
        <pre>{badge}</pre>
        <button className="secondary" onClick={() => copy(badge, notify, 'Badge Markdown copied')}>
          <Copy />
          Copy Markdown
        </button>
      </Modal>
    )
  }
  if (kind === 'keys')
    return (
      <Modal title="Keyboard shortcuts" close={close}>
        {[
          ['Run command', shortcut + ' Enter'],
          ['Find in editor', shortcut + ' F'],
          ['Search tools', shortcut + ' K'],
          ['Close dialog or restore editor', 'Esc'],
          ['Move focus out of the editor', 'Esc, Tab'],
        ].map(([label, key]) => (
          <div className="key-row" key={key}>
            {label}
            <kbd>{key}</kbd>
          </div>
        ))}
      </Modal>
    )
  const guide = guideFor(tool)
  return (
    <Modal title="TryGit docs" close={close}>
      <div className="tabbar">
        {['Playground', 'Publish'].map((t) => (
          <button
            key={t}
            aria-pressed={tab === t}
            className={tab === t ? 'active' : ''}
            onClick={() => setTab(t)}
          >
            {t}
          </button>
        ))}
      </div>
      {tab === 'Playground' ? (
        <>
          <h3>
            <BookOpen />
            Using the playground
          </h3>
          {!portable && repository && (
            <p>
              <a href={'https://github.com/' + repository} target="_blank" rel="noreferrer">
                View {repository} on GitHub
              </a>
            </p>
          )}
          <p>
            Choose a tool and example. Edit the command arguments or input, then press{' '}
            <kbd>{shortcut} Enter</kbd> to run. Drop a UTF-8 text file up to 1 MiB onto Input. Download or
            copy the result from Output. The question mark next to Run opens suggested arguments for the
            selected tool.
          </p>
          <p>
            Put expressions containing spaces or pipes in single quotes. The command accepts literal
            arguments. It does not start a shell.
          </p>
          <h3>Using {tool.name}</h3>
          <p>{guide.hint}</p>
          <details>
            <summary>Example commands for {tool.command}</summary>
            <ul>
              {guide.examples.slice(0, 12).map(([args, title], i) => (
                <li key={i}>
                  {title}
                  <pre>
                    {tool.command}
                    {args ? ' ' + args : ''}
                  </pre>
                </li>
              ))}
            </ul>
          </details>
          {portable && <p>This offline file includes the catalog and fonts. No connection is required.</p>}
          <h3>Keyboard shortcuts</h3>
          <p>
            <kbd>{shortcut} K</kbd> searches tools. <kbd>{shortcut} F</kbd> searches the focused editor. Press
            Escape then Tab to leave the input editor.
          </p>
          <h3>Privacy and limits</h3>
          <p>
            TryGit loads tools on demand and runs them locally. Edits stay in this tab until you reset the
            example, reload, or close the page.{' '}
            {!portable && !tool.local && 'Share links open the original examples. '}Output is limited to 2 MiB
            per stream. Each command can run for 15 seconds after loading. Only run trusted tools and inputs.
            Large computations can still use significant memory.
          </p>
        </>
      ) : (
        <>
          <h3>
            <Check />
            Create a playground
          </h3>
          <p>
            Use Node.js 22.13 or later. In the TryGit source directory, install dependencies and build the
            example site.
          </p>
          <pre>
            {
              'git clone https://github.com/aamirHafeez/TryGit.git\ncd TryGit\nnpm ci\nnpm run build\nnpm run preview'
            }
          </pre>
          <p>
            To build your own site, run these commands from your project with the path to the TryGit checkout.
          </p>
          <pre>
            {'node /path/to/trygit/cli/trygit.mjs init --id mytool --wasm mytool.wasm --readme README.md'}
          </pre>
          <p>
            This creates <code>trygit.json</code>. Include a shell block like this in your README.
          </p>
          <pre>{"```sh\n$ echo 'hello' | mytool\nHELLO\n```"}</pre>
          <pre>
            {
              'node /path/to/trygit/cli/trygit.mjs verify\nnode /path/to/trygit/cli/trygit.mjs build --portable'
            }
          </pre>
          <p>
            Use <code>--go .</code> for a Go package or <code>--rust mytool</code> for a Cargo binary when
            initializing. The optional portable build includes a self-contained offline HTML file.
          </p>
          <p>
            Publish <code>dist/</code> on GitHub Pages. The source includes an Action, a release workflow, and
            instructions for building Go and Rust commands. Open the deployed site and choose Share to copy
            your badge.{' '}
            {!portable && (
              <a
                href="https://github.com/aamirHafeez/TryGit/blob/main/docs/maintainers.md"
                target="_blank"
                rel="noreferrer"
              >
                Read the maintainer guide
              </a>
            )}
          </p>
        </>
      )}
      {offline && (
        <a className="secondary" href={offline} download>
          <Download />
          Download offline edition
        </a>
      )}
      {portable && (
        <button
          className="secondary"
          onClick={() =>
            download(
              JSON.parse(document.getElementById('trygit-notices')!.textContent!),
              'trygit-licenses.txt',
            )
          }
        >
          <Download />
          Download license notices
        </button>
      )}
      {source && (
        <a className="secondary" href={source} download>
          <Download />
          Download source
        </a>
      )}
    </Modal>
  )
}
