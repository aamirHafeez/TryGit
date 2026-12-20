# Maintainer guide

[Quick start](../README.md) · [Configuration schema](../trygit.schema.json) · [Go example](../examples/upper) · [Rust example](../examples/words) · [Release review](review.md)

## Choose a command

TryGit runs UTF-8 text commands with arguments, standard streams, an empty environment and a fresh in-memory working directory. A WASI Preview 1 command must export `memory` and `_start`. The browser shim implements a subset of WASI. Test your actual examples, especially for tools that expect a filesystem or a terminal.

Choose exactly one source per tool.

| Source | Requirements |
| --- | --- |
| `"wasm": "bin/upper.wasm"` | A compiled WASI Preview 1 command up to 64 MiB |
| `"goPackage": "./cmd/upper"` | A local Go main package. Use `"."` at the module root. TryGit builds with `GOOS=wasip1`, `GOARCH=wasm` and `CGO_ENABLED=0` |
| `"cargoBin": "words"` | A Rust binary target with `Cargo.lock`. Run `rustup target add wasm32-wasip1` once. TryGit uses `cargo build --release --locked --target wasm32-wasip1` |
| `"runtime": "prettier"` | A bundled browser adapter. Also accepts `sqljs`, `marked`, `yaml` or `terser`. See [supported flags](../src/adapters.mjs) |

Go and Cargo run from the configuration directory. Install the needed toolchain and make its dependencies available first. Compilation can execute project build steps. Review a project before running any TryGit command that loads its config.

## Configure a site

