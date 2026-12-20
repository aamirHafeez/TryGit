import { respond } from './worker'
import { runAdapter } from './adapters.mjs'

async function sqlAsset() {
  const { default: url } = await import('sql.js/dist/sql-wasm.wasm?url')
  return new URL(url, self.location.href).href
}
respond((job, started) => runAdapter(job.runtime, job.input, job.argv, sqlAsset, started))
