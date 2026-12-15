import assert from 'node:assert/strict'
import '../../../util/runtime-node/src/install-node.js'
import { Context } from '@freddie/cordis'
import SettingsProvider from '../../../settings/settings/src/index.js'
import { SettingsSchemaService } from '../../ui-settings/src/client/schema.js'
import { Config } from '../../../llm/llm-gm/src/index.js'
import { createSettingsSchemaOperations } from '../src/client/schema-operations.js'

const ctx = new Context()
class MemorySettings extends SettingsProvider {
  writable = true
  load() { return Promise.resolve({}) }
  persist() { return Promise.resolve() }
}
ctx.plugin(MemorySettings)
const base = { provider: 'deepseek-official', baseURL: 'https://api.deepseek.com' }
const settings = await new Promise(resolve => ctx.inject(['settings'], (sctx) => {
  sctx.settings.register('llm-gm', Config, { base })
  resolve(sctx.settings)
}))

const view = settings.describe().find(entry => entry.ns === 'llm-gm')
const schema = createSettingsSchemaOperations(new SettingsSchemaService(ctx))
const node = schema.rehydrate(view.schema)
const draft = { models: [{ id: 'model-x' }] }

const userLayerOnly = schema.validate(node, draft)
console.log(`user layer alone: ${userLayerOnly}`)
assert.match(userLayerOnly, /provider/)

const composed = schema.validate(node, schema.compose(view.base, draft))
console.log(`base composed under the user layer: ${composed}`)
assert.equal(composed, undefined)

await settings.update('llm-gm', draft)
assert.equal(settings.get('llm-gm').provider, 'deepseek-official')
assert.equal(settings.get('llm-gm').models[0].id, 'model-x')
assert.deepEqual(schema.compose(view.base, { baseURL: 'https://x' }), { provider: 'deepseek-official', baseURL: 'https://x' })
assert.deepEqual(schema.compose(undefined, draft), draft)
assert.equal(schema.validate(node, schema.compose(view.base, { models: [{ name: 'no id' }] })).includes('id'), true)
console.log('ok')
await ctx.dispose?.()
