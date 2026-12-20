import { HarnessError } from '@freddie/freddie-llm'

const SANDBOX_UNAVAILABLE = 'SANDBOX_UNAVAILABLE'

export class SandboxUnavailableError extends HarnessError {
  constructor(mode, detail) {
    super(
      `sandbox mode "${mode}" is requested but no sandbox backend is usable on this host, so the command `
      + 'did not run: it is never run unconfined in this mode. Fix: install bubblewrap or run a '
      + 'Landlock-enforcing kernel (Linux), or make sandbox-exec usable (macOS); or switch the session to the '
      + 'danger-full-access permission mode (FREDDIE_PERMISSION_MODE=danger-full-access when launching freddie), '
      + 'which runs commands unconfined.'
      + (detail === undefined ? '' : ` Runner failure: ${detail}`),
      SANDBOX_UNAVAILABLE,
    )
    this.name = 'SandboxUnavailableError'
  }
}
