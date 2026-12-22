import { Service } from '@freddie/cordis'
import boot from 'virtual:freddie-client-graph'

export default class BundledClientModules extends Service {
  static inject = ['webServer', 'loader']

  constructor(ctx) {
    super(ctx, 'clientModules')
    ctx.on('webserver/index-inject', (table) => {
      table.push({ kind: 'global', name: '__FREDDIE_BOOT__', value: this.graph() })
    })
  }

  graph() {
    const mounted = new Set()
    for (const entry of this.ctx.loader.entries()) {
      if (entry.fiber !== undefined && !entry.disabled) mounted.add(entry.options.name)
    }
    return { rev: boot.rev, entries: boot.entries.filter(entry => mounted.has(entry.id)) }
  }
}
