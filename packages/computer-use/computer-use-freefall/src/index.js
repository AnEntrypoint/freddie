import { isDeepStrictEqual } from '@freddie/freddie-runtime/util'
import { homedir } from '@freddie/freddie-runtime/os'
import { askOutsideSandbox } from '@freddie/freddie-command-tool'
import { AttachmentId } from '@freddie/freddie-attachment'
import { ComputerUseProviderName } from '@freddie/freddie-computer-use/brand'
import { credentialRef } from '@freddie/freddie-credentials'
import { installSettingsSection, settingsNamespace } from '@freddie/freddie-settings'
import { defineTool } from '@freddie/freddie-tools'
import z from '@freddie/schemastery'
import { DESKTOP_TOOL, NOT_INSTALLED, createFreefall, freefallArgs, freefallPlanner, runDesktop } from 'gm-lib/node/freefall'

export const name = 'computer-use-freefall'
export const inject = ['agentDefaultModel', 'agentEngine', 'attachments', 'computerUse', 'credentials', 'llm', 'sandboxPolicy', 'subprocess', 'tools']

export const Config = z.object({
  provider: z.string().default(''),
  model: z.string().default(''),
  decider: z.string().default('local'),
  deciderKeyEnv: z.string().role('credential-ref').default(''),
  mode: z.union(['', 'dry-run', 'background', 'guide']).default(''),
  autoStart: z.boolean().default(true),
  command: z.string().default('freefall'),
  port: z.number().step(1).min(1).max(65535).default(8765),
  startMs: z.number().step(1).min(1).default(120_000),
  settleMs: z.number().step(1).min(0).default(1_000),
  taskWaitMs: z.number().step(1).min(1).default(60_000),
  timeoutMs: z.number().step(1).min(1).default(240_000),
  maxLogBytes: z.number().step(1).min(1).default(65_536),
  graceMs: z.number().step(1).min(1).default(3_000),
})

const ACTIVE = new Set(['active', 'queued'])
const SCREEN_OPS = new Set(['observe', 'act', 'run_task', 'set_mode'])

function assertPlannerNamed({ provider, model }) {
  if (provider !== '' && model === '') throw new Error(`computer-use-freefall: provider "${provider}" needs a model`)
}

function endingOf({ exitCode, signal }, { stdout, stderr }) {
  const said = [stdout, stderr].map(stream => stream.readFrom(0).text.trim()).filter(text => text !== '').join('\n')
  return `Freefall ended with ${signal ?? `exit code ${exitCode}`}: ${said.split('\n').slice(-3).join('\n')}`
}

function pictureContent(picture) {
  const attachment = { type: 'image', attachment: { ...picture, attachmentId: AttachmentId(picture.attachmentId) } }
  const original = picture.originalDimensions
  if (original === undefined) return [attachment]
  const x = (original.width / picture.width).toFixed(3)
  const y = (original.height / picture.height).toFixed(3)
  return [{ type: 'text', text: `The picture is shown at ${picture.width}x${picture.height}: multiply its X by ${x} and its Y by ${y}.` }, attachment]
}

function titleOf({ op, lines, text, id, mode }) {
  const detail = { act: lines?.join('; '), run_task: text, task_status: id, set_mode: mode }[op]
  return detail === undefined ? `Desktop: ${op}` : `Desktop ${op}: ${detail}`
}

