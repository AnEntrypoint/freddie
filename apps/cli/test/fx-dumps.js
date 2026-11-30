import { spawnSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const FX = process.env.FX_BIN
if (!FX) throw new Error('FX_BIN must name the fx binary')
const JS_ROOT = fileURLToPath(new URL('../../..', import.meta.url))
const FIXTURES = process.env.DUMP_FIXTURES ?? fileURLToPath(new URL('./dumps/', import.meta.url))
const CLEAN_PATH = '/usr/local/bin:/usr/bin:/bin'
const home = mkdtempSync(join(tmpdir(), 'fx-dumps-'))
const env = { PATH: CLEAN_PATH, HOME: home, FREDDIE_HOME: home }
const cases = [
  ['help', ['--help']],
  ...['web', 'headless', 'acp', 'sdk'].map(profile => [profile, ['--profile', profile, '--dump-config']]),
]
const problems = []
for (const [name, args] of cases) {
  const run = spawnSync(FX, ['freddie', '--js-root', JS_ROOT, '--permission-mode', 'yolo', ...args], { env, encoding: 'utf8', timeout: 120000 })
  if (run.status !== 0) problems.push(`${name}: exit ${run.status}: ${run.stderr.slice(0, 200)}`)
  if (run.stderr !== '') problems.push(`${name}: wrote to stderr: ${run.stderr.slice(0, 200)}`)
  const expected = readFileSync(join(FIXTURES, `${name}.txt`), 'utf8')
  if (run.stdout !== expected) {
    const got = run.stdout.split('\n')
    const want = expected.split('\n')
    const line = want.findIndex((text, index) => got[index] !== text)
    problems.push(`${name}: differs from the Node baseline at line ${line + 1}: ${JSON.stringify(got[line])} vs ${JSON.stringify(want[line])}`)
  }
}
rmSync(home, { recursive: true, force: true })
if (problems.length > 0) {
  console.log('FX_DUMPS_FAILED ' + JSON.stringify(problems))
  process.exit(1)
}
console.log(`fx-dumps: fx freddie --help and the web, headless, acp and sdk --dump-config are byte-identical to the Node baseline with node absent from PATH (${cases.length} outputs)`)
