// Exercise the same three actions in each prepared directory. Each visit gets
// a fresh browser context. The server deliberately disables the HTTP cache.
import { chromium } from '@playwright/test'
import { createServer } from 'node:http'
import { readFileSync, statSync } from 'node:fs'
import { resolve, extname, sep } from 'node:path'
import { gzipSync } from 'node:zlib'

const sites = process.argv.slice(2)
if (!sites.length) sites.push('dist')
const trials = Number(process.env.TRIALS ?? 3)
const mbps = Number(process.env.MBPS ?? 10)
const latency = Number(process.env.LATENCY ?? 80)
const types = {
  '.js': 'application/javascript',
  '.css': 'text/css',
  '.html': 'text/html',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
}
function serve(path) {
  const root = resolve(path)
  const responses = new Map()
  const requests = []
  // Throttle the HTTP origin, including requests made by dedicated workers.
  // Share a single byte budget among all concurrent responses.
  const queue = new Set()
  let timer, previous
  function pump() {
    const now = performance.now()
    const budget = Math.max(1, Math.floor(((now - previous) * mbps * 125) / queue.size))
    previous = now
    for (const item of queue) {
      const { res, bytes } = item
      const end = Math.min(bytes.length, item.pos + budget)
      res.write(bytes.subarray(item.pos, end))
      item.pos = end
      if (end === bytes.length || res.destroyed) {
        res.end()
        queue.delete(item)
      }
    }
    if (!queue.size) {
      clearInterval(timer)
      timer = null
    }
  }
  const server = createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost/').pathname
    const file = resolve(root, url === '/' ? 'index.html' : url.slice(1))
    if (!file.startsWith(root + sep) || !statSync(file, { throwIfNoEntry: false })?.isFile()) {
      res.writeHead(404)
      return res.end()
    }
    if (!responses.has(file)) {
      const raw = readFileSync(file)
      const type = types[extname(url === '/' ? 'index.html' : url)] ?? 'application/octet-stream'
      const text = /json|javascript|text\/|svg/.test(type)
      const bytes = text ? gzipSync(raw) : raw
      const headers = { 'Content-Type': type, 'Content-Length': bytes.length, 'Cache-Control': 'no-store' }
      if (text) headers['Content-Encoding'] = 'gzip'
      responses.set(file, { headers, bytes })
    }
    const { headers, bytes } = responses.get(file)
    requests.push({ url, bytes: bytes.length })
    setTimeout(() => {
      res.writeHead(200, headers)
      if (!mbps) return res.end(bytes)
      queue.add({ res, bytes, pos: 0 })
      if (!timer) {
        previous = performance.now()
        timer = setInterval(pump, 8)
      }
    }, latency)
  })
  return { server, requests }
}
async function measure(browser, site) {
  const { server, requests } = site
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
  const bytes = () => requests.splice(0).reduce((n, request) => n + request.bytes, 0)
  const ready = async () => {
    await page.locator('.status .green,.status .red').waitFor({ timeout: 30000 })
    if (await page.locator('.status .red').count())
      throw Error(await page.locator('.output .cm-content').innerText())
  }
  const tool = async (name) => {
    await page.getByRole('button', { name, exact: true }).click()
    await page.locator('.hero h1', { hasText: name }).waitFor()
    await ready()
  }
  try {
    bytes()
    await page.goto('http://127.0.0.1:' + server.address().port + '/', { waitUntil: 'commit' })
    await ready()
    const readyMs = await page.evaluate(() => Math.round(performance.now()))
    await page.evaluate(() => document.fonts.ready)
    const firstBytes = bytes()
    await tool('Prettier')
    const prettierBytes = bytes()
    const t = performance.now()
    await tool('gojq')
    const returnMs = Math.round(performance.now() - t)
    const returnBytes = bytes()
    return { firstBytes, readyMs, prettierBytes, returnBytes, returnMs }
  } finally {
    await page.context().close()
  }
}
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
const targets = sites.map((path) => ({ path, ...serve(path), visits: [] }))
try {
  console.log('Chromium', browser.version(), { trials, mbps, latency })
  for (const { server } of targets) await new Promise((done) => server.listen(0, '127.0.0.1', done))
  for (let i = 0; i < trials; i++) {
    // Rotate the first site on each round to distribute browser warm-up.
    for (let j = 0; j < targets.length; j++) {
      const site = targets[(i + j) % targets.length]
      const result = await measure(browser, site)
      site.visits.push(result)
      console.log(site.path, JSON.stringify(result))
    }
  }
  const median = (values) => values.sort((a, b) => a - b)[Math.floor(values.length / 2)]
  console.table(
    targets.map(({ path, visits }) => ({
      path,
      ...Object.fromEntries(Object.keys(visits[0]).map((key) => [key, median(visits.map((v) => v[key]))])),
    })),
  )
} finally {
  for (const target of targets) target.server.close()
  await browser.close()
}
