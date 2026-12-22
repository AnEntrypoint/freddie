# Development guide

The setup tutorial takes a new contributor from prerequisites to a checked checkout. The contributor reference that follows covers repository layout, daily workflow, and CI organization. Design rationale and implementation details belong to the linked Agent Notes and scripts.

## Setup tutorial

### Prerequisites

- Node.js 24+ is required: the source uses `using` declarations, which Node 22 cannot parse. See the [Node 24 floor Agent Note](../.agents/notes/implemented/process/2026-12-14-node-24-floor.md).
- Corepack-enabled pnpm. The repo pins `pnpm@11.7.0` in `package.json`; run `corepack enable` if `pnpm --version` does not resolve through Corepack.
- Optional: a DeepSeek API key for the Web and headless demos.

### First-time setup

Install dependencies from the repo root:

```sh
pnpm install
```

Setup is complete after `pnpm install`. There is no build or typecheck step to run — `pnpm freddie web` boots directly from source.

## Contributor reference

### Package layout

The repository is buildless plain JavaScript (ESM, `"type": "module"`). Every workspace package ships `src/**/*.js` directly; there is no TypeScript compilation, no bundling, and no generated `lib/` output. `packages/*/*/src` runs directly under plain `node`, with local relative imports using `.js` specifiers. Business services declare callable methods with `@Remote` or `@RemoteScope`; see [API Gateway](api-gateway.md) for how those Host/Client contracts are wired at runtime rather than generated at build time.

`pnpm run publint` (`scripts/publint-all.js`) is the one real pre-publish check: it walks each package's real relative imports and asserts every imported file is listed in that package's own `package.json` `"files"` array, so a package cannot publish source that references a file it doesn't ship.

### Environment variables

The real DeepSeek adapter and key-backed agent demos read credentials from the environment or from a gitignored `.env` at the repo root:

```sh
DEEPSEEK_API_KEY=sk-...
DEEPSEEK_BASE_URL=https://... # optional
```

`DEEPSEEK_BASE_URL` is optional and defaults to the public API. Never commit real credentials.

### Git integrations

No local git hooks are installed. Contributors run the [checks relevant to the changed behavior](../AGENTS.md#verify-before-pushing) once; CI, where present, owns exhaustive coverage.

### Daily commands

The root [contributor instructions](../AGENTS.md#commands) summarize common commands; [`package.json`](../package.json) owns the current script inventory. Select the smallest checks that cover the changed surface — `pnpm run publint` for package-shape/publish-surface drift, a live boot for behavior changes.

### Startup benchmark

`node scripts/bench-startup.mjs [--runs 5] [--surface web|headless|all] [--mode cold|warm] [--compare <other bin.js>]` boots the web profile (time to the `freddie web:` line) and the headless profile (time to its first model request, against a local stub provider with a dummy key) from a fresh `$FREDDIE_HOME` (`cold`) or one that a priming launch already populated (`warm`), and prints the median, minimum, maximum, CPU time and peak RSS. `--compare` interleaves runs of a second checkout's `apps/cli/src/bin.js`; use it on a loaded machine, where absolute times drift. Design notes: the [startup Agent Note](../.agents/notes/implemented/architecture/2026-12-15-node-startup-cost-and-compile-cache.md).

### Demos

The one-shot Headless coding agent needs `DEEPSEEK_API_KEY` in the environment or repo-root `.env`:

```sh
pnpm freddie --profile headless "summarize this workspace"
```

### Single-file binary

`node scripts/binary/build.mjs --out dist/freddie-<os>-<arch>` bundles the headless and web profiles with esbuild and injects them into a Node 24 executable (a Node single-executable application). Run it after `pnpm install` on the target OS and architecture: Linux x64 and arm64, macOS arm64 and x64 (it ad-hoc re-signs the binary), Windows x64 and arm64 (the script appends `.exe`). Cross-targets pass `--node <target node binary> --target <linux|darwin|win32> --ripgrep <target rg> --no-code-cache`. `node scripts/binary/smoke.mjs --binary <file>` runs `--version`, `--help`, a stub-model turn that writes a file, and the web profile's page and assets. `--script <directory> [--target <os>] [--arch <cpu>]` writes the same bundle as `freddie.cjs` for an installed Node 24, with the page's files and the target's `node-pty` and `sharp` beside it. Scope and degradations: the [binary Agent Note](../.agents/notes/implemented/feature/2026-12-14-single-file-sea-binary.md).

### TODO markers

Use one of three comment tags to flag known issues in the code, ordered by urgency:

- `FIXME` — an issue that should block a new release. A release should not ship with an open `FIXME` unless reviewers explicitly agree the change can be merged anyway.
- `TODO` — an issue that should be fixed soon, once we have the resources.
- `XXX` — an issue that we may fix someday; lowest priority, no commitment.

Pick the tag that matches the urgency so anyone scanning the code can tell a release blocker from a someday-maybe.

### Documenting types verbatim (`ts type-equiv`)

The [subsystems](subsystems/README.md) pages paste source-equivalent declarations together with their original JSDoc so a reader sees the exact type definition and source contract. Fence such a paste as ` ```ts type-equiv ` (instead of ` ```ts `). For a class whose implementation bodies do not belong in the catalog, use ` ```ts public-api ` and keep only the public fields, constructor, accessors, methods, and original class/member JSDoc, omitting bodies and private or protected members. When you change a documented declaration or its JSDoc, update the matching paste by hand.

No verifier compares a paste with its source, and no script reads a manifest of them; keep each documented declaration and its JSDoc in sync with source by hand.
