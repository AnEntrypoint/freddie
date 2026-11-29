import { reply } from './harness.js'
import { startWeb } from './web.js'

const mode = process.argv[2]
const web = await startWeb({ respond: (request, res) => reply(res, { text: request.tools ? 'x' : 'title' }) })
console.log(`WORK ${web.context.work}`)
if (mode === 'forget') process.exit(0)
if (mode === 'throw') throw new Error('the test body failed')
await new Promise(() => {})
