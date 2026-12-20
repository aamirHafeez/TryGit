# upper

A tiny command that reads UTF-8 text and prints it in uppercase.

## Usage

```sh
$ echo 'hello, world' | upper
HELLO, WORLD
$ printf 'one\ntwo\n' | upper
ONE
TWO
```

## Build a playground

Install the parent project's dependencies with `npm ci`. From this directory, run
`node ../../cli/trygit.mjs build` with a Go toolchain on your PATH. Run
`node ../../cli/trygit.mjs serve` to test the result.
