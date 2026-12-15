import { constants, enableCompileCache, flushCompileCache } from 'node:module'
import { process } from '@freddie/freddie-runtime/process'
import { freddieHomePath } from '@freddie/freddie-home-paths'

export function enableLaunchCompileCache() {
  if (process.env.NODE_DISABLE_COMPILE_CACHE !== undefined) return false
  const result = enableCompileCache(freddieHomePath('cache', 'compile'))
  if (result.status === constants.compileCacheStatus.FAILED) {
    process.stderr.write(`freddie: compile cache unavailable: ${result.message}\n`)
    return false
  }
  return true
}

export function persistLaunchCompileCache() {
  flushCompileCache()
}
