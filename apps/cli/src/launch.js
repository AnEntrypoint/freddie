export function selectsWebProfile(argv) {
  let profile
  for (let index = 0; index < argv.length; index++) {
    const token = argv[index]
    if (token === '--profile') {
      profile = argv[++index]
      continue
    }
    if (token.startsWith('--profile=')) {
      profile = token.slice('--profile='.length)
      continue
    }
    if (token === '--patch') {
      index++
      continue
    }
    if (token.startsWith('--patch=')) continue
    if (token === '--dump-config' || token === '--dump-default-config') return false
    if (token.startsWith('-')) return profile === 'web'
    return (profile ?? token) === 'web'
  }
  return profile === 'web'
}

export async function runWithExposeInternals({ spawn, process }) {
  const child = spawn(
    process.execPath,
    ['--expose-internals', ...process.execArgv, process.argv[1], ...process.argv.slice(2)],
    { stdio: ['inherit', 'inherit', 'inherit', 'ipc'] },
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

export function onLauncherExit(process, onExit) {
  if (process.channel === undefined) return
  process.channel.unref()
  process.once('disconnect', onExit)
}
