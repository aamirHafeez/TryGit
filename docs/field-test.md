# Trying TryGit on an existing CLI

[JJ](https://github.com/tidwall/jj/tree/ab3eb1ef1c0f5bcdd0c9734b4164225ccc7fd233) is a Go command for reading and editing JSON. Its README contains examples that take piped input and show the result. This is an independent compatibility test against one revision. It does not imply an upstream integration or endorsement.

## Reproduce the result

Use Node 24, Go and a clean copy of the current TryGit source. The new CLI options are absent from the v0.2.0 archive. Start in the TryGit checkout.

```sh
npm ci
cd ..
git clone https://github.com/tidwall/jj.git trygit-jj
cd trygit-jj
git checkout --detach ab3eb1ef1c0f5bcdd0c9734b4164225ccc7fd233
node ../TryGit/cli/trygit.mjs scan --command jj
node ../TryGit/cli/trygit.mjs init --auto
```

Check `trygit.json`. The source is `./cmd/jj` and the examples come from `README.md`. Review the project and dependencies before compiling. No edits to the program or its documentation are necessary.

```sh
node ../TryGit/cli/trygit.mjs verify
```

**Expect a nonzero exit.** On Windows with Go 1.27.5, 12 of 19 examples matched the printed text. The other seven deserve a look. Two additional benchmark pipelines need external input and were reported as skipped. Only recognized command forms count. For example, an unprompted command in an unlabeled fence is outside the [grammar](maintainers.md#readme-examples).

| Documented output | Observation |
| --- | --- |
| [Line 38](https://github.com/tidwall/jj/blob/ab3eb1ef1c0f5bcdd0c9734b4164225ccc7fd233/README.md#L37-L55) | The built command includes a help banner and different option text. |
| [Line 83](https://github.com/tidwall/jj/blob/ab3eb1ef1c0f5bcdd0c9734b4164225ccc7fd233/README.md#L80-L84) | Looking up a missing key emits no bytes. The transcript shows `null`. |
| [Lines 135 and 141](https://github.com/tidwall/jj/blob/ab3eb1ef1c0f5bcdd0c9734b4164225ccc7fd233/README.md#L132-L142) | Object keys appear in a different order. |
| [Lines 153 and 159](https://github.com/tidwall/jj/blob/ab3eb1ef1c0f5bcdd0c9734b4164225ccc7fd233/README.md#L150-L160) | The second array element in the output differs from the one in the transcript. |
| [Line 165](https://github.com/tidwall/jj/blob/ab3eb1ef1c0f5bcdd0c9734b4164225ccc7fd233/README.md#L162-L166) | The result uses multiple lines and a different key order. |

A separate native build of the same revision received the same literal arguments and stdin. Native and WASI stdout and exit status agreed on all 19 runs. TryGit compares **text** after newline normalization. An ordering or whitespace difference can be harmless for a JSON consumer. Check the intent before changing an example.

## Publish a smaller, passing section

The [deletion section](https://github.com/tidwall/jj/blob/ab3eb1ef1c0f5bcdd0c9734b4164225ccc7fd233/README.md#L174-L192) is self-contained. Keep the full configuration for investigation and generate a second one.

```sh
node ../TryGit/cli/trygit.mjs init --auto --heading "Deleting a value" --config deletion.json
node ../TryGit/cli/trygit.mjs verify --strict-readme --config deletion.json
node ../TryGit/cli/trygit.mjs build --portable --config deletion.json
node ../TryGit/cli/trygit.mjs serve
```

Expect three matches. Open [the first example](http://localhost:4173/#jj/0), change the arguments from `-D age` to `-D name` and press **Run**. Only the age should remain. **Reset** restores the documented result. Repeat offline by opening `dist/trygit-offline.html`.

For your own CLI, [add verification to CI](maintainers.md#add-the-check-to-ci) using the same config you build. Link to a published example with **Share → Copy Markdown**. Keep the selected example in the same position when adding more transcripts.
