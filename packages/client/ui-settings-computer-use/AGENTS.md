# client-ui-settings-computer-use

## Rationale

- `src/index.js`: empty apply exists only for a Loader row; the namespace is registered by `freddie-computer-use-freefall`.
- `src/client/index.js`: activation order relative to ui-settings-plugins (which declares `settings.plugin.item`) is unconstrained, hence `slots.inject()`.
- `src/client/locales.js`: the copy says who gets a picture of the screen, because the two model fields decide that.
