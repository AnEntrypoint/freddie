import { guardedPlugin } from './guard.js'

function failureOf(error) {
  if (error instanceof Error) return error
  const message = typeof error === 'object' && error !== null && typeof error.message === 'string'
    ? error.message
    : String(error)
  const failure = new Error(message)
  if (typeof error === 'object' && error !== null && typeof error.stack === 'string') failure.stack = error.stack
  return failure
}

class SettleBoundError extends Error {}

function settleOrTimeout(fiber, timeoutMs, signal) {
  let timer
  const bounded = new Promise((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new SettleBoundError(
        `the Host half's apply() did not settle within ${timeoutMs}ms. apply may be async but must return promptly: `
        + 'register long-running work through ctx.on / ctx.effect / ctx.timeout instead of awaiting it.',
      ))
    }, timeoutMs)
    signal?.addEventListener('abort', () => { reject(new SettleBoundError('the run request was cancelled before the Host half settled')) }, { once: true })
  })
  return Promise.race([fiber.await(), bounded]).finally(() => { clearTimeout(timer) })
}

export async function startHostHalf(group, plugin, reportGuardFailure, { settleTimeoutMs, signal }) {
  await group.await()
  const fiber = group.ctx.plugin(guardedPlugin(plugin, reportGuardFailure))
  try {
    await settleOrTimeout(fiber, settleTimeoutMs, signal)
  } catch (error) {
    if (error instanceof SettleBoundError) Promise.resolve(fiber.dispose()).catch(() => {})
    else await fiber.dispose()
    const failure = failureOf(error)
    if (failure.message.includes('already registered')) {
      throw new Error(
        `${failure.message} — to REPLACE something an earlier dynamic package registered, first cordis_stop that package's id `
        + '(find it with cordis_inspect_self), then run the new version.',
      )
    }
    throw failure
  }
  return fiber
}

export function missingServices(ctx, fiber) {
  return Object.keys(fiber.inject).filter(service => ctx.get(service) === undefined)
}
