import { ToolLoadError } from './assets.mjs'
import type { Job, WorkerEvent } from './model'

type Execution = { output: string; code: number; stderr: string; language?: string }
export function respond(execute: (job: Job, started: () => void) => Promise<Execution>) {
  self.onmessage = async ({ data }: MessageEvent<Job>) => {
    let start = performance.now()
    const started = () => {
      start = performance.now()
      self.postMessage({ type: 'running' } satisfies WorkerEvent)
    }
    let result
    try {
      result = await execute(data, started)
    } catch (error) {
      if (error instanceof ToolLoadError) {
        self.postMessage({ type: 'unavailable', message: error.message } satisfies WorkerEvent)
        return
      }
      const stderr = error instanceof Error ? error.message : String(error)
      result = { code: 1, stderr: stderr.slice(0, 8192), output: '' }
    }
    self.postMessage({ type: 'done', result: { ...result, ms: Math.round(performance.now() - start) } })
  }
}
