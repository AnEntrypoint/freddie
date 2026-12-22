# Agent Note: The Web client snapshot is a release artifact

Status: implemented
Archived: 2026-12-22

## Problem

A consumer that embeds the Freddie Web client as a static page (web-xfce's hosted desktop) re-crawled a running `freddie web` and committed the 12 MB result, then bundled it again. The crawl logic lived in the consumer, the commit pinned nothing a build could verify, and the consumer's refresh workflow had to boot Freddie to learn what Freddie already knows.

## Decision

`scripts/snapshot-web-client.js` crawls a running `freddie web` (import map, boot graph, `src/main.js`, CSS and the `woff2` fonts it references) into a neutral tree: relative paths, plain ES modules, no HMR client assets, no host-specific boot code. `.github/workflows/web-client-artifact.yml` runs it on every push to main and publishes `freddie-ui.tar.gz`, `freddie-ui.tar.br` and a `manifest.json` (a sha256 per file and per archive) as a release named by the archive's content hash, so unchanged content publishes nothing. The packer is gm-lib's `scripts/pack-artifact.mjs` at the gm-lib commit this repository already pins, so the three producers (gm-lib, Freddie, thebird) share one format.

The artifact stays loose ES modules on purpose: the consumer's single esbuild pass shakes across the repository boundary, which a pre-minified bundle would defeat. A standalone minified Freddie bundle would duplicate the import-map resolver and the runtime-install ordering the consumer needs anyway, so it is not built here.

## Consequences

- The consumer pins a release tag and the archive's sha256 and verifies every file against `manifest.json` before building.
- The crawl exists twice until the consumer drops its vendored copy and its refresh workflow.
- HMR assets are dropped at the source of the snapshot: the client opens a reconnecting WebSocket to its own origin, and a static host has no such endpoint.
