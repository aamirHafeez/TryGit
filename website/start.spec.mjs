import { test, expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { scanReadme } from '../cli/examples.mjs'
import { unzipSync, strFromU8 } from 'fflate'

const canonical = 'https://aamirhafeez.github.io/TryGit/start/'
const wasm = /\/bin\/gojq\.wasm\b/
const load = async (page) => {
  await page.goto('start/')
  await expect(page.locator('#demo')).toBeVisible()
}
test('scan a local README, review its source lines and export a linked config without sending data', async ({
  page,
  context,
}) => {
  await load(page)
  const requests = []
  await page.evaluate(() => document.fonts.ready)
  page.on('request', (request) => requests.push(request.url()))
  await context.setOffline(true)
  await page.getByRole('link', { name: 'Check a README' }).click()
  await expect(page.locator('#scan')).toBeInViewport()
  const status = page.locator('#scan-status')
  const text = page.getByLabel('Markdown', { exact: true })
  const download = page.getByRole('button', { name: 'Download trygit.json' })
  const sample = await text.inputValue()
  expect(scanReadme(sample, 'upper').examples).toHaveLength(2)
  await expect(status).toHaveText('2 with output · 0 run only · 0 skipped')
  const source = [
    '~~~sh',
    'npm install',
    '~~~',
    '~~~console',
    "$ echo 'private text' | ./count --all # comment",
    'private output',
    '$ count --help',
    '$ cat secret.txt | count',
    '~~~',
  ].join('\n')
  await text.fill(source)
  await expect(download).toBeHidden()
  await page.getByRole('button', { name: 'Scan README' }).click()
  await expect(page.locator('#scan-command')).toHaveValue('count')
  await expect(status).toHaveText('1 with output · 1 run only · 1 skipped')
  await expect(page.locator('#scan-lines')).toContainText('quoted literal')
  await page.getByRole('button', { name: 'Line 8' }).click()
  await expect(text).toBeFocused()
  expect(await text.evaluate((el) => el.value.slice(el.selectionStart, el.selectionEnd))).toBe(
    '$ cat secret.txt | count',
  )
  await page.locator('#scan-command').selectOption('cat')
  await expect(download).toBeHidden()
  await page.locator('#scan-command').selectOption('count')
  await page.getByLabel('Project layout').selectOption('cmd')
  const input = page.getByLabel('Input file (optional)')
  await input.fill('../private')
  await expect(download).toBeDisabled()
  await input.fill('notes.txt')
  const file = page.waitForEvent('download')
  await download.click()
  const saved = await file
  expect(saved.suggestedFilename()).toBe('trygit.json')
  const config = await readFile(await saved.path(), 'utf8')
  expect(config).not.toMatch(/private|secret|--all|examples/)
  expect(JSON.parse(config).tools[0]).toMatchObject({
    id: 'count',
    readme: 'README.md',
    goPackage: './cmd/count',
    inputFile: 'notes.txt',
  })
  await page.getByRole('button', { name: 'Clear', exact: true }).click()
  await expect(text).toHaveValue('')
  await expect(download).toBeHidden()
  await page.getByRole('button', { name: 'Use sample' }).click()
  await expect(text).toHaveValue(sample)
  expect(requests).toEqual([])
})

test('the scanner handles local files, wrong input, layout choices and small screens', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 })
  await page.goto('start/#scan')
  const setFile = (buffer) =>
    page.locator('#scan-file').setInputFiles({ name: 'USAGE.md', mimeType: 'text/markdown', buffer })
  const status = page.locator('#scan-status')
  const save = page.locator('#save-config')
  await setFile(Buffer.from([255, 254]))
  await expect(status).toContainText('UTF-8')
  await expect(save).toBeHidden()
  await setFile(Buffer.alloc(1024 * 1024 + 1))
  await expect(status).toContainText('1 MiB')
  await setFile(Buffer.from('No transcripts.'))
  await expect(status).toContainText('fenced shell')
  const commands = Array.from({ length: 34 }, () => "$ echo 'x' | my.tool\r\nx")
  await setFile(
    Buffer.from(
      ['## Examples', '~~~console', ...commands, '~~~', '## Other', '~~~sh', 'my.tool', '~~~'].join('\r\n'),
    ),
  )
  await expect(status).toContainText('34 with output')
  await expect(page.locator('#scan-lines')).toContainText('first 30')
  await expect(status).toContainText('1 run only')
  const section = page.getByLabel('Limit to heading (optional)')
  await section.fill('Missing')
  await expect(save).toBeHidden()
  await section.press('Enter')
  await expect(status).toContainText('No commands')
  await section.fill('  Examples ')
  await section.press('Enter')
  await expect(status).toHaveText('34 with output · 0 run only · 0 skipped')
  await page.locator('#layout').selectOption('rust')
  await expect(save).toBeDisabled()
  await page.locator('#layout').selectOption('wasm')
  const download = page.waitForEvent('download')
  await save.click()
  const { tools } = JSON.parse(await readFile(await (await download).path(), 'utf8'))
  expect(tools[0]).toMatchObject({
    command: 'my.tool',
    id: 'my-tool',
    readme: 'USAGE.md',
    heading: 'Examples',
    wasm: 'my.tool.wasm',
  })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
})

