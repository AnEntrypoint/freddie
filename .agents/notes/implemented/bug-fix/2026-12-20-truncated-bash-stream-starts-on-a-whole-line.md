# Agent Note: A truncated bash stream starts on a whole line under a leading notice

Status: implemented

## Problem

The bash executor keeps the tail of each output stream, cut at a byte offset. When the full stream was saved to a spill file, the renderer printed that tail as it was and appended `[output truncated; full output: <path>]` after it. A real model running `seq 1 200000` saw its result start with `90858`, the last five digits of `190858`, and took it for a value the command printed; the truncation notice was only at the end of the stream. The branch without a spill file already dropped the cut first line and put its notice first.

## Decision

Both branches drop the cut first line of a truncated stream and put one leading notice before it. With a spill file the notice is `[earlier <stream> was cut; only its tail is shown. Full <stream>: <path>]`, naming `stdout` or `stderr`, because each stream has its own file; without one it says the earlier part of that stream is not saved. The change is in `freddie-tool-bash`'s `render.js`; the executor's retention is unchanged.

## Alternatives considered

**Cut the tail at a line boundary in the executor.** The collected tail is also the job runtime's incremental read buffer, whose offsets must stay byte-exact.

**Keep the trailing notice and only drop the partial line.** The model reads a stream top-down; a notice after the whole tail arrives after it has already formed a view of where the output starts.

## Consequences

A truncated stream never starts mid-line, and the model learns that output is missing before it reads the tail. Verified live in `freddie --profile headless` with `seq 1 200000`: the result started with `90858` before, and with the notice followed by `190859` after. With `seq 1 200000; seq 1 50000 >&2` the model reported that the stdout notice's "Full output" path held only stdout, while stderr had a separate file; the notices now name their stream.
