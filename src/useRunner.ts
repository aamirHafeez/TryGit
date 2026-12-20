import { useCallback, useEffect, useState } from 'react'
import type { Job, Tool, Query, RunState, WorkerEvent, Draft } from './model'
import { checkInput, runTimeout, loadTimeout } from './limits.mjs'
import { argumentsOf } from '../cli/examples.mjs'
import { getModule } from './modules'

// A static catalog of only WASI tools can omit every JavaScript adapter. Local
// tools added in the interface always use the WASI worker.
async function jsWorker() {
  if (import.meta.env.TRYGIT_WASI_ONLY) throw Error('This site includes only WASI tools.')
  return import.meta.env.TRYGIT_EMBED_WORKER
    ? import('./runner.ts?worker&inline')
    : import('./runner.ts?worker')
}

// A single execution slot belongs to one playground. Retain a worker across runs
// and preset changes. Switching runtime families releases the previous heap.
export class WorkerSlot {
  private worker?: Worker
  private kind?: Tool['runtime']
  private pending?: AbortController
  reset() {
    this.pending?.abort()
    this.pending = undefined
    this.worker?.terminate()
    this.worker = undefined
  }
  stop() {
    if (this.pending) this.reset()
  }
  async run(tool: Tool, query: Query, update: (state: RunState) => void) {
    if (this.pending || this.kind !== tool.runtime) this.reset()
    this.kind = tool.runtime
    const controller = new AbortController()
    const { signal } = controller
    this.pending = controller
    let timer: number
    const fail = (message: string) => {
      if (signal.aborted || this.pending !== controller) return
      this.reset()
      update({ query, phase: 'idle', result: { code: -1, ms: 0, output: '', stderr: message } })
    }
    signal.addEventListener('abort', () => clearTimeout(timer), { once: true })
    timer = window.setTimeout(
      () => fail('Loading timed out. Check your connection and run again.'),
      loadTimeout,
    )
    try {
      if (typeof Worker === 'undefined')
        throw Error('This browser cannot start a Web Worker. Try an up-to-date browser with workers enabled.')
      checkInput(query.input, query.args)
      const argv = argumentsOf(query.args)
      update({ query, phase: 'loading' })
      const isWasi = tool.runtime === 'wasi'
      const [module, workerClass] = await Promise.all([
        isWasi ? getModule(tool.local ?? tool.wasm!, signal, tool.wasmBytes) : undefined,
        this.worker ? undefined : isWasi ? import('./wasiWorker.ts?worker&inline') : jsWorker(),
      ])
      if (signal.aborted) return
      const target = (this.worker ??= new workerClass!.default({ name: 'TryGit ' + tool.name }))
      target.onmessage = ({ data }: MessageEvent<WorkerEvent>) => {
        if (signal.aborted || this.pending !== controller) return
        clearTimeout(timer)
        if (data.type === 'unavailable') return fail(data.message)
        if (data.type === 'running') {
          timer = window.setTimeout(
            () => fail('Stopped after 15 seconds of execution. Try a smaller input.'),
            runTimeout,
          )
          update({ query, phase: 'running' })
          return
        }
        this.pending = undefined
        // Keep the worker, not the user's previous input or the React state updater.
        target.onmessage = null
        target.onerror = null
        target.onmessageerror = null
        update({ query, phase: 'idle', result: data.result })
      }
      target.onerror = () => fail('Could not start this tool. Reload to refresh the application files.')
      target.onmessageerror = () => fail('Your browser could not read this tool’s output.')
      const job: Job = {
        input: query.input,
        argv,
        runtime: tool.runtime,
        command: tool.command,
        inputFile: tool.inputFile,
        module,
      }
      target.postMessage(job)
    } catch (error) {
      if (signal.aborted) return
      const message = error instanceof Error ? error.message : String(error)
      fail(
        /failed to fetch|networkerror|\bload failed\b|loading chunk/i.test(message)
          ? 'Tool files are unavailable. Check your connection or open the offline edition.'
          : message,
      )
    }
  }
}

export function useRunner(tool: Tool, slot: WorkerSlot, initial?: Draft) {
  const [state, update] = useState<RunState>(() => ({
    phase: 'idle',
    result: initial?.result,
    query: initial?.result ? initial : undefined,
  }))
  const run = useCallback((query: Query) => slot.run(tool, query, update), [slot, tool])
  const clear = useCallback(() => {
    slot.stop()
    update({ phase: 'idle' })
  }, [slot])
  function stop() {
    slot.stop()
    update((s) => ({
      ...s,
      phase: 'idle',
      result: { code: -1, ms: 0, output: '', stderr: 'Stopped by user.' },
    }))
  }
  useEffect(() => () => slot.stop(), [slot])
  return { ...state, run, clear, stop }
}
