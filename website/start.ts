import type { Tool } from '../src/model'
import { WorkerSlot } from '../src/useRunner'
import './scan'

declare const __DEMO__: Tool
const tool = __DEMO__
const sample = tool.examples[0]
const get = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const form = get<HTMLFormElement>('demo')
const filter = get<HTMLSelectElement>('threshold')
const run = get<HTMLButtonElement>('run')
const status = get('status')
const output = get('output')
const tip = get('tip')
const initialTip = tip.cloneNode(true) as HTMLSpanElement
const slot = new WorkerSlot()
let busy = false

function setBusy(value: boolean) {
  busy = value
  run.disabled = value
  filter.disabled = value
  form.setAttribute('aria-busy', String(value))
}
function show(message: string, label: string, kind = '') {
  output.textContent = message
  status.textContent = label
  status.dataset.kind = kind
}
function refresh() {
  if (filter.value === '2') {
    tip.replaceChildren(...initialTip.cloneNode(true).childNodes)
    show(sample.expected!, 'From the README')
  } else {
    tip.textContent = 'Press Run to check the new result.'
    show('—', 'Run to compare')
  }
}
get('reset').addEventListener('click', () => {
  slot.reset()
  setBusy(false)
  filter.value = '2'
  refresh()
  filter.focus()
})
filter.addEventListener('change', refresh)
form.addEventListener('submit', (event) => {
  event.preventDefault()
  if (busy || !/^[0-5]$/.test(filter.value)) return
  setBusy(true)
  const args = sample.args.replace('> 2', '> ' + filter.value)
  void slot.run(tool, { input: sample.input, args }, (state) => {
    if (state.phase !== 'idle') {
      show('…', state.phase === 'loading' ? 'Loading gojq…' : 'Running locally…')
      return
    }
    setBusy(false)
    if (!state.result || state.result.code !== 0) {
      tip.textContent = 'Check your connection and try again.'
      show('—', 'Could not run', 'error')
      return
    }
    const value = state.result.output.trimEnd()
    const match = value === sample.expected
    tip.textContent =
      filter.value === '2' ? 'Try 3 to see a different result.' : 'Reset to the original command.'
    show(value, match ? 'Matches README' : 'README says ' + sample.expected, match ? 'pass' : 'different')
  })
})
form.hidden = false
tip.hidden = false
get('fallback').hidden = true
window.addEventListener('pagehide', () => {
  slot.reset()
  if (busy) {
    setBusy(false)
    refresh()
  }
})

const modal = get<HTMLDialogElement>('tour')
const video = get<HTMLVideoElement>('clip')
const watch = get('watch')
watch.addEventListener('click', (event) => {
  if (!modal.showModal || event.ctrlKey || event.metaKey || event.shiftKey) return
  event.preventDefault()
  watch.focus({ preventScroll: true })
  modal.showModal()
  video.play().catch(() => {})
})
modal.addEventListener('close', () => video.pause())
modal.addEventListener('click', (e) => {
  if (e.target === modal) modal.close()
})
get('close').addEventListener('click', () => modal.close())
const share = get<HTMLButtonElement>('copy')
const live = get('copied')
share.hidden = false
let timer: number
share.addEventListener('click', async () => {
  const url = document.querySelector<HTMLLinkElement>('link[rel=canonical]')!.href
  try {
    await navigator.clipboard.writeText(url)
    live.textContent = 'Link copied'
    window.clearTimeout(timer)
    timer = window.setTimeout(() => (live.textContent = ''), 3500)
  } catch {
    const field = get<HTMLInputElement>('url')
    field.hidden = false
    field.value = url
    field.select()
    live.textContent = 'Copy this link'
  }
})
