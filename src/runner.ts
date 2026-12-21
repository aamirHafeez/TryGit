import { respond } from './worker'
import { runAdapter } from './adapters.mjs'

async function sqlAsset() {
  if (!import.meta.env.TRYGIT_SQLJS) throw Error('This catalog does not include SQLite.')
  const { default: url } = await import('sql.js/dist/sql-wasm.wasm?url')
  return new URL(url, self.location.href).href
}
respond((job, started) => runAdapter(job.runtime, job.input, job.argv, sqlAsset, started))
