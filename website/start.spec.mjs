import { test, expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { createHash } from 'node:crypto'
import { unzipSync, strFromU8 } from 'fflate'

const canonical = 'https://aamirhafeez.github.io/TryGit/start/'
const wasm = /\/bin\/gojq\.wasm\b/
const load = async (page) => {
  await page.goto('start/')
  await expect(page.locator('#demo')).toBeVisible()
}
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
