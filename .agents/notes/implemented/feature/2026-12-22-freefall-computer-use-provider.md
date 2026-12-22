# Agent Note: Freefall fills the computer-use slot

Status: implemented

## Problem

The `desktop` tool ran one command of a program that reads windows through the accessibility tree. That reaches only programs that publish such a tree, takes a model that learns a 50-command interface from a long guide, and leaves the safety of each action to one approval prompt per call. Many programs draw their own surface, and the Linux machine that runs in a web page has windows without a usable tree.

## Decision

`freddie-computer-use-freefall` holds the slot and registers the tool `desktop` over [Freefall](https://github.com/walidboulanouar/freefall): pictures and pointer coordinates instead of element references, whole tasks for a separate planning model, and Freefall's own check before each action. It supersedes the computer-use half of the [agent-desktop and agent-browser Agent Note](2026-12-22-agent-desktop-and-agent-browser-providers.md); the browser half stands.

- **The client lives in `gm-lib`.** The tool's operations, schema and wire code are the same for the `gm` command line and Freddie, so Freddie imports them and adds what is its own: settings, credentials, approval, attachments and process ownership.
- **The owner-only control channel, not MCP.** The channel answers in milliseconds and reaches the Freefall that is already open. The program's MCP server is a second process that takes many seconds to start where the machine is slow.
- **Freddie starts it only when a screen is needed.** An open Freefall is used as it is. Otherwise the first screen operation starts one with the planning model that Freddie resolved at that moment; its key travels only in the environment of that process, and an open standard input ties its life to Freddie's.
- **Two gates, neither answered for the user.** Every call asks unless the chat runs in `danger-full-access`, `observe` included, because the picture goes to the model's vendor. Freefall's questions stay in Freefall. The setting offers no `drive` mode, because the consent to take over the pointer is given there.
- **A model without eyes keeps a way to work.** `observe` fails with a sentence that names the fix, `act` answers in text, and `run_task` uses the planning model.
- **`freddie-command-tool` stays.** The browser provider is its one full user, and the approval rule in `askOutsideSandbox` serves both providers.

## Alternatives considered

**Keep both desktop programs.** The slot holds one provider, and a model with two ways to click picks the wrong one.

**Freefall's own app as the only way to start it.** It is the simplest code, but it leaves a machine without that app, such as the one in the page, with a tool that always fails. `autoStart: false` gives that behaviour to a user who wants it.

**A list of models in the card.** The Models page already owns the providers; a second list needs the image capability of each model, which most providers do not report.

## Consequences

Verified live in the Web app with the real Freefall 0.3.0, a scripted model and a scripted screen: the approval prompt per call and none in Full access, both answers for a model without image input, two pictures shown to a model with it, a whole task planned with the model of the settings card, an invalid command, the missing program, a fixed mode that refuses another one, a checker key that is not stored, a changed setting that restarts only Freddie's own Freefall, an interrupted chat that stops the task, `autoStart` off, and no Freefall left after Freddie stopped.

Every picture stays in the history of the chat and costs image tokens. Chats share one desktop, and an interrupted chat stops the tasks of all of them. A deployment that does not want the tool disables the row.
