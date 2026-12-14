import { missingServices } from './lifecycle.js'

const FAILURE_LIMIT = 20
const FIBER_PHASES = ['pending', 'loading', 'active', 'failed', null, 'unloading']
const EMPTY_INPUT = { type: 'object', properties: {}, additionalProperties: false }
const JSON_OUTPUT = { description: 'JSON data owned by this inspect provider.' }

export class ReloadFailureLog {
  records = []

  record(filename, error) {
    this.records.push({
      at: new Date().toISOString(),
      file: String(filename),
      message: error instanceof Error ? error.message : String(error),
    })
    if (this.records.length > FAILURE_LIMIT) this.records.splice(0, this.records.length - FAILURE_LIMIT)
  }
}

export function configInspectProvider(ctx, failures) {
  return {
    manifest: {
      id: 'Config',
      description: 'The live plugin composition and the hot-reload failures of the profile patch layers, for checking that an edit to cordis.patch.yml or a plugin file took effect.',
      methods: [
        {
          name: 'listEntries',
          description: 'Every mounted plugin entry with its Loader id, module specifier, enablement and fiber phase, plus `waitingFor` when it is parked on services that do not exist.',
          inputSchema: EMPTY_INPUT,
          outputSchema: JSON_OUTPUT,
        },
        {
          name: 'listReloadFailures',
          description: `The last ${FAILURE_LIMIT} patch-layer reloads that were rejected since boot, newest last, each with its file, time and error message. A rejected reload leaves the previous composition running.`,
          inputSchema: EMPTY_INPUT,
          outputSchema: JSON_OUTPUT,
        },
      ],
    },
    query(method) {
      if (method === 'listReloadFailures') return Promise.resolve({ failures: [...failures.records] })
      if (method !== 'listEntries') throw new Error(`unknown Config inspect method "${method}"`)
      const loader = ctx.get('loader')
      if (loader === undefined) throw new Error('this composition has no Loader, so there are no configurable entries')
      const entries = []
      for (const entry of loader.entries()) {
        if (entry.options.group) continue
        const waitingFor = entry.fiber === undefined ? [] : missingServices(ctx, entry.fiber)
        entries.push({
          id: String(entry.id),
          name: entry.options.name,
          enabled: !entry.disabled,
          phase: entry.fiber === undefined ? null : FIBER_PHASES[entry.fiber.state],
          ...waitingFor.length === 0 ? {} : { waitingFor },
        })
      }
      return Promise.resolve({ entries })
    },
  }
}
