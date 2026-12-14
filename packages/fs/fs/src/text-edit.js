import { FsError } from './types.js'

export function normalizeLineEndings(content) {
  return content.replaceAll('\r\n', '\n')
}

export function detectLineEndings(raw) {
  const sample = raw.slice(0, 4096)
  const crlfCount = sample.split('\r\n').length - 1
  const lfCount = sample.split('\n').length - 1 - crlfCount
  return crlfCount > lfCount ? 'CRLF' : 'LF'
}

export function restoreLineEndings(content, lineEndings) {
  return lineEndings === 'LF' ? content : normalizeLineEndings(content).split('\n').join('\r\n')
}

function countOccurrences(content, needle) {
  let count = 0
  let index = 0
  while (true) {
    const found = content.indexOf(needle, index)
    if (found === -1) return count
    count += 1
    index = found + needle.length
  }
}

export function applyLiteralEdit(content, oldString, newString, replaceAll, displayPath) {
  const oldNorm = normalizeLineEndings(oldString)
  if (oldNorm.length === 0) {
    throw new FsError('old_string must be a non-empty string', 'FS_EDIT_NOT_FOUND')
  }
  const newNorm = normalizeLineEndings(newString)
  const replacements = countOccurrences(content, oldNorm)
  if (replacements === 0) {
    throw new FsError(`old_string was not found in "${displayPath}"`, 'FS_EDIT_NOT_FOUND')
  }
  if (!replaceAll && replacements > 1) {
    throw new FsError(`old_string matched ${replacements} times in "${displayPath}"; provide a more specific old_string or set replace_all to true`, 'FS_AMBIGUOUS_EDIT')
  }
  return { content: content.split(oldNorm).join(newNorm), replacements }
}

export function assertWritable(existing, expected, displayPath) {
  if (existing && existing.type !== 'file') {
    throw new FsError(`cannot write "${displayPath}": not a regular file`, 'FS_NOT_REGULAR_FILE')
  }
  if (expected?.kind === 'replaceIfVersion') {
    if (!existing) throw new FsError(`cannot write "${displayPath}": file no longer exists`, 'FS_STALE_VERSION')
    if (existing.version !== expected.version) {
      throw new FsError(`cannot write "${displayPath}": file changed since it was read`, 'FS_STALE_VERSION')
    }
  } else if (expected?.kind === 'createIfAbsent' && existing) {
    throw new FsError(`cannot overwrite existing "${displayPath}" without reading it first`, 'FS_NOT_OBSERVED')
  }
}

export function assertEditable(existing, expected, displayPath) {
  if (!existing) throw new FsError(`cannot edit "${displayPath}": file changed since it was read`, 'FS_STALE_VERSION')
  if (existing.type !== 'file') throw new FsError(`cannot edit "${displayPath}": not a regular file`, 'FS_NOT_REGULAR_FILE')
  if (expected && existing.version !== expected.version) {
    throw new FsError(`cannot edit "${displayPath}": file changed since it was read`, 'FS_STALE_VERSION')
  }
}
