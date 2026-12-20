import { WASI, File, OpenFile, ConsoleStdout, PreopenDirectory } from '@bjorn3/browser_wasi_shim'
import { byteLength, checkInput, encoder, outputLimit, validFilename } from './limits.mjs'

function stream() {
  let size = 0
  let content = ''
  const decoder = new TextDecoder()
  const fd = new ConsoleStdout((bytes) => {
    size += bytes.length
    if (size > outputLimit) throw Error('Output exceeded 2 MiB. Try a smaller input or filter.')
    content += decoder.decode(bytes, { stream: true })
  })
  return { fd, text: () => content + decoder.decode() }
}

// browser_wasi_shim 0.4.2 counts UTF-16 code units in args_sizes_get, but
// args_get writes UTF-8. Keep this adapter until upstream issue #109 is fixed.
export function createWasi(argv, input, inputFile) {
  if (inputFile !== undefined && !validFilename(inputFile)) throw Error('Use a simple input file name.')
  checkInput(input, argv.join(' '))
  const data = new File(encoder.encode(input), { readonly: true })
  const stdin = new OpenFile(data)
  const out = stream(),
    err = stream()
  // No host mounts. A file argument, if configured, sees the same bytes as stdin.
  const cwd = new PreopenDirectory('/', inputFile ? [[inputFile, data]] : [])
  const wasi = new WASI(argv, [], [stdin, out.fd, err.fd, cwd], { debug: false })
  const bytes = argv.reduce((total, arg) => total + byteLength(arg) + 1, 0)
  wasi.wasiImport.args_sizes_get = (argc, size) => {
    const buffer = new DataView(wasi.inst.exports.memory.buffer)
    buffer.setUint32(argc, argv.length, true)
    buffer.setUint32(size, bytes, true)
    return 0
  }
  return { wasi, out, err }
}

export async function runWasi(module, argv, input, inputFile) {
  const { wasi, out, err } = createWasi(argv, input, inputFile)
  const instance = await WebAssembly.instantiate(module, { wasi_snapshot_preview1: wasi.wasiImport })
  const code = wasi.start(instance)
  return { code, output: out.text(), stderr: err.text() }
}
