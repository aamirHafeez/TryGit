# Contributing to TryGit

Start with a command or transcript you actually use. Include the smallest public example that demonstrates the change and what you expected it to print. Remove credentials, private paths and personal data from fixtures and issue reports.

## Local checks

Use Node 24 for the full matrix. The default build also supports Node 22.13+. From a clean checkout, run the following commands.

```sh
npm ci
npm run format:check
npm test
npm run verify
npm run build
npx playwright install chromium firefox webkit
npm run test:browsers
```

On Linux, Playwright may need OS packages. Its `install --with-deps` option installs them when you have permission. For a faster Chromium-only pass, build the site and run `npm run test:e2e`. To test the smaller Zstandard distribution, run `npm run build:compact` and then `npx playwright test`. The full browser suite expects `dist/trygit-offline.html`. Use `CHROMIUM_PATH`, `FIREFOX_PATH` or `WEBKIT_PATH` to override an executable when appropriate.

Run `npm run dev` to work on the UI. Capture screenshots at both desktop and phone widths for visual changes. Check keyboard navigation, light and dark themes, cancellation and stale results.

### Project website

TryGit's own Pages deployment adds [an introduction](https://aamirhafeez.github.io/TryGit/start/), a video and two starter downloads. Ordinary CLI builds and the offline file stay independent of this page. To test it from the repository root, use Node 24 and run these commands.

```sh
npm run build:compact
node website/build.mjs
npx playwright test --config=website/playwright.config.mjs
npm run preview
```

Open [the introduction](http://localhost:3000/start/). The demo uses the same gojq module as the playground. The download builder packages selected files from `examples/` with a pinned release of the CLI and action. When changing that version, refresh the starter lockfile and test both extracted projects with `npm ci`, `npm run verify` and `npm run build`.

## Project map

| Files | Responsibility |
| --- | --- |
| `cli/trygit.mjs`, `cli/build.mjs` | CLI flags, development server, staged static builds and the optional offline edition |
| `cli/catalog.mjs`, `trygit.schema.json` | Catalog validation, Go and Rust builds, field descriptions and completion |
| `cli/examples.mjs` | Literal README parsing shared with local imports. Never evaluate shell text |
| `cli/verify.mjs`, `src/adapters.mjs`, `src/wasi.mjs` | Worker-based verification and the runtime behavior shared with the browser |
| `src/formatter.mjs`, `src/prettier.mjs` | Prettier plugin metadata, on-demand parsers and embedded languages |
| `src/assets.mjs` | Identify failed runtime downloads so the next run can start a fresh worker |
| `src/modules.ts`, `src/useRunner.ts`, `src/worker.ts` | Compiled module cache, worker lifetime, time limits and cancellation |
| `src/main.tsx`, `src/Playground.tsx`, `src/Editor.tsx` | Navigation, draft lifecycle, editable commands and CodeMirror |
| `src/ResultPreview.tsx` | Read-only rendering of structured results. Keep external resources and active HTML disabled |
| `tests/` | Node tests and Playwright checks under a repository path and directly from disk |

## Tool changes

Prefer tools with a documented build, pinned version, license and upstream example. For browser adapters, load only the required parser or runtime. Reject unsupported flags explicitly, retain limits and add working examples. Test both `verify` and the built site.

When upgrading Prettier, run the native comparison in `tests/adapters.test.mjs` and the parser download checks in `tests/interface.spec.mjs` and `tests/regressions.spec.mjs`. The browser adapter depends on the pinned version's support for async parser and printer factories. The build reads its language metadata directly from the installed plugins.

To rebuild the Go commands on Linux, install Go 1.27.5 and run `bash scripts/build-tools.sh`. The pinned module inputs live in `tools/gojq/`. This refreshes the vendored upstream README, license and `public/go-notices.txt`. After changing dependencies used in workers or fonts, review `scripts/notices.mjs` and run `node scripts/notices.mjs`.

The [review](docs/review.md) includes the benchmark method. Attach before-and-after numbers for performance changes and report regressions as well as wins.

## Prepare a release

After the tests pass on `main`, create an empty draft targeting the full commit SHA. The tag must be `v` followed by the three-part version in `package.json`.

```sh
gh release create "v$(node -p 'require("./package.json").version')" --draft --target "$(git rev-parse HEAD)" --notes-file release-notes.md
gh workflow run prepare-draft.yml --ref main
```

The manual [download workflow](.github/workflows/prepare-draft.yml) builds and verifies the site with read-only permissions. A separate job checks the draft and attaches the files. It leaves the draft unpublished and refuses to replace existing downloads. Review the notes, compare the checksums and test a clean installation before publishing.

To deploy the same revision, confirm `main` still points to that commit and run `gh workflow run pages.yml --ref main`. The [Pages workflow](.github/workflows/pages.yml) runs from the branch allowed by the deployment environment. See the [Pages guide](docs/maintainers.md#publish-on-github-pages) for setup instructions.
