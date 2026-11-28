import '@freddie/freddie-runtime-node/install-node'

const cases = await import(new URL('../../runtime/test/parity-cases.js', import.meta.url).href)
const expected = process.versions.edge === undefined
  ? new Set([...cases.EDGE_DIFFERENCES].filter(name => name.startsWith('crypto.createHash md4')))
  : cases.EDGE_DIFFERENCES

let mismatches = []
try {
  await cases.runParity('seam', false)
} catch (error) {
  const text = String(error.message)
  const at = text.indexOf('parity failed: ')
  if (at < 0) throw error
  mismatches = JSON.parse(text.slice(at + 15)).mismatches
}

const names = mismatches.map(({ name }) => name)
const unexpected = names.filter(name => !expected.has(name))
const absent = [...expected].filter(name => !names.includes(name))
console.log(`parity-seam: ${cases.sharedCases.length - names.length}/${cases.sharedCases.length} shared cases match through the seam, ${names.length} differ (${expected.size} named)`)
if (unexpected.length > 0 || absent.length > 0) {
  console.log(`PARITY_FAILED unexpected differences: ${JSON.stringify(unexpected)}; named differences that now pass: ${JSON.stringify(absent)}`)
  process.exit(1)
}
