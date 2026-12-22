import { open, readdir, realpath, stat } from '@freddie/freddie-runtime/fs-promises'
import { homedir } from '@freddie/freddie-runtime/os'
import { join } from '@freddie/freddie-runtime/path'
import { process } from '@freddie/freddie-runtime/process'

const HEAD_BYTES = 64 * 1024
const TITLE_CHARS = 120

async function headOf(path) {
  const file = await open(path)
  try {
    const { buffer, bytesRead } = await file.read({ buffer: new Uint8Array(HEAD_BYTES) })
    return new TextDecoder().decode(buffer.subarray(0, bytesRead))
  } finally {
    await file.close()
  }
}

function parsed(line) {
  try {
    return JSON.parse(line)
  } catch {
    return undefined
  }
}

function titleOf(head) {
  for (const line of head.split('\n')) {
    const entry = parsed(line)
    if (entry?.type !== 'user' || entry.isMeta === true) continue
    const { content } = entry.message
    const text = typeof content === 'string' ? content : content.find(block => block.type === 'text')?.text
    if (text !== undefined) return text.replace(/\s+/g, ' ').trim().slice(0, TITLE_CHARS)
  }
  return undefined
}

export async function savedConversations(dir, limit) {
  const root = join(process.env.CLAUDE_CONFIG_DIR ?? join(homedir(), '.claude'), 'projects', (await realpath(dir)).replace(/[^a-zA-Z0-9]/g, '-'))
  const names = await readdir(root).catch((error) => {
    if (error.code === 'ENOENT') return []
    throw error
  })
  const files = await Promise.all(names.filter(name => name.endsWith('.jsonl')).map(async name => ({ id: name.slice(0, -'.jsonl'.length), path: join(root, name), at: (await stat(join(root, name))).mtimeMs })))
  const recent = files.sort((a, b) => b.at - a.at).slice(0, limit)
  const found = await Promise.all(recent.map(async ({ id, path, at }) => ({ id, title: titleOf(await headOf(path)), at: new Date(at).toISOString() })))
  return found.filter(conversation => conversation.title !== undefined)
}
