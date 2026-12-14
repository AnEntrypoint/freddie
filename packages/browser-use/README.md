# browser-use/ — browser-use capability group

Browser-use providers let models inspect and operate web pages. This group owns exclusive provider registration only — a provider implementation (Playwright, Chrome DevTools, or a native driver) mounts separately and reserves the slot with `ctx.browserUse.register(name)`.

| Package | Role | ctx key |
|---|---|---|
| [`browser-use/`](browser-use/README.md) | Exclusive named provider registration | `ctx.browserUse` |

The registration seam ships in this group and reserves its slot for a provider that a composition mounts explicitly; no provider package ships in this repository.

