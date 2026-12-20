# Agent Note: A stopped turn leaves a notice for the next turn

Status: implemented

## Problem

When the user stops a turn, the log keeps the user's prompt and an aborted `turn/end`, and at most the prefix the model had streamed. `deriveMessages()` turns `turn/end` into nothing, so the next request shows the stopped prompt followed by the user's new message, and the model reads the stopped prompt as still pending. A real-model run reproduced it: the user asked for a 40-line `notes.txt`, stopped the turn after 40 streamed chunks, then asked "What is 17 * 23?"; in turn 2 the model wrote `notes.txt`, checked it with `wc -l`, and only then answered 391. The Web UI showed the same: a cancelled request was carried out in the next turn.

## Decision

After writing an aborted `turn/end`, the loop places a plugin `notice` user message (`plugin: 'agent-loop'`) at the head of the `next-step` inbox without waking the driver. Whatever wakes the agent next claims it with the next prompt, so it enters the next turn's first step ahead of that prompt and is logged as `user/message` like any entered input. The text names who stopped the turn (the user, the agent that started this one, or a harness policy with its reason) and says the unfinished work was not completed and is not to be resumed or redone unless asked again. A `disposed` cause adds no notice: the process is ending, and an interrupted turn found on resume already gets its own continue notice.

## Alternatives considered

**Render a marker from `turn/end` in `deriveMessages()`.** Every projection of the log (model history, Web chat, trajectory) would need the same rule, and the text would exist only in derived output; a notice is one more logged message that existing notice rendering already handles.

**Append the notice before `turn/end` in the stopped turn.** It would sit outside any step, and a session whose user never writes again would end with a message nobody answered.

**Queue it as a `next-turn` follow-up.** A turn claims one queued prompt, so the notice would take a turn of its own and wake the agent.

## Consequences

Same run after the change: turn 2 enters the notice (seq 63) before the question, and the model answers 391 and writes no file. When the next message asks to carry on ("Sorry, I stopped you by mistake. Please carry on with that."), the model finishes `notes.txt`. A pending notice is visible in the inbox projection until the next turn claims it. Together with [the recorded prefix](2026-12-20-gm-engine-records-the-cancelled-prefix.md), this takes up the interruption-marker alternative that [the cancelled-prefix decision](../architecture/2026-08-10-cancelled-stream-prefix-finalize.md) deferred.
