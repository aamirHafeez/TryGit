import { references } from './reference.mjs'
import { test, expect } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { copyFile, writeFile } from 'node:fs/promises'
import { loadCatalog } from '../cli/catalog.mjs'
const { tools } = JSON.parse(readFileSync('dist/catalog.json', 'utf8'))
const success = async (page) => expect(page.locator('.status .green')).toBeVisible({ timeout: 16000 })
const button = (page, name) => page.getByRole('button', { name, exact: true })
const command = (page) => page.getByLabel('Command arguments')
const output = (page) => page.locator('.output .cm-content')

test('all presets run under a repository subpath and README output matches', async ({ page }) => {
  const failures = []
  page.on('pageerror', (e) => failures.push(e.message))
  page.on('response', (response) => {
    if (response.status() >= 400) failures.push(response.url())
  })
  await page.goto('./')
  for (const tool of tools) {
    await button(page, tool.name).click()
    await expect(page.locator('h1')).toHaveText(tool.name)
    for (const [i, ex] of tool.examples.entries()) {
      await page.locator('select').selectOption(String(i))
      await expect(command(page)).toHaveValue(ex.args)
      await success(page)
      await expect
        .poll(() => page.locator('.output .cm-line').allTextContents(), {
          message: tool.name + ' · ' + ex.title,
        })
        .toEqual(references[tool.id][i].split('\n'))
      if (ex.readme) await expect(page.locator('.comparison')).toHaveText('Matches README output')
    }
  }
  expect(failures).toEqual([])
})

test('rerun with changed input, error recovery, reset and download work offline', async ({
  page,
  context,
}) => {
  await page.goto('./')
  await success(page)
  const traffic = []
  page.on('request', (r) => traffic.push(r.url()))
  await context.setOffline(true)
  await command(page).fill("'. |'")
  await page.keyboard.press('Control+Enter')
  await expect(page.locator('.status .red')).toBeVisible()
  await command(page).fill("'.message'")
  await page.locator('.pane input[type=file]').setInputFiles({
    name: 'local.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{"message":"private123"}'),
  })
  await expect(page.locator('.status')).toHaveText('Outdated')
  await button(page, 'Run').click()
  await success(page)
  await expect(output(page)).toHaveText('"private123"')
  const download = page.waitForEvent('download')
  await button(page, 'Download output').click()
  expect(readFileSync(await (await download).path(), 'utf8')).toBe('"private123"\n')
  await button(page, 'Share').click()
  const link = await page.getByLabel('Example link').inputValue()
  expect(link).toMatch(/\/my-repository\/#gojq\/0$/)
  expect(link).not.toContain('private123')
  await page.keyboard.press('Escape')
  await button(page, 'Reset').click()
  await success(page)
  await expect(output(page)).toContainText('atlas')
  expect(traffic).toEqual([])
})
test('accept a local WASI module and derive its examples without uploading the file', async ({
  page,
}, info) => {
  await page.goto('./')
  await success(page)
  const requests = []
  page.on('request', (r) => requests.push(r.method()))
  await button(page, 'Add tool').click()
  await page.getByLabel('WebAssembly module').setInputFiles('tools/gojq.wasm')
  await page.getByLabel('README with examples').setInputFiles('tools/gojq/README.md')
  await button(page, 'Open playground').click()
  await expect(page.locator('.hero')).toContainText('Local WASI command')
  await button(page, 'Run').click()
  await success(page)
  await expect(output(page)).toHaveText('[3,4,5]')
  await expect(button(page, 'Share')).toHaveCount(0)
  await button(page, 'Export config').click()
  const save = async () => {
    const saving = page.waitForEvent('download')
    await button(page, 'Download trygit.json').click()
    return JSON.parse(readFileSync(await (await saving).path(), 'utf8'))
  }
  await expect(button(page, 'Link README')).toHaveAttribute('aria-pressed', 'true')
  const linked = await save()
  expect(linked.tools[0]).toMatchObject({ wasm: 'gojq.wasm', readme: 'README.md' })
  expect(linked.tools[0].examples).toBeUndefined()
  const config = info.outputPath('trygit.json')
  await writeFile(config, JSON.stringify(linked))
  await copyFile('tools/gojq.wasm', info.outputPath('gojq.wasm'))
  await writeFile(info.outputPath('README.md'), "~~~sh\n$ gojq -n '42'\n42\n~~~")
  expect((await loadCatalog(config)).tools[0].examples[0].expected).toBe('42')
  await button(page, 'Copy examples').click()
  const copied = await save()
  expect(copied.tools[0].examples[0].expected).toBe('[3,4,5]')
  expect(copied.tools[0].readme).toBeUndefined()
  await button(page, 'Current input').click()
  const current = await save()
  expect(current.tools[0].examples).toHaveLength(1)
  expect(current.tools[0].examples[0].expected).toBeUndefined()
  await page.keyboard.press('Escape')
  await expect(button(page, 'Export config')).toBeFocused()
  expect(requests.filter((method) => method !== 'GET')).toEqual([])
})
test('stop a long calculation and recover with a new worker', async ({ page }) => {
  await page.goto('./')
  await success(page)
  await command(page).fill("-n 'reduce range(0; 100000000) as $i (0; .+$i)'")
  await button(page, 'Run').click()
  await button(page, 'Stop').click()
  await expect(output(page)).toContainText('Stopped by user')
  await button(page, 'Reset').click()
  await success(page)
})
test('layout, keyboard search, syntax editor and theme', async ({ page }) => {
  await page.goto('./')
  await success(page)
  await expect(page.locator('footer')).toBeInViewport({ ratio: 1 })
  const a = await page.locator('.cm-gutterElement:visible').first().boundingBox()
  const b = await page.locator('.cm-line').first().boundingBox()
  expect(Math.abs(a.y - b.y)).toBeLessThan(2)
  await page.keyboard.press('Control+k')
  await page.keyboard.type('SQLite')
  await page.keyboard.press('Enter')
  await expect(page.locator('h1')).toHaveText('SQLite')
  await success(page)
  await page.locator('.cm-content').first().click()
  await page.keyboard.press('Control+a')
  await page.keyboard.insertText('select 42 as answer')
  await page.keyboard.press('Control+Enter')
  await expect(output(page)).toContainText('42')
  await button(page, 'Expand output').click()
  await expect(page.locator('.pane.expanded')).toBeVisible()
  await page.keyboard.press('Escape')
  await button(page, 'Dark mode').click()
  await page.reload()
  await expect(button(page, 'Light mode')).toBeVisible()
})
test('mobile navigation and sharing', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto('./#gojq/9')
  await success(page)
  await expect(output(page)).toContainText('gojq:')
  await button(page, 'Show tools').click()
  await button(page, 'Marked').click()
  await expect(page.locator('h1')).toHaveText('Marked')
  await success(page)
  await expect(output(page)).toContainText('<h1>')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375)
})
