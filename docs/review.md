# TryGit 0.2 release review

**20 December 2026** · Comparison with TryGit 0.1.0

The review started with three tasks. Run the first example on a slower connection, edit it and switch tools, then use the result in a real file. This exposed a data integrity problem, lost edits and unnecessary downloads.

## Performance

Median of five fresh visits per build. The server shared a 10 Mbit/s limit among all requests with 80 ms of response delay, including requests from workers.

| User action | 0.1.0 | 0.2.0 compact | Change |
| --- | ---: | ---: | ---: |
| First gojq visit | 3,166,018 B | 2,368,526 B | 25.2% less |
| First visible result | 3,442 ms | 2,916 ms | 15.3% less |
| Open Prettier with JavaScript | 479,928 B | 212,703 B | 55.7% less |
| Return to gojq, response bytes | 2,788,598 B | 0 B | 100.0% less |
| Return to gojq, time to result | 2,893 ms | 113 ms | 96.1% less |

The first result includes navigation and initialization. The small time indicator inside the app measures execution after loading. Timings vary with hardware, caching and network conditions. These are local test results. The benchmark used the supplied compact site, which has a different payload from a default gzip build.

- **Initial visit.** The bundled gojq command fell from 2,780,991 bytes of gzip to 2,022,352 bytes of Zstandard. A separate worker decodes the smaller artifact and exits after compilation. This trades build time and temporary memory for a smaller download. The default build streams gzip and includes a fallback for browsers missing streaming APIs.
- **Switching tools.** The [Prettier browser API](https://prettier.io/docs/browser) lets the caller choose plugins. TryGit now loads the selected parser and relevant embedded languages. Syntax highlighting also loads on demand.
- **Returning to gojq.** The browser caches up to three [compiled WebAssembly modules](https://developer.mozilla.org/en-US/docs/WebAssembly/Reference/JavaScript_interface/Module). Each execution gets a new guest instance and working directory. Presets need no shared mutable runtime state.

### Reproduce the measurement

Extract a copy of the 0.1.0 static site to a sibling directory named `previous-site` so its `index.html` is directly inside that directory. In a clean 0.2.0 source tree with Node 24, run the following.

```sh
npm ci
npx playwright install chromium
npm run build:compact
TRIALS=5 npm run measure -- ../previous-site dist
```

The [measurement script](../scripts/measure.mjs) uses a local HTTP server with `Cache-Control: no-store`. It sends text, JSON, SVG and JavaScript as gzip and serves binary assets as built. It counts response body bytes, excluding headers. Every run uses a new Playwright context at 1280 × 800. The order alternates between builds. Run `npm run measure` for the current site alone. Change `MBPS`, `LATENCY` and `TRIALS` to vary the conditions. See [all observations](measurements.json).

## Problems reproduced and fixed

| Finding | Change and evidence |
| --- | --- |
| SQLite rounded `9007199254740993` down to `9007199254740992` in three browser engines | Read integer columns with [sql.js BigInt support](https://github.com/sql-js/sql.js#enabling-bigint-support). Safe integers remain JSON numbers. Larger ones use decimal strings. The new **Preserve 64-bit IDs** preset checks the exact value |
| A large SQL query could build its entire result before output validation | Read rows incrementally, bound the serialized result and close the database after every run. A regression test exceeds the output limit and then successfully queries the next database |
| A failed SQLite initialization could survive a restored connection | Discard the worker after a runtime load failure. Browser tests return HTTP 503 for SQLite and a Prettier dependency, restore the files, and retry from the same tab |
| Prettier left some embedded code unformatted, including tilde fences, TSX and inline styles | Let Prettier select embedded parsers using the installed plugins' language metadata. The Node suite compares 15 mixed-language inputs against native Prettier with two sets of options. Browser checks confirm that ordinary JavaScript avoids downloading TypeScript, CSS, Markdown and YAML parsers |
| Non-ASCII arguments had an inconsistent size in the WASI shim | [Upstream issue 109](https://github.com/bjorn3/browser_wasi_shim/issues/109) describes counting JavaScript characters where UTF-8 bytes are needed. TryGit corrects the byte count for the pinned runtime. Tests include Arabic, Japanese and emoji |
| Returning to a tool erased edits. Outdated output could be mistaken for a fresh result | Keep drafts in tab memory per tool and preset. Mark stale output immediately, disable saving and withhold expected-output comparisons until a fresh run |
| Opening a downloaded site could fail on browser restrictions for local modules | [A sql.js user reported a related local loading problem](https://github.com/sql-js/sql.js/issues/597). The portable page embeds its modules, libraries and fonts. A Chromium failure with module workers from a local file led to classic standalone workers in this edition |
| Verification skipped examples without documented WASI stdout | Run every preset. Compare explicit expected output and README transcripts. A separate suite compares the entire bundled catalog to reference results |
| Mobile controls and editor navigation were difficult to use | Wrap longer arguments, keep the workspace in the flexible column around the tablet breakpoint, and restore focus after closing dialogs. Tests follow [WAI dialog guidance](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/), [WCAG reflow](https://www.w3.org/WAI/WCAG22/Understanding/reflow.html), [contrast guidance](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html) and [CodeMirror keyboard behavior](https://codemirror.net/examples/tab/) |

## Output correctness

All 28 bundled examples matched separate reference runs. The [reference fixtures](../tests/reference-results.json) retain those results, indexed by tool and example order. The Node suite compares stdout and the browser suite compares the displayed lines. Intentional output changes need a fresh comparison.

| Presets | Reference |
| --- | --- |
| 10 gojq | Native gojq 0.12.21 built from the verified Go modules, including six [upstream README examples](../tools/gojq/README.md#usage) |
| 2 gofmt | Native Go 1.27.5 formatter |
| 7 Prettier | Prettier 3.10.3 CLI with the same parser and flags |
| 3 SQLite | Python's SQLite 3.53.1. Serialize the final query with the preset's JSON or CSV format and convert integers outside the safe range to decimal strings for JSON |
| 6 Marked, js-yaml and Terser | Pinned upstream CLIs. Use js-yaml's automatic conversion and Terser's `--format beautify` for the corresponding adapters |

The independent comparison ignores terminal newline differences. The CLI's own `verify` command runs all presets and compares the seven with author-supplied or upstream output. The remaining reference checks live in the test suite.

## Compatibility and scope

- Tested with Linux Playwright Chromium 161, Firefox 162 and WebKit 27.2. The browser suite checks a GitHub Pages-style subdirectory, opening the portable file with the network disabled, downloads, invalid uploads, interrupted asset requests, keyboard controls and layout widths from 320 to 1280 pixels.
- Automated accessibility checks cover both themes, dialogs, stale results and mobile navigation. They cannot certify WCAG conformance or replace testing with assistive technology.
- Node 22.13.1 and 24.22.3 ran the core tests and verifier. Node 22.15.0 and 24.22.3 built the compact file. The [Go](https://go.dev/blog/wasi) and [Rust](https://doc.rust-lang.org/rustc/platform-support/wasm32-wasip1.html) examples also ran from disk in all three engines.
- The hosted project has no application backend. Loading a new tool can still require a download. Offline use requires the standalone HTML file. Managed browser policies may prevent opening local files or starting workers.
- The [GitHub Actions checks](https://github.com/aamirHafeez/TryGit/actions/runs/50656062934) passed on Linux, Windows and macOS before the final documentation and repository link changes. Desktop browser tests use Linux. They do not cover physical iOS or Android devices or the macOS Safari application.
- The [first Pages deployment](https://github.com/aamirHafeez/TryGit/actions/runs/50656061580) served all 28 reference results in Chromium, Firefox and WebKit. The [live gojq example](https://aamirhafeez.github.io/TryGit/#gojq/4) also passed an edit, run and reset check in each engine.
