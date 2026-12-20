import { references } from './reference.mjs'
import { test, expect } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const { tools } = JSON.parse(readFileSync('dist/catalog.json', 'utf8'))
const button = (page, name) => page.getByRole('button', { name, exact: true })
const args = (page) => page.getByLabel('Command arguments')
const input = (page) => page.getByRole('textbox', { name: 'Input', exact: true })
const output = (page) => page.getByRole('textbox', { name: 'Output', exact: true })
const success = (page) => expect(page.locator('.status .green')).toBeVisible({ timeout: 16000 })
const run = async (page) => {
  await button(page, 'Run').click()
  await success(page)
}
async function visit(page, route = '') {
  await page.goto('./' + route)
  await success(page)
}
async function changeInput(page, text) {
  await input(page).click()
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.insertText(text)
}
async function select(page, tool) {
  await button(page, tool).click()
  await expect(page.locator('.hero h1')).toHaveText(tool)
  await success(page)
}

test('edits are isolated per example, output must be fresh to save, and a warm module is reused', async ({
  page,
}) => {
  let loads = 0
  await page.route('**/gojq.wasm.*', async (r) => {
    loads++
    await r.continue()
  })
  await visit(page)
  await args(page).fill("-r '.[0].name'")
  await expect(button(page, 'Copy output')).toBeDisabled()
  await expect(button(page, 'Download output')).toBeDisabled()
  await run(page)
  await expect(output(page)).toHaveText('ember')
  await expect(button(page, 'Download output')).toBeEnabled()
  await page.getByLabel('Example', { exact: true }).selectOption('2')
  await success(page)
  await expect(output(page)).toContainText('atlas')
  await page.getByLabel('Example', { exact: true }).selectOption('0')
  await expect(output(page)).toHaveText('ember')
  await select(page, 'Prettier')
  await select(page, 'gojq')
  await expect(args(page)).toHaveValue("-r '.[0].name'")
  await run(page)
  expect(loads).toBe(1)
  await page.reload()
  await success(page)
  await expect(args(page)).toHaveValue(tools[0].examples[0].args)
})

test('editing then reverting never compares outdated stdout to a README', async ({ page }) => {
  await visit(page, '#gojq/4')
  await expect(page.locator('.comparison')).toHaveText('Matches README output')
  const initial = await args(page).inputValue()
  await args(page).fill("'length'")
  await run(page)
  await args(page).fill(initial)
  await expect(page.locator('.status')).toHaveText('Outdated')
  await expect(page.locator('.comparison')).toHaveCount(0)
  await run(page)
  await expect(page.locator('.comparison')).toHaveText('Matches README output')
})

test('keyboard run preserves input, options preserve data, and expanded editor restores focus', async ({
  page,
}) => {
  await visit(page)
  const data = '[{"name":"秋","stars":42}]'
  await changeInput(page, data)
  await page.keyboard.press('Control+Enter')
  await success(page)
  await expect(input(page)).toHaveText(data)
  await button(page, 'Command options').click()
  await page.getByRole('button', { name: /Print one name/ }).click()
  await expect(args(page)).toBeFocused()
  await expect(args(page)).toHaveValue("-r '.[].name'")
  await button(page, 'Expand input').click()
  await expect(input(page)).toHaveText(data)
  await button(page, 'Run').click()
  await success(page)
  await expect(output(page)).toHaveText('秋')
  await page.keyboard.press('Escape')
  await expect(button(page, 'Expand input')).toBeFocused()
  const saving = page.waitForEvent('download')
  await button(page, 'Download output').click()
  expect((await saving).suggestedFilename()).toBe('gojq-output.txt')
})

test('SQLite keeps integers exact, paginates tables, and starts clean on rerun', async ({ page }) => {
  await visit(page, '#sqljs/2')
  await expect(output(page)).toContainText('"9007199254740993"')
  await button(page, 'View as table').click()
  await expect(page.getByRole('cell', { name: '9007199254740993' })).toBeVisible()
  await expect(page.locator('.pagination')).toHaveText('1 row')
  await changeInput(
    page,
    'CREATE TABLE x (id INTEGER); WITH RECURSIVE seq(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM seq WHERE n < 101) SELECT n FROM seq;',
  )
  await run(page)
  await expect(page.locator('.pagination')).toContainText('1–50 of 101')
  await button(page, 'Next page').click()
  await expect(page.locator('.pagination')).toContainText('51–100 of 101')
  await button(page, 'Next page').click()
  await expect(page.locator('td')).toHaveText('101')
  await expect(button(page, 'Next page')).toBeDisabled()
  await run(page)
  await expect(page.locator('.pagination')).toContainText('1–50 of 101')
  await button(page, 'View source').click()
  await args(page).fill('--csv')
  await changeInput(page, "SELECT 'one,two' AS note;")
  await run(page)
  await expect(output(page)).toContainText('"one,two"')
  const saving = page.waitForEvent('download')
  await button(page, 'Download output').click()
  expect((await saving).suggestedFilename()).toBe('sqljs-output.csv')
})

