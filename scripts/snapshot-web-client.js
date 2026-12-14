import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const HMR = /freddie-client-hmr/
const LEGACY_FONT = /\.(?:woff|ttf|otf|eot)(?:[?#]|$)/

const specifiers = text => [
  ...text.matchAll(/\b(?:from|import)\s*\(?\s*["']([^"']+)["']/g),
  ...text.matchAll(/\bnew URL\(\s*["']([^"']+)["']\s*,\s*import\.meta\.url/g),
  ...text.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/g),
  ...text.matchAll(/@import\s+["']([^"']+)["']/g),
].map(match => match[1])

const relativeTo = (from, specifier, css, source) => {
  if (/^[a-z][a-z0-9+.-]*:/i.test(specifier)) return null
  const spec = css && !specifier.startsWith('/') && !specifier.startsWith('.') ? `./${specifier}` : specifier
  if (!spec.startsWith('/') && !spec.startsWith('./') && !spec.startsWith('../')) return null
  const url = new URL(spec, source + from)
  return url.origin === source ? url.pathname : null
}

const dotted = path => (path.startsWith('/') && !path.startsWith('//') ? `.${path}` : path)

const neutralIndex = index => index
  .replace(/<link rel="modulepreload" href="[^"]*freddie-client-hmr[^"]*">/g, '')
  .replace(/"@freddie\/freddie-client-hmr(?:\/[a-z]+)?":"[^"]*",?/g, '')
  .replace(/,\}/g, '}')
  .replace(/\{"id":"@freddie\/freddie-client-hmr"[^{}]*(?:\{[^{}]*\}[^{}]*)*\},?/, '')
  .replace(/,\]\}/, ']}')
  .replace(/<script type="importmap"[^>]*>([\s\S]*?)<\/script>/, (_, json) => {
    const map = JSON.parse(json)
    for (const key of Object.keys(map.imports)) map.imports[key] = dotted(map.imports[key])
    return `<script type="importmap">${JSON.stringify(map)}</script>`
  })
  .replace(/(href|src)="(\/[^"/][^"]*)"/g, (_, attribute, value) => `${attribute}="${dotted(value)}"`)
  .replace(/"url":"(\/[^"]+)"/g, (_, value) => `"url":"${dotted(value)}"`)

export async function snapshotWebClient({ url, out }) {
  const source = url.replace(/\/$/, '')
  const fetched = new Map()
  const queue = []
  const enqueue = pathname => {
    if (!pathname.startsWith('/') || pathname.startsWith('//') || fetched.has(pathname) || HMR.test(pathname) || LEGACY_FONT.test(pathname)) return
    fetched.set(pathname, null)
    queue.push(pathname)
  }
  const index = await (await fetch(`${source}/`)).text()
  const importmap = JSON.parse(index.match(/<script type="importmap"[^>]*>([\s\S]*?)<\/script>/)[1])
  const boot = JSON.parse(index.match(/__FREDDIE_BOOT__"\] = (\{[\s\S]*?\})<\/script>/)[1])
  for (const [key, value] of Object.entries(importmap.imports)) if (!HMR.test(key)) enqueue(value)
  for (const entry of boot.entries) enqueue(entry.url)
  for (const match of index.matchAll(/(?:href|src)="(\/[^"]+)"/g)) enqueue(match[1].split('?')[0])
  enqueue('/styles/app.css')
  enqueue('/src/main.js')
  const failures = []
  while (queue.length > 0) {
    const pathname = queue.shift()
    const response = await fetch(source + pathname)
    if (!response.ok) {
      failures.push(`${pathname} ${response.status}`)
      continue
    }
    const bytes = Buffer.from(await response.arrayBuffer())
    fetched.set(pathname, bytes)
    const css = /css/.test(response.headers.get('content-type') ?? '') || pathname.endsWith('.css')
    if (css || /javascript/.test(response.headers.get('content-type') ?? '') || /\.m?js$/.test(pathname)) {
      for (const specifier of specifiers(bytes.toString('utf8'))) {
        const next = relativeTo(pathname, specifier, css, source)
        if (next !== null) enqueue(next)
      }
    }
  }
  rmSync(out, { recursive: true, force: true })
  mkdirSync(out, { recursive: true })
  let written = 0
  for (const [pathname, bytes] of fetched) {
    if (bytes === null) continue
    const file = join(out, pathname)
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, bytes)
    written += 1
  }
  writeFileSync(join(out, 'index.html'), neutralIndex(index))
  return { files: written + 1, failures }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2)
  const option = (name, fallback) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : fallback)
  const result = await snapshotWebClient({ url: option('url', 'http://127.0.0.1:3080'), out: resolve(option('out', 'web-client')) })
  console.log(`web client snapshot: ${result.files} files, ${result.failures.length} unfetched`)
  for (const failure of result.failures) console.log(`  ${failure}`)
}
