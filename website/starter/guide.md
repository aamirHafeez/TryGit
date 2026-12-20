## Run and verify

This STARTER_LANG project turns both examples above into a playground and a documentation check. It uses the [TryGit v0.2.0 CLI](https://github.com/aamirHafeez/TryGit/releases/tag/v0.2.0). Review the source and use Node.js 24 with npm and STARTER_COMPILER.

From this directory, run these commands.

```sh
npm ci
npm run verify
npm run build
npm run preview
```

Both examples should match. Open [the playground](http://localhost:4173/) while the preview is running. Press Ctrl+C when you finish. You can also open `dist/trygit-offline.html` directly in a desktop browser.

## See a failed check

In the first example above, change just the first result line from `STARTER_BEFORE` to `STARTER_AFTER`. Run `npm run verify` again. It should report a mismatch on the first output line. Restore the original line and run the check once more.

## Use your own command

1. Work in a new repository or a test branch. Keep your existing build, license and workflow files safe.
2. Replace this sample with a trusted STARTER_LANG CLI. Update its ID and STARTER_BUILD in `trygit.json`. STARTER_NOTE
3. Replace the transcript under Usage with a short public input and deterministic output. Remove the sample instructions. Verify and build locally.
4. Optionally add `"repository": "owner/project"` at the root of the config to link to a public GitHub project.

## Check examples in CI

Add `npm ci` and `npm run verify` to an existing test job that has Node 24 and the compiler. The [CI guide](https://github.com/aamirHafeez/TryGit/blob/main/docs/maintainers.md#add-the-check-to-ci) includes a GitHub Actions snippet. The check works without publishing a site.

## Optional GitHub Pages deployment

The workflow only runs on request. Publishing makes your examples and command available on GitHub Pages. Review your dependencies, license and sample data. Start with a fresh test repository if you already have a Pages site.

Commit the project including `.github/workflows/pages.yml` to the default branch. Choose **Settings → Pages → Build and deployment → GitHub Actions**. Run **Actions → Publish playground → Run workflow** from the branch allowed by your Pages environment. In the deployed playground, use **Share → Copy Markdown** to get a badge for an example.

The [maintainer guide](https://github.com/aamirHafeez/TryGit/blob/main/docs/maintainers.md) covers supported commands and Markdown syntax.
