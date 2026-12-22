import { execFileSync } from 'node:child_process'
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join, relative, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { fileURLToPath } from 'node:url'
import { bundleClient } from './client.mjs'
import { VIRTUAL_ROOT_URL } from './vfs.js'

const ESBUILD_VERSION = '0.28.2'
const POSTJECT_VERSION = '1.0.0-alpha.6'
const SEA_FUSE = 'NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(HERE, '../..')
const CLI = join(ROOT, 'apps/cli')
const BUNDLES = ['@freddie/freddie-base', '@freddie/freddie-headless', '@freddie/freddie-web-app', '@freddie/freddie-agent-team-profile']
const PRESETS = join(CLI, 'config/agent-presets')
const WORKERS = [
  'packages/code-runtime/code-runtime-worker-thread/src/worker.js',
  'packages/workflow/workflow-worker-thread/src/worker.js',
]
const STUBS = {
  sharp: 'stubs/sharp.js',
  'node-pty': 'stubs/node-pty.js',
  '@vscode/ripgrep': 'stubs/ripgrep.js',
  '@freddie/freddie-typert-loader': 'typert-loader.js',
  '@freddie/freddie-runtime-node/install-node': 'runtime.js',
  '@freddie/freddie-client-modules': 'stubs/client-modules.js',
  '@freddie/freddie-client-css-manifest': 'stubs/client-source.js',
  '@freddie/freddie-client-vendor-modules': 'stubs/client-source.js',
  '@freddie/freddie-client-hmr': 'stubs/client-source.js',
}
const NATIVE = ['node-pty', 'sharp']
const PICKED_AT_RUN_TIME = ['native', 'browse'].flatMap(kind => [`@freddie/freddie-host-directory-picker-${kind}`, `@freddie/freddie-client-ui-directory-picker-${kind}`])
const REWRITES = [
  [/^const require = createRequire\(import\.meta\.url\)$/m, ''],
  ["require.resolve('@freddie/freddie-web-frontend/index.html')", "fileURLToPath(new URL('../../../../apps/web/index.html', import.meta.url))"],
  ["import.meta.resolve('open')", "(() => { throw new Error('the single-file build cannot start a browser') })()"],
]

const { values: options } = parseArgs({
  allowNegative: true,
  options: {
    out: { type: 'string' },
    script: { type: 'string' },
    arch: { type: 'string', default: process.arch },
    node: { type: 'string', default: process.execPath },
    target: { type: 'string', default: process.platform },
    ripgrep: { type: 'string' },
    'code-cache': { type: 'boolean' },
    minify: { type: 'boolean', default: false },
    keep: { type: 'string' },
    metafile: { type: 'string' },
  },
})
if ((options.out === undefined) === (options.script === undefined)) throw new Error('usage: node scripts/binary/build.mjs --script <directory> [--target linux|darwin|win32] [--arch x64|arm64] [--minify], or --out <file> [--node <node binary>] [--target linux|darwin|win32] [--ripgrep <rg binary>|none] [--no-code-cache] [--minify] [--keep <dir>] [--metafile <file>]')

function installTools() {
  const dir = process.env.FREDDIE_BINARY_TOOLS ?? join(tmpdir(), `freddie-binary-tools-${ESBUILD_VERSION}-${POSTJECT_VERSION}`)
  const present = name => existsSync(join(dir, 'node_modules', name, 'package.json'))
  if (!present('esbuild') || !present('postject')) {
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'package.json'), '{ "private": true }\n')
    execFileSync('npm', ['install', '--no-save', '--ignore-scripts', `esbuild@${ESBUILD_VERSION}`, `postject@${POSTJECT_VERSION}`], { cwd: dir, stdio: 'inherit', shell: process.platform === 'win32' })
  }
  return dir
}

