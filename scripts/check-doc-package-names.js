import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const SKIP = new Set(['node_modules', '.git', 'runs', '.playwriter', '.gm', 'vendor', 'vendor-modules', '.agents'])

const markdown = []
const known = new Set()

function walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(entry.name)) continue
    const path = join(dir, entry.name)
    if (entry.isDirectory()) walk(path)
    else if (entry.name.endsWith('.md')) markdown.push(path)
    else if (entry.name === 'package.json') {
      const { name } = JSON.parse(readFileSync(path, 'utf8'))
      if (typeof name === 'string') known.add(name)
    }
  }
}

walk(ROOT)
for (const name of Object.keys(JSON.parse(readFileSync(join(ROOT, 'plugins.manifest.json'), 'utf8')))) {
  if (name.startsWith('@')) known.add(name)
}

const recorded = new Map(JSON.parse(readFileSync(join(ROOT, 'scripts', 'doc-package-names.json'), 'utf8')).map(entry => [entry.name, entry.reason]))
const mentioned = new Map()
for (const file of markdown) {
  for (const [, name] of readFileSync(file, 'utf8').matchAll(/(@freddie\/[a-z0-9-]+)/g)) {
    if (!mentioned.has(name)) mentioned.set(name, new Set())
    mentioned.get(name).add(relative(ROOT, file))
  }
}

const unexplained = [...mentioned].filter(([name]) => !known.has(name) && !recorded.has(name))
const stale = [...recorded.keys()].filter(name => !mentioned.has(name) || known.has(name))

for (const name of stale) console.log(`stale record: ${name} is no longer mentioned or now names a package`)
if (unexplained.length > 0) {
  for (const [name, files] of unexplained) console.log(`unexplained: ${name} <- ${[...files].slice(0, 3).join(', ')}`)
  console.log(`doc package names: ${unexplained.length} unexplained (record each in scripts/doc-package-names.json with a reason)`)
  process.exit(1)
}
console.log(`doc package names: ${mentioned.size} mentioned, ${known.size} known packages, ${recorded.size} recorded with a reason, 0 unexplained`)
