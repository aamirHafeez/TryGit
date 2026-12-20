import { test } from 'node:test'
import assert from 'node:assert/strict'
import { argumentsOf, extractExamples } from '../cli/examples.mjs'

test('quotes, spaces, escapes, literal pipes and empty arguments', () => {
  assert.deepEqual(argumentsOf(' -r  \'.[] | .name\' "" foo\\ bar '), ['-r', '.[] | .name', '', 'foo bar'])
  assert.deepEqual(argumentsOf(" -n 'def fact($n): $n; fact(3)'"), ['-n', 'def fact($n): $n; fact(3)'])
  assert.deepEqual(argumentsOf('"hello \\"there\\""'), ['hello "there"'])
})
test('unsupported operators and incomplete words are rejected', () => {
  for (const command of ["'unclosed", '"open', 'x|y', 'x; y', 'x & y', 'echo $USER', 'cmd > file', 'x\\']) {
    assert.throws(() => argumentsOf(command))
  }
})
test('only supported prompts in the requested heading are extracted', () => {
  const md = [
    '## Usage',
    '~~~console',
    "$ echo 'a | b' | demo -r '.[] | .a'",
    'A',
    '$ other-command',
    'skip me',
    "$ demo -n '42'",
    '42',
    '~~~',
    '```python',
    '$ demo --oops',
    '```',
    '## Next',
    '```sh',
    '$ demo hidden',
    '```',
  ].join('\r\n')
  assert.deepEqual(extractExamples(md, 'demo', 'Usage'), [
    { title: 'README example 1', args: "-r '.[] | .a'", input: 'a | b\n', expected: 'A' },
    { title: 'README example 2', args: "-n '42'", input: '', expected: '42' },
  ])
})
test('ignore unsafe or unsupported README commands', () => {
  const md = [
    '```sh',
    '$ demo x && another',
    '$ echo "$HOME" | demo',
    '$ demo $(command)',
    '$ demo < input',
    '$ printf "%s" | demo',
    '$ echo hi | demo',
    '$ demo-more',
    '```',
  ].join('\n')
  assert.deepEqual(extractExamples(md, 'demo'), [])
})

test('portable README syntax handles unprompted examples, longer fences and continuation lines', () => {
  const md = [
    '\ufeff## Usage ##',
    '  ```sh',
    "  printf '%s\\n' 'a | b' | ./demo \\",
    '    --text',
    "  echo -n 'without newline' | demo -r",
    '  ````',
    '### More',
    '~~~shell-session',
    "$ echo 'a' | demo \\",
    '> --upper',
    'A',
    '~~~',
    '## End',
    '~~~sh',
    'demo --hidden',
    '~~~',
  ].join('\r\n')
  assert.deepEqual(extractExamples(md, 'demo', 'usage'), [
    { title: 'README example 1', args: '--text', input: 'a | b\n' },
    { title: 'README example 2', args: '-r', input: 'without newline' },
    { title: 'README example 3', args: '--upper', input: 'a\n', expected: 'A' },
  ])
})
test('empty transcripts run as demos without inventing an expected result', () => {
  const md = ['~~~console', '$ demo --help', '~~~', '~~~text', 'demo broken', '~~~'].join('\n')
  assert.deepEqual(extractExamples(md, 'demo'), [{ title: 'README example 1', input: '', args: '--help' }])
})
