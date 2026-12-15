# Agent Note: the shell provider supplies the bash state note

Status: implemented

## Problem

[The previous reword](../bug-fix/2026-12-15-bash-description-defers-to-the-host.md) kept the `bash` description host-agnostic and pointed at "the host's own statement" in a system-prompt section. An auditor wants the fact in the tool definition itself, and the model on the page host still got a hedge there, while the true statement ("variables and exports persist for the page load, cwd resets, functions last one call") holds only for that host. Node hosts differ again: `tool-bash` spawns a process per call, `tool-bash-persistent` is a separate tool with its own description.

## Decision

The fact belongs to the Service Provider, so the seam grows an optional capability fact: `ShellExecutor.stateNote` (`undefined` in the base class). `freddie-tool-bash`, the Consumer, reads it once when it applies and puts it in the description in place of the default two sentences (cwd resets, variables defer to the host). No host fact is written in Freddie; with no note the description is unchanged from before. It follows the shape of `sandboxMode`: a getter on the Definition read at registration.

A host prompt section then carries only what the description cannot, so the same fact has one source. The page host's `ThebirdShell` supplies the note and its `thebird:shell` section keeps only the kill and timeout semantics.

## Alternatives considered

**A per-assembly callback.** The page host's answer is static for its lifetime; a dynamic hook would make the cached tool prefix unstable for no current user.

**Hardcoding the page-host sentence as the default.** False for per-call local shells; a wrong default costs a failed command.

**A system-prompt-only statement.** What the previous note chose; the audit asked for the fact in the tool definition, where the model reads how to call the tool.

## Consequences

`docs/tool-catalog.md` still shows the default (generated against a provider with no note). The shell README documents the member; a provider changing its note changes the tool prefix, which is a cache break like an escalation-paragraph change.
