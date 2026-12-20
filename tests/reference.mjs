import { readFileSync } from 'node:fs'

// Captured separately with native gojq, gofmt, upstream CLIs and SQLite.
// See docs/review.md for the exact comparison rules.
export const references = JSON.parse(
  readFileSync(new URL('./reference-results.json', import.meta.url), 'utf8'),
)
