import { test, expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

const success = (page) => expect(page.locator('.status .green')).toBeVisible({ timeout: 16000 })
const button = (page, name) => page.getByRole('button', { name, exact: true })
const wide = async (page) =>
  page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)
const runAudit = async (page, label) => {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze()
  const issues = violations.flatMap((v) => v.nodes.map((n) => [v.id, n.target, n.failureSummary]))
  expect(issues, label).toEqual([])
}

test('contrast, accessible names, and controls across themes, dialogs and mobile navigation', async ({
  page,
}) => {
  test.setTimeout(90000)
  await page.goto('./')
  await success(page)
  await page.evaluate(() => document.fonts.ready)
  for (const mode of ['light', 'dark']) {
    await page.setViewportSize({ width: 1366, height: 768 })
    if (mode === 'dark') await button(page, 'Dark mode').click()
    await runAudit(page, mode + ' playground')
    await page.getByLabel('Command arguments').fill("'.'")
    await runAudit(page, mode + ' outdated output')
    await button(page, 'Reset').click()
    await success(page)
    for (const name of ['View as table', 'Command options', 'Docs', 'Add tool', 'Share', 'Expand input']) {
      await button(page, name).click()
      await runAudit(page, mode + ' ' + name)
      if (name === 'View as table') await button(page, 'View source').click()
      else await page.keyboard.press('Escape')
    }
    await page.setViewportSize({ width: 320, height: 640 })
    await runAudit(page, mode + ' phone')
    await button(page, 'Show tools').click()
    await runAudit(page, mode + ' tools menu')
    await page.keyboard.press('Escape')
  }
})

test('no horizontal page overflow on a small phone, tablet, or compact desktop', async ({ page }) => {
  test.setTimeout(60000)
  await page.goto('./')
  await success(page)
  for (const width of [320, 375, 675, 676, 768, 840, 841, 980, 1090, 1280]) {
    await page.setViewportSize({ width, height: 760 })
    expect(await wide(page), 'width ' + width).toBe(false)
    const pane = page.locator('.output')
    const top = page.locator('.output .pane-top')
    expect(await top.evaluate((el) => el.scrollWidth <= el.clientWidth), 'toolbar at ' + width).toBe(true)
    await expect(pane).toBeVisible()
    if (width === 320) {
      const command = page.getByLabel('Command arguments')
      expect(
        await command.evaluate((t) => t.scrollHeight <= t.clientHeight + 1),
        'short commands wrap fully',
      ).toBe(true)
    }
  }
  await page.setViewportSize({ width: 320, height: 640 })
  for (const name of ['Prettier', 'SQLite', 'gofmt', 'Marked', 'js-yaml', 'Terser', 'gojq']) {
    await button(page, 'Show tools').click()
    await button(page, name).click()
    await expect(page.locator('.hero h1')).toHaveText(name)
    await success(page)
    expect(await wide(page), name).toBe(false)
    await button(page, 'Expand input').click()
    const dialog = page.getByRole('dialog')
    expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth), name + ' expanded').toBe(true)
    await page.keyboard.press('Escape')
  }
})

test('keyboard users can search an editor, leave it, and dismiss the library', async ({ page }) => {
  await page.goto('./')
  await success(page)
  const input = page.getByRole('textbox', { name: 'Input', exact: true })
  await input.click()
  await page.keyboard.press('Control+f')
  await expect(page.locator('.input .cm-search')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.locator('.input .cm-search')).toHaveCount(0)
  await input.click()
  await page.keyboard.press('Escape')
  await page.keyboard.press('Tab')
  await expect(input).not.toBeFocused()
  await page.setViewportSize({ width: 375, height: 812 })
  await input.click()
  await page.keyboard.press('Control+k')
  await expect(page.getByLabel('Search tools')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(input).toBeFocused()
  await button(page, 'Show tools').click()
  await expect(button(page, 'Hide tools')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(button(page, 'Show tools')).toBeFocused()
  for (const name of ['Share', 'Command options']) {
    await button(page, name).click()
    await expect(page.getByRole('dialog')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(button(page, name)).toBeFocused()
  }
})

test('changing tools cancels a pending job and does not overwrite another result', async ({ page }) => {
  await page.goto('./')
  await success(page)
  await page.getByLabel('Command arguments').fill("-n 'reduce range(0; 100000000) as $i (0; .+$i)'")
  await button(page, 'Run').click()
  await expect(button(page, 'Stop')).toBeVisible()
  await button(page, 'SQLite').click()
  await success(page)
  await expect(page.locator('.output .cm-content')).toContainText('Tent')
  await button(page, 'gojq').click()
  await expect(page.getByLabel('Command arguments')).toHaveValue(/reduce range/)
  await expect(button(page, 'Run')).toBeVisible()
  await expect(button(page, 'Copy output')).toBeDisabled()
  await button(page, 'Reset').click()
  await success(page)
  await expect(page.locator('.output .cm-content')).toContainText('atlas')
})

test('a missing catalog shows a retry action and no permanently blank screen', async ({ page }) => {
  await page.route('**/catalog.json', (r) => r.fulfill({ status: 404, body: 'Missing' }))
  await page.goto('./')
  await expect(button(page, 'Retry')).toBeVisible()
  await page.unroute('**/catalog.json')
  await button(page, 'Retry').click()
  await success(page)
})

test('the selected language determines parser downloads', async ({ page }) => {
  const assets = []
  page.on('request', (r) => assets.push(r.url()))
  await page.goto('./#prettier/0')
  await success(page)
  expect(assets.some((url) => /\/babel-/.test(url))).toBe(true)
  expect(assets.some((url) => /\/(?:typescript|postcss|markdown|yaml)-|\.wasm[.]/.test(url))).toBe(false)
  await page.getByLabel('Example', { exact: true }).selectOption('1')
  await success(page)
  expect(assets.some((url) => /\/typescript-/.test(url))).toBe(true)
})
