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
    let difference
    const text = normalizedOutput(result.output)
    if (item.expected !== undefined && text !== item.expected) {
      const actual = text.split('\n')
      const expected = item.expected.split('\n')
      let index = 0
      while (index < actual.length && expected[index] === actual[index]) index++
      // Report all mismatches in one pass without copying stdout into CI logs.
      difference = { line: index + 1, extra: index >= expected.length }
    }
    parentPort.postMessage({ title: item.title, compared: item.expected !== undefined, difference })
  }
}

// Verify every preset. Only compare stdout when the author supplied a reference.
export async function verify(
  { tools, files, locations = new Map(), skipped = [] },
  { strictReadme = false } = {},
) {
  if (strictReadme) {
    const problems = [...skipped]
    for (const [example, position] of locations) {
      if (example.expected === undefined)
        problems.push(
          position.file + ':' + position.line + ' · ' + example.title + ' needs documented output.',
        )
    }
    if (!locations.size) problems.push('Configure at least one readme with a shell transcript.')
    if (problems.length) throw Error('Incomplete README coverage.\n' + problems.join('\n'))
  }
  let count = 0,
    compared = 0
  const mismatches = []
  for (const tool of tools) {
    await new Promise((resolve, reject) => {
      const worker = new Worker(new URL(import.meta.url), {
        workerData: { verify: true, tool, bytes: files.get(tool.wasm) },
      })
      let completed = 0
      const current = () => locations.get(tool.examples[completed])
      const at = (position) => (position ? position.file + ':' + position.line + ' · ' : '')
      const timeout = setTimeout(() => {
        reject(Error(at(current()) + tool.name + ' timed out in example ' + (completed + 1) + '.'))
        worker.terminate()
      }, runTimeout)
      worker.on('message', (message) => {
        const position = current()
        count++
        completed++
        timeout.refresh()
        if (message.difference) {
          const { line, extra } = message.difference
          const source = position && !extra ? { ...position, line: position.outputLine + line - 1 } : position
          mismatches.push(
            at(source) +
              tool.name +
              ': ' +
              message.title +
              ' disagrees with the documented output at line ' +
              line +
              '.',
          )
          return
        }
        if (message.compared) compared++
        console.log(
          '✓ ' + tool.name + ' · ' + message.title + (message.compared ? ' · matched' : ' · run only'),
        )
      })
      worker.on('error', (error) =>
        reject(Error([...mismatches, at(current()) + tool.name + ': ' + error.message].join('\n'))),
      )
      worker.on('exit', (code) => {
        clearTimeout(timeout)
        if (code || completed !== tool.examples.length)
          reject(Error(tool.name + ' stopped before finishing verification.'))
        else resolve()
      })
    })
  }
  if (!count) throw Error('No examples were found.')
  if (mismatches.length)
    throw Error(mismatches.join('\n') + '\n' + mismatches.length + ' of ' + count + ' examples differed.')
  const examples = count === 1 ? 'example' : 'examples'
  const outputs = compared === 1 ? 'output' : 'outputs'
  console.log(`Ran ${count} ${examples}. Matched ${compared} documented ${outputs}.`)
  return { count, compared }
}
