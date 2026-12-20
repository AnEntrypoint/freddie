# Agent Note: The spill preview marks its gap and keeps whole lines

Status: implemented

## Problem

`freddie-spill-policy` replaces an oversized plain-text tool result with a head-and-tail preview. The preview joined the two byte ranges directly, so nothing marked where bytes were removed, and both cuts could fall inside a line. A real model reading a spilled `seq 1 200000` result found the line `19441196459`: the head ended with `19441` from `194415`, the tail started with `196459`, and 14,303 bytes in between were gone. The only sign of the omission was the notice after the preview; the model reported the result as corrupted.

## Decision

The policy builds the preview from a head retainer and a tail retainer, ends the head at its last line break, starts the tail after its first one, and writes `[… <N> bytes omitted here …]` on its own line between them. `<N>` counts every byte not shown, including the partial lines the cuts dropped, and the closing notice reports the same count. A side with no line break keeps its byte cut. The marker's cost is reserved out of the same `maxInlineBytes` budget, so a replacement still never exceeds the cap.

## Alternatives considered

**Add a gap marker to `TextRetainer`'s `headTail` mode.** The retention library owns only what was kept and omitted; model-facing prose belongs to its consumers, per its README.

**Head only.** The end of a command's output (a test summary, an error) is often the part the model needs.

## Consequences

The model sees exactly where content is missing and never reads a line made of two halves. Verified live with `seq 1 200000` in `freddie --profile headless`: before, the preview held `19441196459`; after, it held `194392`, `[… 14371 bytes omitted here …]` and `196447`, and the model reported no corrupted lines.
