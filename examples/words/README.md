# words

A tiny Rust command that counts whitespace-separated words.

## Usage

```console
$ echo 'Bonjour le monde 🌍' | words
4
$ printf '%s\n' 'one two three' | words notes.txt
3
```

In the playground, `notes.txt` is a read-only copy of the input in a temporary virtual directory. In a terminal, create `notes.txt` containing `one two three` before running the second example.

## Build

Install Rust through rustup and add the WASI target with `rustup target add wasm32-wasip1`. Install TryGit's packages with `npm ci` in the repository root. From this directory, run `node ../../cli/trygit.mjs verify` and then `node ../../cli/trygit.mjs build`.
