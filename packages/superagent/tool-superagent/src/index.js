import { ORCHESTRATE_RULES, SUPERAGENT_TOOLS } from 'gm-lib'
import { defineTool } from '@freddie/freddie-tools'

export const name = 'tool-superagent'
export const inject = ['superagent', 'systemPrompt', 'tools']

const ORCHESTRATE_SECTION_ORDER = 110
const PEERS_SECTION_ORDER = 111

const PEERS_SECTION = [
  'In this deployment every peer is a Freddie session in its project folder. The user sees each one in the session list under this chat and can open it,',
  'read its transcript and its subagents, and type into it. A send arrives in the peer as a message from this chat and its turn is a real turn there.',
  'A peer that is busy may be busy because the user is typing in it; read its status and leave it alone.',
  'Peers have the same tools as any Freddie session, including delegation to subagents, which status counts under the peer as open, running and closed.',
  'Reuse what already exists: read status before you instruct, send new work to the peer you have rather than starting another,',
  'and tell a peer to continue with the subagents it already has instead of asking it for a fresh sweep or a new set of subagents on every cycle.',
  'A cycle reads state; it never needs a new peer or new subagents. When a peer reports many open subagents, ask it to close the finished ones.',
  'This chat has only the seven dispatch tools. There is no `watch`: `instruct` waits for the peer turn to end and returns its text, so instructs run one after another.',
  'There is no file or shell tool here and no `gm gate` command: read specs, queue files, decisions and the gate through `cycle`, and ask a peer in an `instruct` to read or edit a file in its folder.',
  '`start` creates the folder when it does not exist yet and lies inside this chat\'s working folder, so start a new project directly.',
  '`stop` cancels the peer\'s running turn and keeps its session, `stopped: false` means no turn was running, and the next `instruct` resumes the peer; there is no process id.',
  '`cycle` lists only queue files that exist, so a peer absent from `queues` has none. Every peer uses the model configured for this deployment; `instruct` takes no model.',
  'In `cycle().host`, `swapTotalMb`, `swapFreeMb` and `orphans` are placeholders (`unmeasured` names them), memory and cpus describe the host this chat runs on, and `runtime` and `build` identify it.',
  'Finish what you are given. A turn ends when the work is done, or when only the user can supply something you need (a credential, a legal confirmation, a fact no tool can show); say that in one line. Never end a turn with a question, a menu of options or an offer, and when told to decide or keep going, choose and act. You have no browser, file or shell tool of your own: every such step is an `instruct` to a peer. When `instruct` returns an error, read `status` or `journal` for that peer, send once more in plain words, and quote the exact error if it repeats. Report only what a tool result showed; never claim an action, file or result that no result confirmed.',
].join(' ')

const PEER = {
  type: 'object',
  additionalProperties: false,
  properties: {
    name: { type: 'string', required: true },
    dir: { type: 'string', required: true },
    session: { type: 'string', required: true },
    sessionSaved: { type: 'boolean', required: true },
    busy: { type: 'boolean', required: true },
    turns: { type: 'integer', required: true },
    lastTurn: {
      type: 'object',
      additionalProperties: false,
      properties: { at: { type: 'string', required: true }, exitCode: { type: 'integer', required: true }, text: { type: 'string' } },
    },
    subagents: {
      type: 'object',
      additionalProperties: false,
      required: true,
      properties: {
        open: { type: 'integer', required: true },
        running: { type: 'integer', required: true },
        closed: { type: 'integer', required: true },
      },
    },
  },
}

const PEERS = { type: 'array', required: true, items: PEER }

