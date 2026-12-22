import { commandConfig, registerCommandTool } from '@freddie/freddie-command-tool'
import { ComputerUseProviderName } from '@freddie/freddie-computer-use/brand'

export const name = 'computer-use-agent-desktop'
export const inject = ['computerUse', 'sandboxPolicy', 'subprocess', 'tools']

export const Config = commandConfig('agent-desktop')

const DESCRIPTION = 'Operate the graphical programs of this computer with agent-desktop: read a window as text, click, type, start a program, take a screenshot. '
  + '`args` are the arguments of one agent-desktop command, for example ["snapshot", "-i", "--compact", "--app", "mousepad"] and then ["click", "@s8f3k2p9:e5"]. '
  + 'Before the first use in a chat, read the guide with ["skills", "get", "desktop"]. '
  + 'The answer is JSON: check `ok`, and follow `error.suggestion` when it is false. After a TIMEOUT, repeat an observation once with "--timeout-ms", "60000". '
  + 'A screenshot is a file at the path you give. Run shell commands with your own shell tool, never by typing into a terminal window.'

export function apply(ctx, config) {
  ctx.computerUse.register(ComputerUseProviderName('agent-desktop'))
  registerCommandTool(ctx, config, { row: name, name: 'desktop', description: DESCRIPTION, environment: () => ({}) })
}
