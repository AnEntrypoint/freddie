import { readdirSync, readFileSync } from 'node:fs'

const live = new Set()
let guarded = false

export function killGroup(pid) {
  try {
    process.kill(-pid, 'SIGKILL')
    return true
  } catch (error) {
    if (error.code === 'ESRCH') return false
    throw error
  }
}

export function groupAlive(pid) {
  try {
    process.kill(-pid, 0)
    return true
  } catch (error) {
    if (error.code === 'ESRCH') return false
    throw error
  }
}

export function stragglers(marker) {
  let entries
  try {
    entries = readdirSync('/proc')
  } catch (error) {
    if (error.code === 'ENOENT') return []
    throw error
  }
  const found = []
  for (const entry of entries) {
    if (!/^\d+$/.test(entry) || Number(entry) === process.pid) continue
    let command
    try {
      command = readFileSync(`/proc/${entry}/cmdline`, 'utf8').replaceAll('\0', ' ')
    } catch (error) {
      if (error.code === 'ENOENT' || error.code === 'ESRCH' || error.code === 'EACCES') continue
      throw error
    }
    if (command.includes(marker)) found.push({ pid: Number(entry), command: command.slice(0, 160) })
  }
  return found
}

function killAll() {
  for (const pid of live) killGroup(pid)
  live.clear()
}

function install() {
  if (guarded) return
  guarded = true
  process.on('exit', killAll)
  for (const [signal, code] of [['SIGINT', 130], ['SIGTERM', 143], ['SIGHUP', 129]]) {
    process.on(signal, () => {
      killAll()
      process.exit(code)
    })
  }
  process.on('uncaughtException', (error) => {
    killAll()
    console.error(error)
    process.exit(1)
  })
  process.on('unhandledRejection', (error) => {
    killAll()
    console.error(error)
    process.exit(1)
  })
}

export function track(child) {
  install()
  live.add(child.pid)
  child.once('exit', () => {
    killGroup(child.pid)
    live.delete(child.pid)
  })
}

export async function reap(child, marker, timeoutMs = 5000) {
  killGroup(child.pid)
  live.delete(child.pid)
  for (let waited = 0; waited < timeoutMs; waited += 50) {
    if (!groupAlive(child.pid) && stragglers(marker).length === 0) return
    await new Promise(resolve => setTimeout(resolve, 50))
  }
  const left = stragglers(marker)
  for (const { pid } of left) {
    try { process.kill(pid, 'SIGKILL') } catch (error) { if (error.code !== 'ESRCH') throw error }
  }
  throw new Error(`a server outlived its test: ${left.map(({ pid, command }) => `${pid} ${command}`).join('; ') || `process group ${child.pid}`}`)
}

export function assertGone(child, marker) {
  const left = stragglers(marker)
  if (groupAlive(child.pid) || left.length > 0) {
    throw new Error(`a server is still running: ${left.map(({ pid }) => pid).join(', ') || `process group ${child.pid}`}`)
  }
}
