import { activeRuntime } from './runtime.js'

const { sqlite } = activeRuntime()

export const DatabaseSync = sqlite.DatabaseSync
