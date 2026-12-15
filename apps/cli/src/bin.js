#!/usr/bin/env node
import { runtimeInstallSpecifier } from './runtime-install.js'
await import(await runtimeInstallSpecifier())
const { enableLaunchCompileCache, persistLaunchCompileCache } = await import('./compile-cache.js')
const { main } = await import('./main.js')
let compileCache = false
await main({ beforeProfile: () => { compileCache = enableLaunchCompileCache() } })
if (compileCache) persistLaunchCompileCache()
