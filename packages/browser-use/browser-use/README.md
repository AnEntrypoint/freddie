# freddie-browser-use

Exclusive named registration for the browser-use capability: exactly one provider (in this repository, [`freddie-browser-use-agent-browser`](../browser-use-agent-browser/README.md)) may hold `ctx.browserUse` at a time, so a deployment can swap backends without any consumer caring which one is mounted.

## Surface

```js
import { Service } from '@freddie/cordis'
import { BrowserUseProviderName } from '@freddie/freddie-browser-use/brand'

class MyBrowserDriver extends Service {
  constructor(ctx) {
    super(ctx, 'myBrowserDriver')
    this.dispose = ctx.browserUse.register(BrowserUseProviderName('my-driver'))
  }
}
```

`register(name)` throws (naming the currently held provider) when a slot is already taken — a second driver mounted by mistake fails loudly at registration time rather than silently racing the first. `ctx.browserUse.providerName` reads the current holder, or `undefined` when the slot is free; disposal is a normal Cordis effect, so unloading the registering plugin releases the slot automatically, and a stale disposer called again after a new provider has already taken the slot is a no-op (Cordis effect disposers are idempotent) — it never clears someone else's registration.

## Known Limitations and Deferred Work

- **Provider selection** — composition selects the provider; the model cannot switch registered drivers at runtime.
