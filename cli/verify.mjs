import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'
import { argumentsOf } from './examples.mjs'
import { runWasi } from '../src/wasi.mjs'
import { runAdapter } from '../src/adapters.mjs'
import { runTimeout, normalizedOutput } from '../src/limits.mjs'

if (!isMainThread && workerData?.verify) {
  const { tool, bytes } = workerData
  const module = bytes ? await WebAssembly.compile(bytes) : undefined
  for (const item of tool.examples) {
    const argv = argumentsOf(item.args)
    let result
    try {
      result = module
        ? await runWasi(module, [tool.command, ...argv], item.input, tool.inputFile)
        : await runAdapter(tool.runtime, item.input, argv)
    } catch (error) {
      throw Error(item.title + ': ' + error.message)
    }
    if (result.code !== 0)
      throw Error(item.title + ' failed (exit ' + result.code + '): ' + result.stderr.slice(0, 300))
    if (item.expected !== undefined && normalizedOutput(result.output) !== item.expected) {
      const actual = normalizedOutput(result.output).split('\n')
      const expected = item.expected.split('\n')
      let index = 0
      while (index < actual.length && expected[index] === actual[index]) index++
      throw Error(item.title + ' disagrees with the documented output at line ' + (index + 1) + '.')
    }
    parentPort.postMessage({ title: item.title, compared: item.expected !== undefined })
  }
}

// Verify every preset. Only compare stdout when the author supplied a reference.
export async function verify({ tools, files }) {
  let count = 0,
    compared = 0
  for (const tool of tools) {
    await new Promise((resolve, reject) => {
      const worker = new Worker(new URL(import.meta.url), {
        workerData: { verify: true, tool, bytes: files.get(tool.wasm) },
      })
      let completed = 0
      const timeout = setTimeout(() => {
        reject(Error(tool.name + ' timed out in example ' + (completed + 1) + '.'))
        worker.terminate()
      }, runTimeout)
      worker.on('message', (message) => {
        count++
        completed++
        if (message.compared) compared++
        console.log('✓ ' + tool.name + ' · ' + message.title + (message.compared ? ' · matched' : ''))
        timeout.refresh()
      })
      worker.on('error', (error) => reject(Error(tool.name + ': ' + error.message)))
      worker.on('exit', (code) => {
        clearTimeout(timeout)
        if (code || completed !== tool.examples.length)
          reject(Error(tool.name + ' stopped before finishing verification.'))
        else resolve()
      })
    })
  }
  if (!count) throw Error('No examples were found.')
  const examples = count === 1 ? 'example' : 'examples'
  const outputs = compared === 1 ? 'output' : 'outputs'
  console.log(`Ran ${count} ${examples}. Matched ${compared} documented ${outputs}.`)
  return { count, compared }
}
