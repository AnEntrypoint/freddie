# @freddie/freddie-runtime-node

The Node host backend of the runtime seam. `src/node.js` builds the 25-member runtime object from Node's built-in modules; `src/install-node.js` installs it through `installRuntime` from `@freddie/freddie-runtime`. Node hosts import `@freddie/freddie-runtime-node/install-node` as their first import: `apps/cli/src/bin.js`, `framework/cordis-cli/bin.js` and the worker entries of code-runtime-worker-thread, inspector and workflow-worker-thread.

## Role

`@freddie/freddie-runtime` has no host of its own. This package builds the runtime object from Node's built-in modules, and Node hosts install it as their first import, so the CLI runs on Node.

## Guard

`packages/util/runtime/test/aliases.js` keeps this package from spreading. It exempts only `packages/util/runtime-node/` from the rule that shipped code imports no `node:` module, and it checks that `src/node.js` imports the Node module for every alias seam and for nothing else.

The retirement plan, with the replacement for each check, is the [runtime-node retirement note](../../../.agents/notes/proposed/architecture/2026-11-28-runtime-node-retirement-plan.md).
