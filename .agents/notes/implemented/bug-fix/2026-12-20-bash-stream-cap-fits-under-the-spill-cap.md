# Agent Note: The base bash stream cap fits under the spill cap

Status: implemented

## Problem

The base bundle let the bash executor keep 64,000 bytes of each output stream and capped any inline tool result at 50,000 bytes through `spill-policy`. Every truncated bash result was therefore cut twice: once by the executor, which saves the complete stream, and again by the spill policy, which saved the already-truncated result as a second file. A real model running `seq 1 200000` was given two paths, `full output: …-stdout.log` and `Full formatted result stored at: …-bash.txt`; it read both, found the second one held only the tail, and reported the two "full" labels as contradictory.

## Decision

The base `bash-sandbox` row sets `maxOutputBytes: 24000`. Two stream tails and their notices stay under the 50,000-byte spill cap, so the spill policy never re-cuts a bash result in the base composition and the only stored file a truncated result names is the executor's complete stream. The base README records the coupling under "Coupled budgets".

## Alternatives considered

**Exempt `bash` from the spill policy.** An untruncated result of two streams just under the executor's cap can still exceed the inline budget, and the policy is the only bound on it.

**Raise `maxInlineBytes`.** It is the context budget for every tool; raising it to fit bash would let every other tool put more into history.

## Consequences

The inline bash tail is 24 KB per stream instead of up to 50 KB of a 64 KB tail. Verified live in `freddie --profile headless`: `seq 1 200000` named two stored files (the complete stdout log and a spill of the truncated result) before; after, `seq 1 200000; seq 1 50000 >&2` named one complete log per stream and no spill file.
