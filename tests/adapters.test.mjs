import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { runAdapter, optionsFor } from '../src/adapters.mjs'
import { runWasi } from '../src/wasi.mjs'
import { checkInput, checkOutput, byteLength, inputLimit, outputLimit, argsLimit } from '../src/limits.mjs'
const sql = (source, ...options) => runAdapter('sqljs', source, options)
const json = async (source) => JSON.parse((await sql(source)).output)
test('SQLite preserves safe numbers, signed 64-bit identifiers, blobs, null, and Unicode', async () => {
  const result = await json(
    "select 9007199254740991 as safe, 9007199254740993 as id, -9223372036854775808 as min, null as missing, X'00a1ff' as bytes, 'Málaga' as city, 1.25 as rate;",
  )
  assert.deepEqual(result, [
    {
      safe: 9007199254740991,
      id: '9007199254740993',
      min: '-9223372036854775808',
      missing: null,
      bytes: "X'00a1ff'",
      city: 'Málaga',
      rate: 1.25,
    },
  ])
  assert.deepEqual(await json('SELECT 1 as a; SELECT 2 AS b WHERE 0; SELECT 3 AS c'), [
    [{ a: 1 }],
    [],
    [{ c: 3 }],
  ])
  assert.equal((await sql('create table t (id integer)')).language, 'text')
  await assert.rejects(sql('select * from t'), /no such table/)
  await assert.rejects(sql('select 0 as a, 1 as a'), /duplicate column/)
})
test('CSV escapes headers, quotes, newlines and empty results, and rejects ambiguous output', async () => {
  const result = await sql(
    `SELECT 'x,y' AS "a,b", 'one"two' as words, null as missing, 'a\nb' AS lines;`,
    '--csv',
  )
  assert.equal(result.language, 'csv')
  assert.equal(result.output, '"a,b",words,missing,lines\n"x,y","one""two",,"a\nb"')
  assert.equal((await sql('select 1 as n where 0', '--csv')).output, 'n')
  await assert.rejects(sql('select 1;select 2', '--csv'), /single result set/)
  await assert.rejects(sql('select 1', '--csv', '--json'), /one format/)
})
test('SQLite bounds large results and remains usable afterward', async () => {
  await assert.rejects(
    sql(
      "WITH RECURSIVE s(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM s WHERE i<5000) SELECT printf('%01024d',i) AS n FROM s",
    ),
    /2 MiB/,
  )
  assert.deepEqual(await json('select 42 as answer'), [{ answer: 42 }])
})
test('Prettier selects all seven parsers with their browser plugins and supports embedded code', async () => {
  const cases = [
    ['babel', 'const id=1', 'const id = 1;', 'js'],
    ['typescript', 'let count:number=2', 'let count: number = 2;', 'ts'],
    ['json', '{"items":[3]}', '{ "items": [3] }', 'json'],
    ['html', '<script>let x=1</script>', 'let x = 1;', 'html'],
    ['css', 'a{color:red}', 'color: red;', 'css'],
    ['yaml', 'value: [a,b]', 'value: [a, b]', 'yaml'],
    ['markdown', '```js\nlet y=1\n```', 'let y = 1;', 'markdown'],
  ]
  for (const [parser, source, part, language] of cases) {
    const result = await runAdapter('prettier', source, ['--parser=' + parser])
    assert.equal(result.language, language)
    assert.ok(result.output.includes(part), result.output)
  }
  const pretty = await runAdapter('prettier', 'const s="ok"', ['--single-quote', '--no-semi'])
  assert.equal(pretty.output, "const s = 'ok'\n")
})
test('YAML conversion rejects silent integer rounding and respects string identifiers', async () => {
  await assert.rejects(runAdapter('yaml', 'id: 9007199254740993', []), /cannot be converted exactly/)
  await assert.rejects(
    runAdapter('yaml', '{"id":9007199254740993}', ['--to-yaml']),
    /cannot be converted exactly/,
  )
  const obj = JSON.parse((await runAdapter('yaml', 'id: "9007199254740993"\ntext: 東京', [])).output)
  assert.deepEqual(obj, { id: '9007199254740993', text: '東京' })
  await assert.rejects(runAdapter('yaml', 'x: .inf', []), /cannot be converted exactly/)
})
test('Marked follows the CLI defaults for GitHub Markdown and line breaks', async () => {
  const { marked } = await import('marked')
  const text = '~~done~~\nnext'
  for (const args of [[], ['--breaks'], ['--gfm'], ['--pedantic']]) {
    const expected = await marked.parse(text, Object.fromEntries(args.map((flag) => [flag.slice(2), true])))
    assert.equal((await runAdapter('marked', text, args)).output, expected)
  }
})
test('adapter flags fail explicitly when an option or parser is unsupported', () => {
  for (const [key, args] of [
    ['prettier', ['--parser']],
    ['prettier', ['--parser', 'python']],
    ['sqljs', ['--text']],
    ['yaml', ['--to-json', '--to-yaml']],
    ['terser', ['--custom']],
    ['marked', ['--unknown']],
  ])
    assert.throws(() => optionsFor(key, args))
})
test('inputs, outputs and arguments use UTF-8 byte limits', () => {
  assert.equal(byteLength('a🌊'), 5)
  checkInput('é'.repeat(inputLimit / 2), 'a'.repeat(argsLimit))
  assert.throws(() => checkInput('é'.repeat(inputLimit / 2 + 1), ''), /1 MiB/)
  assert.throws(() => checkInput('', '💡'.repeat(argsLimit / 4 + 1)), /64 KiB/)
  assert.throws(() => checkInput('', 'a\0b'), /null/)
  assert.throws(() => checkOutput('a'.repeat(outputLimit + 1)), /2 MiB/)
})
test('WASI passes multilingual arguments and opens an optional virtual file without retaining it', async () => {
  const module = await WebAssembly.compile(await readFile('tools/gojq.wasm'))
  const unicode = await runWasi(module, ['gojq', '-n', '-r', '"مرحباً 東京 🐙"'], '')
  assert.equal(unicode.code, 0)
  assert.equal(unicode.output, 'مرحباً 東京 🐙\n')
  const fromFile = await runWasi(module, ['gojq', '-r', '.name', 'data.json'], '{"name":"café"}', 'data.json')
  assert.equal(fromFile.output, 'café\n')
  const next = await runWasi(module, ['gojq', '.', 'data.json'], '{}')
  assert.notEqual(next.code, 0)
  await assert.rejects(runWasi(module, ['gojq', '.'], '{}', '../bad.json'), /file name/)
})

