import { process } from '@freddie/freddie-runtime/process'
import { spawn } from '@freddie/freddie-runtime/child-process'
import { runWithExposeInternals } from './launch.js'

export async function reexecWithExposeInternals() {
  if ((process.execArgv ?? []).includes('--expose-internals')) return
  await runWithExposeInternals({ spawn, process })
}
