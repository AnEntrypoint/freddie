import { HarnessError } from './error.js'

const ignoreBrokenPipe = () => {}

export class LineProcess {
  constructor(handle, title, graceMs) {
    this.handle = handle
    this.title = title
    this.graceMs = graceMs
    handle.stdin.on('error', ignoreBrokenPipe)
  }

  write(message) {
    this.handle.stdin.write(`${JSON.stringify(message)}\n`)
  }

  async* messages() {
    const decoder = new TextDecoder()
    let rest = ''
    for await (const chunk of this.handle.stdout) {
      const lines = decoder.decode(chunk, { stream: true }).split('\n')
      lines[0] = rest + lines[0]
      rest = lines.pop()
      for (const line of lines) if (line.trim() !== '') yield this.parse(line)
    }
    if (rest.trim() !== '') yield this.parse(rest)
  }

  parse(line) {
    try {
      return JSON.parse(line)
    } catch (error) {
      throw new HarnessError(`${this.title} wrote a line that is not JSON: ${line.slice(0, 200)}`, 'PROTOCOL', { cause: error })
    }
  }

  async ended() {
    const { exitCode, signal } = await this.handle.done
    const reason = this.handle.collected.stderr.readFrom(0).text.trim()
    return new HarnessError(`${this.title} ended before its turn did (${signal === null ? `exit code ${exitCode}` : signal})${reason === '' ? '' : `: ${reason}`}`, 'ENDED')
  }

  async close() {
    this.handle.stdin.end()
    const timer = setTimeout(() => this.handle.terminate(), this.graceMs)
    try {
      await this.handle.done
    } finally {
      clearTimeout(timer)
      this.handle.terminate()
    }
  }
}
