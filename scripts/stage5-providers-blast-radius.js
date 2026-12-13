import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const FAMILY = {
  '@freddie/freddie-llm': 'core message and provider types: stays',
  '@freddie/freddie-llm-deepseek': 'the live model provider on the runtime-node path: stays until the gm-lib engine serves the model calls',
  '@freddie/freddie-llm-pi-ai': 'user-configured multi-provider adapter (settings namespace llm-pi-ai): stays until gm-lib providers replace it',
  '@freddie/freddie-llm-retry': 'retry wrapper around the provider calls: stays until gm-lib retries are verified',
  '@freddie/freddie-token-meter': 'context meter the browser reads for every session: stays on the host',
}
const SKIP = new Set(['node_modules', '.git', 'runs', '.playwriter', '.gm', 'vendor', 'vendor-modules', '.artifacts', '.agents'])
const files = []
function walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(entry.name)) continue
    const path = join(dir, entry.name)
    if (entry.isDirectory()) walk(path)
    else if (/\.(js|mjs|cjs|json|yml)$/.test(entry.name)) files.push(path)
  }
}
walk(ROOT)
const texts = files.map(path => [path, readFileSync(path, 'utf8')])
for (const [name, verdict] of Object.entries(FAMILY)) {
  const live = { manifests: 0, bundleRows: 0, sourceImports: 0 }
  for (const [path, text] of texts) {
    if (!text.includes(name)) continue
    const rel = relative(ROOT, path)
    if (rel.endsWith('package.json')) live.manifests += 1
    else if (rel.endsWith('.yml')) live.bundleRows += 1
    else if (!rel.includes('/test/') && /\.(js|mjs)$/.test(rel)) live.sourceImports += 1
  }
  console.log(`${name} manifests=${live.manifests} bundleRows=${live.bundleRows} sourceImports=${live.sourceImports} :: ${verdict}`)
}
