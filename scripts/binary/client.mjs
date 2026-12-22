import { spawn } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { extname, join, relative } from 'node:path'

const HMR = '@freddie/freddie-client-hmr'
const BINARY = new Set(['.woff2', '.svg', '.png'])
const LEGACY_FONT = /\.(?:woff|ttf|otf|eot)(?:[?#]|$)/
const ORIGIN = 'http://freddie.invalid'

async function serve(root, extra) {
  const home = mkdtempSync(join(tmpdir(), 'freddie-client-'))
  const patch = join(home, 'extra.yml')
  writeFileSync(patch, JSON.stringify([{ insert: extra.map(name => ({ name })) }]))
  const child = spawn(process.execPath, [join(root, 'apps/cli/src/bin.js'), '--profile', 'web', '--patch', patch, '--port', '0', '--no-open'], {
    env: { ...process.env, FREDDIE_HOME: home, FREDDIE_CLIENT_TITLE: 'Freddie' },
    stdio: ['ignore', 'pipe', 'inherit', 'ipc'],
  })
  const exited = new Promise(resolve => child.once('exit', resolve))
  const url = await new Promise((resolve, reject) => {
    let text = ''
    child.stdout.on('data', (chunk) => {
      text += chunk
      const found = /http:\/\/127\.0\.0\.1:\d+/.exec(text)
      if (found !== null) resolve(found[0])
    })
    void exited.then(code => reject(new Error(`the web profile exited with code ${String(code)} before it served the client`)))
  })
  return {
    url,
    async stop() {
      child.kill()
      await exited
      rmSync(home, { recursive: true, force: true })
    },
  }
}

function importMapResolver(imports) {
  const prefixes = Object.keys(imports).filter(key => key.endsWith('/')).sort((a, b) => b.length - a.length)
  return (specifier) => {
    if (imports[specifier] !== undefined) return imports[specifier]
    const prefix = prefixes.find(key => specifier.startsWith(key))
    return prefix === undefined ? undefined : imports[prefix] + specifier.slice(prefix.length)
  }
}

function servedModules(url, imports, entries) {
  const mapped = importMapResolver(imports)
  const loaded = new Map()
  const load = (path) => {
    if (!loaded.has(path)) {
      loaded.set(path, fetch(url + path).then(async (response) => {
        if (!response.ok) throw new Error(`${path}: ${String(response.status)}`)
        return { path: new URL(response.url).pathname, bytes: Buffer.from(await response.arrayBuffer()) }
      }))
    }
    return loaded.get(path)
  }
  return {
    name: 'freddie-served-client',
    setup(build) {
      build.onResolve({ filter: /.*/ }, async ({ path, importer, kind }) => {
        if (kind === 'entry-point') return { path, namespace: 'entry' }
        if (path.startsWith('data:') || LEGACY_FONT.test(path)) return { path, external: true }
        const css = kind === 'import-rule' || kind === 'url-token'
        const target = /^\.{0,2}\//.test(path) || css ? new URL(path, ORIGIN + (importer.startsWith('/') ? importer : '/')) : mapped(path)
        if (target === undefined) return { path, external: true }
        return { path: (await load(target.pathname ?? target)).path, namespace: 'served' }
      })
      build.onLoad({ filter: /.*/, namespace: 'entry' }, ({ path }) => ({ contents: entries[path], loader: extname(path).slice(1) }))
      build.onLoad({ filter: /.*/, namespace: 'served' }, async ({ path }) => {
        const extension = extname(path)
        return { contents: (await load(path)).bytes, loader: BINARY.has(extension) ? 'file' : extension === '.css' ? 'css' : 'js' }
      })
    },
  }
}

const scriptOf = entries => `import { AppWebEntry } from '@freddie/freddie-client-web'
${entries.map((entry, at) => `import * as module${String(at)} from ${JSON.stringify(entry.url)}`).join('\n')}
const modules = { ${entries.map((entry, at) => `${JSON.stringify(entry.url)}: module${String(at)}`).join(', ')} }
const entry = new AppWebEntry(document.getElementById('root'), { importModule: async url => modules[url] })
globalThis.__FREDDIE_SHELL__ = entry
void entry.run()
`

function indexOf(source, page, outputs) {
  const script = Object.keys(outputs).find(path => outputs[path].entryPoint === 'entry:app.js')
  const styles = Object.keys(outputs).find(path => outputs[path].entryPoint === 'entry:styles.css')
  const chunks = outputs[script].imports.filter(({ kind }) => kind === 'import-statement').map(({ path }) => path)
  const head = [
    ...page.match(/<title>.*?<\/title>|<script>globalThis\.process \?\?= .*?<\/script>/g),
    `<link rel="stylesheet" href="/${styles}">`,
    ...chunks.map(path => `<link rel="modulepreload" href="/${path}">`),
  ]
  return source.replace('<head>', () => `<head>${head.join('')}`).replace('src="/src/main.js"', `src="/${script}"`)
}

export async function bundleClient({ esbuild, root, extra }) {
  const server = await serve(root, extra)
  try {
    const page = await (await fetch(server.url)).text()
    const { imports } = JSON.parse(/<script type="importmap">([\s\S]*?)<\/script>/.exec(page)[1])
    const boot = JSON.parse(/__FREDDIE_BOOT__"\] = ([\s\S]*?)<\/script>/.exec(page)[1])
    const entries = boot.entries.filter(entry => entry.id !== HMR)
    const styles = [...page.matchAll(/<link rel="stylesheet"[^>]*href="([^"]+)"/g)].map(([, href]) => `@import ${JSON.stringify(href)};`)
    const { outputFiles, metafile } = await esbuild.build({
      entryPoints: ['app.js', 'styles.css'],
      bundle: true,
      splitting: true,
      format: 'esm',
      platform: 'browser',
      target: 'es2022',
      minify: true,
      legalComments: 'none',
      metafile: true,
      write: false,
      absWorkingDir: root,
      outdir: 'client',
      entryNames: '[name]-[hash]',
      chunkNames: '[name]-[hash]',
      assetNames: '[name]-[hash]',
      plugins: [servedModules(server.url, imports, { 'app.js': scriptOf(entries), 'styles.css': styles.join('\n') })],
      logLevel: 'warning',
    })
    const authored = name => readFileSync(join(root, 'apps/web', name), 'utf8')
    const files = { 'apps/web/index.html': indexOf(authored('index.html'), page, metafile.outputs) }
    for (const name of ['favicon.svg', 'manifest.webmanifest']) files[`apps/web/${name}`] = authored(name)
    for (const { path, contents } of outputFiles) {
      files[`apps/web/${relative(root, path).split('\\').join('/')}`] = contents
    }
    return { files, graph: { rev: boot.rev, entries } }
  } finally {
    await server.stop()
  }
}
