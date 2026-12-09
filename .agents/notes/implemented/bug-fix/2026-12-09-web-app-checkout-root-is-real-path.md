# Agent Note: the web app's checkout root is the real path

Status: implemented

## Problem

The first request's system prompt names the Freddie checkout (`packages/bundle/web-app/src/index.js` builds `SOURCE_ROOT` from the module URL). When the checkout is reached through a symlink, the runtimes disagree on the module URL's path: Node resolves to the real path, while fx keeps the path it was started with. The recorded fx prompt said `/workspace/freddie/` and the Node prompt said `/data/workspace/freddie/` for the same checkout, so the first request differed. The same first-request config, adapter defaults and tool list matched on both runtimes.

## Decision

`SOURCE_ROOT` is `realpathSync` of the URL-derived root, imported from `@freddie/freddie-runtime/fs`, so both runtimes name the checkout by its real path.

## Witness

- `/workspace/tmp/freddie-item1/source-root-probe.mjs` computes the root from the same module URL under fx and under Node: both give the real path `/data/workspace/freddie`.
- `/workspace/tmp/freddie-item1/system-prompt-canonical-witness.json`: after masking only the per-run values (checkout root, workspace directory, web port, session id), the first system prompts of the recorded fx run, the recorded Node run and the live Node run are identical.

## Consequences

- The web GUI port in the same prompt still differs between runs, because it is run configuration and is not changed here.