test('embedded formatting matches native Prettier across languages and options', async () => {
  const { format } = await import('prettier')
  const cases = [
    ['markdown', '~~~js\nconst x={a:1,b:2}\n~~~'],
    ['markdown', '``` js\nconst x={a:1,b:2}\n```'],
    ['markdown', '```jsx\nexport const x = <p   className="a">Hello</p>\n```'],
    ['markdown', '~~~ tsx\nconst n:number=3\n~~~\n\n```scss\n.a{color:red}\n```'],
    ['markdown', '> ~~~~typescript\n> const x:string="abc";\n> ~~~~'],
    ['markdown', '---\ntitle:   hi\n---\n~~~ json\n{"b":2,"a":3}\n~~~'],
    ['markdown', '~~~yaml\nfoo:          hi\n~~~'],
    ['markdown', '~~~ html\n<div style="color:red">hi</div><script>let y=3</script>\n~~~'],
    ['html', '<div style="color:red;padding:20px;margin:0;">hi</div>'],
    ['html', '<button onclick="var a={x:0};alert(a.x)">Hi</button>'],
    ['html', '<script lang="ts">const x: number=1</script>'],
    ['html', '<script type="application/ld+json">{"foo":"hi","bar":"a"}</script>'],
    ['babel', 'let x=/* GraphQL */` query Test {id name} `;'],
    ['babel', 'let x=html`<p style="color:red;margin:0;"> Hello! </p>`;'],
    ['typescript', 'const a=/* CSS */`.hero{color:red}` as string;'],
  ]
  for (const [parser, input] of cases) {
    for (const custom of [false, true]) {
      const flags = custom ? ['--no-semi', '--single-quote', '--use-tabs', '--trailing-comma=none'] : []
      const settings = custom ? { semi: false, singleQuote: true, useTabs: true, trailingComma: 'none' } : {}
      const expected = await format(input, { parser, ...settings })
      const actual = await runAdapter('prettier', input, ['--parser', parser, ...flags])
      assert.equal(actual.output, expected, parser + ' ' + input)
    }
  }
})
