<p align="center"><img src="public/logo.svg" alt="" width="56" /></p>
<h1 align="center">TryGit</h1>
<p align="center"><strong>Give the command examples in your README a Run button.</strong></p>
<p align="center"><a href="https://aamirhafeez.github.io/TryGit/#gojq/4"><img src="src/badge.svg" alt="Try gojq in your browser" /></a></p>

[Try an example](https://aamirhafeez.github.io/TryGit/start/) · [Check your README](https://aamirhafeez.github.io/TryGit/start/#scan) · [Watch 22 seconds](https://aamirhafeez.github.io/TryGit/start/trygit-demo.mp4) · [Go and Rust starters](https://aamirhafeez.github.io/TryGit/start/#starters) · [Offline download](https://github.com/aamirHafeez/TryGit/releases/download/v0.2.0/trygit-offline.html)

TryGit turns a CLI and its README examples into a static playground. Readers can try a command in their browser without installing it. Maintainers can [check the same examples in CI](docs/maintainers.md#add-the-check-to-ci) with `trygit verify` and catch outdated output before a release.

**Try one edit.** This example comes from the [gojq README](tools/gojq/README.md#usage).

```sh
$ echo '[3, 1, 4, 1, 5]' | gojq -c 'map(select(. > 2))'
[3,4,5]
```

[Change `> 2` to `> 3`](https://aamirhafeez.github.io/TryGit/start/) and press **Run**. The answer becomes `[4,5]`. **Reset** brings back the documented result. No account or local installation is required.

[![TryGit running a gojq filter on three sample projects](docs/playground.png)](https://aamirhafeez.github.io/TryGit/#gojq/0)

**Have a CLI?** [Scan a README in your browser](https://aamirhafeez.github.io/TryGit/start/#scan) or [add your tool](#add-your-tool). The checker shows which commands have expected output, which would only run and which it skipped. It reads the text locally without executing it. Actual verification needs a compatible tool.

TryGit works best with deterministic text commands that read stdin or one file. A badge on GitHub opens a static site you control. See [a real JSON editor checked against its own README](docs/field-test.md).

## Run the catalog

**Already have `trygit-offline.html`?** Open it in a recent desktop browser. It includes all seven tools, 28 examples, fonts and license notices. No server or installation is needed.

**Starting from source?** Use Node.js 22.13 or later and npm. Node 24 supports every build option. The two bundled Go commands are already compiled.

```sh
npm ci
npm run dev
```

Open [localhost:5173](http://localhost:5173). Change `1000` to `2000` in the first filter and press **Ctrl+Enter** or **⌘+Enter**. Only `atlas` should remain. Choose **View as table** to inspect the result.

- **Ctrl/⌘+K** searches tools and example titles. Try `Generate a sequence`.
- **Ctrl/⌘+F** searches the focused editor. Press **Escape**, then **Tab** to leave the input editor.
- The **?** button suggests arguments for the current command. **Reset** restores the selected example.
- Switch freely between tools. Edits live in this tab until you reset, reload or close it. **Share** links to the original example. Downloads and clipboard copies use the current result.

| Tool | Try it |
| --- | --- |
| gojq | Filter JSON and transform YAML using the actual Go command and [six upstream transcripts](tools/gojq/README.md#usage) |
| Prettier | Format JavaScript, TypeScript, JSON, HTML, CSS, YAML and Markdown |
| SQLite | Query a new in-memory database each run, browse tables or export CSV. Large integers keep their digits as decimal strings in JSON |
| gofmt | Format Go source and simplify expressions with the official formatter |
| Marked | Convert Markdown to HTML and inspect a read-only preview with external content disabled |
| js-yaml | Convert between JSON and YAML, with checks for unsafe integer conversions |
| Terser | Compress, mangle or reformat JavaScript |

Go commands run as WebAssembly. TryGit provides a focused set of options for the JavaScript libraries. The SQLite version shown is the sql.js package version.

## Add your tool

### Start from an existing repository

With Node 24 and a checkout of this source tree next to your project, run the following in **your project**. Scanning and initialization work before you install TryGit's dependencies.

```sh
node ../TryGit/cli/trygit.mjs scan
node ../TryGit/cli/trygit.mjs init --auto
```

The scan is optional. One `init --auto` command matches README examples to a conventional Go, Rust or WASI project and writes `trygit.json` without overwriting an existing file. Use `--heading Usage` to start with one section. Review the config and project before building.

```sh
npm ci --prefix ../TryGit
node ../TryGit/cli/trygit.mjs verify --strict-readme
node ../TryGit/cli/trygit.mjs build --portable
node ../TryGit/cli/trygit.mjs serve
```

Open [localhost:4173](http://localhost:4173). Strict verification requires expected output for each recognized README example in scope. For run-only demos, use `verify`. See [discovery rules and manual overrides](docs/maintainers.md#discover-examples). The new scan, auto and strict options require the current source tree. The [v0.2.0 download](#install-in-another-repository) uses explicit setup.

### Try a starter

**Start with a working project.** Download the [Go starter](https://aamirhafeez.github.io/TryGit/start/trygit-go-starter.zip) or [Rust starter](https://aamirhafeez.github.io/TryGit/start/trygit-rust-starter.zip). Each ZIP includes a small CLI, two README examples and a [GitHub Pages workflow](docs/maintainers.md#publish-on-github-pages) you can run manually. [Check the SHA-256 digests](https://aamirhafeez.github.io/TryGit/start/SHA256SUMS.txt).

Extract the archive and open its folder. Use Node 24 with Go 1.22+ or Rust with the `wasm32-wasip1` target.

```sh
npm ci
npm run verify
npm run build
npm run preview
```

Open [localhost:4173](http://localhost:4173). To see the check fail, edit one expected output line in the starter README and run `npm run verify` again. Restore the result when you finish.

### Bring an existing command

For an existing **WASI Preview 1** command, choose **Add tool** and select a trusted `.wasm` file. Optionally select its README or name a virtual input file. Local commands wait for you to press **Run**. On the [hosted playground](https://aamirhafeez.github.io/TryGit/), **Export config → Link README** keeps the file as the source of examples. Save `trygit.json` next to both files. **Copy examples** saves a snapshot.

To see the complete maintainer workflow from this checkout, try [upper](examples/upper) with Go 1.22+.

```sh
cd examples/upper
node ../../cli/trygit.mjs verify
node ../../cli/trygit.mjs build --portable
node ../../cli/trygit.mjs serve
```

Open [localhost:4173](http://localhost:4173) or open `dist/trygit-offline.html` directly. Both examples come from `README.md`. Change an expected line in the README and run `verify` again to see the mismatch reported. The [Rust project](examples/words) demonstrates reading a named file or standard input.

### Install in another repository

Install the CLI from the [GitHub release](https://github.com/aamirHafeez/TryGit/releases/tag/v0.2.0) with Node.js 22.13+ and npm. This example assumes the project has a Go command named `upper` and a README containing the transcript below.

```sh
npm install --save-dev https://github.com/aamirHafeez/TryGit/releases/download/v0.2.0/trygit-playground-0.2.0.tgz
npx trygit init --id upper --go . --readme README.md
npx trygit verify
npx trygit build --portable
npx trygit serve
```

```sh
$ echo 'hello, world' | upper
HELLO, WORLD
```

Use `--rust words` for a Cargo binary or `--wasm bin/upper.wasm` for a compiled command. Paths in `trygit.json` are relative to that file. The [JSON schema](trygit.schema.json) provides editor completions. For a local build of the package, run `npm pack` in a TryGit checkout and install the resulting `.tgz` file instead.

Publish the contents of `dist/` to a static host. From the deployed playground, choose **Share → Copy Markdown** to get a README badge pointing at the selected preset. The [maintainer guide](docs/maintainers.md) covers the GitHub Action, flags, README grammar and runtime limits.

## Pick a build

| From the TryGit checkout | Result |
| --- | --- |
| `npm run build` | Static site in `dist/` with gzip-compressed command modules |
| `npm run build:portable` | Same site plus `dist/trygit-offline.html` |
| `npm run build:compact` | Static site and offline file with smaller Zstandard modules. Use Node 24 or Node 22.15+ |
| `npm run preview` | Serve the last build on [localhost:3000](http://localhost:3000) |

## Privacy and limits

See the [performance and compatibility review](docs/review.md) for measurements, browser coverage and known limits.

The hosted app loads the catalog and required tool assets from the host. Commands, file contents and results stay in the browser. Only the theme preference uses local storage. Review exported configs before publishing, since examples become public with the site.

Use trusted tools and inputs. TryGit supports UTF-8 text streams and an optional named input file. Native executables, servers, interactive terminals, network access and direct host filesystem access are outside the WASI interface. A worker provides cancellation and a time limit. Large computations can still use significant memory.

## Contributing and licenses

Want to try a specific CLI? [Share a public example and its expected output](https://github.com/aamirHafeez/TryGit/issues/1). If you already use TryGit, a link to your README badge and a passing CI run helps us test real integrations.

See [CONTRIBUTING.md](CONTRIBUTING.md) for test commands and the project layout. TryGit uses the [MIT License](LICENSE). Dependencies, bundled tools, fonts and upstream documentation keep their own licenses. See the [Go notices](public/go-notices.txt), [worker and font notices](public/worker-notices.txt) and generated `dist/licenses.md`.
