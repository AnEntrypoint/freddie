import { process } from '@freddie/freddie-runtime/process'
import { spawn } from '@freddie/freddie-runtime/child-process'
import { basename } from '@freddie/freddie-runtime/path'

const FX_BINARY = 'fx'

export async function reexecWithExposeInternals() {
  if (basename(process.execPath) === FX_BINARY) return
  const execArgv = process.execArgv ?? []
  if (execArgv.includes('--expose-internals')) return
  const child = spawn(
    process.execPath,
    ['--expose-internals', ...execArgv, process.argv[1], ...process.argv.slice(2)],
    { stdio: 'inherit' },
  )
  const code = await new Promise((resolvePromise) => {
    child.on('exit', (exitCode, signal) => {
      if (signal !== null) {
        process.kill(process.pid, signal)
        return
      }
      resolvePromise(exitCode ?? 1)
    })
  })
  process.exit(code)
}
