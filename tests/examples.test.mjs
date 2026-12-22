import { test } from 'node:test'
import assert from 'node:assert/strict'
import { argumentsOf, extractExamples, scanReadme } from '../cli/examples.mjs'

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

test('scanning and extraction agree on comments, quotes, continuations and locations', () => {
  const text = [
    '\ufeff## Usage',
    '~~~console',
    "$ echo 'two # here' | ./demo 'x | y' \\",
    '> --id value#tag \\#hash # ignore | other',
    'first line',
    '# output comment',
    '$ demo two\\',
    '    words',
    'ok',
    '$ other "demo | text"',
    '~~~',
    '## More',
    '~~~bash',
    'demo outside',
    '~~~',
  ].join('\r\n')
  const { examples, skipped } = scanReadme(text, '', 'usage')
  assert.deepEqual(skipped, [])
  assert.deepEqual(
    examples.map(({ command, line, outputLine }) => [command, line, outputLine]),
    [
      ['demo', 3, 5],
      ['demo', 7, 9],
      ['other', 10, 11],
    ],
  )
  const extracted = extractExamples(text, 'demo', 'usage')
  assert.deepEqual(
    extracted,
    examples.slice(0, 2).map(({ example }) => example),
  )
  assert.equal(extracted[0].input, 'two # here\n')
  assert.equal(extracted[0].expected, 'first line\n# output comment')
  assert.deepEqual(argumentsOf(extracted[0].args), ['x | y', '--id', 'value#tag', '#hash'])
  assert.deepEqual(argumentsOf(extracted[1].args), ['two', 'words'])
  assert.equal(examples[2].example.title, 'README example 1')
})

test('comments and escaped backslashes do not consume the next command or output line', () => {
  const text = [
    '~~~sh',
    'demo first # note \\',
    'demo second\\\\',
    'demo third',
    '~~~',
    '~~~console',
    '$ demo fourth # note \\',
    'visible',
    '$ demo "ab \\',
    '  cd"',
    'joined',
    '~~~',
  ].join('\n')
  const { examples } = scanReadme(text, 'demo')
  assert.deepEqual(
    examples.map(({ line }) => line),
    [2, 3, 4, 7, 9],
  )
  assert.equal(examples[3].example.expected, 'visible')
  assert.equal(examples[4].example.expected, 'joined')
  assert.deepEqual(argumentsOf(examples[4].example.args), ['ab   cd'])
})

test('diagnose matching unsupported shell syntax without leaking text or counting quoted commands', () => {
  const text = [
    '~~~sh',
    "$ demo 'a | b' | cat",
    'discard output',
    '$ demo --flag && demo',
    '$ cat secret | demo',
    '$ echo "$SECRET" | ./demo',
    "$ printf -n '%s' 'secret' | demo",
    '$ demo>secret',
    '$ demo < secret',
    '$ demo "unfinished',
    '$ other "x | demo" # demo',
    '$ demo-more',
    '$ echo "demo not a command" | other',
    '$ demo --help',
    '~~~',
    '~~~console',
    '$ demo missing-fence',
  ].join('\n')
  const { examples, skipped } = scanReadme(text, 'demo')
  assert.deepEqual(
    examples.map((e) => e.line),
    [14],
  )
  assert.deepEqual(
    skipped.map((e) => e.line),
    [2, 4, 5, 6, 7, 8, 9, 10, 17],
  )
  assert.ok(skipped.every((e) => e.command === 'demo' && e.reason))
  assert.doesNotMatch(JSON.stringify(skipped), /secret|unfinished/i)
  assert.equal(extractExamples(text, 'demo')[0].expected, undefined)
})
