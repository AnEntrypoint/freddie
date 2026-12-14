import { assertUsableApiKey } from '@freddie/freddie-llm'

export class GmRoutes {
  constructor(routes, resolveKey) {
    this.routes = routes
    this.resolveKey = resolveKey
    this.overrides = new Map()
  }

  route(provider) {
    const base = this.routes.get(provider)
    const live = this.overrides.get(provider)?.()
    return base === undefined || live === undefined ? base : { ...base, ...live }
  }

  override(provider, resolve) {
    if (!this.routes.has(provider)) throw new Error(`agent-gm: provider "${provider}" has no route in the plugin config`)
    this.overrides.set(provider, resolve)
    return () => void this.overrides.delete(provider)
  }

  async apiKeyFor(provider) {
    const route = this.route(provider)
    if (route === undefined) throw new Error(`agent-gm: provider "${provider}" has no route in the plugin config`)
    const hit = await this.resolveKey(route.credentialRef)
    if (hit === undefined) throw new Error(`agent-gm: no API key for provider "${provider}"; store ${route.credentialRef} through the credentials service or export it in the launching environment`)
    return assertUsableApiKey(hit.value, 'agent-gm', route.credentialRef)
  }
}
