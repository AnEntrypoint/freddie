# Agent Note: the import map lists only ES-imported specifiers

Status: implemented

## Problem

`importmap.json` had drifted from its generator. Its `gm-lib` rows still pointed at the pnpm directory of commit `26a7998` while `pnpm-lock.yaml` pins `fb61bb0`, one `gm-lib` row pointed at `../gm-lib/src/index.js` (a sibling checkout linked on the machine that last wrote it), and regenerating also deleted the `turndown` and `@joplin/turndown-plugin-gfm` rows. The gm-lib pin-bump procedure told maintainers to keep only the `gm-lib*` lines of a regeneration, which is how the file drifted.

## Decision

`importmap.json` is committed exactly as `node scripts/gen-importmap.js --write` writes it, and the check mode exits 0. The regeneration changes four `gm-lib` values to the `fb61bb0` directory, drops the two turndown rows, and moves the gm-lib rows and three unchanged `@freddie/freddie-runtime` rows, because the generator emits external rows in discovery order.

The turndown rows go. `packages/web/tool-web/src/fetch.js` has loaded both packages since the lazy-conversion change through `createRequire(import.meta.url)` and `require()`, which an import map never serves, and no file imports either as an ES module. The generator crawls only `import`/`export ... from` specifiers, so it correctly lists neither. The gm-lib pin-bump procedure now says to commit the whole regenerated file.

## Alternatives considered

**Hand-edit only the gm-lib rows.** That repeats the procedure that produced the drift; the file would still fail the generator's own check.

**Keep the turndown rows, or teach the generator `require()` calls.** A row for a CommonJS-only consumer maps a specifier that no module resolves through the map; listing `require()` targets would put CommonJS entry files in an ES import map.

**Sort the generator's output.** Sorted rows would stop row moves on future regenerations, but rewrites the order of all 205 rows once, which belongs in its own change.

## Consequences

The committed map matches the generator and the lockfile pin. A future `require()`-only dependency stays out of the map by design. Row moves still appear in regeneration diffs while the generator keeps discovery order.
