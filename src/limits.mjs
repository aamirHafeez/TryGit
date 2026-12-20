// Shared by browser imports, CLI validation, verification and the worker.
export const MiB = 1024 * 1024
export const inputLimit = MiB
export const outputLimit = 2 * MiB
export const moduleLimit = 64 * MiB
export const argsLimit = 64 * 1024
export const runTimeout = 15_000
export const loadTimeout = 60_000
export const encoder = new TextEncoder()
export const byteLength = (value) => encoder.encode(value).length
export function checkInput(input, args) {
  if (typeof input !== 'string' || typeof args !== 'string') throw Error('Input and arguments must be text.')
  if (input.length > inputLimit || byteLength(input) > inputLimit)
    throw Error('Input exceeds 1 MiB. Use a smaller UTF-8 text file.')
  if (args.length > argsLimit || byteLength(args) > argsLimit)
    throw Error('Arguments exceed 64 KiB. Use the input editor for large data.')
  if (args.includes('\0')) throw Error('Command arguments cannot contain a null character.')
}

export function checkOutput(output) {
  if (output.length > outputLimit || byteLength(output) > outputLimit)
    throw Error('Output exceeded 2 MiB. Try a smaller input or filter.')
  return output
}

export const normalizeLines = (text) => text.replace(/\r\n?/g, '\n')
export const normalizedOutput = (text) => normalizeLines(text).replace(/\n$/, '')
export const validFilename = (name) =>
  typeof name === 'string' && /^[\w.-]{1,128}$/.test(name) && name !== '.' && name !== '..'
