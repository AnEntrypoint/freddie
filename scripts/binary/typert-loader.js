import { validateTypertManifest } from '@freddie/freddie-typert-loader/src/index.js'
import manifests from 'virtual:freddie-typert'

export { Config, inject, name } from '@freddie/freddie-typert-loader/src/index.js'

export async function apply(ctx, config) {
  const configured = new Set(config.packages)
  const registered = new Map()
  const pending = new Map()
  let active = true
  ctx.effect(function* () {
    yield () => { active = false }
  }, 'typert loader lifetime')

  const qualifies = (entryName) => {
    if (configured.has(entryName)) return true
    for (const entry of ctx.loader.entries()) {
      if (entry.options.name === entryName && entry.fiber !== undefined && !entry.disabled) return true
    }
    return false
  }

  const settle = (entryName) => {
    const load = manifests[entryName]
    if (load === undefined) return undefined
    if (!qualifies(entryName)) {
      registered.get(entryName)?.()
      registered.delete(entryName)
      return undefined
    }
    if (registered.has(entryName) || pending.has(entryName)) return undefined
    const task = load().then((module) => {
      const manifest = validateTypertManifest(entryName, module.TYPERT)
      if (active && qualifies(entryName) && !registered.has(entryName)) registered.set(entryName, ctx.typert.register(manifest))
    })
    pending.set(entryName, task)
    const done = () => { pending.delete(entryName) }
    void task.then(done, done)
    return task
  }

  let queued = false
  const dirty = new Set()
  ctx.on('internal/plugin', (fiber) => {
    const entryName = fiber.entry?.options.name
    if (entryName === undefined) return
    dirty.add(entryName)
    if (queued) return
    queued = true
    queueMicrotask(() => {
      queued = false
      if (!active) return
      for (const name of [...dirty]) {
        dirty.delete(name)
        settle(name)?.catch(error => ctx.logger.error(error))
      }
    })
  })

  for (const entryName of configured) dirty.add(entryName)
  for (const entry of ctx.loader.entries()) dirty.add(entry.options.name)
  const failures = []
  const tasks = [...dirty].map((entryName) => {
    dirty.delete(entryName)
    return settle(entryName)?.catch((error) => { failures.push(error) })
  })
  await Promise.all(tasks)
  if (failures.length > 0) {
    throw new AggregateError(failures, `typert-loader: ${String(failures.length)} typert contributor(s) failed to register:\n${failures.map(error => `  - ${error.message}`).join('\n')}`)
  }
}
