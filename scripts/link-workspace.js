#!/usr/bin/env node
import { lstatSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const SCOPE_DIR = join(ROOT, 'node_modules', '@freddie')
const GROUPS = ['packages', 'framework', 'apps', 'native']

const manifests = (dir) => {
  const out = []
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry)
    if (!statSync(path).isDirectory() || entry === 'node_modules') continue
    const pkg = join(path, 'package.json')
    try { lstatSync(pkg); out.push(pkg) } catch { out.push(...manifests(path)) }
  }
  return out
}

mkdirSync(SCOPE_DIR, { recursive: true })
let linked = 0
for (const group of GROUPS) {
  let found
  try { found = manifests(join(ROOT, group)) } catch { continue }
  for (const pkgPath of found) {
    const { name } = JSON.parse(readFileSync(pkgPath, 'utf8'))
    if (typeof name !== 'string' || !name.startsWith('@freddie/')) continue
    const link = join(ROOT, 'node_modules', name)
    mkdirSync(dirname(link), { recursive: true })
    try { rmSync(link, { force: true, recursive: false }) } catch {}
    symlinkSync(relative(dirname(link), dirname(pkgPath)), link, 'dir')
    linked += 1
  }
}
console.log(`workspace links: ${linked} @freddie packages linked under node_modules`)