const toolsDir = installTools()
const toolsRequire = createRequire(join(toolsDir, 'package.json'))
const esbuild = toolsRequire('esbuild')
const client = await bundleClient({ esbuild, root: ROOT, extra: PICKED_AT_RUN_TIME.filter(name => name.includes('-client-ui-')) })
const yaml = createRequire(join(ROOT, 'framework/include/package.json'))('js-yaml')

const isJsExpr = value => value !== null && typeof value === 'object' && '__jsExpr' in value
const JsExpr = yaml.defineScalarTag('tag:yaml.org,2002:js', {
  resolve: data => (typeof data === 'string' ? { __jsExpr: data } : yaml.NOT_RESOLVED),
  identify: isJsExpr,
  represent: data => data.__jsExpr,
})
const schema = new yaml.Schema([...yaml.JSON_SCHEMA.tags, JsExpr])

const packageNameOf = specifier => specifier.split('/').slice(0, specifier.startsWith('@') ? 2 : 1).join('/')
const walk = dir => readdirSync(dir, { withFileTypes: true }).flatMap(entry => (entry.isDirectory() ? walk(join(dir, entry.name)) : [join(dir, entry.name)]))
const posix = path => path.split('\\').join('/')

function rowSpecifiers(node, found = new Set()) {
  if (Array.isArray(node)) node.forEach(child => rowSpecifiers(child, found))
  else if (node !== null && typeof node === 'object' && !isJsExpr(node)) {
    if (typeof node.name === 'string' && node.name.startsWith('@')) found.add(node.name)
    Object.values(node).forEach(child => rowSpecifiers(child, found))
  }
  return found
}

const bundleDir = name => realpathSync(join(CLI, 'node_modules', name))
const files = Object.fromEntries(Object.keys(client.files).map(key => [key, null]))
const addFile = (path) => {
  files[posix(relative(ROOT, path))] = readFileSync(path, 'utf8')
}
const addVirtual = (key, path) => {
  files[key] = readFileSync(path, 'utf8')
}

addFile(join(CLI, 'package.json'))
for (const file of walk(PRESETS)) addFile(file)
const specifiers = new Set(PICKED_AT_RUN_TIME)
for (const name of BUNDLES) {
  const dir = bundleDir(name)
  const manifest = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'))
  const patch = join(dir, manifest.freddie.bundle.patch)
  addVirtual(`apps/cli/node_modules/${name}/package.json`, join(dir, 'package.json'))
  addVirtual(`apps/cli/node_modules/${name}/${posix(manifest.freddie.bundle.patch).replace(/^\.\//, '')}`, patch)
  rowSpecifiers(yaml.load(readFileSync(patch, 'utf8'), { schema })).forEach(specifier => specifiers.add(specifier))
}
for (const file of walk(PRESETS).filter(path => /\.ya?ml$/.test(path))) {
  rowSpecifiers(yaml.load(readFileSync(file, 'utf8'), { schema })).forEach(specifier => specifiers.add(specifier))
}

const candidateDirs = [CLI, ...BUNDLES.map(bundleDir), ROOT]

const typertOf = (name) => {
  for (const dir of candidateDirs) {
    try {
      const manifest = JSON.parse(readFileSync(createRequire(join(dir, 'package.json')).resolve(`${name}/package.json`), 'utf8'))
      return manifest.exports?.['./typert'] === undefined ? undefined : `${name}/typert`
    } catch (error) {
      if (error.code !== 'MODULE_NOT_FOUND' && error.code !== 'ERR_PACKAGE_PATH_NOT_EXPORTED') throw error
    }
  }
  return undefined
}
const typertEntries = [...new Set([...specifiers].map(packageNameOf))].map(name => [name, typertOf(name)]).filter(([, entry]) => entry !== undefined)

const lazyMap = entries => `export default {\n${entries.map(([key, target]) => `  ${JSON.stringify(key)}: () => import(${JSON.stringify(target)}),`).join('\n')}\n}\n`

