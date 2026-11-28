import '@freddie/freddie-runtime-node/install-node'
import { readFileSync, writeFileSync } from '@freddie/freddie-runtime/fs'
import { tmpdir } from '@freddie/freddie-runtime/os'
import { process } from '@freddie/freddie-runtime/process'
import { Context } from '@freddie/cordis'
import {
  ESCALATION_TARGETS,
  WIDER_MODES,
  SANDBOX_MODES,
  SandboxUnavailableError,
  approveEscalation,
  classifyDenial,
  classifyRunnerFailure,
  effectiveSandboxMode,
  escalationHintMarker,
  sandboxDenialMarker,
  setSandboxMode,
  validateEscalationArgs,
  writableRoots,
} from '../src/index.js'
import { LocalSandboxProvider } from '../src/provider.js'
import { SandboxPolicyService } from '../src/policy.js'

const FIXTURE = new URL('./policy-witness-fixture.json', import.meta.url)
const WORKSPACE = '/w/project'
const normalize = value => JSON.parse(JSON.stringify(value).replaceAll(tmpdir(), 'TMPDIR'))
const outcome = (run) => {
  try {
    return { value: run() }
  } catch (error) {
    return { threw: { name: error.name, code: error.code, message: error.message } }
  }
}
const asyncOutcome = async (run) => {
  try {
    return { value: await run() }
  } catch (error) {
    return { threw: { name: error.name, message: error.message } }
  }
}

function provider(internals, config = {}) {
  const instance = new LocalSandboxProvider(new Context(), { runnerCommand: [], runnerFailureSignatures: [], probeTimeoutMs: 5000, ...config })
  instance.internals = { landlockLauncher: '/launcher/landlock-run', seatbeltExec: 'sandbox-exec', ...internals }
  return instance
}

const observed = { runners: {}, errors: {}, policy: {}, escalation: {}, classifiers: {}, roots: {} }

const CASES = {
  'linux, bwrap works and landlock would too': { platform: 'linux', probeBwrap: () => true, probeLandlock: () => 'full' },
  'linux, bwrap unusable and landlock full': { platform: 'linux', probeBwrap: () => false, probeLandlock: () => 'full' },
  'linux, bwrap unusable and landlock partial': { platform: 'linux', probeBwrap: () => false, probeLandlock: () => 'partial' },
  'linux, nothing usable': { platform: 'linux', probeBwrap: () => false, probeLandlock: () => 'unusable' },
  'darwin, seatbelt': { platform: 'darwin', probeSeatbelt: () => true },
  'an unsupported platform': { platform: 'freebsd' },
}
for (const [label, internals] of Object.entries(CASES)) {
  observed.runners[label] = {}
  for (const mode of SANDBOX_MODES) {
    const confined = outcome(() => provider(internals).confine(['bash', '-c', 'echo hi'], { mode, workspaceRoot: WORKSPACE }))
    observed.runners[label][mode] = normalize(confined)
  }
}
observed.runners['a configured runner command'] = Object.fromEntries(SANDBOX_MODES.map(mode => [mode, normalize(outcome(() => provider({}, { runnerCommand: ['my-runner', '--strict'], runnerFailureSignatures: ['strict failure'] }).confine(['ls'], { mode, workspaceRoot: WORKSPACE })))]))
observed.errors.unavailable = new SandboxUnavailableError('workspace-write', 'probe failed').message
observed.errors.configuration = [
  outcome(() => provider({}, { runnerFailureSignatures: ['x'] })),
  outcome(() => provider({}, { runnerCommand: ['r'] })),
  outcome(() => provider({}, { runnerCommand: ['r'], runnerFailureSignatures: [' '] })),
  outcome(() => provider({}, { probeTimeoutMs: 0 })),
].map(entry => entry.threw?.message ?? 'accepted')

const contributions = []
const policyContext = new Context()
policyContext.provide('systemPrompt', { context: contribution => contributions.push(contribution) })
const session = (events, cwd) => ({ id: 's1', events, header: { cwd }, append: (type, data) => events.push({ type, data }) })
const service = new SandboxPolicyService(policyContext, { mode: 'workspace-write', workspaceRoot: WORKSPACE })
await new Promise(resolve => setTimeout(resolve, 20))
observed.policy.noSession = service.resolve({})
observed.policy.explicitMode = service.resolve({ mode: 'danger-full-access' })
observed.policy.sessionCwd = service.resolve({ session: session([], '/other/project') })
const overridden = session([], '/other/project')
setSandboxMode(overridden, 'read-only')
setSandboxMode(overridden, 'danger-full-access')
observed.policy.sessionOverrideLastWins = service.resolve({ session: overridden })
observed.policy.explicitBeatsOverride = service.resolve({ session: overridden, mode: 'read-only' })
observed.policy.fold = { empty: effectiveSandboxMode([]) ?? null, last: effectiveSandboxMode(overridden.events), appended: overridden.events.map(event => event.type) }
observed.policy.defaults = { read: new SandboxPolicyService(new Context(), { mode: 'read-only', workspaceRoot: WORKSPACE }).resolve({}).mode }
observed.policy.context = {}
const text = contributions[0]?.text
for (const mode of SANDBOX_MODES) {
  const modeSession = session([], '/other/project')
  setSandboxMode(modeSession, mode)
  observed.policy.context[mode] = text?.({ agent: { session: modeSession } }) ?? null
}
observed.policy.contributionName = contributions[0]?.name ?? null
observed.policy.noSessionContext = text?.({}) ?? null

