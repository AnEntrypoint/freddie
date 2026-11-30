import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const budgets = JSON.parse(readFileSync(join(ROOT, 'scripts', 'doc-budgets.manifest.json'), 'utf8'))

const words = text => text.replace(/```[\s\S]*?```/g, ' ').split(/\s+/).filter(Boolean).length

const over = []
for (const [file, ceiling] of Object.entries(budgets)) {
  const count = words(readFileSync(join(ROOT, file), 'utf8'))
  if (count > ceiling) over.push(`${file}: ${count} words, ceiling ${ceiling}`)
}
if (over.length > 0) {
  console.log('DOC_BUDGET_FAILED ' + JSON.stringify(over))
  process.exit(1)
}
console.log(`doc budgets: ${Object.keys(budgets).length} file(s) within their ceilings`)