test('formatted Markdown keeps markup inert and does not request linked media', async ({ page }) => {
  const remote = []
  page.on('request', (r) => {
    if (r.url().includes('example.org')) remote.push(r.url())
  })
  await visit(page, '#marked/0')
  await changeInput(
    page,
    '# Read me\n\n**Works**\n\n![diagram](https://example.org/image.png)\n\n[link](https://example.org/)\n\n<script>example</script>',
  )
  await run(page)
  await button(page, 'Preview HTML').click()
  await expect(page.locator('.rendered strong')).toHaveText('Works')
  await expect(page.locator('.rendered')).toContainText('[diagram]')
  await expect(page.locator('.rendered img, .rendered script, .rendered a')).toHaveCount(0)
  await button(page, 'View source').click()
  await expect(output(page)).toContainText('<strong>Works</strong>')
  expect(remote).toEqual([])
})

test('fallback decompression works without browser compression or streaming compilation', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'DecompressionStream', { value: undefined })
    Object.defineProperty(WebAssembly, 'compileStreaming', { value: undefined })
  })
  await visit(page)
  await expect(output(page)).toContainText('atlas')
  await args(page).fill('-n -r \'"مرحبا 東京 👋"\'')
  await run(page)
  await expect(output(page)).toHaveText('مرحبا 東京 👋')
})

test('recover after an incomplete deployment and tolerate already-decoded WASM', async ({ page }) => {
  let first = true
  await page.route('**/gojq.wasm.*', (r) => {
    if (first) {
      first = false
      return r.fulfill({ status: 503, body: 'unavailable' })
    }
    return r.fulfill({ status: 200, contentType: 'application/wasm', body: readFileSync('tools/gojq.wasm') })
  })
  await page.goto('./')
  await expect(output(page)).toContainText('HTTP 503')
  await run(page)
  await expect(output(page)).toContainText('atlas')
})

test('accept a named virtual file, remove the tool, and keep the original project', async ({ page }) => {
  await visit(page)
  await button(page, 'Add tool').click()
  await page.getByLabel('WebAssembly module').setInputFiles('tools/gojq.wasm')
  await page.getByText('Read input as a file').click()
  await page.getByLabel('Virtual file name').fill('project.json')
  await button(page, 'Open playground').click()
  await expect(page.locator('.hero')).toContainText('Local WASI command')
  await expect(page.locator('.status .green')).toHaveCount(0)
  await changeInput(page, '{"name":"project"}')
  await args(page).fill("-r '.name' project.json")
  await run(page)
  await expect(output(page)).toHaveText('project')
  await button(page, 'Remove').click()
  await button(page, 'Remove local tool').click()
  await success(page)
  await expect(page.locator('.hero')).toContainText('itchyny/gojq')
  await expect(page.locator('.tool')).toHaveCount(tools.length)
})

test('invalid uploads never discard existing input', async ({ page }) => {
  await visit(page)
  const upload = page.locator('.input input[type=file]')
  for (const [buffer, message] of [
    [Buffer.from([255]), 'UTF-8'],
    [Buffer.alloc(1024 * 1024 + 1), '1 MiB'],
  ]) {
    await upload.setInputFiles({ name: 'example.txt', mimeType: 'text/plain', buffer })
    await expect(page.locator('.toast')).toContainText(message)
    await expect(input(page)).toContainText('ember')
  }
  await button(page, 'Add tool').click()
  await page
    .getByLabel('WebAssembly module')
    .setInputFiles({ name: 'test.wasm', mimeType: 'application/wasm', buffer: Buffer.from('invalid') })
  await button(page, 'Open playground').click()
  await expect(page.getByRole('alert')).toContainText('Invalid WebAssembly')
  await page.keyboard.press('Escape')
  await expect(button(page, 'Add tool')).toBeFocused()
})

