# Agent Note: Stateful slot entries register as webjsx elements

Status: implemented

## Problem

The slot renderer calls a bare function component on every render of its outlet and diffs the result. Six settings entries were bare functions that built a fresh custom element per call: `AgentPresetSection`, `AgentPresetRow` and `AgentPresetSeat` in `ui-agent-preset`, `PluginsSettingsSection` in `ui-settings-plugins`, `SubagentCard` in `ui-settings-subagent` and `WebSearchCard` in `ui-settings-web-search`. The Shell and Agent loop cards were VNode functions that wrapped `h(PluginCard, ...)`, a function that also built a fresh `freddie-plugin-card` per call. Each store change therefore replaced the element and dropped everything it held on instance fields. Typing one digit into a plugin card collapsed the card and lost focus, so a value longer than one character could not be entered. In Duplicate preset every keystroke left the previous element's body-portaled dialog open beneath a new one: the backdrop darkened to black and Escape closed only the top copy. Closed modals and menus leaked into `<body>` on every render.

## Decision

The six entries register through `webjsxSlot('<tag>')`, the form the client slot rules already name for an element a package defines. The renderer then mounts one `freddie-entry-host` per entry that creates the element once and hands each render's props to `setProps`, so instance state, focus and portals survive store ticks. The factory functions that created the elements are deleted; each `index.js` imports the element module for its `defineElement` side effect. The Shell and Agent loop cards stay VNode functions but render the `freddie-plugin-card` tag with a `cardProps` property, which webjsx assigns to the element it keeps at that position and the card forwards to `setProps`.

## Alternatives considered

**Cache the element inside each factory.** A module-level cache would pin one element across every outlet that renders the entry and across plugin reloads, which the store rules forbid for the same reason.

**Make the renderer reuse a returned element.** The renderer cannot tell a stateful element from a VNode that happens to be a DOM node, and `webjsxSlot` already expresses the distinction.

## Consequences

Verified live in Chromium against `freddie web`: typing `45` after the subagent depth `3` kept focus and read `345`, and Discard restored `3`; the Shell timeout and Agent loop parallelism fields likewise kept focus across keystrokes and Discard cleared the unsaved badge; typing an invalid then a taken identifier in Duplicate preset left one dialog with one alert, and Escape closed it and returned focus to the Duplicate button; the hero preset menu and the General-pane preset row still switch presets with the `<body>` child count unchanged. The remaining bare-function entries in `packages/client` return VNodes; a stateful entry must use `webjsxSlot` or render its element by tag.
