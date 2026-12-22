# Agent Note: agent-desktop and agent-browser fill the computer-use and browser-use slots

Status: implemented

## Problem

`ctx.computerUse` and `ctx.browserUse` were empty slots: a model could not see or operate a window or a web page. The earlier browser providers and the ported desktop drivers were removed as code nobody mounted, and each carried its own protocol client and tool list.

## Decision

The computer-use half is superseded by the [Freefall Agent Note](2026-12-22-freefall-computer-use-provider.md): `freddie-computer-use-freefall` holds that slot and its tool `desktop`. The rest of this decision stands for the browser.

A provider reserves its slot and registers one tool; `freddie-browser-use-agent-browser` registers `browser`. A call is one command of the maintained program of the same name, passed as an argument list. [`freddie-command-tool`](../../../../packages/subprocess/command-tool/README.md) holds what such a provider needs: configuration, spawn, bounds, errors, terminal card and approval gate.

- **One tool with the program's own arguments, not one tool per command.** agent-desktop has over 50 commands and agent-browser more; both ship a guide for models that matches the installed version. The tool description names the guide command, so a program update needs no change here and the request carries two short schemas.
- **The base bundle mounts both.** Registration follows enablement, not the presence of the program: a missing program is an error at the call that says what to install and which row to configure.
- **Approval follows the sandbox mode.** Both programs act outside the file sandbox. Every call asks unless the chat runs in `danger-full-access`; without an approval channel it is denied.
- **The rows are host rows.** The slot is exclusive to the process, so a preset cannot own one, and every preset, `minimal` included, sees both schemas.

The empty `ComputerUseProviderName` module of `freddie-computer-use/brand` got the function its README documents.

## Alternatives considered

**The programs' MCP mode.** Both have one, but Freddie has no MCP client; it would add a protocol, a long-lived child and between 50 and 100 tool schemas for the same commands.

**Only a skill and the shell tool.** It needs no code, and other agents in the same machine use exactly that. It leaves the two slots empty, gives a confined chat only a sandbox denial, because the sandboxed shell cannot reach the session bus, and shows the user a shell command instead of a desktop call.

**A tool per common command with typed fields.** It repeats the program's interface in this repository and goes stale with every release.

## Consequences

Verified live with the headless profile and a scripted model: both guides, a page opened, read and closed in the chat's own browser, a failed command with its exit code, the missing-program error, the output bound, the timeout, and the denial in `workspace-write`. In the Web app: the approval prompt before each call in Workspace Write, no prompt in Full access, and the terminal card with the command, its output and a failed exit.

A screenshot is a file that the model opens with `read_image`. Chats share one desktop and nothing coordinates them. A deployment that wants neither tool disables the two rows.