test('the README demo loads gojq on demand and compares the edited result', async ({ page }) => {
  const requests = []
  page.on('request', (req) => requests.push(req.url()))
  await load(page)
  expect(requests.filter((url) => wasm.test(url))).toEqual([])
  expect(
    requests.filter((url) => /^https?:/.test(url) && new URL(url).origin !== new URL(page.url()).origin),
  ).toEqual([])
  const input = page.getByLabel('Filter threshold')
  const output = page.locator('#output')
  const status = page.locator('#status')
  const run = page.getByRole('button', { name: 'Run', exact: true })
  await expect(status).toHaveText('From the README')
  await input.selectOption('3')
  await expect(output).toHaveText('—')
  await run.click()
  await expect(output).toHaveText('[4,5]', { timeout: 16000 })
  await expect(status).toHaveText('README says [3,4,5]')
  await input.selectOption('5')
  await run.click()
  await expect(output).toHaveText('[]')
  await page.getByRole('button', { name: 'Reset' }).click()
  await expect(input).toHaveValue('2')
  await expect(input).toBeFocused()
  await run.press('Enter')
  await expect(status).toHaveText('Matches README', { timeout: 16000 })
  await expect(output).toHaveText('[3,4,5]')
  expect(requests.filter((url) => wasm.test(url))).toHaveLength(1)
  await page.getByRole('link', { name: 'Open full example' }).click()
  await expect(page).toHaveURL(/\/my-repository\/#gojq\/4$/)
  await expect(page.getByLabel('Command arguments')).toHaveValue("-c 'map(select(. > 2))'")
  await expect(page.locator('.status .green')).toBeVisible({ timeout: 16000 })
})
test('a broken download can be retried without stale output', async ({ page }) => {
  await page.route(wasm, (route) => route.fulfill({ status: 503, body: 'Unavailable' }), { times: 1 })
  await load(page)
  await page.locator('#run').click()
  await expect(page.locator('#status')).toHaveText('Could not run')
  await expect(page.locator('#output')).toHaveText('—')
  await page.locator('#run').click()
  await expect(page.locator('#status')).toHaveText('Matches README', { timeout: 16000 })
})
test('phone, tablet and desktop layouts, dialog and link sharing', async ({ page }) => {
  await page.addInitScript(() =>
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true }),
  )
  await load(page)
  await page.evaluate(() => document.fonts.ready)
  for (const width of [320, 390, 790, 800, 1024, 1400]) {
    await page.setViewportSize({ width, height: 850 })
    expect(
      await page.evaluate(() =>
        [document.documentElement, ...document.querySelectorAll('.window,.cmd,.actions,.code')]
          .filter((el) => el.scrollWidth > el.clientWidth + 1)
          .map((el) => el.className || 'page'),
      ),
      String(width),
    ).toEqual([])
  }
  await expect(page.getByRole('link', { name: 'Suggest a command' })).toHaveAttribute(
    'href',
    'https://github.com/aamirHafeez/TryGit/issues/1',
  )
  await page.getByRole('link', { name: 'Add your CLI' }).click()
  await expect(page).toHaveURL(/\/start\/#starters$/)
  await expect(page.locator('#starters')).toBeInViewport()
  await expect(page.locator('link[rel=canonical]')).toHaveAttribute('href', canonical)
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute(
    'content',
    canonical + 'trygit-social.png',
  )
  await page.getByRole('link', { name: 'Watch 22s' }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await expect(page.locator('#clip')).toHaveAttribute('src', './trygit-demo.mp4')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toBeHidden()
  await expect(page.locator('#watch')).toBeFocused()
  await page.getByRole('button', { name: 'Copy page link' }).click()
  await expect(page.getByLabel('Page link', { exact: true })).toHaveValue(canonical)
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze()
  expect(violations.flatMap((v) => v.nodes.map((n) => [v.id, n.target, n.failureSummary]))).toEqual([])
})
test('static visitors get the example, video and complete starter downloads', async ({
  browser,
  baseURL,
  request,
}) => {
  const page = await browser.newPage({ javaScriptEnabled: false, baseURL })
  try {
    await page.goto('start/')
    await expect(page.locator('#fallback')).toBeVisible()
    await expect(page.locator('#demo')).toBeHidden()
    await expect(page.locator('#watch')).toHaveAttribute('href', './trygit-demo.mp4')
    const hashes = await (await request.get('start/SHA256SUMS.txt')).text()
    for (const language of ['Go', 'Rust']) {
      const name = 'trygit-' + language.toLowerCase() + '-starter'
      const link = page.getByRole('link', { name: language + ' starter', exact: true })
      await expect(link).toHaveAttribute('href', './' + name + '.zip')
      const res = await request.get('start/' + name + '.zip')
      expect(res.ok()).toBeTruthy()
      const bytes = await res.body()
      expect(hashes).toContain(createHash('sha256').update(bytes).digest('hex') + '  ' + name + '.zip')
      const zip = unzipSync(bytes)
      const file = (path) => strFromU8(zip[name + '/' + path])
      expect(file('README.md')).toContain('npm run verify')
      expect(file('README.md')).not.toContain('STARTER_')
      expect(file(language === 'Go' ? 'main.go' : 'src/main.rs')).toContain('main()')
      expect(file('.github/workflows/pages.yml')).toMatch(/aamirHafeez\/TryGit@[a-f0-9]{40}/)
      expect(file('.github/workflows/pages.yml')).not.toContain('TOOLCHAIN')
      const lock = JSON.parse(file('package-lock.json'))
      expect(lock.name).toEqual(name)
      expect(lock.packages['node_modules/trygit-playground'].resolved).toEqual(
        JSON.parse(file('package.json')).devDependencies['trygit-playground'],
      )
    }
  } finally {
    await page.close()
  }
})
