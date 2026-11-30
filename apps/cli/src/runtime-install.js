import { hasModule } from './capability.js'

export async function runtimeInstallSpecifier() {
  return await hasModule('fx:host') ? '@freddie/freddie-runtime/install-fx' : '@freddie/freddie-runtime-node/install-node'
}
