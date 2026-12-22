// Shared by the CLI initializer, browser README checker and catalog validator.
// Keep project creation separate from compilation and filesystem access.
import { validFilename } from '../src/limits.mjs'

export const idPattern = /^[a-z0-9][a-z0-9_-]{0,49}$/
export const isRepository = (v) => typeof v === 'string' && /^[\w-]+\/(?!\.{1,2}$)[\w.-]+$/.test(v)
export const isGoPackage = (pkg) =>
  typeof pkg === 'string' && /^(\.|\.\/[a-zA-Z0-9_./-]+)$/.test(pkg) && !pkg.split('/').includes('..')
export const isCargoBin = (bin) => typeof bin === 'string' && /^[a-zA-Z0-9_][\w-]*$/.test(bin)

/** @param {{id?: string, readme?: string, heading?: string, inputFile?: string, repo?: string}} options */
export function initialTool(command, source, options) {
  let { id, readme, heading, inputFile, repo } = options
  id ??=
    command
      ?.toLowerCase()
      .replaceAll('.', '-')
      .replace(/^[-_]+/, '')
      .slice(0, 50) || 'mytool'
  if (!idPattern.test(id))
    throw Error('Use a lowercase tool id with 1–50 letters, numbers, dashes or underscores.')
  if (source?.cargoBin && !isCargoBin(source.cargoBin))
    throw Error('Use a Cargo binary name without dots or leading dashes.')
  if (inputFile && (!validFilename(inputFile) || source?.runtime))
    throw Error('Use a simple input file name with a WASI command.')
  return {
    id,
    command: command && command !== id ? command : undefined,
    description: 'Run ' + (command ?? id) + ' in your browser.',
    repo,
    ...(source ?? { wasm: id + '.wasm' }),
    inputFile,
    readme,
    heading,
    examples: readme
      ? undefined
      : [{ title: 'Basic usage', args: inputFile ?? '', input: 'Hello, world!\n' }],
  }
}
