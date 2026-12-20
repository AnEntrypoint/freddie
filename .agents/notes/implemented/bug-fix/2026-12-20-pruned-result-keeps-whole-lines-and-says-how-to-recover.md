# Agent Note: A pruned tool result keeps whole lines and says how to recover

Status: implemented

## Problem

The tool-result pruner keeps the first 4,096 and last 1,024 characters of a long result and replaces the middle with `[... tool result middle pruned ...]`. Both cuts fell at character offsets, so the model saw a head ending in `status=200 lat` and a tail starting with `NFO request id=140`. The marker did not say the content still existed or how to get it back. In a real headless session with a small context window, the model asked for line 100 of a log it had read, which lay in the pruned middle, answered with a line it reconstructed from the log's pattern and called it "from memory".

## Decision

The pruned span grows to whole lines: it starts after the last line break within the head budget and ends after the first line break within the tail budget, measured over the result's text blocks together. A side with no line break keeps its character cut. The marker is `[… the middle of this tool result was pruned from context to save space; run the tool again to read it …]` on its own line. Growing the span only removes more, so the threshold check still holds.

## Alternatives considered

**Count the removed characters and lines in the marker.** A variable-length marker breaks the load-time check that head, marker and tail fit under `thresholdChars`, and the count does not change what the model should do next.

**Keep the original wording.** "Middle pruned" reads as a loss; the model needs to know the content can be fetched again.

## Consequences

Pruned results never show a partial line, and the model knows to call the tool again. Verified live in `freddie --profile headless` with a `--patch` giving a 14,000-token context: before, the pruned result read `… status=200 lat` / `[... tool result middle pruned ...]` / `NFO request id=140 …`; after, it read whole lines around the new marker, and the model, asked for row 200 of a 400-row token file, said that row had been pruned and re-read rows 198 to 202 to return the exact token.
