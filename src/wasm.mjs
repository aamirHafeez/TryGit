// Only inspect declared imports and exports. Loading a local module must not execute it.
export function validateModule(module) {
  const exports = WebAssembly.Module.exports(module)
  for (const [name, kind] of [
    ['_start', 'function'],
    ['memory', 'memory'],
  ]) {
    if (!exports.some((e) => e.name === name && e.kind === kind)) {
      throw Error('Missing WASI export ' + name + '. Choose a WASI Preview 1 command.')
    }
  }
  for (const imp of WebAssembly.Module.imports(module)) {
    if (imp.module !== 'wasi_snapshot_preview1' || imp.kind !== 'function') {
      throw Error('Unsupported import ' + imp.module + '.' + imp.name + '. Use a WASI Preview 1 build.')
    }
  }
  return module
}
