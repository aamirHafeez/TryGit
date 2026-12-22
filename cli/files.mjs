import { readFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { normalizeLines } from '../src/limits.mjs'

export const root = dirname(dirname(fileURLToPath(import.meta.url)))
export const utf8 = async (path) =>
  normalizeLines(new TextDecoder('utf-8', { fatal: true }).decode(await readFile(path)))