export function apply(ctx, config) {
  assertPlannerNamed(config)
  ctx.computerUse.register(ComputerUseProviderName('freefall'))

  let source = () => config
  let call
  let brain = null

  const deciderKey = async (deciderKeyEnv) => {
    if (deciderKeyEnv === '') return {}
    const key = await ctx.credentials.resolve(credentialRef(deciderKeyEnv))
    if (key === undefined) throw new Error(`computer-use-freefall: no key ${deciderKeyEnv} for the safety checker; store it on the Models page or export it`)
    return { [deciderKeyEnv]: key.value }
  }

  const planOf = async ({ command, port, provider, model, decider, deciderKeyEnv }) => {
    const chosen = ctx.agentDefaultModel.currentSelection()
    const route = await ctx.agentEngine.routeFor(provider || chosen.provider, model || chosen.model)
    const planner = freefallPlanner(route.provider, route.apiKey)
    return { command, args: freefallArgs({ port, planner: planner.spec, decider }), env: { ...await deciderKey(deciderKeyEnv), ...planner.env } }
  }

  const start = async () => {
    const settings = source()
    const plan = await planOf(settings)
    let program
    try {
      program = await ctx.subprocess.resolveExecutable(plan.command)
    } catch (error) {
      throw new Error(`${NOT_INSTALLED}, and set its path in the Computer use card of the settings when it is not on PATH (${error.message})`, { cause: error })
    }
    const handle = ctx.subprocess.spawn({
      argv: [program, ...plan.args],
      cwd: homedir(),
      env: { ...plan.env, FREEFALL_EXIT_WITH_APP: '1' },
      stdio: { stdin: 'pipe', stdout: { maxBytes: settings.maxLogBytes }, stderr: { maxBytes: settings.maxLogBytes } },
      graceMs: settings.graceMs,
    })
    const started = { handle, plan, call }
    brain = started
    try {
      return endingOf(await handle.done, handle.collected)
    } finally {
      if (brain === started) brain = null
    }
  }

  const stop = async ({ handle }) => {
    handle.terminate()
    await handle.waitForExit()
  }

  const followSettings = async () => {
    const running = brain
    if (running === null || isDeepStrictEqual(await planOf(source()), running.plan)) return
    const tasks = await running.call('tasks')
    if (!tasks.some(task => ACTIVE.has(task.state))) await stop(running)
  }

  const connect = () => {
    const { port, autoStart, startMs } = source()
    call = createFreefall({ port, startMs, start: autoStart ? start : null })
  }
  connect()
  installSettingsSection(ctx, settingsNamespace('computer-use'), Config, config, {
    validate: assertPlannerNamed,
    setSource: (current) => { source = current },
    onChange: connect,
  })

  ctx.effect(() => async () => {
    if (brain !== null) await stop(brain)
  }, 'computer-use-freefall: started program')

  askOutsideSandbox(ctx, DESKTOP_TOOL.name, 'Freefall shows the screen to the model and operates programs')

  const chatModel = async ({ agent, signal }) => {
    const { provider, model } = agent?.session.requestHeader()?.config ?? agent?.options ?? {}
    if (provider === undefined || model === undefined) return { model, seesPictures: false }
    const { inputModalities } = await ctx.llm.resolveModelInfo(provider, model, signal)
    return { model, seesPictures: inputModalities?.includes('image') === true }
  }

  ctx.tools.register(defineTool({
    name: DESKTOP_TOOL.name,
    description: DESKTOP_TOOL.description,
    timeoutMs: config.timeoutMs,
    parameters: Object.fromEntries(Object.entries(DESKTOP_TOOL.properties).map(([key, schema]) => [key, DESKTOP_TOOL.required.includes(key) ? { ...schema, required: true } : schema])),
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          answer: { type: 'string', required: true },
          picture: {
            type: 'object',
            additionalProperties: false,
            properties: {
              attachmentId: { type: 'string', required: true },
              mediaType: { type: 'string', required: true },
              bytes: { type: 'integer', required: true },
              width: { type: 'integer', required: true },
              height: { type: 'integer', required: true },
              name: { type: 'string' },
              originalDimensions: {
                type: 'object',
                additionalProperties: false,
                properties: { width: { type: 'integer', required: true }, height: { type: 'integer', required: true } },
              },
            },
          },
        },
      },
      render: (_args, { answer, picture }) => [{ type: 'text', text: answer }, ...picture === undefined ? [] : pictureContent(picture)],
    },
    async execute(args, exec) {
      const { signal } = exec
      const { mode, settleMs, taskWaitMs } = source()
      if (mode !== '' && args.mode !== undefined && args.mode !== mode) throw new Error(`the settings of Freddie keep Freefall in mode "${mode}"`)
      const { model, seesPictures } = await chatModel(exec)
      if (args.op === 'observe' && !seesPictures) throw new Error(`model "${model}" does not declare image input: switch to a model that takes images, or give the whole task to op run_task`)
      if (SCREEN_OPS.has(args.op)) await followSettings()
      if (mode !== '' && (args.op === 'observe' || args.op === 'act')) await call('set_mode', { mode }, { signal })
      const { answer, jpeg } = await runDesktop(call, mode === '' ? args : { ...args, mode }, { signal, settleMs, waitMs: taskWaitMs })
      const picture = jpeg === undefined || !seesPictures ? undefined : await ctx.attachments.saveImage({ data: Buffer.from(jpeg, 'base64'), mediaType: 'image/jpeg', name: 'desktop.jpg' })
      return { answer: JSON.stringify(answer), ...picture === undefined ? {} : { picture } }
    },
    presentCall: args => ({ card: 'generic', title: titleOf(args) }),
  }))
}
