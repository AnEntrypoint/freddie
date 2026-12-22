import { HarnessError } from './error.js'

const METHOD_FAILED = -32000

export class JsonRpc {
  waiting = new Map()
  lastId = 0

  constructor(process, { answer, notified }) {
    this.process = process
    this.answer = answer
    this.notified = notified
    this.finished = this.read()
    this.finished.catch(() => {})
  }

  async read() {
    try {
      for await (const message of this.process.messages()) this.receive(message)
      throw await this.process.ended()
    } catch (error) {
      this.failure = error
      for (const { reject } of this.waiting.values()) reject(error)
      this.waiting.clear()
      throw error
    }
  }

  receive(message) {
    if (message.method === undefined) {
      const call = this.waiting.get(message.id)
      if (call === undefined) return
      this.waiting.delete(message.id)
      if (message.error === undefined) call.resolve(message.result)
      else call.reject(new HarnessError(`${this.process.title} refused ${call.method}: ${message.error.message}`, 'REFUSED'))
    } else if (message.id === undefined) {
      this.notified(message.method, message.params)
    } else {
      Promise.resolve().then(() => this.answer(message.method, message.params)).then(
        result => this.process.write({ jsonrpc: '2.0', id: message.id, result }),
        error => this.process.write({ jsonrpc: '2.0', id: message.id, error: { code: METHOD_FAILED, message: error.message } }),
      )
    }
  }

  request(method, params) {
    if (this.failure !== undefined) return Promise.reject(this.failure)
    const call = Promise.withResolvers()
    const id = this.lastId += 1
    this.waiting.set(id, { ...call, method })
    this.process.write({ jsonrpc: '2.0', id, method, params })
    return call.promise
  }

  notify(method, params) {
    this.process.write({ jsonrpc: '2.0', method, ...params === undefined ? {} : { params } })
  }
}
