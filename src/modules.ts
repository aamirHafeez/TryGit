import { validateModule } from './wasm.mjs'
import { moduleLimit } from './limits.mjs'
import type { Tool } from './model'

type Artifact = File | string
// Cache compiled code, never instances, command-line data or files from a guest.
const modules = new Map<Artifact, WebAssembly.Module>()
function remember(key: Artifact, module: WebAssembly.Module) {
  modules.delete(key)
  modules.set(key, module)
  if (modules.size > 3) modules.delete(modules.keys().next().value!)
  return module
}

async function download(url: string, signal?: AbortSignal) {
  const response = await fetch(new URL(url, document.baseURI), { signal })
  if (!response.ok)
    throw Error('Tool download failed (HTTP ' + response.status + '). Check your connection and retry.')
  return response
}

async function buffered(bytes: ArrayBuffer) {
  const raw = new Uint8Array(bytes)
  if (raw[0] !== 0x1f || raw[1] !== 0x8b) return WebAssembly.compile(raw)
  const { gunzipSync } = await import('fflate')
  return WebAssembly.compile(gunzipSync(raw))
}

// Static hosts can send compressed bytes or automatically remove gzip. Inspect
// the first byte, then compile in parallel with the rest of the download.
async function compileStream(response: Response) {
  if (
    !response.body ||
    typeof DecompressionStream !== 'function' ||
    typeof WebAssembly.compileStreaming !== 'function'
  )
    return buffered(await response.arrayBuffer())
  const reader = response.body.getReader()
  const first = await reader.read()
  if (first.done) throw Error('The tool file is empty. Check the build and retry.')
  const bytes = new ReadableStream<Uint8Array<ArrayBuffer>>({
    start(controller) {
      controller.enqueue(first.value)
    },
    async pull(controller) {
      const chunk = await reader.read()
      if (chunk.done) controller.close()
      else controller.enqueue(chunk.value)
    },
    cancel(reason) {
      return reader.cancel(reason)
    },
  })
  const stream = first.value[0] === 0x1f ? bytes.pipeThrough(new DecompressionStream('gzip')) : bytes
  return WebAssembly.compileStreaming(
    new Response(stream, { headers: { 'Content-Type': 'application/wasm' } }),
  )
}

async function compileCompact(url: string, size: number, signal?: AbortSignal) {
  // Load the decoder alongside the module, never on the path to a JS-only tool.
  const [buffer, { default: Decoder }] = await Promise.all([
    download(url, signal).then((r) => r.arrayBuffer()),
    import('./decoder.ts?worker&inline'),
  ])
  if (signal?.aborted) throw Error('Cancelled')
  if (new Uint8Array(buffer)[0] === 0) return WebAssembly.compile(buffer)
  const decoder = new Decoder({ name: 'TryGit decompression' })
  let cancel: () => void
  return new Promise<WebAssembly.Module>((resolve, reject) => {
    cancel = () => reject(Error('Cancelled'))
    signal?.addEventListener('abort', cancel, { once: true })
    decoder.onmessage = ({ data }) => (data.error ? reject(Error(data.error)) : resolve(data.module))
    decoder.onerror = () => reject(Error('Could not start the decompression worker.'))
    decoder.onmessageerror = () => reject(Error('The browser could not read the compiled tool.'))
    decoder.postMessage({ bytes: buffer, size }, [buffer])
  }).finally(() => {
    signal?.removeEventListener('abort', cancel)
    decoder.terminate()
  })
}

export async function getModule(key: Artifact, signal?: AbortSignal, size?: number) {
  if (typeof WebAssembly === 'undefined')
    throw Error('WebAssembly is unavailable. Enable WebAssembly or choose a JavaScript tool.')
  const cached = modules.get(key)
  if (cached) return remember(key, cached)
  let module: WebAssembly.Module
  if (typeof key === 'string') {
    module =
      import.meta.env.TRYGIT_ZSTD && size
        ? await compileCompact(key, size, signal)
        : await compileStream(await download(key, signal))
  } else {
    if (key.size > moduleLimit) throw Error('Choose a WASI module up to 64 MiB.')
    module = await WebAssembly.compile(await key.arrayBuffer())
  }
  if (signal?.aborted) throw Error('Cancelled')
  return remember(key, validateModule(module))
}

export function forgetModule(tool: Tool) {
  if (tool.local) modules.delete(tool.local)
}