const OUTPUTS = {
  list_projects: {
    type: 'object',
    additionalProperties: false,
    properties: {
      peers: { type: 'array', required: true, items: { type: 'string' } },
      projects: { type: 'array', required: true, items: { type: 'string' } },
    },
  },
  start: {
    type: 'object',
    additionalProperties: false,
    properties: {
      name: { type: 'string', required: true },
      dir: { type: 'string', required: true },
      session: { type: 'string', required: true },
    },
  },
  cycle: {
    type: 'object',
    additionalProperties: false,
    properties: {
      peers: PEERS,
      gate: {
        type: 'object',
        additionalProperties: false,
        required: true,
        properties: {
          running: { type: 'integer', required: true },
          queued: { type: 'integer', required: true },
          recent: {
            type: 'array',
            required: true,
            items: {
              type: 'object',
              additionalProperties: false,
              properties: {
                id: { type: 'string', required: true },
                label: { type: 'string', required: true },
                status: { type: 'string', required: true },
                exitCode: { type: 'integer' },
                tree: { type: 'string' },
                createdAt: { type: 'string' },
              },
            },
          },
          dir: { type: 'string', required: true },
        },
      },
      specs: { type: 'array', required: true, items: { type: 'string' } },
      queues: { type: 'object', additionalProperties: true, required: true },
      decisions: { type: 'array', required: true, items: { type: 'string' } },
      host: {
        type: 'object',
        additionalProperties: false,
        required: true,
        properties: {
          freeMb: { type: 'integer', required: true },
          totalMb: { type: 'integer', required: true },
          load1: { type: 'number', required: true },
          cpus: { type: 'integer', required: true },
          swapTotalMb: { type: 'integer', required: true },
          swapFreeMb: { type: 'integer', required: true },
          disk: {
            type: 'object',
            additionalProperties: false,
            required: true,
            properties: {
              totalMb: { type: 'integer', required: true },
              freeMb: { type: 'integer', required: true },
            },
          },
          orphans: { type: 'array', required: true, items: { type: 'string' } },
          cwd: { type: 'string', required: true },
          runtime: { type: 'string', required: true },
          unmeasured: { type: 'array', required: true, items: { type: 'string' } },
          build: { type: 'string' },
        },
      },
    },
  },
  stop: {
    type: 'object',
    additionalProperties: false,
    properties: { name: { type: 'string', required: true }, stopped: { type: 'boolean', required: true } },
  },
  status: { type: 'object', additionalProperties: false, properties: { peers: PEERS } },
  instruct: {
    type: 'object',
    additionalProperties: false,
    properties: {
      name: { type: 'string', required: true },
      exitCode: { type: 'integer', required: true },
      text: { type: 'string', required: true },
      stderr: { type: 'string', required: true },
    },
  },
  journal: {
    type: 'object',
    additionalProperties: false,
    properties: {
      name: { type: 'string', required: true },
      entries: { type: 'array', required: true, items: { type: 'object', additionalProperties: true } },
    },
  },
}

const RENDERERS = {
  start: (_args, value) => `registered peer ${value.name}: session ${value.session} in ${value.dir}`,
  instruct: (_args, value) => {
    const failure = value.stderr === '' ? '' : ` (${value.stderr})`
    return `peer ${value.name} ended its turn with exit code ${value.exitCode}${failure}\n${value.text}`
  },
}

const TITLES = {
  list_projects: () => 'List projects',
  start: args => `Start peer ${args.name}`,
  cycle: () => 'Read the dispatch cycle',
  stop: args => `Stop peer ${args.name}`,
  status: args => (args.name === undefined ? 'Status of every peer' : `Status of peer ${args.name}`),
  instruct: args => `Instruct peer ${args.name}`,
  journal: args => `Journal of peer ${args.name}`,
}

const RAW_INPUTS = { start: args => args.dir, instruct: args => args.prompt }

function parametersOf(tool) {
  return Object.fromEntries(Object.entries(tool.properties).map(([key, property]) => [
    key,
    { ...property, ...tool.required.includes(key) ? { required: true } : {} },
  ]))
}

export function apply(ctx) {
  ctx.systemPrompt.section({ name: 'superagent:orchestrate', order: ORCHESTRATE_SECTION_ORDER, text: ORCHESTRATE_RULES })
  ctx.systemPrompt.section({ name: 'superagent:peers', order: PEERS_SECTION_ORDER, text: PEERS_SECTION })
  for (const tool of SUPERAGENT_TOOLS) {
    const render = RENDERERS[tool.name] ?? ((_args, value) => JSON.stringify(value, null, 2))
    ctx.tools.register(defineTool({
      name: tool.name,
      description: tool.description,
      parameters: parametersOf(tool),
      output: { schema: OUTPUTS[tool.name], render: (args, value) => [{ type: 'text', text: render(args, value) }] },
      execute: (args, exec) => tool.run(ctx.superagent.backendFor(exec.agent, exec.signal), args),
      presentCall: args => ({
        card: 'generic',
        title: TITLES[tool.name](args),
        kind: tool.extra.readOnly === true ? 'read' : 'other',
        ...RAW_INPUTS[tool.name] === undefined ? {} : { rawInput: RAW_INPUTS[tool.name](args) },
      }),
    }))
  }
}
