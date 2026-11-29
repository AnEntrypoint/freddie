#!/usr/bin/env node
import { runtimeInstallSpecifier } from './runtime-install.js'
await import(await runtimeInstallSpecifier())
await import('./main.js')
