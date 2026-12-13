import '@freddie/freddie-runtime-node/install-node'
import { subpaths } from './subpaths.js'
import { checkContract } from './check.js'

checkContract('node', subpaths)
