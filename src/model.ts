export const labels = {
  text: 'Text',
  json: 'JSON',
  js: 'JavaScript',
  ts: 'TypeScript',
  css: 'CSS',
  html: 'HTML',
  markdown: 'Markdown',
  sql: 'SQL',
  go: 'Go',
  yaml: 'YAML',
  rust: 'Rust',
  csv: 'CSV',
}
export type Lang = keyof typeof labels
export interface Example {
  title: string
  input: string
  args: string
  inputLang?: Lang
  outputLang?: Lang
  readme?: boolean
  expected?: string
}
export interface Tool {
  id: string
  name: string
  description: string
  command: string
  version?: string
  repo?: string
  inputLang: Lang
  outputLang: Lang
  runtime: 'wasi' | 'sqljs' | 'marked' | 'prettier' | 'yaml' | 'terser'
  examples: Example[]
  wasm?: string
  wasmBytes?: number
  inputFile?: string
  local?: File
  localReadme?: string
}
export type Query = { args: string; input: string }
export interface Job {
  runtime: Tool['runtime']
  command: string
  module?: WebAssembly.Module
  inputFile?: string
  argv: string[]
  input: string
}
export type Result = { output: string; code: number; stderr: string; ms: number; language?: Lang }
export type Phase = 'idle' | 'loading' | 'running'
export type RunState = { phase: Phase; query?: Query; result?: Result }
export type Draft = Query & { result?: Result }
export type Drafts = Map<string, Draft>
export type WorkerEvent =
  { type: 'running' } | { type: 'unavailable'; message: string } | { type: 'done'; result: Result }
export const extension = (language: Lang) =>
  (({ text: 'txt', markdown: 'md', rust: 'rs' }) as Partial<Record<Lang, string>>)[language] ?? language
