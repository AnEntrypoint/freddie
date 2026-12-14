import { Service } from '@freddie/cordis'
import { scrubbedParentEnv as scrubParentEnv } from 'gm-lib/node/subprocess'
import { FREDDIE_ENV_PREFIX } from './types.js'
import { process } from '@freddie/freddie-runtime/process'

export { FREDDIE_ENV_PREFIX } from './types.js'

export function scrubbedParentEnv() {
  return scrubParentEnv(process.env, { dropPrefixes: [FREDDIE_ENV_PREFIX] })
}

export class SubprocessRuntime extends Service {
  constructor(ctx) {
    super(ctx, 'subprocess')
  }

  resolveExecutable(command, env, signal) {
    throw new Error('SubprocessRuntime.resolveExecutable is abstract and must be implemented by a concrete provider')
  }

  spawn(spec) {
    throw new Error('SubprocessRuntime.spawn is abstract and must be implemented by a concrete provider')
  }

  spawnTerminal(spec) {
    throw new Error('SubprocessRuntime.spawnTerminal is abstract and must be implemented by a concrete provider')
  }
}

export default SubprocessRuntime