test('links drop query parameters and preserve the selected preset only', async ({ page }) => {
  await visit(page, '?campaign=example#sqljs/1')
  await changeInput(page, 'select 777 as changed')
  await button(page, 'Share').click()
  const link = await page.getByLabel('Example link').inputValue()
  expect(link).toMatch(/\/my-repository\/#sqljs\/1$/)
  expect(link).not.toMatch(/campaign|777/)
  await expect(page.locator('dialog pre')).toContainText('/my-repository/badge.svg')
})

test('@portable opens directly from disk and runs the whole catalog with the network off', async ({
  page,
  context,
}) => {
  test.setTimeout(90000)
  const unexpected = []
  page.on('request', (r) => {
    if (/^https?:/.test(r.url())) unexpected.push(r.url())
  })
  page.on('pageerror', (e) => unexpected.push(e.message))
  await context.setOffline(true)
  await page.goto(pathToFileURL('dist/trygit-offline.html').href)
  await expect(button(page, 'Share')).toHaveCount(0)
  for (const tool of tools) {
    await select(page, tool.name)
    for (const [i, ex] of tool.examples.entries()) {
      await page.getByLabel('Example', { exact: true }).selectOption(String(i))
      await expect(args(page)).toHaveValue(ex.args)
      await success(page)
      await expect
        .poll(() => page.locator('.output .cm-line').allTextContents(), {
          message: tool.name + ' · ' + ex.title,
        })
        .toEqual(references[tool.id][i].split('\n'))
      if (ex.expected !== undefined) await expect(page.locator('.comparison')).toContainText('Matches')
    }
  }
  expect(unexpected).toEqual([])
})

test('search by example name goes directly to the matching preset', async ({ page }) => {
  await visit(page)
  await page.keyboard.press('Control+k')
  await page.getByLabel('Search tools').fill('generate a sequence')
  await expect(page.locator('.match-title')).toHaveText('Generate a sequence')
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/#sqljs\/1$/)
  await expect(args(page)).toBeFocused()
  await success(page)
  await expect(output(page)).toContainText('8,64')
})

test('help follows the selected command and shows only relevant examples', async ({ page }) => {
  await visit(page, '#sqljs/1')
  const homepage = 'https://github.com/aamirHafeez/TryGit'
  const github = page.getByRole('navigation').getByRole('link', { name: 'GitHub' })
  await expect(github).toHaveAttribute('href', homepage)
  await expect(github).toHaveAttribute('rel', 'noreferrer')
  await page.setViewportSize({ width: 360, height: 760 })
  await button(page, 'Docs').click()
  const doc = page.getByRole('dialog')
  await expect(doc.getByRole('link', { name: /on GitHub/ })).toHaveAttribute('href', homepage)
  await expect(doc).toContainText('Using SQLite')
  await doc.getByText('Example commands for sql.js').click()
  await expect(doc.locator('pre').last()).toHaveText('sql.js --csv')
  await expect(doc).not.toContainText('Prettier')
  await button(page, 'Publish').click()
  await expect(doc.getByRole('link', { name: 'Read the maintainer guide' })).toHaveAttribute(
    'href',
    homepage + '/blob/main/docs/maintainers.md',
  )
  await page.keyboard.press('Escape')
  await expect(button(page, 'Docs')).toBeFocused()
})

test('@portable a downloaded site links to its offline edition before the app starts', async ({ page }) => {
  // Simulate a browser blocking external modules when HTML is opened from disk.
  await page.route('**/assets/index-*.js', (route) => route.abort())
  await page.goto('./', { waitUntil: 'domcontentloaded' })
  const fallback = page.getByRole('link', { name: 'Open the offline edition' })
  await expect(fallback).toHaveAttribute('href', './trygit-offline.html')
  await fallback.click()
  await success(page)
  await expect(button(page, 'Share')).toHaveCount(0)
  await expect(page.getByRole('navigation').getByRole('link', { name: 'GitHub' })).toHaveCount(0)
})

test('Prettier formats embedded languages in edited Markdown and HTML', async ({ page }) => {
  await visit(page, '#prettier/6')
  await changeInput(page, '~~~ tsx\nconst n:number=3\n~~~\n\n~~~ yaml\nname:    trygit\n~~~')
  await run(page)
  await expect(output(page)).toContainText('const n: number = 3;')
  await expect(output(page)).toContainText('name: trygit')
  await args(page).fill('--parser html')
  await changeInput(page, '<div style="color:red">text</div>')
  await run(page)
  await expect(output(page)).toContainText('style="color: red"')
})

test('recover after an incomplete SQLite download without losing the edited query', async ({
  page,
  context,
}) => {
  const file = '**/sql-wasm-*.wasm'
  await context.route(file, (r) => r.fulfill({ status: 503, body: 'unavailable' }))
  await page.goto('./#sqljs/0')
  await expect(output(page)).toContainText('Check your connection')
  await changeInput(page, 'SELECT 42 AS answer')
  await context.unroute(file)
  await run(page)
  await expect(output(page)).toContainText('"answer": 42')
})

test('a missing embedded parser reports a failure and can be retried', async ({ page, context }) => {
  const file = '**/babel-*.js'
  await context.route(file, (r) => r.fulfill({ status: 503, body: 'unavailable' }))
  await page.goto('./#prettier/6')
  await expect(output(page)).toContainText('Check your connection')
  await context.unroute(file)
  await run(page)
  await expect(output(page)).toContainText('const site = { offline: true };')
})
