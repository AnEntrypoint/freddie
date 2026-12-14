#!/usr/bin/env node
import { runtimeInstallSpecifier } from './runtime-install.js'
await import(await runtimeInstallSpecifier())
const { main } = await import('./main.js')
await main()
