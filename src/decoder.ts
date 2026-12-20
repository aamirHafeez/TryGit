// Optional Zstandard builds decode in a short-lived worker. Termination releases
// the decoder's WebAssembly heap and its scratch buffers before the command runs.
import { ZSTDDecoder } from 'zstddec'
import { moduleLimit } from './limits.mjs'

self.onmessage = async ({ data }: { data: { bytes: ArrayBuffer; size: number } }) => {
  try {
    if (!Number.isSafeInteger(data.size) || data.size < 1 || data.size > moduleLimit)
      throw Error('Invalid uncompressed size.')
    const decoder = new ZSTDDecoder()
    await decoder.init()
    const raw = decoder.decode(new Uint8Array(data.bytes), data.size)
    if (raw.byteLength !== data.size) throw Error('Incomplete command module.')
    const module = await WebAssembly.compile(raw as Uint8Array<ArrayBuffer>)
    self.postMessage({ module })
  } catch {
    self.postMessage({
      error: 'The compressed tool is incomplete or incompatible. Refresh the page and retry.',
    })
  }
}
