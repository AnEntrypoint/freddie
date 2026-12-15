# Superagent peer turns report why they ended in an error

A dispatcher saw a peer fail every turn with `exitCode: 1` and `stderr: "turn ended: error"` and could not tell a corrupt saved session from a provider failure, because `reasonOf` kept only the reason's `kind` and dropped the error message the agent loop stores on the `turn/end` reason.

`reasonOf` in `packages/superagent/superagent/src/peer-log.js` now appends `: <message>` when `reason.error.message` exists, for `instruct` results and `journal` entries alike. Other reason kinds are unchanged.

Verified by calling `reasonOf` on error, aborted and completed `turn/end` events.
