import { BrowserUseProviderName } from '@freddie/freddie-browser-use/brand'
import { commandConfig, registerCommandTool } from '@freddie/freddie-command-tool'

export const name = 'browser-use-agent-browser'
export const inject = ['browserUse', 'sandboxPolicy', 'subprocess', 'tools']

export const Config = commandConfig('agent-browser')

const DESCRIPTION = 'Operate web pages in a browser of this chat with agent-browser: open an address, read the page as text, click, fill in, run JavaScript, take a screenshot. '
  + '`args` are the arguments of one agent-browser command, for example ["open", "http://localhost:3000"], ["snapshot", "-i"] and then ["click", "@e5"]. '
  + 'Before the first use in a chat, read the guide with ["skills", "get", "core"]. '
  + 'A screenshot is a file at the path you give. Close the browser with ["close"] when the work is done.'

const environment = ({ agent }) => agent === undefined ? {} : { AGENT_BROWSER_SESSION: agent.session.id }

export function apply(ctx, config) {
  ctx.browserUse.register(BrowserUseProviderName('agent-browser'))
  registerCommandTool(ctx, config, { row: name, name: 'browser', description: DESCRIPTION, environment })
}