observed.escalation.targets = { ESCALATION_TARGETS, WIDER_MODES }
observed.escalation.markers = { denied: SANDBOX_MODES.map(sandboxDenialMarker), hint: escalationHintMarker('command') }
observed.escalation.validate = [
  [undefined, undefined], ['workspace-write', undefined], [undefined, 'because'], ['workspace-write', '   '], ['workspace-write', 'needs to write the build output'],
].map(([permissions, justification]) => outcome(() => validateEscalationArgs(permissions, justification)).threw?.message ?? 'accepted')

const approver = (answer) => ({ request: async request => { approver.seen.push({ reason: request.reason, toolName: request.toolName, callId: request.callId }); return answer } })
approver.seen = []
const request = (effectiveMode, requestedMode) => ({ requestedMode, effectiveMode, justification: 'write the report', subject: 'command' })
const approval = answer => ({ approver: approver(answer), agent: {}, toolName: 'bash', callId: 'call_1' })
observed.escalation.approve = {}
for (const [effective, requested] of [['read-only', 'workspace-write'], ['read-only', 'danger-full-access'], ['workspace-write', 'danger-full-access'], ['workspace-write', 'workspace-write'], ['danger-full-access', 'workspace-write']]) {
  for (const answer of ['allowed-once', 'rejected', 'cancelled', 'unavailable']) {
    approver.seen.length = 0
    const result = await asyncOutcome(() => approveEscalation(request(effective, requested), approval(answer)))
    observed.escalation.approve[`${effective} to ${requested}, user says ${answer}`] = { ...result, asked: approver.seen.length }
  }
}
observed.escalation.approve['no approver'] = await asyncOutcome(() => approveEscalation(request('read-only', 'workspace-write'), { agent: {} }))
observed.escalation.approve['no agent'] = await asyncOutcome(() => approveEscalation(request('read-only', 'workspace-write'), { approver: approver('allowed-once') }))
approver.seen.length = 0
await approveEscalation(request('read-only', 'workspace-write'), approval('allowed-once'))
observed.escalation.approvalRequest = approver.seen[0]

observed.classifiers.denial = [
  [1, 'bash: x: Read-only file system', ['read-only file system']],
  [0, 'Read-only file system', ['read-only file system']],
  [null, 'Read-only file system', ['read-only file system']],
  [2, 'other failure', ['read-only file system']],
].map(([exitCode, text, signatures]) => classifyDenial({ exitCode, stderr: { text } }, signatures))
observed.classifiers.runner = [
  [1, 'bwrap: No permissions to create a new namespace', [{ fatalSignatures: ['bwrap: '] }]],
  [125, 'landlock-run: failed\nlandlock-run: partial enforcement (older Landlock ABI)', [{ allowedExitCodes: [125], fatalSignatures: ['landlock-run: '], informationalLines: ['landlock-run: partial enforcement (older Landlock ABI)'] }]],
  [125, 'landlock-run: partial enforcement (older Landlock ABI)', [{ allowedExitCodes: [125], fatalSignatures: ['landlock-run: '], informationalLines: ['landlock-run: partial enforcement (older Landlock ABI)'] }]],
  [3, 'landlock-run: failed', [{ allowedExitCodes: [125], fatalSignatures: ['landlock-run: '] }]],
].map(([exitCode, stderr, rules]) => classifyRunnerFailure(exitCode, stderr, rules) ?? null)
observed.roots = Object.fromEntries(SANDBOX_MODES.map(mode => [mode, normalize(writableRoots({ mode, workspaceRoot: WORKSPACE }))]))

if (process.argv.includes('--write')) {
  writeFileSync(FIXTURE, JSON.stringify(observed, null, 1) + '\n')
  console.log('policy-witness: recorded')
} else {
  const recorded = JSON.parse(readFileSync(FIXTURE, 'utf8'))
  const problems = []
  for (const section of Object.keys({ ...observed, ...recorded })) {
    for (const key of new Set([...Object.keys(observed[section] ?? {}), ...Object.keys(recorded[section] ?? {})])) {
      if (JSON.stringify(observed[section]?.[key]) !== JSON.stringify(recorded[section]?.[key])) problems.push(`${section}.${key}`)
    }
  }
  if (problems.length > 0) {
    console.log('POLICY_WITNESS_FAILED ' + JSON.stringify(problems))
    process.exit(1)
  }
  console.log(`policy-witness: ${Object.keys(CASES).length + 1} runner scenarios, the policy precedence, ${Object.keys(observed.escalation.approve).length} escalation outcomes and the denial texts match the recorded decisions`)
}
