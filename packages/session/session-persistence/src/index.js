import { Service } from '@freddie/cordis'
import { SessionPreparation } from '@freddie/freddie-session'

export { SessionPersistenceRevision } from './revision.js'

export {
  DEFAULT_PREPARED_SESSION_CACHE_SIZE,
  DEFAULT_WRITE_BATCH_MAX_DELAY_MS,
  MAX_WRITE_BATCH_DELAY_MS,
  PersistenceCoordinator,
  SessionFormatUnsupportedError,
  SessionPersistenceCorruptionError,
  sessionFormatVersionRefusal,
} from './coordinator.js'

export class SessionPersistence extends Service {
  constructor(ctx) {
    super(ctx, 'sessionPersistence')
  }

  readRaw(_id, signal) {
    if (signal?.aborted === true) {
      return Promise.reject(signal.reason instanceof Error ? signal.reason : new Error('aborted'))
    }
    return Promise.reject(new Error('this session persistence backend does not expose raw artifacts'))
  }

  delete(_id) {
    return Promise.reject(new Error('this session persistence backend does not support deleting sessions'))
  }

  async prepare(id, signal) {
    signal?.throwIfAborted()
    const loaded = await this.load(id)
    signal?.throwIfAborted()
    const sessions = this.ctx.get('sessions')
    if (sessions === undefined) {
      throw new Error('cannot prepare a session: SessionStore is not configured')
    }
    return SessionPreparation.create(sessions.prepare(id, {
      seed: loaded.events.map(event => structuredClone(event)),
      meta: structuredClone(loaded.meta),
      seedSource: 'persistence',
    }))
  }

}

export default SessionPersistence
