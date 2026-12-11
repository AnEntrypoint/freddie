# Seam deletion on edgejs (stage 2, freddie part): steps 1 to 4 applied 2026-11-28

Ledger: the txiki engine was removed; edge.js is the engine. Txiki-specific sections and lines were deleted with the removal; this line is the record.

## Open and blocked

- Waiting on the go decision per repo (specs/edgejs-swap.md stage 0 gate). Nothing in this file is applied.
- The freddie-side run needs an edge binary at a stable path. The one used here is in scratch (/workspace/tmp/freddie/edgejs) and comes from the installer; gm's build is the stage 1 shared pin.
- inspector.Session is absent in this edge build; whether the next build enables it decides whether runtime-diagnostics/inspector keeps its named gap.
