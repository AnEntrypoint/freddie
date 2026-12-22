# @freddie/freddie-client-ui-settings-computer-use

The **Computer use** card on the Plugins page's **Plugin configuration** tab: the model that plans whole tasks on the screen, how Freefall may act, its safety checker, and how Freefall is started. One card, one save, over the Host settings namespace `computer-use`.

## What appears here

The card is dispatched by namespace: [`freddie-computer-use-freefall`](../../computer-use/computer-use-freefall/README.md) registers `computer-use` and owns its values, so a deployment without that provider shows no card.

| Field | Setting |
|---|---|
| Model for whole tasks, Provider of that model | `model`, `provider` |
| How it may act | `mode`; the pointer-taking `drive` is not a choice, because only Freefall itself can ask the user for that consent |
| Safety checker, Key of a hosted safety checker | `decider`, `deciderKeyEnv`; the key is named, never typed here |
| When Freefall is not running | `autoStart` |
| Program, Port | `command`, `port` |

Nothing is written until **Save**. A provider without a model is refused by the Host, and the card then keeps the drafts for the user to correct.

## Extension point

The browser half binds the namespace through `ctx.settingsScope` and registers the card into `settings.plugin.item` under the same string. Card chrome, fields and the staged form come from `@freddie/freddie-client-ui-settings-plugins/client`; this package owns the copy and the list of fields.

## Model Experience

None, as the card is a browser configuration surface; the provider that owns the namespace documents its effect.

#### KV Cache effect

None; this package neither assembles nor sends a provider request.

## Known Limitations and Deferred Work

- **Models are typed, not picked.** The card does not list a provider's models and does not know which of them take images.
