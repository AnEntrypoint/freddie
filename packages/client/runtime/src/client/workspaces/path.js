export function resolveWorkspacePath(cwd, path) {
  if (path.startsWith('/') || isWindowsStylePath(path)) return path
  if (cwd === undefined || cwd === '') return path
  const base = cwd.replace(/[/\\]+$/, '')
  const rel = path.replace(/^[/\\]+/, '')
  return `${base}/${rel}`
}

export function relativeInside(cwd, absolute) {
  if (cwd === undefined || cwd === '') return undefined
  const base = `${cwd.replace(/[/\\]+$/, '')}/`
  return absolute.startsWith(base) && absolute.length > base.length ? absolute.slice(base.length) : undefined
}

function isWindowsStylePath(value) {
  return /^[A-Za-z]:[/\\]/.test(value) || value.startsWith('\\\\')
}

export function abbreviateHomePath(path, home) {
  if (home === undefined || home === '') return path
  if (isWindowsStylePath(path) || isWindowsStylePath(home)) return path
  const root = home.replace(/\/+$/, '')
  if (root === '' || root === '/') return path
  if (path.replace(/\/+$/, '') === root) return '~'
  if (path.startsWith(`${root}/`)) return `~${path.slice(root.length)}`
  return path
}
