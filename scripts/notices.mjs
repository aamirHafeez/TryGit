import { readFile, readdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
// Vite emits the main bundle licenses. Include the separate worker graph and fonts here.
const dependencies = [
  '@fontsource-variable/inter',
  '@fontsource-variable/jetbrains-mono',
  '@bjorn3/browser_wasi_shim',
  'prettier',
  'fflate',
  'zstddec',
  'marked',
  'js-yaml',
  'sql.js',
  'terser',
  'acorn',
  ...['source-map', 'gen-mapping', 'resolve-uri', 'sourcemap-codec', 'trace-mapping'].map(
    (name) => '@jridgewell/' + name,
  ),
]
let text = 'Additional notices for browser workers and fonts\n'
for (const name of dependencies) {
  const dir = join('node_modules', name)
  const { version } = JSON.parse(await readFile(join(dir, 'package.json'), 'utf8'))
  const names = (await readdir(dir)).filter((n) => /license|notice/i.test(n)).sort()
  if (!names.length) throw Error('Missing license for ' + name)
  for (const filename of names) {
    text +=
      '\n' +
      name +
      ' ' +
      version +
      ' · ' +
      filename +
      '\n\n' +
      (await readFile(join(dir, filename), 'utf8')) +
      '\n'
  }
}
await writeFile('public/worker-notices.txt', text)
