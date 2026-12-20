import { escalationHintMarker, sandboxDenialMarker } from '@freddie/freddie-sandbox'

function streamText(output, stream) {
  if (!output.truncated) return output.text
  const whole = output.text.slice(output.text.indexOf('\n') + 1)
  if (output.spillPath !== undefined) return `[earlier ${stream} was cut; only its tail is shown. Full ${stream}: ${output.spillPath}]\n${whole}`
  return `[earlier ${stream} was cut and is not saved; only its tail is shown. To see all of it, redirect the command's output to a file and read that file]\n${whole}`
}

export function renderResult(
  result,
  escalationModes = [],
) {
  const out = streamText(result.stdout, 'stdout')
  const err = streamText(result.stderr, 'stderr')

  let body = out
  if (err.length > 0) {
    if (body.length > 0 && !body.endsWith('\n')) body += '\n'
    body += `[stderr]\n${err}`
  }
  if (body.length === 0) body = '(no output)'

  const markers = []
  if (result.sandbox?.denied) {
    markers.push(sandboxDenialMarker(result.sandbox.mode))
    if (escalationModes.length > 0) {
      markers.push(escalationHintMarker('command'))
    }
  }
  if (result.timedOut) markers.push(`[timed out after ${result.timeoutMs}ms]`)
  if (result.signal !== null) {
    markers.push(`[killed by signal: ${result.signal}]`)
  } else if (result.exitCode !== 0) {
    markers.push(`[exit code: ${result.exitCode}]`)
  }
  if (markers.length === 0) return body

  if (!body.endsWith('\n')) body += '\n'
  return body + markers.join('\n')
}

export function renderProcessRead(
  read,
  sandbox,
  escalationModes = [],
) {
  const notices = []
  if (read.lossy) {
    const paths = [read.stdoutSpillPath, read.stderrSpillPath].filter((path) => path !== undefined)
    notices.push(`[some output was dropped from memory; ${paths.length > 0 ? `full output: ${paths.join(', ')}` : 'it is not saved; redirect the command output to a file to keep all of it'}]`)
  }
  if (sandbox?.runnerFailed) {
    notices.push(`[sandbox: the sandbox runner itself failed under ${sandbox.mode} mode — the command did not run; this is a sandbox problem, not a command failure]`)
  } else if (sandbox?.denied) {
    notices.push(sandboxDenialMarker(sandbox.mode))
    if (escalationModes.length > 0) {
      notices.push(escalationHintMarker('command'))
    }
  }
  if (notices.length === 0) return read.delta
  return `${read.delta}${read.delta.length > 0 && !read.delta.endsWith('\n') ? '\n' : ''}${notices.join('\n')}`
}

export { parseExitStatus } from '@freddie/freddie-shell'
