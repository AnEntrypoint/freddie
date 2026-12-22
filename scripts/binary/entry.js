import './runtime.js'
import { ModuleLoader } from '@freddie/cordis-plugin-loader'
import { main } from '../../apps/cli/src/main.js'
import modules from 'virtual:freddie-modules'
import { flushCompileCache } from 'node:module'

const internal = {
  version: 'static',
  hot: false,
  import(name) {
    const load = modules[name]
    if (load === undefined) throw new Error(`freddie binary: no module bundled for ${name}`)
    return load()
  },
}

ModuleLoader.fromInternal = () => internal

main({ exposeInternals: () => {} }).then(() => flushCompileCache()).catch((error) => {
  process.stderr.write(`freddie: ${error instanceof Error ? error.stack ?? error.message : String(error)}\n`)
  process.exit(1)
})
