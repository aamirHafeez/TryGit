import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal, flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { MarkGithubIcon } from '@primer/octicons-react'
import {
  ArrowUpRight,
  BookOpen,
  ChevronRight,
  Download,
  Keyboard,
  Menu,
  Moon,
  Plus,
  Search,
  Sun,
  X,
  Box,
  PanelLeft,
} from 'lucide-react'
import { ToolIcon } from './Icons'
import { IconButton, Surface, shortcut, portable, openDialog } from './common'
import { Dialogs, type DialogKind } from './Dialogs'
import { Playground } from './Playground'
import { WorkerSlot } from './useRunner'
import { forgetModule } from './modules'
import type { Drafts, Tool } from './model'
import logo from './logo.svg?inline'
import './styles.css'

const smallScreen = window.matchMedia('(max-width: 840px)')
const systemDark = window.matchMedia('(prefers-color-scheme: dark)')
const initialTheme = () => {
  try {
    const theme = localStorage.getItem('trygit:theme')
    if (theme === 'dark' || theme === 'light') return theme === 'dark'
  } catch {}
  return systemDark.matches
}
function App({ initial, repository }: { initial: Tool[]; repository?: string }) {
  const [tools, setTools] = useState(initial)
  const [drafts] = useState<Drafts>(() => new Map())
  const [slot] = useState(() => new WorkerSlot())
  const [route, navigate] = useState(location.hash)
  const [query, filter] = useState('')
  const [dark, setDark] = useState(initialTheme)
  const [dialog, open] = useState<DialogKind | null>(null)
  const [drawer, setDrawer] = useState(false)
  const [compact, setCompact] = useState(smallScreen.matches)
  const [collapsed, setCollapsed] = useState(initial.length === 1)
  const [toast, setToast] = useState('')
  const search = useRef<HTMLInputElement>(null)
  const menu = useRef<HTMLButtonElement>(null)
  const lastIndex = useRef(new Map<string, number>())
  const noticeTimer = useRef<number | undefined>(undefined)
  const [id, num] = route.slice(1).split('/')
  const tool = tools.find((t) => t.id === id) ?? tools[0]
  const index =
    tool.id === id && Number.isInteger(+num) && +num >= 0 && +num < tool.examples.length ? +num : 0
  const visible = useMemo(() => {
    const text = query.trim().toLowerCase()
    return tools
      .map((tool) => {
        const nameMatch = [tool.name, tool.command, tool.repo].some((v) => v?.toLowerCase().includes(text))
        const preset = nameMatch ? -1 : tool.examples.findIndex((e) => e.title.toLowerCase().includes(text))
        const detailMatch = [tool.description, tool.inputLang, tool.outputLang].some((v) =>
          v.toLowerCase().includes(text),
        )
        return {
          tool,
          preset: preset < 0 ? undefined : preset,
          rank: nameMatch ? 0 : preset >= 0 ? 1 : detailMatch ? 2 : 3,
        }
      })
      .filter((match) => match.rank < 3)
      .sort((a, b) => a.rank - b.rank)
  }, [tools, query])
  const source = import.meta.env.VITE_SOURCE_ZIP
  function notify(message: string) {
    setToast(message)
    clearTimeout(noticeTimer.current)
    noticeTimer.current = window.setTimeout(() => setToast(''), 2600)
  }
  function closeDrawer() {
    setDrawer(false)
    filter('')
    if (compact) menu.current?.focus()
  }
  function choose(id: string, i = lastIndex.current.get(id) ?? 0) {
    location.hash = id + '/' + i
    navigate(location.hash)
    closeDrawer()
  }
  function chooseMatch({ tool, preset }: (typeof visible)[number]) {
    choose(tool.id, preset)
    if (query.trim())
      requestAnimationFrame(() => document.querySelector<HTMLTextAreaElement>('.arguments textarea')?.focus())
  }
  function remove() {
    if (!tool.local) return
    forgetModule(tool)
    for (const key of drafts.keys()) if (key.startsWith(tool.id + '/')) drafts.delete(key)
    lastIndex.current.delete(tool.id)
    setTools((prev) => prev.filter((t) => t !== tool))
    choose(initial[0].id)
    notify('Local tool removed')
  }
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light'
  }, [dark])
  useEffect(() => {
    document.title = tool.name + ' · TryGit'
    lastIndex.current.set(tool.id, index)
  }, [tool, index])
  useEffect(() => {
    const sync = () => navigate(location.hash)
    function key(e: KeyboardEvent) {
      if (e.isComposing || document.querySelector('dialog[open]')) return
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        flushSync(() => {
          setCollapsed(false)
          if (smallScreen.matches) setDrawer(true)
        })
        search.current?.focus()
        search.current?.select()
      }
      if (e.key === 'Escape') filter('')
    }
    function resize() {
      setCompact(smallScreen.matches)
      setDrawer(false)
    }
    // Block unintended file navigation outside the drop zone.
    function ignoreFile(e: DragEvent) {
      if (Array.from(e.dataTransfer?.types ?? []).includes('Files')) e.preventDefault()
    }
    window.addEventListener('dragover', ignoreFile)
    window.addEventListener('drop', ignoreFile)
    window.addEventListener('hashchange', sync)
    window.addEventListener('keydown', key)
    smallScreen.addEventListener('change', resize)
    return () => {
      window.removeEventListener('dragover', ignoreFile)
      window.removeEventListener('drop', ignoreFile)
      window.removeEventListener('hashchange', sync)
      window.removeEventListener('keydown', key)
      smallScreen.removeEventListener('change', resize)
      clearTimeout(noticeTimer.current)
      slot.reset()
    }
  }, [slot])
  const link = new URL(location.href)
  link.search = ''
  link.hash = tool.id + '/' + index
  const sidebar = (
    <aside aria-label="Tool library">
      <div className="mobile-title">
        Tools
        <IconButton label="Hide tools" onClick={closeDrawer}>
          <X />
        </IconButton>
      </div>
      <div className="search">
        <Search size={17} />
        <input
          ref={search}
          placeholder="Search tools"
          value={query}
          aria-label="Search tools"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          onChange={(e) => filter(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing && visible.length) chooseMatch(visible[0])
          }}
        />
        {query ? (
          <button
            aria-label="Clear search"
            onClick={() => {
              filter('')
              search.current?.focus()
            }}
          >
            <X size={15} />
          </button>
        ) : (
          <kbd>{shortcut} K</kbd>
        )}
      </div>
      <div className="list-title">
        Tools <span>{visible.length}</span>
      </div>
      <div className="tool-list">
        {visible.map((match) => {
          const { tool: t, preset } = match
          const active = t === tool && (preset === undefined || preset === index)
          return (
            <button
              key={t.id}
              className={'tool' + (active ? ' active' : '')}
              onClick={() => chooseMatch(match)}
              aria-current={active ? 'page' : undefined}
            >
              <span className="glyph" aria-hidden="true">
                <ToolIcon tool={t} />
              </span>
              <span>
                {t.name}
                {preset !== undefined && <span className="match-title">{t.examples[preset].title}</span>}
              </span>
              {t.local && <small>Local</small>}
              {active && <ChevronRight size={16} />}
            </button>
          )
        })}
        {!visible.length && (
          <p className="empty" role="status">
            No matching tools.{' '}
            <button
              onClick={() => {
                filter('')
                search.current?.focus()
              }}
            >
              Clear search
            </button>
          </p>
        )}
      </div>
      <div className="spacer" />
      <button
        className="publish"
        onClick={openDialog(() => {
          closeDrawer()
          open('publish')
        })}
      >
        <Box size={20} />
        <strong>For maintainers</strong>
        <p>Turn your CLI into a browser playground.</p>
        <span>
          Get started <ArrowUpRight size={15} />
        </span>
      </button>
      <button
        className="plain keys"
        onClick={openDialog(() => {
          closeDrawer()
          open('keys')
        })}
      >
        <Keyboard />
        Keyboard shortcuts
      </button>
    </aside>
  )
  return (
    <>
      <header>
        <div className="brand-block">
          <button
            className="mobile-menu icon-btn"
            ref={menu}
            aria-label="Show tools"
            aria-expanded={drawer}
            onClick={openDialog(() => setDrawer(true))}
          >
            <Menu />
          </button>
          <a className="brand" href={'#' + initial[0].id + '/0'}>
            <img src={logo} alt="" />
            TryGit
          </a>
          {portable && <small className="offline-edition">Offline</small>}
          <button
            className="collapse icon-btn"
            title="Toggle sidebar"
            aria-label="Toggle sidebar"
            aria-expanded={!collapsed}
            onClick={() => setCollapsed(!collapsed)}
          >
            <PanelLeft />
          </button>
        </div>
        <div className="spacer" />
        <nav aria-label="Playground controls">
          <button
            className="plain"
            title="Documentation"
            aria-label="Docs"
            onClick={openDialog(() => open('docs'))}
          >
            <BookOpen />
            <span>Docs</span>
          </button>
          {source && !portable && (
            <a href={source} className="plain source" download>
              <Download />
              <span>Source code</span>
            </a>
          )}
          {repository && !source && !portable && (
            <a
              className="plain source"
              href={'https://github.com/' + repository}
              target="_blank"
              rel="noreferrer"
              title={repository}
            >
              <MarkGithubIcon size={17} />
              <span>GitHub</span>
            </a>
          )}
          <i />
          <IconButton
            label={dark ? 'Light mode' : 'Dark mode'}
            onClick={() => {
              setDark(!dark)
              try {
                localStorage.setItem('trygit:theme', dark ? 'light' : 'dark')
              } catch {}
            }}
          >
            {dark ? <Sun /> : <Moon />}
          </IconButton>
          <button className="secondary add" onClick={openDialog(() => open('add'))}>
            <Plus />
            Add tool
          </button>
        </nav>
      </header>
      <div className={'app' + (collapsed ? ' collapsed' : '') + (drawer ? ' drawer' : '')}>
        {compact
          ? drawer && (
              <Surface title="Tools" close={closeDrawer} className="tool-drawer">
                {sidebar}
              </Surface>
            )
          : sidebar}
        <main>
          <Playground
            key={tool.id + '/' + index}
            tool={tool}
            index={index}
            select={(idx) => choose(tool.id, idx)}
            drafts={drafts}
            slot={slot}
            notify={notify}
            share={() => open('share')}
            remove={remove}
          />
        </main>
      </div>
      {dialog && (
        <Dialogs
          kind={dialog}
          repository={repository}
          close={() => open(null)}
          tool={tool}
          notify={notify}
          link={link.href}
          add={(t) => {
            setTools((prev) => [...prev, t])
            setCollapsed(false)
            choose(t.id)
            open(null)
          }}
        />
      )}
      {toast &&
        createPortal(
          <div role="status" className="toast">
            {toast}
          </div>,
          document.querySelector('dialog[open]') ?? document.body,
        )}
    </>
  )
}
const root = createRoot(document.getElementById('root')!)
async function load() {
  const embedded = document.getElementById('trygit-catalog')
  const catalog = embedded
    ? JSON.parse(embedded.textContent ?? '')
    : await (await fetch('./catalog.json')).json()
  if (!Array.isArray(catalog.tools) || !catalog.tools.length) throw Error('Empty catalog')
  root.render(<App initial={catalog.tools} repository={catalog.repository} />)
}
load().catch(() =>
  root.render(
    <div className="loading">
      <h1>TryGit</h1>
      <p>
        {location.protocol === 'file:'
          ? 'Open the single-file offline edition or serve the website over HTTP.'
          : 'Unable to load the tool catalog. Check your connection.'}
      </p>
      <button className="secondary" onClick={() => location.reload()}>
        Retry
      </button>
    </div>,
  ),
)
