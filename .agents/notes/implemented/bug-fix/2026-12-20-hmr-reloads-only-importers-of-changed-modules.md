# Agent Note: HMR reloads only plugins whose imports reach a changed module

Status: implemented

## Problem

`@freddie/cordis-plugin-hmr` decided a plugin needed reloading when any of its non-declined dependencies was accepted, and then added every one of that plugin's dependencies to the accepted set (behavior inherited from upstream). Accepted modules have their cache entries deleted and are re-evaluated, so the first reloading plugin turned its whole import closure (schemastery, utility packages, shared helpers) into "changed" modules, and every later plugin importing any of them reloaded too.

On the web profile an edit to `packages/core/agent-loop/src/agent.js` reloaded about forty plugins, among them `webserver`, `web-app`, the API controllers and the client module plugins. The web server closed every connection (a poller saw `ECONNRESET` about 190 ms after each edit), `freddie web --port 0` rebound to a new ephemeral port on every edit (`42567`, then `35869`, then `42085`), so open tabs lost the server, and without `--no-open` each edit printed `opening the default browser` and launched another tab. The package README already promised to reload "only the plugin entries that depend on changed application files", and the framework log records that a source edit must not take the web GUI down.

## Decision

`staleDependencies(job, declined, accepted)` walks a plugin entry's import graph with the same boundaries as before (declined modules, `node:` and `node_modules` stop the walk), records each module's importers, and returns the accepted modules it reached plus every module on an import path from the entry to one of them. A plugin reloads only when that set is non-empty, and only that set joins the accepted set, so a module is re-evaluated only when it imports, directly or transitively, a changed module. Unchanged shared modules keep their single instance.

## Alternatives considered

**Keep the upstream rule and make the web server survive reloads** (hand the listening socket to the next instance, remember the chosen port, open the browser once per process). It treats one symptom; every other reloaded service would still restart, and shared modules would still be duplicated across old and new instances.

**Stop at the first accepted module without collecting ancestors.** The plugin entry and the modules between it and the changed file must be re-evaluated, or the new plugin instance imports the cached old chain.

## Consequences

- An edit reloads the plugins that import the edited file: an `agent-loop` edit reloads `agent-loop` alone, and an edit to `@freddie/freddie-timeout` reloads the eleven plugins that import it.
- The web server, and the browser connections it holds, survive edits to packages it does not import; `--port 0` keeps its port.
- The decline rule for plugin entries is unchanged: a plugin importing another plugin's entry module still does not reload when that plugin's files change.

## Verification

On `freddie web --port 0` with the logger raised to info, an `agent-loop/src/agent.js` edit logged `reload plugin at` for about forty entries and a new `freddie web:` URL before the change; after it, one `reload plugin at packages/core/agent-loop/src/index.js` and no new URL. A poller against the server saw two `ECONNRESET`s across an edit and its revert before, and 264 successful requests and none after. Without `--no-open`, two edits printed the browser hand-off three times before and once after. After the reloads a web `TOOLS` turn wrote and edited its file and a steered turn numbered its steps 1 to 4.