Install the [CLI package](../README.md#install-in-another-repository). Use `npx trygit init --id words --rust words --readme README.md --input-file notes.txt` to create a config. The initializer refuses to overwrite an existing file.

Here is a complete config for the sample Rust command, with one example and an explicit reference result.

```json
{
  "$schema": "./node_modules/trygit-playground/trygit.schema.json",
  "tools": [
    {
      "id": "words",
      "description": "Count words in a file.",
      "cargoBin": "words",
      "inputFile": "notes.txt",
      "examples": [
        {
          "title": "Count words",
          "input": "Bonjour le monde 🌍",
          "args": "notes.txt",
          "expected": "4"
        }
      ]
    }
  ]
}
```

The root needs a non-empty `tools` array. The schema path above assumes a local npm install. Adjust the path if using a source checkout.

To link back to the project that hosts the playground, add `"repository": "owner/project"` next to `tools` at the root. Use a public GitHub repository. The link appears in the hosted header on wider screens and in **Docs** on phones. Individual tools can still have their own `repo` links. Omit `repository` to leave out the site link.

| Field | Meaning |
| --- | --- |
| `id` | Unique lowercase slug of up to 50 characters. Begin with an ASCII letter or digit. Dashes and underscores are allowed |
| `name`, `command` | The display name and literal command token in README transcripts. Both default to the ID |
| `description`, `version`, `repo` | Optional text, version without a leading v, and GitHub `owner/repository` |
| `inputFile` | For WASI, expose a read-only copy of the input under a single file name. Include the name in `args` for commands that read a path. Stdin stays available |
| `inputLang`, `outputLang` | Defaults for the editor. Supported values are `text`, `json`, `js`, `ts`, `css`, `sql`, `go`, `rust`, `markdown`, `html`, `yaml` and `csv` |
| `examples` | Presets with `title`, `input` and `args` strings. Use `""` for no arguments. Optional fields include `expected`, `inputLang` and `outputLang` |
| `readme`, `heading` | Append examples from a Markdown file. Optionally restrict extraction to a named ATX heading and its subsections |
| `readmeExamples` | Override titles or languages in transcript order. See the [gojq configuration](../trygit.json) |

Use `--config path/to/trygit.json` to choose the configuration. File references are relative to the config. Build and serve paths start at your current directory. Command and virtual file names allow up to 128 ASCII letters, digits, dots, dashes and underscores. A single dot and two dots are reserved.

## README examples

Use a fenced shell transcript. The examples below work as written with [upper](../examples/upper).

```sh
$ echo 'hello, world' | upper
HELLO, WORLD
$ printf 'one\ntwo\n' | upper
ONE
TWO
```

- Supported fences include `sh`, `bash`, `shell`, `zsh`, `console`, `terminal`, `shell-session` and unlabeled blocks. Backticks and tildes work. Use a `$` prompt to include expected output.
- A block labeled `sh`, `bash`, `shell` or `zsh` with no prompts can contain plain command lines. These become runnable presets without an expected result.
- The token must match `command` or `./command`. Use a final backslash for a continued command. An optional `>` continuation prompt is accepted.
- `echo` accepts one quoted literal and appends a newline. Use `echo -n` to omit it. `printf` supports quoted literals, `\n`, `\r`, `\t`, `\\`, `%%` and one `%s` with a quoted value. A command without an input producer receives empty stdin.
- Arguments are parsed as literal words. Use single quotes around pipes, dollar signs or backticks inside an expression. TryGit never starts a shell. Unsupported command chains, substitutions, redirections and additional pipes are skipped.
- Lines after a matching prompt and before the next prompt or fence become expected stdout. Trailing blank lines are ignored. Put explanations outside the block. Review the number of examples printed by `check`. A configured README with no matches fails validation.

## Check the result

```sh
npx trygit check
npx trygit verify
npx trygit build --portable
npx trygit serve
```

`check` validates the catalog, builds source commands and checks WASI imports and exports. `verify` also runs **every** example, including browser adapters. It fails on execution errors, nonzero exits, timeouts or mismatched output. A preset with no reference output counts as run only. An expected value of `""` explicitly checks for empty output. Comparison normalizes line endings and one final newline.

`dev` watches the config, referenced READMEs and prebuilt modules. After changing Go or Rust source, restart the development server to recompile it. `serve` previews a finished site on port 4173. Both servers bind to loopback by default. Set `--port` to change the port.

### Add the check to CI

The [Go and Rust starter projects](https://aamirhafeez.github.io/TryGit/start/#starters) each include a lockfile and an `npm run verify` script. In a trusted checkout with Node 24 and the compiler installed, add these steps to your existing test job. Rust also needs the `wasm32-wasip1` target.

```yaml
- run: npm ci
- name: Check the documented output
  run: npm run verify
```

The check needs no deployment credentials. To test the failure path, change one result line in a starter README and run the same command locally. The error identifies the example and the first line that differs. Restore the result before merging.

## Build formats

`build` produces a static site without executing the presets. Use `verify` before publishing. A single-tool site opens with the library collapsed. The sidebar toggle or **Ctrl/⌘+K** reveals it.

- The default build compresses WASI files with gzip. `--compact` uses Zstandard for commands of at least 512 KiB and adds a browser decoder. It requires Node 22.15+ or 24+. Small modules keep gzip.
- `--portable` also writes `trygit-offline.html`. Share that one file for offline use. It embeds the catalog, code, compressed modules, styles, fonts and notices. Open **Docs** to save the notices. Sharing a hosted link is disabled in this edition.
- The default output is `dist/`. `--out` must point below the current project in a non-hidden directory. Symlinks, `node_modules` and nonempty directories without the TryGit marker are refused. A successful build **replaces the entire marked directory**. Keep your sources and manually maintained files elsewhere. Failed generation leaves the previous site in place.

## Publish on GitHub Pages

Select **Settings → Pages → Build and deployment → GitHub Actions**. After CI passes, open **Actions → Publish playground → Run workflow** and select the branch allowed by the `github-pages` environment. For this repository, select `main`. The [included workflow](../.github/workflows/pages.yml) verifies examples, builds the compact site and offline file, and deploys the Pages artifact in a separate job.

The equivalent command for this repository is `gh workflow run pages.yml --ref main`. Publishing a release and deploying Pages are separate steps. A release event runs from a tag, which a branch-only Pages environment will reject. If you copied the workflow from the v0.2.0 archive, use the current workflow above to keep the branch protection in place.

For another repository, omit the TryGit introduction step and replace the local `uses: ./` step with the steps below. The example pins the TryGit action to [v0.2.0](https://github.com/aamirHafeez/TryGit/commit/f997f2fd90f097e6e894755ebda96cd50c92e79a) so the code stays fixed until you update it. Omit Go setup for a precompiled module. For Rust, install a toolchain with the `wasm32-wasip1` target.

```yaml
- uses: actions/setup-go@v6
  with:
    go-version: stable
    cache: false
- uses: aamirHafeez/TryGit@f997f2fd90f097e6e894755ebda96cd50c92e79a
  with:
    config: trygit.json
    output: dist
    verify: 'true'
    portable: 'true'
    compact: 'true'
```

All three flags default to `'false'` in the [composite action](../action.yml). Keep the output path consistent with the artifact upload step. The public site contains the selected examples, expected outputs and binaries. Include any additional license notices for your tools.

On other hosts, serve all generated files together over HTTP or HTTPS. Use ordinary static files with relative URLs and keep the trailing slash on the directory URL. The `.gz` and `.zst` files can be served as binary data without special compression headers. If you configure a Content Security Policy, account for WebAssembly compilation, blob workers, data URLs and the styles used by CodeMirror. Test your deployed site before announcing the link.

Use **Share → Copy Markdown** on the live site to obtain a badge. Links contain a tool ID and a zero-based example index. Preserve the order when adding presets or publish to a versioned directory. Edits, uploads and URL query parameters are excluded.

## Browser limits

| Resource | Limit or behavior |
| --- | --- |
| Input | 1 MiB of UTF-8 text. CRLF is normalized on file import. One text file at a time |
| Arguments | 64 KiB. No shell evaluation or environment variable expansion |
| Output | 2 MiB per WASI stream or JavaScript adapter result. SQLite counts rows as it reads them. Other adapters may allocate intermediate results |
| Local import | WASI module up to 64 MiB and optional UTF-8 README up to 1 MiB. The tool waits for an explicit Run |
| Execution | Browser loading gets up to 60 seconds, then execution gets 15 seconds. Stop terminates the worker. CLI verification allows 15 seconds per preset, including startup |
| Drafts | Stored in tab memory. Refreshing or closing the page clears edits and local tools. Reset affects the selected example. Small edited outputs can also be restored |
| Previews | Results under 256 Ki characters can offer a read-only preview. Tables show up to 32 columns and 50 rows per page. HTML uses a limited set of formatting tags. Scripts, links, event attributes and remote resources are inactive |
| Download | The source result is preserved, including the final newline. HTML output can contain active markup from the input. Review it before opening a downloaded file in a browser |

The browser loads examples automatically for published tools. Use trusted code and inputs. A guest has no host filesystem mount or network capability. Workers isolate execution from the editor and support cancellation. There is no hard memory ceiling.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| The site shows a blank page when opened from disk | Open `trygit-offline.html` or serve the directory over HTTP. Standard `index.html` depends on external assets |
| A command reports a missing export | Use a WASI Preview 1 command with `_start` and `memory`. Browser-targeted `wasm-bindgen` libraries and WASI Preview 2 components have different interfaces |
| No examples match | Check the command token, fence language and optional heading. Put pipelines inside a single-quoted expression |
| A command cannot find a file | Set `inputFile` and pass that name in the arguments. The virtual directory is new on every run |
| A tool fails to load | Check the connection and press **Run** to retry without losing your edits. If the problem persists, check the HTTP status, relative asset paths, host policy for workers and WebAssembly support |
| Output says **Outdated** | Run the edited example. Saving is disabled until the result corresponds to the current input and arguments |
