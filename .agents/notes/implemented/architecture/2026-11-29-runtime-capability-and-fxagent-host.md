# Runtime capability switch and the fxAgent host service

- bin.js picks its runtime installer with runtimeInstallSpecifier() (apps/cli/src/runtime-install.js): install-fx when import('fx:host') resolves, runtime-node otherwise. hasModule (packages/util/runtime/src/capability.js) is the probe.
- Today the fx binary cannot resolve fx: for a js-root graph, so fx freddie falls back to runtime-node; the fx-dumps and fx witnesses prove that path. fx js resolves fx:host, and apps/cli/test/runtime-choice.js records the install-fx choice there. The switch flips without a code change when fx's resolver lands.
- profile-boot provides fxAgent (the fx:host/agent module; its agent(options) is the seam agent-fx consumes) only when fx:host/agent loads. Without it agent-fx's inject fails at load, the loud failure the seam requires.
- Witnesses: apps/cli/test/runtime-choice.js and packages/core/agent-fx/test/fx-agent-interface.js (the second skips when the binary lacks fx:host/agent).
