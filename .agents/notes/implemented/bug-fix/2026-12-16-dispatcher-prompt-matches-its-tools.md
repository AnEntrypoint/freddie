# Agent Note: The dispatcher prompt says what this chat does not have

Status: implemented

## Problem

The root chat's `superagent:orchestrate` section is gm-lib's `ORCHESTRATE_RULES`, written for a dispatcher with a `watch` tool, file and shell tools, `gm gate list` and a per-instruct model. A Freddie root has seven dispatch tools and none of those. A real model run on the page host (a root starting a peer and calling `cycle`) listed exactly these as friction: rules naming tools that do not exist, no way to know `cycle` shows only existing queue files, and `swap 0` / `orphans []` that read as measurements.

## Decision

The `superagent:peers` addendum, the deployment-specific section that already follows the unmodified rules, states the differences: instructs run one after another because there is no `watch`, state is read through `cycle` and edited by asking a peer, `queues` lists only queue files that exist, `instruct` takes no model, and the `cycle().host` placeholders, `runtime` and `build` are explained. The shared rules stay unmodified.

`status` and `cycle` peers also carry the last turn's reply as `lastTurn.text`, which gm's rules promise ("each peer's turn state and last text") and which the journal already held, so a dispatcher can read a peer's last report after a restart without re-instructing it.

## Alternatives considered

- **Fork the rules text.** Loses the shared wording the portable tool table promises.
- **Add the missing tools.** `watch` needs an event wake path the loop does not have, and a file or shell tool would let the dispatcher act in a project folder it only directs.

## Consequences

The prompt grows by about 130 words per root turn.

## Testing

Ran the page host against a real provider, root chat, `syn:large:text`: all seven tools called, and the model's friction list no longer depends on tools it cannot see once the addendum is in the prompt.
