# Agent Note: Git's environment config is scrubbed as one group

Status: implemented

## Problem

The subprocess scrub drops every ambient variable whose name matches `KEY`, `PASSWORD`, `SECRET` or `TOKEN`. Git's environment config protocol uses three names: `GIT_CONFIG_COUNT`, `GIT_CONFIG_KEY_<n>` and `GIT_CONFIG_VALUE_<n>`. Only the `KEY_<n>` names match, so a host that sets the protocol (CI runners and hosted sandboxes do) handed every spawned command a count with values and no keys. Git refuses that environment: in a real headless session every `git` call in the bash tool printed `error: missing config key GIT_CONFIG_KEY_0` and `fatal: unable to parse command-line config` and exited 128. A teammate reported git as broken, and the model only got git working by prefixing `env -u GIT_CONFIG_COUNT ...` to each command.

## Decision

`@freddie/freddie-subprocess` exports `withoutGitConfigEnv(env)`, which removes the whole group, and `scrubbedParentEnv()` applies it before gm-lib's credential scrub. The local provider's ordinary spawns pass `withoutGitConfigEnv(process.env)` as gm-lib's `parentEnv`, and its terminal spawns and executable lookup use `scrubbedParentEnv()`, so every spawn path shares one definition. `GIT_CONFIG_GLOBAL`, `GIT_CONFIG_SYSTEM`, `GIT_CONFIG_NOSYSTEM` and `GIT_CONFIG_PARAMETERS` are not part of the group and pass through as before.

## Alternatives considered

**Keep the `KEY_<n>` names.** Git would then apply the host's injected config in model-run commands. Those values can carry credentials (an `http.extraheader`), which is what the scrub exists to keep away from model-chosen commands.

**Fix the pattern in gm-lib.** gm-lib is pinned and owned outside this repository; the wrapper fixes freddie now, and an upstream change can later make it a no-op.

## Consequences

Model-run `git` commands work on hosts that use the environment config protocol, without the host's injected git config. The ambient `GIT_CONFIG_VALUE_<n>` values, which the name pattern never matched, no longer reach child processes either. Verified live in `freddie --profile headless` on a host with `GIT_CONFIG_COUNT=3`: `git log --oneline` returned exit 128 with the missing-key error before, and the two commit lines after.
