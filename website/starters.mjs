import { readFileSync } from 'node:fs'
import { zipSync, strToU8 } from 'fflate'
import { createHash } from 'node:crypto'

const read = (name) => readFileSync(new URL(name, import.meta.url), 'utf8')
const json = (value) => JSON.stringify(value, null, 2) + '\n'
const templates = {
  go: {
    command: 'upper',
    files: ['go.mod', 'main.go'],
    LANG: 'Go',
    COMPILER: 'Go 1.22 or newer',
    BEFORE: 'HELLO, WORLD',
    AFTER: 'HELLO',
    BUILD: 'Go package path',
    NOTE: 'Use a package path relative to the config file.',
    setup: `- uses: actions/setup-go@924ae3a1cded613372ab5595356fb5720e22ba16 # v6
        with:
          go-version: stable
          cache: false`,
  },
  rust: {
    command: 'words',
    files: ['Cargo.toml', 'Cargo.lock', 'src/main.rs'],
    LANG: 'Rust',
    COMPILER: 'stable Rust. Run `rustup target add wasm32-wasip1` once',
    BEFORE: '4',
    AFTER: '5',
    BUILD: 'Cargo binary name',
    NOTE: 'Commit `Cargo.lock`. Remove `inputFile` if your command only uses standard input.',
    setup: `- name: Enable WASI for Rust
        run: rustup target add wasm32-wasip1`,
  },
}

// Keep a strict allowlist. In particular, never put local build directories in a download.
export function buildStarters() {
  const downloads = {}
  const sums = []
  for (const [language, spec] of Object.entries(templates)) {
    const name = 'trygit-' + language + '-starter'
    const project = (path) => read('../examples/' + spec.command + '/' + path)
    const config = JSON.parse(project('trygit.json'))
    config.$schema = './node_modules/trygit-playground/trygit.schema.json'
    const manifest = JSON.parse(read('starter/package.json'))
    const lock = JSON.parse(read('starter/package-lock.json'))
    manifest.name = lock.name = lock.packages[''].name = name
    let readme = project('README.md').split('\n## Build')[0].trim()
    if (language === 'rust')
      readme = readme.replace(
        'create `notes.txt` containing `one two three` before running the second example.',
        'use the included `notes.txt` with those same three words.',
      )
    const guide = read('starter/guide.md').replace(/STARTER_([A-Z]+)/g, (_, key) => {
      if (!Object.hasOwn(spec, key)) throw Error('Unknown starter field ' + key)
      return spec[key]
    })
    const sources = {
      'README.md': readme + '\n\n' + guide,
      LICENSE: read('../LICENSE'),
      '.github/workflows/pages.yml': read('starter/pages.yml').replace('# TOOLCHAIN', spec.setup),
      '.gitignore': 'node_modules/\ndist/\ntarget/\n.env\n.env.*\n*.log\n.DS_Store\n',
      'trygit.json': json(config),
      'package.json': json(manifest),
      'package-lock.json': json(lock),
    }
    for (const file of spec.files) sources[file] = project(file)
    if (language === 'rust') sources['notes.txt'] = 'one two three\n'
    const entries = Object.fromEntries(
      Object.keys(sources)
        .sort()
        .map((key) => [name + '/' + key, strToU8(sources[key])]),
    )
    const path = name + '.zip'
    const bytes = zipSync(entries, { level: 9, mtime: new Date(2026, 11, 20) })
    downloads[path] = bytes
    sums.push(createHash('sha256').update(bytes).digest('hex') + '  ' + path)
  }
  downloads['SHA256SUMS.txt'] = sums.join('\n') + '\n'
  return downloads
}
