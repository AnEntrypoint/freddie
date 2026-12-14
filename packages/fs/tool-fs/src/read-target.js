import { FsError } from '@freddie/freddie-fs'
import { sessionResolveOptions } from './session-cwd.js'

export async function directoryEntryNames(ctx, target, exec) {
  const entries = await ctx.fs.listDir(target, exec.signal)
  return entries
    .filter(entry => !entry.name.startsWith('.') && entry.name !== 'node_modules')
    .map(entry => (entry.type === 'directory' ? `${entry.name}/` : entry.name))
    .sort((left, right) => left.localeCompare(right))
}

export async function resolveRegularReadTarget(ctx, exec, requestedPath, { allowDirectory = false } = {}) {
  const target = await ctx.fs.resolve(requestedPath, sessionResolveOptions(exec, requestedPath))
  const info = await ctx.fs.stat(target, exec.signal)
  if (info === undefined) {
    ctx.emit('fs/observed', target, { kind: 'absent' }, exec)
    throw new FsError(`cannot read "${target.displayPath}": not found`, 'FS_NOT_FOUND')
  }
  if (info.type === 'directory') {
    if (allowDirectory) return { target, info }
    throw new FsError(`cannot read "${target.displayPath}": it is a directory, not a file`, 'FS_NOT_REGULAR_FILE')
  }
  if (info.type !== 'file') {
    throw new FsError(`cannot read "${target.displayPath}": not a regular file`, 'FS_NOT_REGULAR_FILE')
  }
  return { target, info }
}
