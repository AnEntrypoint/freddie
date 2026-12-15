#!/usr/bin/env node
import { spawn } from 'node:child_process'
import process from 'node:process'
import { runWithExposeInternals, selectsWebProfile } from './launch.js'
import { runtimeInstallSpecifier } from './runtime-install.js'

if (!process.execArgv.includes('--expose-internals') && selectsWebProfile(process.argv.slice(2))) {
  await runWithExposeInternals({ spawn, process })
}

await import(await runtimeInstallSpecifier())
const { enableLaunchCompileCache, persistLaunchCompileCache } = await import('./compile-cache.js')
const { main } = await import('./main.js')
let compileCache = false
await main({ beforeProfile: () => { compileCache = enableLaunchCompileCache() } })
if (compileCache) persistLaunchCompileCache()
