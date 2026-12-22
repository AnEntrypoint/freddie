# AGENTS.md — GitHub Actions

`publint.yml` runs `pnpm install --frozen-lockfile` and `pnpm run publint` on `ubuntu-latest`, on pushes to `main`, pull requests and manual dispatch. `binaries.yml` builds the single-file CLI ([development](../docs/development.md#single-file-binary)) on Linux, macOS and Windows for x64 and arm64 on every push, smoke-tests it against a stub model, and publishes `edge` from `main` and a release for `v*` tags. A platform that did not build keeps its binary of the last `edge`, and the release notes name it.

## Rationale

- `dependabot.yml` npm `exclude-paths: framework/**`: first-party framework sources are maintained in-tree, not tracked against a registry release ([framework/README.md](../framework/README.md)).
