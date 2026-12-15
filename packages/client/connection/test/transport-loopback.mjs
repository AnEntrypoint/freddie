import assert from 'node:assert/strict'
import { apply } from '../src/client/index.js'

const handleFor = ({ hostname, transport }) => {
  if (hostname === undefined) delete globalThis.location
  else globalThis.location = { hostname }
  if (transport === undefined) delete globalThis.__FREDDIE_TRANSPORT__
  else globalThis.__FREDDIE_TRANSPORT__ = transport
  let handle
  apply({ provide: (name, value) => { if (name === 'connection') handle = value } })
  return handle
}

const tunnel = isLoopback => ({
  createApiClient: () => ({}),
  fetch: async () => new Response(null),
  ...isLoopback === undefined ? {} : { isLoopback },
})

const cases = [
  ['served web app on a public host', { hostname: 'anentrypoint.github.io' }, false],
  ['served web app on localhost', { hostname: 'localhost' }, true],
  ['served web app on 127.0.0.1', { hostname: '127.0.0.1' }, true],
  ['no page location (in-process)', {}, true],
  ['tunnel without the hook on a public host keeps the location rule', { hostname: 'anentrypoint.github.io', transport: tunnel() }, false],
  ['private tunnel asserting a local host on a public page', { hostname: 'anentrypoint.github.io', transport: tunnel(true) }, true],
  ['transport denying loopback on a loopback page', { hostname: 'localhost', transport: tunnel(false) }, false],
]

try {
  for (const [label, input, expected] of cases) {
    assert.equal(handleFor(input).isLoopback, expected, label)
    console.log(`ok ${label}: isLoopback=${String(expected)}`)
  }
} finally {
  delete globalThis.location
  delete globalThis.__FREDDIE_TRANSPORT__
}
