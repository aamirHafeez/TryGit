import { loadAsset } from './assets.mjs'

// Prettier uses the plugin metadata to decide which parser handles a code block,
// HTML attribute, tagged template or other embedded document. Keep that decision
// in Prettier. The browser only downloads a parser when the formatter requests it.
const plugins = {
  babel: () => import('prettier/plugins/babel'),
  estree: () => import('prettier/plugins/estree'),
  typescript: () => import('prettier/plugins/typescript'),
  html: () => import('prettier/plugins/html'),
  css: () => import('prettier/plugins/postcss'),
  markdown: () => import('prettier/plugins/markdown'),
  yaml: () => import('prettier/plugins/yaml'),
  graphql: () => import('prettier/plugins/graphql'),
}

// Read names, languages and option defaults directly from the pinned plugins.
// Vite inlines this small index at build time. The Node verifier reads it once.
let metadata
export function describePlugins() {
  return (metadata ??= Promise.all(
    Object.entries(plugins).map(async ([name, load]) => {
      const { languages, options, parsers, printers } = await load()
      return {
        name,
        languages,
        options,
        parsers: Object.keys(parsers ?? {}),
        printers: Object.keys(printers ?? {}),
      }
    }),
  ))
}

async function prepare(parser) {
  const primary = parser === 'json' ? 'babel' : parser
  // Fetch the top-level parser and its printer alongside the formatter.
  const [prettier] = await loadAsset(
    Promise.all([
      import('./prettier.mjs'),
      plugins[primary](),
      primary === 'babel' || primary === 'typescript' ? plugins.estree() : undefined,
    ]),
  )
  return { prettier, manifest: prettier.formats ?? (await describePlugins()) }
}

export async function formatCode(input, { parser, args }, started) {
  const { prettier, manifest } = await prepare(parser)
  const loads = new Map()
  let loadError
  const lazy = (name, kind, keys) =>
    Object.fromEntries(
      keys.map((key) => [
        key,
        async () => {
          try {
            if (!loads.has(name)) loads.set(name, loadAsset(plugins[name]()))
            return (await loads.get(name))[kind][key]
          } catch (error) {
            // Prettier tolerates invalid embedded syntax. A failed download must still
            // be reported instead of returning a silently half-formatted document.
            loadError = error
            throw error
          }
        },
      ]),
    )
  const available = manifest.map(({ name, languages, options, parsers, printers }) => ({
    name,
    languages,
    options,
    parsers: lazy(name, 'parsers', parsers),
    printers: lazy(name, 'printers', printers),
  }))
  started()
  const output = await prettier.format(input, {
    parser,
    plugins: available,
    semi: !args.includes('--no-semi'),
    singleQuote: args.includes('--single-quote'),
    useTabs: args.includes('--use-tabs'),
    trailingComma: args.includes('--trailing-comma=none') ? 'none' : 'all',
  })
  if (loadError) throw loadError
  return output
}