function resolvePlugin(workers, files) {
  const virtual = {
    'virtual:freddie-vfs': () => `export default ${JSON.stringify(files)}\n`,
    'virtual:freddie-client-graph': () => `export default ${JSON.stringify(client.graph)}\n`,
    'virtual:freddie-workers': () => `export default ${JSON.stringify(workers)}\n`,
    'virtual:freddie-modules': () => lazyMap([...specifiers].sort().map(specifier => [specifier, specifier])),
    'virtual:freddie-typert': () => lazyMap(typertEntries),
  }
  return {
    name: 'freddie-binary',
    setup(build) {
      build.onResolve({ filter: /^virtual:/ }, args => (args.path in virtual ? { path: args.path, namespace: 'freddie-virtual' } : undefined))
      build.onLoad({ filter: /.*/, namespace: 'freddie-virtual' }, args => ({ contents: virtual[args.path](), loader: 'js', resolveDir: CLI }))
      build.onResolve({ filter: /^[^./]/ }, async (args) => {
        if (args.pluginData?.skip === true || args.kind === 'entry-point') return undefined
        if (options.script !== undefined && NATIVE.includes(args.path)) return { path: args.path, external: true }
        const stub = STUBS[args.path]
        if (stub !== undefined) return { path: join(HERE, stub) }
        const fromRepoRoots = args.namespace === 'freddie-virtual' || args.importer.startsWith(HERE)
        if (!fromRepoRoots) return undefined
        for (const dir of candidateDirs) {
          const result = await build.resolve(args.path, { resolveDir: dir, kind: args.kind, pluginData: { skip: true } })
          if (result.errors.length === 0) return result
        }
        return undefined
      })
      build.onLoad({ filter: /\.js$/, namespace: 'file' }, (args) => {
        const source = readFileSync(args.path, 'utf8')
        if (!source.includes('import.meta.')) return undefined
        const text = REWRITES.reduce((code, [from, to]) => code.replace(from, to), source)
        const url = `${VIRTUAL_ROOT_URL}${posix(relative(ROOT, realpathSync(args.path)))}`
        return { contents: text.replaceAll('import.meta.url', JSON.stringify(url)), loader: 'js', resolveDir: dirname(args.path) }
      })
    },
  }
}

const work = options.keep === undefined ? mkdtempSync(join(tmpdir(), 'freddie-binary-')) : resolve(options.keep)
mkdirSync(work, { recursive: true })

async function bundle(entry, outfile, workers, files) {
  const result = await esbuild.build({
    entryPoints: [entry],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node24',
    outfile,
    metafile: true,
    legalComments: 'none',
    minify: options.minify,
    sourcemap: false,
    plugins: [resolvePlugin(workers, files)],
    logLevel: 'warning',
  })
  return result.metafile
}

const workerSources = {}
for (const worker of WORKERS) {
  const entry = join(work, `worker-${worker.replaceAll('/', '_')}`)
  writeFileSync(`${entry}.entry.js`, `import ${JSON.stringify(join(ROOT, worker))}\n`)
  await bundle(`${entry}.entry.js`, `${entry}.cjs`, {}, {})
  workerSources[worker] = readFileSync(`${entry}.cjs`, 'utf8')
}

const main = join(work, 'freddie.cjs')
const metafile = await bundle(join(HERE, 'entry.js'), main, workerSources, files)
if (options.metafile !== undefined) writeFileSync(resolve(options.metafile), JSON.stringify(metafile))
const workerFiles = Object.keys(metafile.inputs).filter(input => existsSync(join(ROOT, input)) && !input.includes('node_modules') && /new URL\('\.\/worker\.js', import\.meta\.url\)/.test(readFileSync(join(ROOT, input), 'utf8')))
const unbundled = workerFiles.filter(input => !WORKERS.includes(join(dirname(input), 'worker.js').split('\\').join('/')))
if (unbundled.length > 0) throw new Error(`worker entries missing from WORKERS: ${unbundled.join(', ')}`)

