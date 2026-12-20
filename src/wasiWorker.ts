import { respond } from './worker'
import { runWasi } from './wasi.mjs'
respond(async (job, started) => {
  started()
  return runWasi(job.module, [job.command, ...job.argv], job.input, job.inputFile)
})
