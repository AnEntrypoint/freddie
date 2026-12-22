import { fileURLToPath } from 'node:url'

export const VIRTUAL_ROOT_URL = 'file:///C:/$freddie/'

const VIRTUAL = /^[\\/]?C:[\\/]\$freddie(?:[\\/](.*))?$/i

export function createVfs(files, external) {
  const directories = new Set([''])
  for (const key of Object.keys(files)) {
    for (let at = key.lastIndexOf('/'); at > 0; at = key.lastIndexOf('/', at - 1)) directories.add(key.slice(0, at))
  }
  const keyOf = (path) => {
    const text = path instanceof URL ? fileURLToPath(path) : typeof path === 'string' ? path : undefined
    const match = text === undefined ? null : VIRTUAL.exec(text)
    return match === null ? undefined : (match[1] ?? '').replaceAll('\\', '/').replace(/\/+$/, '')
  }
  const kindOf = key => (key in files ? 'file' : directories.has(key) ? 'directory' : undefined)
  const missing = (syscall, path) => Object.assign(
    new Error(`ENOENT: no such file or directory, ${syscall} '${path}'`),
    { code: 'ENOENT', errno: -2, syscall, path },
  )
  const bytesOf = key => (files[key] === null ? external(key) : Buffer.from(files[key]))
  const stat = (path, syscall) => {
    const key = keyOf(path)
    const kind = kindOf(key)
    if (kind === undefined) throw missing(syscall, path)
    return {
      size: kind === 'file' ? bytesOf(key).length : 0,
      mtimeMs: 0,
      mtime: new Date(0),
      mode: kind === 'file' ? 0o100444 : 0o40555,
      isFile: () => kind === 'file',
      isDirectory: () => kind === 'directory',
      isSymbolicLink: () => false,
    }
  }
  const read = (path, options) => {
    const key = keyOf(path)
    if (kindOf(key) !== 'file') throw missing('open', path)
    const encoding = typeof options === 'string' ? options : options?.encoding
    return encoding === undefined || encoding === null ? bytesOf(key) : bytesOf(key).toString(encoding)
  }
  const list = (path, options) => {
    const key = keyOf(path)
    if (kindOf(key) !== 'directory') throw missing('scandir', path)
    const prefix = key === '' ? '' : `${key}/`
    const names = new Set()
    for (const name of [...Object.keys(files), ...directories]) {
      if (name !== key && name.startsWith(prefix)) names.add(name.slice(prefix.length).split('/')[0])
    }
    const sorted = [...names].sort()
    if (options?.withFileTypes !== true) return sorted
    return sorted.map((name) => {
      const kind = kindOf(`${prefix}${name}`)
      return { name, parentPath: path, path, isFile: () => kind === 'file', isDirectory: () => kind === 'directory', isSymbolicLink: () => false }
    })
  }
  const access = (path) => {
    if (kindOf(keyOf(path)) === undefined) throw missing('access', path)
  }
  const sync = {
    existsSync: path => kindOf(keyOf(path)) !== undefined,
    readFileSync: read,
    statSync: path => stat(path, 'stat'),
    lstatSync: path => stat(path, 'lstat'),
    readdirSync: list,
    realpathSync: path => path,
    accessSync: access,
    symlinkSync: () => undefined,
  }
  const asynchronous = {
    readFile: async (path, options) => read(path, options),
    stat: async path => stat(path, 'stat'),
    lstat: async path => stat(path, 'lstat'),
    readdir: async (path, options) => list(path, options),
    realpath: async path => path,
    access: async path => access(path),
    open: async (path) => {
      if (kindOf(keyOf(path)) === undefined) throw missing('open', path)
      return { stat: async () => stat(path, 'fstat'), readFile: async options => read(path, options), close: async () => undefined }
    },
  }
  const overlay = (real, table, targetIndex = 0) => {
    const wrapped = { ...real }
    for (const [name, virtual] of Object.entries(table)) {
      const original = real[name]
      if (typeof original !== 'function') continue
      const guarded = (...args) => (keyOf(args[targetIndex]) === undefined ? original(...args) : virtual(...args))
      wrapped[name] = name === 'realpathSync' ? Object.assign(guarded, { native: guarded }) : guarded
    }
    return wrapped
  }
  return {
    keyOf,
    fs: (real) => ({ ...overlay(real, sync), promises: overlay(real.promises, asynchronous) }),
    fsPromises: real => overlay(real, asynchronous),
  }
}