const writeClient = dir => Object.entries(client.files).map(([key, bytes]) => {
  const path = join(dir, key)
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, bytes)
  return [key, path]
})
const contents = `${specifiers.size} plugin modules, ${typertEntries.length} typert manifests, ${Object.keys(files).length} virtual files`

if (options.script !== undefined) {
  const out = resolve(options.script)
  writeClient(out)
  copyFileSync(main, join(out, 'freddie.cjs'))
  const versionOf = (name, owner) => JSON.parse(readFileSync(join(ROOT, owner, 'node_modules', name, 'package.json'), 'utf8')).version
  const natives = [`node-pty@${versionOf('node-pty', 'packages/subprocess/subprocess-local')}`, `sharp@${versionOf('sharp', 'packages/attachment/attachment-local')}`]
  execFileSync('npm', ['install', '--prefix', out, '--no-save', '--no-package-lock', '--ignore-scripts', '--os', options.target, '--cpu', options.arch, ...natives], { stdio: 'inherit', shell: process.platform === 'win32' })
  const pty = join(out, 'node_modules/node-pty')
  for (const name of ['deps', 'src', 'third_party', 'scripts', 'typings']) rmSync(join(pty, name), { recursive: true, force: true })
  for (const name of readdirSync(join(pty, 'prebuilds'))) if (name !== `${options.target}-${options.arch}`) rmSync(join(pty, 'prebuilds', name), { recursive: true })
  if (options.keep === undefined) rmSync(work, { recursive: true, force: true })
  console.log(`${out}: freddie.cjs ${statSync(join(out, 'freddie.cjs')).size} bytes, ${contents}`)
  process.exit(0)
}

function findRipgrep() {
  if (options.ripgrep === 'none') return undefined
  if (options.ripgrep !== undefined) return resolve(options.ripgrep)
  const exe = options.target === 'win32' ? 'rg.exe' : 'rg'
  const owner = createRequire(join(ROOT, 'packages/fs/tool-fs-search/package.json'))
  const wrapper = createRequire(owner.resolve('@vscode/ripgrep'))
  try {
    return wrapper.resolve(`@vscode/ripgrep-${options.target}-${process.arch}/bin/${exe}`)
  } catch (error) {
    if (error.code !== 'MODULE_NOT_FOUND') throw error
    return undefined
  }
}

const ripgrep = findRipgrep()
const blob = join(work, 'freddie.blob')
const config = {
  main,
  output: blob,
  disableExperimentalSEAWarning: true,
  useCodeCache: options['code-cache'] ?? options.node === process.execPath,
  assets: { ...Object.fromEntries(writeClient(work)), ...ripgrep === undefined ? {} : { rg: ripgrep } },
}
writeFileSync(join(work, 'sea-config.json'), JSON.stringify(config, null, 2))
execFileSync(process.execPath, ['--experimental-sea-config', join(work, 'sea-config.json')], { stdio: 'inherit' })

const out = resolve(options.target === 'win32' && !options.out.endsWith('.exe') ? `${options.out}.exe` : options.out)
mkdirSync(dirname(out), { recursive: true })
copyFileSync(options.node, out)
chmodSync(out, 0o755)
if (options.target === 'darwin') execFileSync('codesign', ['--remove-signature', out], { stdio: 'inherit' })
const postject = join(toolsDir, 'node_modules/postject/dist/cli.js')
execFileSync(process.execPath, [postject, out, 'NODE_SEA_BLOB', blob, '--sentinel-fuse', SEA_FUSE, ...options.target === 'darwin' ? ['--macho-segment-name', 'NODE_SEA'] : []], { stdio: 'inherit' })
if (options.target === 'darwin') execFileSync('codesign', ['--sign', '-', out], { stdio: 'inherit' })
const blobBytes = statSync(blob).size
if (options.keep === undefined) rmSync(work, { recursive: true, force: true })

console.log(`${out}: ${statSync(out).size} bytes, ${blobBytes} blob bytes, ${contents}, ripgrep ${ripgrep === undefined ? 'not embedded' : 'embedded'}`)
