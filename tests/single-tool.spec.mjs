import { expect, test } from '@playwright/test'
import { execFile } from 'node:child_process'
import { readdir, stat, writeFile } from 'node:fs/promises'
import { resolve, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { promisify } from 'node:util'

test('@portable a single adapter runs without unrelated runtimes', async ({ page, context }, info) => {
  test.slow()
  const config = info.outputPath('trygit.json')
  const site = info.outputPath('site')
  const example = { title: 'Tasks', input: '~~done~~\nnext', args: '--breaks' }
  const tools = [{ id: 'marked', runtime: 'marked', examples: [example] }]
  await writeFile(config, JSON.stringify({ tools }))
  await promisify(execFile)(process.execPath, [
    resolve('cli/trygit.mjs'),
    'build',
    '--portable',
    '--config',
    config,
    '--out',
    site,
  ])
  const assets = await readdir(join(site, 'assets'))
  expect(assets.filter((name) => /^(sql-wasm|typescript|babel|estree)-/.test(name))).toEqual([])
  const offline = join(site, 'trygit-offline.html')
  // Leave room for UI changes but catch accidental inclusion of the complete 5+ MiB catalog.
  expect((await stat(offline)).size).toBeLessThan(2.5 * 1024 * 1024)
  await context.setOffline(true)
  await page.goto(pathToFileURL(offline).href)
  await expect(page.locator('.output .cm-content')).toHaveText('<p><del>done</del><br>next</p>')
})
