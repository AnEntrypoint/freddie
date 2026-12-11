# Pending validation: reduction to what the system needs
undefined
undefined

Ledger: the txiki engine was removed; edge.js is the engine. Txiki-specific sections and lines were deleted with the removal; this line is the record.

## Rank 4 and rank 6 adapter: the adapter against the live fx:host, rows from fx's verb table (2026-11-25)

fx answered the held-rank list (specs/queue/fx.md, numbered items 1 to 11). Delivered in fx's tree and used here: the verb table (fx 61c4d3b8, docs/verb-table.md), the tool table in docs/host-interface.md section 2, the tool listing (efa5fcce), the compaction of run_code (528d8d96) and the PreToolUse and PostToolUse once per inner verb (c0b04460). Not delivered: fx:host's row set (13 of 25 provided), SQLite, pty, watch, the server side of networking, the HTTP and WebSocket server, the Anthropic endpoint, fx js, the loader and reload, the journal (item 8), the background task (item 9), and the uncommitted file-mutation change (item 6).

What changed (Phase A, lanmower, pre-alpha breaking):
- The adapter read a host shape fx does not have: capabilities as an object of present flags, and namespaces such as fs and proc at the top level. Checked against the live `fx run-code` host: `capabilities` is a list of 15 names (tools, verbs and 13 Node module names); `tools` is an object of 47 functions; `verbs` is an object of 22 functions; `modules` maps each of the 13 module names to its implementation. The adapter now reads that shape. Breaking: the table's rows change (capability, source, key and reason replace the old ids and flags; `callable`, `flags`, the old `$list` branch and the `net.tls` and `net.ws` flags are removed).
- The table has 25 rows: 13 register on the live host and 12 are gaps, each with a reason. The 22 host verbs map to the capability each serves (`VERB_BACKS`). `process` is a row (fx's status table lists it, and the module is live).
- `AgentSwarm` is the one published tool the live catalog leaves out (model_visible false in fx's tools.zig). It is named in `UNREPORTED_TOOLS`, not silently dropped.
- Scratch: the probe and the mutants ran in /workspace/tmp/freddie; the fx binary is fx's zig-out build (2026-11-25 12:27).

Witnesses (this tree):
- `node test/adapter.js`: 11 of 11 cases pass.
- `node test/fx-table.js`: 48 tool names from fx's docs, 22 host verbs, 1 tool the host leaves out; exit 0.
- `fx run-code --file packages/host/host-adapter/scripts/fx-live-check.mjs`: 11 of 11 checks ok on the live host (version, capability list, tools, verbs, modules, and the plan matches the stub); 13 register, 12 gaps, 0 absent, 8 unknown; exit 0.

Red checks (each run once, the file restored, byte-identical to its backup):
- live check, stub drops Bash: exit 1, FAIL tools.
- adapter, gap rows registered: exit 1, the gap-rows case fails.
- table, tools.shell loses Bash: exit 1, the tool-rows case fails.

Not done: rank 4's runtime rewrite (packages/util/runtime on fx:host) waits on fx items 1, 2 and 4. Rank 5 waits on items 2, 3 and 4 and on the browser go. Rank 6's Stage 5 cuts are not started: the sessions cut waits on item 8, the subagent cut on item 9, and the permission and sandbox cut on item 6. The providers, agent loop and tools cuts are not yet checked against fx's delivered list.


## Held ranks: what they wait on (2026-11-25)

The full list is in docs/held-ranks.md (copied from the freddie queue file). Nothing is started. Ranks 4 to 6 wait on fx; the list there names fx's stages and files. Ranks 10 and 11 each wait on one owner decision. Witness for this entry: docs/held-ranks.md is the queue text, and the commit that adds it has no code change.

## Rank 9 under the maximal-scope rule: names nobody else names lose the export keyword (2026-11-25)

Standing rules: /workspace/hyperagent/docs/peer-rules.md. Rank 9 was left as it was under the smaller scope (no line count changes). The owner's rule is maximal scope, so it is done here, with one breaking change recorded below.

Red check and equivalence for the rank 8 closure fix (de1a739d). The old closure was a backspace inside a template literal: the bytes of 48efb676 hold single backslashes before b. The fixture test fails on the old pattern (AssertionError on the dollar-sign case, exit 1); the restored file is byte-identical and the test passes again. The equivalence compare, run with the old dump as input, reports 112 problems; with the new dump it reports 0 problems across 64 services and 62 events.

What changed:
- f8d2bd2a (rebased as 8bada405): 442 names that no other file mentions lose the export keyword, and 11 declarations that nothing uses are deleted. 272 files.
- 27eb8123: 24 more names, unused anywhere, in files that a namespace import reaches: 22 lose the keyword, 2 are deleted. 11 files. The remaining exports of those files are used or enumerated.
- Breaking, pre-alpha: these names are no longer on their modules' surfaces. Nothing in the tree imported them, and the enumeration check (a namespace whose keys are enumerated) flagged one file, session-query's tracing namespace, which keeps its exports; none of the 24 is in it.

What was held back, and why the first pass was wrong:
- The first scan skipped package.json when it built its package map, so package-level namespace imports were never recognised. The link checker found it, and eight changed files were reverted.
- Host-local importers under runs/ (gitignored window tooling): the scan skipped them, and the first window failed on import (window.mjs needs expectedRecord). Five files were reverted, and the link checker now walks runs/.

Witnesses:
1. Link check (TypeScript AST; every named import resolved through relative paths and workspace package exports; runs/ included): HEAD 4600 named imports, 0 failures; the working tree 4614 named imports, 0 failures, 0 unresolved relative specifiers. Red check: an untracked file importing an unexported name (Realm from isolate.js, then isBailed from events.js) gives one failure each; the file is removed afterwards.
2. Window, ticket freddie-export-window5 on 27eb8123: 71 of 71 steps ok, record runs/analysis/window-record-phaseY.json (host-local). Earlier windows: window3 on a1aa8911 failed baseline-checks (the smoke count); window4 on a1aa8911, after the smoke fix, passed 71 of 71; window5 on the pushed 27eb8123 passed 71 of 71 and is the witness. The smoke check had a hard-coded count (242 packages, ok 240, failing 2). The same two browser-only packages (client-ui-primitives: HTMLElement at module level; client-web: bare webjsx) fail identically on the pre-change tree and have failed in every import-smoke record since 11 November; the count went stale when rank 8 added a package. The window now requires exactly that failing set.
3. Browser, ticket freddie-export-browser5 on 27eb8123 (GATE_QUICK=1): BROWSER_DONE 0, ok true.
4. Rebase: origin moved to 01406f0b (one webserver file, also touched by f8d2bd2a); both commits rebased clean; the link check was rerun on the rebased tree (0 failures) before the window was queued.

## Rank 8 api-catalog under the maximal-scope rule: one owner for the helpers (2026-11-25)

Found while measuring: the referenced-type closure in both catalogs had never matched. Its word boundary was written inside a template literal as a single backslash-b, a backspace, so referencedTypes was empty for all 64 services and 62 events. Fixed with identifier lookarounds, the name escaped; a name with a dollar sign matches literally.

- packages/util/api-catalog (@freddie/freddie-api-catalog, zero dependencies): apiQueries({ services, events, types }) returns queryServiceApi and queryEventApi bound to one catalogue. Both catalogs call it.
- Deleted as dead: INHERITED_CTX_API in both catalogs (exported, imported by nothing) and the tool catalog's unused process and Buffer imports from the seam.
- Kept apart with the reason: the data. Of the client catalog's 7 services only sessions appears in the tool catalog, and there the two entries describe different things.
- Commit de1a739d (message amended); pushed in 54e6d81f with its docs.

## Card chrome shared by the subagent and web-search cards (2026-11-23, rank 8)

Standing rules: /workspace/hyperagent/docs/peer-rules.md.

The two card stylesheets were identical once the class prefix was normalized (diff empty, 227 lines each), and so were their class maps. The plugins package already owns CardForm, which both cards import, so the shared sheet and map live there: settings-card.css and settingsCardCss, with the prefix freddie-settingsCard__. The duplicates and their package.json entries are deleted; css-manifest is regenerated (109 entries). This is a dedupe with no layout change. The owner's layout decision is not touched, and that is why the witness below compares computed styles rather than looking at the page.

| commit | change | stat |
|---|---|---|
| 37a43baf | the shared sheet and map, the two cards import settingsCardCss, the duplicates deleted, css-manifest regenerated, the web-search AGENTS.md line corrected, test/settings-card.js | 14 files changed, 81 insertions(+), 326 deletions(-) |

Witness, browser (runs/analysis/browser-check.mjs with a computed-style snapshot of every element with a card class, 43 rows of 634 properties each, taken at two points, invalid and valid): freddie-card-before on ce525bdf and freddie-card-after on 37a43baf, both BROWSER_DONE 0 with no console error and no failed request. The 43 rows match property for property: zero differences (runs/analysis, card-compare). The web-search card is not in the browser (its namespace is not served, as recorded earlier), so its rendering is covered by the shared sheet and map, which are identical to the subagent card's before the change.

Red checks, test/settings-card.js (node): rename every .freddie-settingsCard__save selector: exit 1; change one map value (save): exit 1. Each restore is checked identical to the staged copy, and the test exits 0 after restore. The first red mutant renamed one of the three save selectors and passed (another selector still matched), which is why the mutant now renames all three.

## CardForm merge re-applied after its browser witness passed; prototype checks shared (2026-11-22)

Standing rules: /workspace/hyperagent/docs/peer-rules.md. The edgejs go decision is the dispatcher's; the seam is untouched.

Why the Web search card was absent (rank 2 of the ranked list, now closed). The Plugins page lists a card only for a settings namespace that the host serves (ConfigurablePluginsTabController: entries whose key is in the describe view). The Web search card's namespace is web-search-deepseek; the package that served it was removed in e26b233a (29 packages no app, bundle or example loads), no package in the tree registers it, and ui-settings-web-search/AGENTS.md says so ("a deployment without it renders no card"). So the card was absent before the merge and after it: the first witness asked for something this tree cannot show. The merge was not at fault, and the revert is itself reverted (f0180c9f).

Browser witness, ticket freddie-browser with GATE_QUICK=1 (result /workspace/tmp/freddie/browser/result.txt, BROWSER_DONE 0), on a fresh port each run, through playwriter: Settings, Plugins, Plugin configuration; the Subagent card is shown and opened; the depth input accepts -1 and shows "Enter a whole number of 0 or more" with aria-invalid true; 2 clears it and the card shows Unsaved; no console error or warning, no failed request, and exactly one card-form.js loaded, from ui-settings-plugins. The witness first failed five times on the witness's own steps (exact-text matches that hit hidden nodes, a collapsed card after each edit, a falsy 0 counted as a failed step), each fixed in the witness, none in the code. The Node test card-form.js and its two red checks return as window steps.

| commit | change | added | removed |
|---|---|---|---|
| f0180c9f | the subagent and web-search cards use the Plugins section CardForm through its /client entry (re-application of 7b50c7c1) | 70 | 356 |
| 62a0f174 | freddie-values exports isPlainRecord and hasPlainArrayPrototype; core tools json-schema and the cordis host runner guard lose three copied prototype checks each (hasIntrinsicConstructor, hasPlainArrayPrototype and the plain-record predicate) | 73 | 74 |

Witnesses and reds for 62a0f174. packages/util/values/test/plain-records.js (window step plain-records) checks 18 cases: literals, null-prototype objects, arrays, class instances, a forged-constructor prototype, a lookalike constructor, a non-native function named Object, an array with a null prototype, array subclasses. Reds plain-record-native-constructor and plain-record-array each fail it. packages/core/tools/test/json-schema.js (step tools-json-schema) gives the same verdicts as before on 7 schemas (it passes on the tree before the change and after), red tools-schema-plain-record fails it. The cordis host runner guard has no test of its own; it shares the same functions, and its profile boot is covered by the baseline.

Left, with the reason: the remaining ranked items wait on others (edgejs go, fx, owner, browser); the 274 export-only names change no line count; worker-json.js keeps its own copy of the prototype checks on purpose (it runs inside the sandbox worker and may import only intrinsics).

## This pass, started now (rank 1)

| commit | change | added | removed |
|---|---|---|---|
| 001fae10 | typert: the generated TYPERT.model blocks in 16 host manifests (documentation of service, event and object types: 3,300 lines), the loader's validation of them (requireDocumentation, requireMembers, requireTypes, MEMBER_KINDS) and the registry's model field are deleted; nothing in freddie reads a package's model (git grep: only the registry stored it and the loader checked its shape), the manifests of five packages already carried an empty one | 25 | 3,366 |
| 4faa5ee3 | cordis-client-runner slot catalog: the eleven blocks it repeated (the standard prop lists, the id, order, label, key and select register options, six owner-prop declarations) are named constants; the exported CLIENT_SLOT_API is unchanged | 169 | 746 |

Witnesses and red checks.
- typert: packages/typert/loader/test/manifest.js (window step typert-loader): a manifest with no model validates; a manifest naming another package, a client face, non-array schemas or no invocations is refused with its message; all 16 host manifests validate with no model key. Reds (window steps red-typert-loader-face, -package, -invocations): each of the three checks removed fails the test with the matching case. The dump of every TYPERT and TYPERT_REMOTE export with the model key left out is byte-identical before and after (equivalence step typert, same red as before: one schema field changed). Baseline on the tree: the four profile dumps keep their md5s, headless without a key, ACP and SDK initialize, web boot 260 assets, import smoke 242 and 240.
- slot catalog: equivalence step slotCatalog compares the JSON of CLIENT_SLOT_API with the fixture taken before (runs/analysis/slot-pre.json); red slot-catalog-shared-text changes one shared option's type and the step fails.

Not done, with the reason: the other two catalogs repeat only 217 and 6,228 characters (tool-cordis), which a named constant would not pay for; the browser rerun for rank 2 needs the shared checkout quiet, and the one window below covers the code of this pass.

## The CardForm change failed its browser witness and is reverted (2026-11-22)

Ticket freddie-browser ran (result /workspace/tmp/freddie/browser/result.txt, BROWSER_DONE 1). Settings then Plugins opened, the console showed no error or warning, no request failed, and exactly one card-form.js loaded (from ui-settings-plugins). It failed on the Web search card: the page text had the Subagent and Plugins cards but not "Web search". The same witness had no run on the tree before 7b50c7c1, so whether the card was ever visible in this profile under this check is not established; the owner's rule for a failed witness is a revert, so commit 7b50c7c1 is reverted (commit 54fb115c) and the two card-form.js copies, their notes and the cookbook text are back as they were. The Node test card-form.js and its two red checks left with it, and the window steps card-form, red-card-form-minimum and red-card-form-secret-write are removed.

Open: rerun the browser witness on the tree before 7b50c7c1 (b882880c). If the Web search card is absent there too, the witness's expectation was wrong (the card needs the web-search host half, which this profile may not enable) and the CardForm merge can return with a corrected witness; if it is present there, the merge broke it and the cause is in the web-search controller's secret-field path.

## Window gate follows the shared rule (2026-11-22)

runs/analysis/window.mjs (host-local, gitignored) used to pause between steps on swap-in above 1000 kB/s and while any other project's compile held the machine (bevy's heavy-jobs check), which made 54-step plain-script windows take over an hour three times. The gate now pauses only on swap-out above 1000 kB/s or MemAvailable under 2.5 GB (readings record availableKb). Witness: a stage7 window on a machine with swap-in 4920 kB/s and 5.2 GB available passed its three steps at once (exit 0, 223 ms, 193 ms, 186 ms); the previous gate would have paused on that reading. The finalize mode now accepts a prior window as covering the commits since it only when everything changed since is a docs/*.md file, so a doc or ledger commit never costs another window.

## edgejs stage 0, freddie part: the parity cases under edgejs with the runtime seam bypassed (2026-11-22)

Plan: /workspace/hyperagent/specs/edgejs-swap.md, stage 0 (freddie). The seam stays in place; nothing is removed at this stage.

The binary. gm's docs/edgejs-spike.md names no built binary yet (its build rows are pending), so the binary came from the install script at https://edgejs.org/install (19,612 bytes, sha256 16b0d5f6b13296982dfba0b83bb718497e08689eae32738a23569dda4d1a5b80), read in full first. It edits a shell profile under HOME and can offer to install Wasmer, so it ran with HOME and EDGEJS_HOME under /workspace/tmp/freddie/edgejs and no TTY. Its download step died at the installer's own timeout because the release host served about 20 kB/s, so the file it had chosen (wasmerio/edgejs-nightlies release 0.2.5-v8-nightly, asset edge-linux-amd64.zip, 51,942,193 bytes) was finished with a resumed curl and unpacked the way the script does (bin/edge into EDGEJS_HOME/bin). Its sha256 593d56525c405623aace3cd97dbda59c42efac2f96142b4813000973389ab86b equals the digest GitHub publishes for the asset. edge --version prints v24.13.2-pre; process.versions.edge is 0.2.5-g57af363 (the edgejs commit gm's pin names), v8 15.9.111.0-node.0, openssl 3.5.5, uv 1.51.0.

The harness. packages/util/runtime/test/parity-bypass.js builds the subpath table straight from src/aliases.json, importing each row's node: specifier itself instead of the runtime seam, copies parity-cases.js beside it so the cases read that table, gives every case a 20 s timeout, and writes a result file with the passed count, failures by module and any module that failed to import. Witness: under Node 24.22.0 it passes 859 of 859, so the bypass changes nothing on Node. Red: pointing the fs row at node:os drops it to 736 passed, 123 fs failures.

Result under edge (plain script, no ticket, 12 s): 846 of 859 shared cases pass. Every node: module of the alias table imports; none is missing. 13 fail, in three modules:
- crypto, 6: createHash('md4') throws "Hash operation failed" (also with --openssl-legacy-provider, which Node needs for md4). No shipped freddie code asks for md4.
- fs, 6: fs.createReadStream with highWaterMark 2^31-1, 2^32, 2^33, 2^35 and 2^40 fails with ERR_MEMORY_ALLOCATION_FAILED as a plain Error, where Node reads the file or ends empty and raises a RangeError only at 2^40 (5 cases); fs.promises.cp reports the same errors as Node but names the link target instead of the link in three messages, and its EEXIST message lacks the "-> destination" part (1 case). The one shipped highWaterMark (apiproxy session export) is an ordinary size; the one shipped cp (agent-presets authoring) would only see the message wording.
- stream, 1: Readable.wrap does not forward the old stream's function properties. Nothing shipped calls Readable.wrap.

So 98.5 percent of the parity corpus passes on edgejs as it stands, and none of the 13 differences is on a path freddie ships. For stage 2 this sizes the deletion: every module the seam shims is provided by edgejs, and the shims can go row by row with these 13 cases either accepted as edgejs differences or kept as small adapters.

Window steps: parity-bypass-node (859 of 859) and, while the binary is in scratch, parity-bypass-edge (846 of 859, the 13 named failures).

## YAGNI and dedup, second pass (2026-11-22)

Standing rules: /workspace/hyperagent/docs/peer-rules.md, reread today (gate, pace: tickets run detached with a result file, a red check reruns only when its code or witness changed, text with backticks goes in a script file).

| commit | change | added | removed |
|---|---|---|---|
| 678d16ba | framework/cordis EventsService.emitContained(report, ...args): every emit listener runs, a sync throw is reported as "threw" and an async rejection as "rejected"; it replaces the thirteen hand-copied fan-outs in agent, agent dispatch, agent-loop, tools, commands, skill, subagent lifecycle, workflow, authorization, credentials, llm and settings (twice), each keeping its exact warning text | 39 | 159 |
| 7b50c7c1 | the subagent and web-search settings cards use the Plugins section CardForm through @freddie/freddie-client-ui-settings-plugins/client (which now exports CardForm, numberField, integerField, endpointField) instead of two copied form models; the notes that said a bundle-purity gate forbids this are corrected (no such gate runs: plugins already value-import each other's /client entry, and the one plugin-served instance keeps hot reload) | 70 | 356 |
| df8403c7 | typert: the eight host manifests whose descriptor lists equal their remote-client twin read them from it (invocations: TYPERT_REMOTE.descriptors, the pattern five packages already used), and the seven typert.schemas.js files fold back into their one remaining reader | 375 | 1452 |
| b0874e84 | settings re-exports deepEqualJson from freddie-values instead of a second copy | 8 | 15 |

Witnesses and red checks.
- emitContained: framework/cordis/test/emit-contained.js registers a plain listener, a throwing one, a rejecting one and a later one, and requires both plain listeners to run and exactly one "threw" and one "rejected" report. Reds (window steps red-emit-contained-rejection and red-emit-contained-throw): drop the rejection report, drop the throw report; each fails the test. Baseline on the tree: four profile dumps unchanged, headless without a key, ACP and SDK initialize, web boot 260 assets, import smoke 242 and 240.
- CardForm: packages/client/ui-settings-plugins/test/card-form.js drives both controllers under Node (the /client entry resolved to card-form.js by a resolve hook, since the entry imports custom elements): a negative depth and a zero maxUses are invalid, a non-http endpoint is invalid, saves write exactly the parsed values, reset clears the override, and the key goes through the secret writer only. Reds (red-card-form-minimum, red-card-form-secret-write): the integer minimum removed, the secret write removed; each fails. Browser witness: ticket freddie-browser (result /workspace/tmp/freddie/browser/result.txt) opens Settings, then Plugins, and requires the Subagent and Web search cards, no console error or warning, no failed request, and exactly one card-form.js loaded, from ui-settings-plugins. Queued, not yet run.
- typert: the dump of every TYPERT and TYPERT_REMOTE export is byte-identical to the fixture; the equivalence red now mutates the schema in message-feedback's remote-client, where it lives, and the dump fails.
- deepEqualJson: settings' export is the same function object as freddie-values' (true), and equal and unequal values still compare as before; publint, dumps, headless-no-key, import smoke pass.

Looked at and left, with the reason: the llm-deepseek import and re-export lists (every name is used locally, so collapsing them is formatting, not deduplication); the two session-title providers (already one registerSessionTitleLlmProvider with a selector each); the subagent, web-search and Plugins card chrome and CSS (subagent and web-search CSS are identical, 29 rules, but the Plugins field rules differ in 9, so one chrome changes how fields look; it also touches the client code the queued browser ticket tests); the typert model blocks repeated across file-reference, session-reference and cordis-host-runner (live data behind the registry's getPackage and listPackages, which the agent's Cordis API catalog documents; a shared declaration module is the next step).

## YAGNI and dedup pass (2026-11-22)

Standing rule from the owner, applied from here on: remove what nothing reads, merge what repeats, keep no code that no check or live path needs. Before is ec12497f (origin/main at the start); after is this tree.

| commit | change | added | removed |
|---|---|---|---|
| 7a1839e6 | host-adapter: drop the unloaded invariant stub, the ./src/* export, the unused peers and the probe constant | 1 | 18 |
| 2d84140d | 18 files nothing imports: 15 empty or export-{} type stubs, the orphaned onboarding modal (js, css, css.js) with its css-manifest row, files entries and notes | 1 | 89 |
| dda0ad7f | vendor-modules: the superseded cordis 4.0.1, cordis-plugin-loader 1.0.2, cosmokit 1.8.2 copies that neither the import map nor any vendored file references | 0 | 3596 |
| a44a4abe | cosmokit keeps the 12 names something imports (array.js gone, Time and Binary cut to the members read); webjsx loses two unread constants | 6 | 178 |
| d1b0e9e0 | typert: host and remote-client share identical schemas through one typert.schemas.js per package (7 packages), and repeated schema definitions collapse to one | 452 | 1004 |
| 96102af7 | the optional invariant subsystem: the registry package, the 218 src/invariant.js companions, their ./invariant exports, peer and dev dependencies, lockfile entries, the tool-cordis catalog rows, seven dead INVARIANT rethrow branches in credentials, llm and settings, a release step naming a missing script, and the docs that described it | 219 | 6466 |
| b67bc799 | cut table recounted | | |
| 878658ec | what only the removed companions read: scope scoped-events.generated.js, llm-retry history.js, tool-cordis fiber-state.js, hmr leftoverHandles, and the unimported webjsx factory.js | 2 | 79 |

Decision with reason, reversible: the invariant subsystem goes. An earlier note (2026-08-03) kept it for tests, examples and generated SDKs; today no test, example, profile, bundle or preset mounts the registry or any companion (git grep: no ./invariant specifier outside the companions, dumps of the four profiles name none), 168 of the 219 companions installed nothing, and the 51 with checks ran only when a user mounted them by hand. The owner's rule decides it.

Witnesses.
- typert: every TYPERT and TYPERT_REMOTE export of the 32 manifests, dumped through z.toJSONSchema (input and output), is byte-identical before and after (runs/analysis/typert-pre.json, now the equivalence witness "typert"); red: one shared schema field changed from string to number makes the dump differ.
- Browser (playwriter in gm): the web profile served on port 3393 from ec12497f and from d1b0e9e0, the page loaded to network idle: the same DOM (title, root, text, every button label, element count 494), no console error or warning, no failed request; the only difference in loaded modules is the 7 new typert.schemas.js files.
- Baseline on the final tree: install, publint, third-party notices, rescope-vendor check, release verify (freddie 228 members, vendor 10), cli help, the four profile dumps with unchanged md5s, headless without a key, ACP and SDK initialize, web boot 200 with 260 assets (261 before: the onboarding css), import smoke 242 packages, 240 ok, the same two failing (243 and 241 before: the registry package).
- Analysis: dead-files finds no unimported file left except worker entries and apps/web/src/main.js, which load by URL; dead-exports finds no unread definition left.

Line ledger per family (source lines as the cut table defines them; vendored copies and docs are outside it: 3596 vendored lines and about 500 doc lines go too):

| family (decision) | packages before | packages after | source lines before | source lines after | removed |
|---|---|---|---|---|---|
| browser-experimental (cut) | 5 | 5 | 852 | 825 | 27 |
| code-runtime (cut) | 2 | 2 | 1204 | 1184 | 20 |
| code-runtime (move) | 2 | 2 | 10605 | 10321 | 284 |
| compaction (cut) | 5 | 5 | 1978 | 1631 | 347 |
| composition-boot (move) | 24 | 24 | 16471 | 16226 | 245 |
| context-attachments (cut) | 6 | 6 | 2548 | 2499 | 49 |
| context-attachments (move) | 5 | 5 | 2512 | 2312 | 200 |
| delegation-planning (cut) | 14 | 14 | 7915 | 7373 | 542 |
| delegation-planning (move) | 6 | 6 | 4347 | 4053 | 294 |
| files (cut) | 5 | 5 | 2922 | 2853 | 69 |
| files (move) | 2 | 2 | 191 | 185 | 6 |
| gui (move) | 54 | 54 | 81749 | 81148 | 601 |
| host-transport (cut) | 1 | 1 | 598 | 588 | 10 |
| host-transport (move) | 18 | 18 | 8759 | 8671 | 88 |
| interaction-permissions (cut) | 6 | 6 | 2128 | 1936 | 192 |
| loop-composition (cut) | 10 | 10 | 7184 | 6685 | 499 |
| mcp (cut) | 1 | 1 | 704 | 695 | 9 |
| model (cut) | 5 | 5 | 6153 | 5877 | 276 |
| sandbox (move) | 4 | 4 | 1506 | 1474 | 32 |
| session-log (move) | 17 | 17 | 8534 | 8455 | 79 |
| shell-jobs (cut) | 12 | 12 | 4239 | 4099 | 140 |
| shell-jobs (move) | 1 | 1 | 99 | 96 | 3 |
| skills (cut) | 3 | 3 | 1761 | 1734 | 27 |
| skills (move) | 1 | 1 | 50 | 47 | 3 |
| split (move) | 7 | 7 | 6345 | 6322 | 23 |
| state-policy (cut) | 9 | 9 | 3430 | 3169 | 261 |
| state-policy (move) | 4 | 4 | 2159 | 2106 | 53 |
| util (move) | 12 | 12 | 1128 | 1107 | 21 |
| web (cut) | 3 | 3 | 1234 | 1207 | 27 |
| total | 244 | 244 | 189305 | 184878 | 4427 |

Open from this pass, ranked by lines and reachability:
1. 274 names are exported and read only inside their own file; dropping the export keyword removes no line and is left for the files as they are next touched.
2. The vendored cordis 4.0.2, cordis-plugin-loader 1.0.3 and cosmokit 1.8.3 (2938 lines) duplicate framework/ sources the browser could load live, as webjsx already does through LIVE_WORKSPACE_PACKAGES; the framework sources import the runtime seam, so the browser needs that seam first. Closing witness: the browser witness above with those packages served live.
3. Client-side repeats the clone scan found: cordis-client-runner api-catalog against tool-cordis api-catalog, three card-form.js copies in the settings packages, slot-catalog.js repeating itself, conversation and trajectory tool nodes. Each closes with the browser witness.
4. Fifteen emit loops copy the same listener fan-out with per-listener warning; one helper in the cordis fork would replace them. Closing witness: import smoke, the profile dumps and a listener-failure case per service.
5. The typert host manifests still repeat each descriptor list between face host and remote; merging needs one manifest shape for both faces, which the typert loader decides.

## What "the system functioning" means

Derived from `AGENTS.md`, `README.md`, `docs/development.md`, root `package.json`, `pnpm-workspace.yaml`, `apps/cli`, `apps/web` and `.github/workflows/publint.yml`. The workspace is buildless and has no automated test suite, so "builds" is install plus publish-shape, and "tests" is live boots.

1. `pnpm install --frozen-lockfile` succeeds (CI step).
2. `pnpm run publint` passes (the only CI check).
3. `pnpm run verify-third-party-notices` and `pnpm run rescope-vendor:check` (package.json checks).
4. `node scripts/release/verify.js --family freddie|vendor` resolves a publish order.
5. `pnpm freddie --help` and `--version` answer.
6. `pnpm freddie --profile web|headless|acp|sdk --dump-default-config` compose the four in-box profiles.
7. `pnpm freddie --profile headless "task"` boots to the model call (no `DEEPSEEK_API_KEY` exists on this host, so the witness is the `MISSING_CREDENTIAL` gate).
8. `pnpm freddie --profile acp` and `--profile sdk` answer a JSON-RPC `initialize` on stdio.
9. `pnpm freddie web --no-open` serves `/` with every script, stylesheet and import-map URL answering 200, and the page renders in a browser with no console error or failed request.
10. `pnpm run demo:acp`, `demo:cordis` (web and acp) and `demo:code-mode` boot.
11. Every workspace package's main entry imports under plain `node`.

## Baseline before removal (commit a2a703ae, node v24.22.0, pnpm 11.7.0)

| Check | Result | Wall time |
|---|---|---|
| install | pass | 1050 ms |
| publint | pass, 266 packages | 3573 ms |
| third-party-notices | broken before: `ENOENT` on `@anthropic-ai/claude-agent-sdk-linux-x64/package.json` in the pnpm store | 1713 ms |
| rescope-vendor-check | broken before: exact edit `root-agents-vendored-name-contract` no longer matches `AGENTS.md` | 1986 ms |
| release-verify-freddie | pass, 263 members | 169 ms |
| release-verify-vendor | pass, 10 members | 113 ms |
| cli-help | pass, `0.1.1-rc.2` | 266 ms |
| dump-web | pass, md5 ec3165180a7193232905f7b115d1786b | 408 ms |
| dump-headless | pass, md5 6067aa2192eaff47da8de1ae597d9882 | 365 ms |
| dump-acp | pass, md5 4668262cf13066c3639e2a376b48de81 | 330 ms |
| dump-sdk | pass, md5 fe0324ee81713a18fc899c0c1818a508 | 359 ms |
| headless-no-key | pass, `MISSING_CREDENTIAL` gate reached | 2388 ms |
| acp-initialize | pass, `agentInfo.name` `freddie-acp` | 1298 ms |
| sdk-initialize | answers; the reply is the error `paths[0] must be of type string` (the runner sent ACP-shaped params, not the SDK wire fields) | 1112 ms |
| demo-acp | pass | 652 ms |
| demo-cordis-acp | pass | 635 ms |
| demo-code-mode | pass | 715 ms |
| web-boot | pass, `GET /` 200, 260 assets 200, 0 bad | 1826 ms |
| web-browser | pass, title `freddie`, 462 nodes, 0 console errors, 0 failed requests | 24.9 s job |
| demo-cordis-web | broken before: `scripts/demo-cordis.mjs` passes `web --patch`, which the CLI rejects (`unknown option '--patch'`) | 60124 ms (timeout) |
| import-smoke | 277 packages, 275 ok; `freddie-client-web` and `freddie-client-ui-primitives` fail before (browser-only entries) | 3875 ms |
| migrate:packed-session-fixtures | broken before: `Cannot find package '@freddie/freddie-session'` from `scripts/` | under 1 s |

Whole baseline: 91.6 s. Tree before: 4361 tracked files, 13 554 902 bytes. Dependency set before: 510 lockfile packages, 284 importers, 419 `node_modules/.pnpm` entries, `node_modules` 283 020 191 bytes.

## Phase A pending lines

Each removal group needs the whole list above rerun on the final tree; a check that passed before must pass after.

| Group (commit) | Witness it needs |
|---|---|
| stale root files and work rows (6d02d01c) | whole list |
| unused scripts, `.github/issue-management` (6bf31bf9, bbab8ff8) | publint, release-verify, demo-cordis-web |
| example leaves nothing starts (83417305) | demo-acp, demo-cordis-acp, demo-code-mode, demo-cordis-web |
| 29 unreachable packages (e26b233a) | install, publint, release-verify, four profile dumps identical, all boots, import-smoke |
| unimported source files (eb1a4691) | web-boot, web-browser, import-smoke |
| unused dependencies and lockfile (ecfd2b50) | install, third-party-notices, all boots |
| unlinked notes and pages (4933f3b0), doc repair (7997b37b) | no kept document outside Agent Notes links to a removed file — verified with a whole-tree link check in the increment below |
| notices regenerated, rescope check repaired (0ee2ac5f) | third-party-notices, rescope-vendor-check |
| unreferenced exports (b60cd23b) | publint, all boots, web-browser, import-smoke |

## Phase B on the final tree (commit 7997b37b)

| Check | Before | After | Wall time after |
|---|---|---|---|
| install | pass | pass | 4307 ms |
| publint | pass, 266 packages | pass, 237 packages | 5699 ms |
| third-party-notices | broken | pass, up to date | 1788 ms |
| rescope-vendor-check | broken | pass, post-state verified | 6844 ms |
| release-verify-freddie | pass, 263 members | pass, 234 members | 144 ms |
| release-verify-vendor | pass, 10 members | pass, 10 members | 66 ms |
| cli-help | pass | pass | 178 ms |
| dump-web, dump-headless, dump-acp, dump-sdk | pass | pass, byte-identical to before | 842, 181, 181, 212 ms |
| headless-no-key | `MISSING_CREDENTIAL` gate | same | 4431 ms |
| acp-initialize | pass | pass | 1530 ms |
| sdk-initialize | `paths[0]` error reply caused by an ACP-shaped probe | pass, `serverInfo.name` `freddie-sdk-runtime`; the server now rejects missing `cwd`/`provider`/`model` with a field-named error | 1753 ms |
| demo-acp, demo-cordis-acp, demo-code-mode | pass | pass | 1146, 3097, 10900 ms |
| web-boot | 200, 260 assets | 200, 260 assets, 0 bad | 3889 ms |
| web-browser | 462 nodes, 0 errors | 462 nodes, 0 console errors, 0 failed requests | 10.7 s |
| demo-cordis-web | broken | pass, 200, 260 assets | 3048 ms |
| import-smoke | 275 of 277 | 246 of 248, the same two browser-only entries fail | 4913 ms |

Whole Phase B list: 67.6 s. Nothing that passed before fails now; three checks that were broken before pass.

Tree: 4361 files and 13 554 902 bytes before, 3550 files and 6 516 675 bytes after. Dependency set: 510 lockfile packages, 284 importers, 419 store entries and 283 020 191 bytes of `node_modules` before; 429 packages, 255 importers, 375 store entries and 233 169 462 bytes after. No package version was added or changed.

## Increment: SDK initialize wire validation

The bare-`initialize` error in the baseline was a check-harness defect: `runs/analysis/baseline.mjs` sent ACP-shaped params (`protocolVersion`, `clientCapabilities`) to the SDK profile, whose wire requires `cwd`, `provider` and `model`. The server also lacked a boundary check, so a malformed peer received Node's opaque `paths[0]` TypeError. Both are fixed.

| Check | Command | Result |
|---|---|---|
| SDK handshake | `node runs/analysis/baseline.mjs after-verify sdk-initialize` | pass, `PASS sdk-initialize 1753ms {"jsonrpc":"2.0","id":1,"result":{"serverInfo":{"name":"freddie-sdk-runtime","version":"0.0.1"}}}` |
| missing-field validation | `node runs/analysis/sdk-negative.mjs` | pass, 3 malformed frames each answer the expected field-named `TypeError` |
| initialize → prompt | `node runs/analysis/sdk-prompt.mjs` | pass, `messageId=2bd1c793-20d4-41bd-9cdc-0253dd2493f0` |
| adjacent profiles | `node runs/analysis/baseline.mjs after-verify dump-sdk,acp-initialize,dump-web,dump-headless,dump-acp,headless-no-key` | 6 pass, four dumps byte-identical to the recorded md5 values |
| publish shape | `pnpm run publint` | pass |

The runner and its two probe scripts are under ignored `runs/`, so only the server, its two READMEs, this document and the Agent Note are tracked changes. The SDK wire contract is unchanged for conforming clients; a malformed `initialize` now fails loudly at the readiness boundary.

A follow-up pass removed three stale references to the deleted TypeScript SDK toolchain: `packages/sdk/server/README.md` linked `src/server.ts` instead of `src/server.js`, and `packages/sdk/protocol/README.md` described a `types.ts` module, a `JsonRpcTransportPeer` type and named TS payload aliases that this buildless package does not ship. The protocol README's wire table now names the actual JSON fields from `packages/sdk/server/src/server.js`. Checked: both READMEs have zero dead relative links; `pnpm run publint` and `node runs/analysis/baseline.mjs final2 sdk-initialize` pass.

## Increment: kept-document link integrity

The Phase A row "no kept document outside Agent Notes links to a removed file" was claimed without a whole-tree check. A scan of all 676 tracked Markdown files outside `.agents/notes/` found 16 apparent dead link targets: 12 genuine stale `.ts` paths (the buildless tree ships `.js`) and 4 inline-code examples a naive regex misread as links. A separate fragment check found 3 broken `#fragment` anchors. All 12 `.ts` targets have a `.js` equivalent in the same directory. The three anchors were `AGENTS.md#run-relevant-checks-locally` (renamed to `verify-before-pushing`), a double-hyphen slug in `providers.md`, and `development.md#typescript-project-layout` (section removed with the TS toolchain). The compaction README's paragraph around the last anchor also described a `TS2717` compile error and a source-type pin that cannot occur in a buildless repo; it now states the actual contract — the checkpoint leaf imports no cordis, so a client or wire program names the source without importing the root — and links `development.md#package-layout`.

| Check | Command | Result |
|---|---|---|
| whole-tree link and anchor scan | node inline script over `git ls-files '*.md'` | `kept docs: 676, dead links: 0, bad md fragments: 0`, exit 0 |
| publish shape | `pnpm run publint` | pass |
| whitespace | `git diff --check` | exit 0 |

The scan skips Agent Notes (historical records), external URLs, root-absolute paths, `.js#L<n>` GitHub source-line links and inline-code examples, and checks Markdown-to-Markdown fragment slugs plus explicit `<a id>` anchors. The four inline-code examples (`@[label](uri)`, `isConcurrencySafe(args)`, `YYYY-MM-DDTHH:mm:ss[.S|.SS|.SSS](Z|±HH:MM)`, `[<title-or-url>](<url>)`) are prose, not links. Prose mentions of `src/types.ts` and `types.ts` that are not links were swept in the increment below.

## Increment: shipped source names in package READMEs

A scan of every tracked package README for backticked `.ts` source-path tokens found 47 mentions across 24 READMEs whose target ships as a `.js` file in the same package, plus one unbackticked `src/platform.ts` in `packages/client/web/README.md`. Each was verified to have exactly one `.js` equivalent under that package's `src/` tree, then renamed in place (48 replacements). Changing the `App attribution` heading in `packages/llm/llm/README.md` changed its slug, so the one inbound link in `packages/llm/llm-deepseek/README.md` was updated to `#app-attribution-attributionjs`. A scan of non-package kept documents found no further shipped-file `.ts` tokens; the `.ts` names in `docs/cordis-tutorial/`, postmortems and generator-script references are tutorial examples or historical records.

Ten `.ts` tokens remain in package READMEs. `git log --all -- <path>` reports each path never existed in this repository: they name dsh-predecessor files (`bindings.ts`, `src/client/contract.ts`, `src/types.ts`, `contract.ts`, `src/client/slots.ts`, `src/client-catalog.ts`, `src/curation.ts`, `scripts/gen-client-catalog.ts`) or a removed e2e test (`apps/web/tests/startup-rpc-budget.e2e.ts`). Rewriting those sentences needs a decision about what each historical claim now means, so they stay as recorded prose.

| Check | Command | Result |
|---|---|---|
| remaining shipped-file tokens | node scan of `git ls-files 'packages/**/README.md'` | 10 remaining, all `NO_JS` and absent from git history |
| whole-tree link and anchor scan | node inline script over `git ls-files '*.md'` | `kept docs: 676, dead links: 0, bad md fragments: 0`, exit 0 |
| publish shape | `pnpm run publint` | pass |
| whitespace and newlines | `git diff --check`; tail-byte check on each changed file | exit 0; all files end with exactly one newline |

## Recorded, not fixed

- No `DEEPSEEK_API_KEY` on this host: a headless run against a live model was not possible before or after.
- `packages/client/ui-workflow-run` registers a slot for `freddie-workflow-run-panel`, an element only the unimported `WorkflowRunPanel.js` defined; it never rendered before the removal either.
- `packages/client/ui-settings-web-search` binds the `web-search-deepseek` settings namespace, which no remaining package reads; the web bundle still mounts the card, so it stays.
- `packages/core/session/src/known-event-types.js` keeps `hook/invoked`, `hook/result` and `web/deepseek-search-llm-request` so session logs written with them stay readable.
- Agent Notes are historical records: 11 links in 10 notes point at files this reduction removed, and 160 links in 81 notes were dead before it.
- Ten `.ts` tokens in package READMEs name dsh-predecessor or removed-test files that never existed in this repository; each sentence needs an editorial decision about its historical claim.
- Ignored `node_modules` directories remain on disk under 26 removed package directories; they are untracked and were left.

## fx split Phase A: dedup merges (2026-11-18)

Local commits as lanmower. Each row names the files and the Phase B witness it needs. The witnesses run in Phase B, after the fx side is pushed.

| Commit | Change | Files | Phase B witness |
|---|---|---|---|
| 94471ada | runner-failure classifier moved into sandbox-policy | packages/sandbox/sandbox-policy/src/index.js, src/runner-failure.js, package.json; packages/shell/bash-sandbox and pwsh-sandbox src/index.js, package.json, AGENTS.md; helpers.js removed from both | import both sandboxes and read classifyRunnerFailure from @freddie/freddie-sandbox-policy; pnpm run publint |
| de79ae6c | typert json parameter: one typert-parameter.js per package | packages/api/remote-stream, session-controller and terminal-controller: src/typert-parameter.js, typert.host.js, typert.remote-client.js, package.json | boot the web profile and read the remoteStream, session list and terminal list endpoints; pnpm run publint |
| f4f3664b | passthrough stub shared by sessions and terminals schemas | packages/host/apiproxy/src/api/passthrough.js, sessions.schema.js, terminals.schema.js | import the apiproxy api index and parse one session list and one terminal list request; pnpm run publint |
| 1e216623 | lastStep shared by turn-error and turn-max-tokens | packages/client/ui-conversation/src/client/conversation-nodes/common.js, turn-error.js, turn-max-tokens.js | boot the web profile and render a turn that ends in error and one that hits max tokens in the browser, with no console errors |

Also see docs/fx-split.md for the inventory and the proposed merges that were not made.

## fx split Phase A: runtime adapter (2026-11-18)

Local commits as lanmower, none pushed in Phase A. Each commit routes agent-side Node built-ins through @freddie/freddie-runtime. The Phase B witness is in the last column; Phase B runs it on the final tree, after pnpm install updates the lockfile for the new dependency.

| Commit | Change | Files | Phase B witness |
|---|---|---|---|
| f908497 |  feat(runtime): add the runtime adapter for agent-side Node built-ins | 32 | publint; baseline dumps identical; web boot; import smoke of the changed package |
| bf91122 |  refactor(apps/cli): route agent-side Node built-ins through the runtime adapter | 2 | publint; baseline dumps identical; web boot; import smoke of the changed package |
| 2c8bc8f |  refactor(framework): route agent-side Node built-ins through the runtime adapter | 14 | publint; baseline dumps identical; web boot; import smoke of the changed package |
| a023d88 |  refactor(acp): route agent-side Node built-ins through the runtime adapter | 3 | publint; baseline dumps identical; web boot; import smoke of the changed package |
| 1b8ec00 |  refactor(api): route agent-side Node built-ins through the runtime adapter | 13 | publint; baseline dumps identical; web boot; import smoke of the changed package |
| 91502a8 |  refactor(attachment): route agent-side Node built-ins through the runtime adapter | 6 | publint; baseline dumps identical; web boot; import smoke of the changed package |
| b626978 |  refactor(boot): route agent-side Node built-ins through the runtime adapter | 7 | publint; baseline dumps identical; web boot; import smoke of the changed package |
| 5705eff |  refactor(bundle): route agent-side Node built-ins through the runtime adapter | 4 | publint; baseline dumps identical; web boot; import smoke of the changed package |
| e0a2b0c |  refactor(code-runtime): route agent-side Node built-ins through the runtime adapter | 5 | publint; baseline dumps identical; web boot; import smoke of the changed package |
| 37fca63 |  refactor(compaction): route agent-side Node built-ins through the runtime adapter | 4 | publint; baseline dumps identical; web boot; import smoke of the changed package |
| 9a33d8f |  refactor(context): route agent-side Node built-ins through the runtime adapter | 15 | publint; baseline dumps identical; web boot; import smoke of the changed package |
| f98d8c8 |  refactor(core): route agent-side Node built-ins through the runtime adapter | 7 | publint; baseline dumps identical; web boot; import smoke of the changed package |
| 2278d74 |  refactor(credentials): route agent-side Node built-ins through the runtime adapter | 2 | publint; baseline dumps identical; web boot; import smoke of the changed package |
| 4fa989f |  refactor(examples): route agent-side Node built-ins through the runtime adapter | 3 | publint; baseline dumps identical; web boot; import smoke of the changed package |
| 3a1cfda |  refactor(experimental): route agent-side Node built-ins through the runtime adapter | 8 | publint; baseline dumps identical; web boot; import smoke of the changed package |
| 350f700 |  refactor(extensions): route agent-side Node built-ins through the runtime adapter | 8 | publint; baseline dumps identical; web boot; import smoke of the changed package |
| 30a6123 |  refactor(feedback): route agent-side Node built-ins through the runtime adapter | 2 | publint; baseline dumps identical; web boot; import smoke of the changed package |
| fe3e509 |  refactor(fs): route agent-side Node built-ins through the runtime adapter | 15 | publint; baseline dumps identical; web boot; import smoke of the changed package |
| b2787ea |  refactor(goal): route agent-side Node built-ins through the runtime adapter | 6 | publint; baseline dumps identical; web boot; import smoke of the changed package |
| f1ad697 |  refactor(host): route agent-side Node built-ins through the runtime adapter | 26 | publint; baseline dumps identical; web boot; import smoke of the changed package |
| 5c6d189 |  refactor(identity): route agent-side Node built-ins through the runtime adapter | 2 | publint; baseline dumps identical; web boot; import smoke of the changed package |
| 72b6cb8 |  refactor(interaction): route agent-side Node built-ins through the runtime adapter | 4 | publint; baseline dumps identical; web boot; import smoke of the changed package |
| d165d4e |  refactor(llm): route agent-side Node built-ins through the runtime adapter | 11 | publint; baseline dumps identical; web boot; import smoke of the changed package |
| 21baa2e |  refactor(mcp): route agent-side Node built-ins through the runtime adapter | 2 | publint; baseline dumps identical; web boot; import smoke of the changed package |
| 9d5938b |  refactor(preset): route agent-side Node built-ins through the runtime adapter | 7 | publint; baseline dumps identical; web boot; import smoke of the changed package |
| 7bad6c9 |  refactor(runtime-diagnostics): route agent-side Node built-ins through the runtime adapter | 5 | publint; baseline dumps identical; web boot; import smoke of the changed package |
| eda9521 |  refactor(sandbox): route agent-side Node built-ins through the runtime adapter | 17 | publint; baseline dumps identical; web boot; import smoke of the changed package |
| cf95625 |  refactor(sdk): route agent-side Node built-ins through the runtime adapter | 5 | publint; baseline dumps identical; web boot; import smoke of the changed package |
| 48bb532 |  refactor(session): route agent-side Node built-ins through the runtime adapter | 15 | publint; baseline dumps identical; web boot; import smoke of the changed package |
| 652fdbe |  refactor(session-query): route agent-side Node built-ins through the runtime adapter | 3 | publint; baseline dumps identical; web boot; import smoke of the changed package |
| 451c8dc |  refactor(settings): route agent-side Node built-ins through the runtime adapter | 4 | publint; baseline dumps identical; web boot; import smoke of the changed package |
| 81cfcce |  refactor(shell): route agent-side Node built-ins through the runtime adapter | 13 | publint; baseline dumps identical; web boot; import smoke of the changed package |
| b4c0eba |  refactor(skill): route agent-side Node built-ins through the runtime adapter | 6 | publint; baseline dumps identical; web boot; import smoke of the changed package |
| c272b1a |  refactor(spill): route agent-side Node built-ins through the runtime adapter | 5 | publint; baseline dumps identical; web boot; import smoke of the changed package |
| 7b42722 |  refactor(storage): route agent-side Node built-ins through the runtime adapter | 4 | publint; baseline dumps identical; web boot; import smoke of the changed package |
| 13a5456 |  refactor(subagent): route agent-side Node built-ins through the runtime adapter | 13 | publint; baseline dumps identical; web boot; import smoke of the changed package |
| a94799f |  refactor(subprocess): route agent-side Node built-ins through the runtime adapter | 8 | publint; baseline dumps identical; web boot; import smoke of the changed package |
| edda7d8 |  refactor(terminal): route agent-side Node built-ins through the runtime adapter | 3 | publint; baseline dumps identical; web boot; import smoke of the changed package |
| 62986a0 |  refactor(typert): route agent-side Node built-ins through the runtime adapter | 2 | publint; baseline dumps identical; web boot; import smoke of the changed package |
| 6ebf0d4 |  refactor(util): route agent-side Node built-ins through the runtime adapter | 10 | publint; baseline dumps identical; web boot; import smoke of the changed package |
| 048a8e3 |  refactor(web): route agent-side Node built-ins through the runtime adapter | 6 | publint; baseline dumps identical; web boot; import smoke of the changed package |
| 99baf7d |  refactor(workflow): route agent-side Node built-ins through the runtime adapter | 5 | publint; baseline dumps identical; web boot; import smoke of the changed package |
| 05f1653 |  refactor(workspace): route agent-side Node built-ins through the runtime adapter | 4 | publint; baseline dumps identical; web boot; import smoke of the changed package |

Inventory and per-file uses: docs/fx-split.md, section Node-only uses in agent-side code.

## fx split Phase B: runtime adapter on the final tree (2026-11-18)

Run with runs/analysis/baseline.mjs and runs/analysis/phaseB.sh on the tree after the adapter, the 41 group commits, the entry fix c971f13d and the lockfile commit. DEEPSEEK_API_KEY is not set on this host, so the headless profile stops at its credential gate, as its no-key witness expects.

| Check | Result | Evidence |
|---|---|---|
| install | PASS | Already up to date / Done in 326ms using pnpm v11.7.0 |
| publint | PASS | All good! / $ node scripts/publint-all.js |
| third-party-notices | PASS | gen-third-party-notices: THIRD_PARTY_NOTICES.md is up to date. / $ node scripts/gen-third-party-notices.js --check |
| rescope-vendor-check | PASS | rescope-vendor: post-state verified — no residue, every exact edit landed, idempotent. / $ node scripts/rescope-vendor.js --check |
| release-verify-freddie | PASS | @freddie/freddie-client-runtime -> @freddie/freddie-host-apiproxy / release verify: family freddie, 235 member(s), 0.1.1-rc.2, publish order resolved, |
| release-verify-vendor | PASS | @freddie/cordis-plugin-loader -> @freddie/cordis / release verify: family vendor, 10 member(s), 9 versions, publish order resolved, 2 peer declaration |
| cli-help | PASS | / 0.1.1-rc.2 |
| dump-web | PASS | bytes 20138 md5 ec3165180a7193232905f7b115d1786b |
| dump-headless | PASS | bytes 13257 md5 6067aa2192eaff47da8de1ae597d9882 |
| dump-acp | PASS | bytes 12918 md5 4668262cf13066c3639e2a376b48de81 |
| dump-sdk | PASS | bytes 13077 md5 fe0324ee81713a18fc899c0c1818a508 |
| headless-no-key | PASS | freddie: MISSING_CREDENTIAL: llm-deepseek: no API key for provider route "deepseek-official"; store DEEPSEEK_API_KEY through the credentials service ( |
| acp-initialize | PASS | {"jsonrpc":"2.0","id":1,"result":{"protocolVersion":1,"agentInfo":{"name":"freddie-acp","version":"0.0.1"},"agentCapabilities":{"promptCapabilities":{ |
| sdk-initialize | PASS | {"jsonrpc":"2.0","id":1,"result":{"serverInfo":{"name":"freddie-sdk-runtime","version":"0.0.1"}}} |
| demo-acp | PASS | {"jsonrpc":"2.0","id":1,"result":{"protocolVersion":1,"agentInfo":{"name":"freddie-acp","version":"0.0.1"},"agentCapabilities":{"promptCapabilities":{ |
| demo-cordis-acp | PASS | {"jsonrpc":"2.0","id":1,"result":{"protocolVersion":1,"agentInfo":{"name":"freddie-acp","version":"0.0.1"},"agentCapabilities":{"promptCapabilities":{ |
| demo-code-mode | PASS | {"jsonrpc":"2.0","id":1,"result":{"protocolVersion":1,"agentInfo":{"name":"freddie-acp","version":"0.0.1"},"agentCapabilities":{"promptCapabilities":{ |
| web-boot | PASS | GET / 200 htmlBytes 48902 assets200 261 bad [] |
| demo-cordis-web | PASS | GET / 200 htmlBytes 48902 assets200 261 bad [] |
| import-smoke | PASS | 249 packages, ok 247, failing 2: freddie-client-ui-primitives,freddie-client-web |

import-smoke is informational: 247 of 249 packages import. The two failures are the browser-only client entries @freddie/freddie-client-ui-primitives (HTMLElement is not defined in Node) and @freddie/freddie-client-web (Cannot find package webjsx); neither file changed in this stage.

Live headless boot: node apps/cli/src/bin.js --profile headless "Reply with the word ready." exits 1 with MISSING_CREDENTIAL, as expected without a key.


## Phase A: object path witness (stage-1 case 'stream.Writable objectMode passes objects and numbers to _write'), 2026-11-19

Gap from the previous report: the case was red under no mutation. A new mutation breaks the object path in Writable's objectMode entry (the chunk is turned into a Buffer of its string form before it reaches _write), and the case turns red. Restored with cmp (identical to the committed source) and git status (clean).

| Mutation | Red case and evidence |
|---|---|
| S1M6: objectMode entry converts the chunk: `chunk: Buffer.from(String(chunk))` | 1 red: 'stream.Writable objectMode passes objects and numbers to _write' (got 'object:{"type":"Buffer","data":[91,111,98,106,101,99,116,32,79,98,106,101,99,116,93]}' for the object, expected 'object:{"a":1}'). Run through mcp-probe with timeout 150, exit 0, gate open before it. Only this case is red. |

The earlier note (the case is a regression witness only) is superseded: it is now red under S1M6.

## autoClose oracle: the cause of the close in the options probe (Phase A, 2026-11-20)

Cause: runs/analysis/createreadstream-options-node.mjs set out.autoCloseFalse = ev4, the live array, and then called tmp.destroy() and waited 50 ms before printing. The destroy emits close into that same array, so the printed result showed data, end, close. Node was not closing on its own: the variant probe (runs/analysis/createreadstream-autoclose-variants-node.mjs) copies the array before destroy and shows data and end with no close, with and without the new listeners, at 150, 200 and 1000 ms.

Fix: out.autoCloseFalse = [...ev4] before the destroy. The buggy output is kept as runs/analysis/createreadstream-options-node.buggy-snapshot.out. The fixed probe runs once in the Phase B window below; the result is recorded there.

Correction in the docs: fx-split 7u and 7v, and the flags Phase B note, now say autoClose: false gives data and end with no close and the fd still open (the variant probe is the source).

## Dedup and dead code (Phase A): parity summary reads nested arrays

Fault: test/parity-summary.js (ec8acef9) cut an array at its first `]`. A mismatch whose got/expected arrays nest (the zlib gzip header witness) left unbalanced JSON, so the summary exited 1 with a SyntaxError. Fix: the array is taken by a bracket-balanced scan of the escape-stripped line.

Witness: the summary on /tmp/yg1-RC.out gives mismatches [{ name: zlib.gzip header bytes match Node (...OS 3), got [31,139,8,0,0,0,0,0,0,0], expected [31,139,8,0,0,0,0,0,0,3] }], unexpectedGaps []; on /tmp/yg1-good.out and /tmp/wr-good.out it gives shared 751, gaps 15, mismatches [], unexpectedGaps []; /tmp/fsRA-RC.out and /tmp/fsRA-node.out keep their earlier fields.

Red check: the first-`]` regex in place of the balanced scan made the summary exit 1 on /tmp/yg1-RC.out (SyntaxError at JSON.parse). Restore: cmp RESTORED_IDENTICAL against the saved fixed file; git status showed only the summary file in this commit's set.

Pending: nothing for this change.

## Refactor (Phase A, 2026-11-20): one formatter for a received value

invalidArgValue and outOfRangeError each quoted a string value the same way (the rule Node's inspect applies to a string). inspectReceived now holds that rule; both callers use it. Their text is unchanged for every value they already produced.

Red check for this change (run in Phase B): mutation: inspectReceived returns String(value) for strings; witness: the maxBuffer witness (ERR_OUT_OF_RANGE, Received 'abc') and the invalidArgValue witnesses report the unquoted text; restore: copy back; cmp; git status shows the two files only.

## Window tooling (2026-11-20): the record write is verified and a failed write exits non-zero (host-local, not committed)

Change: runs/analysis/window.mjs (gitignored, host-local) replaces the gm run body that wrote the window record. Every record write is read back and compared; a write that cannot be made or verified throws 'window record not written: <path>' and the process exits 1. Each step is checkpointed to the record, with the spawned PIDs in it. The push runs only after every step passed and the record preflight succeeded, and the push output and git ls-remote result are stored in the record.

Witness (Phase A, run on this tree): a forced write failure (record path under the file test/parity-node.js) prints 'window failed: window record not written: ... EEXIST' and exits 1 (FAIL_EXIT=1). A good path writes 243 bytes and exits 0 (OK_EXIT=0).

Red check: the forced write failure above. Phase B repeats it as step red-record-write-failure inside the window, and step record-write-success checks the good path.

## Push record for c231a67e (reconstructed from the reflog, not the push's own output)

The window rQ push ran but its record was never written, so its stdout is not captured. What exists: git ls-remote origin main returned c231a67e61c27c5daab37e2a57a0c293c1250da2 refs/heads/main. The reflog of origin/main reads 'c231a67e refs/remotes/origin/main@{0}: update by push' and 'fab0e3d7 refs/remotes/origin/main@{1}: update by push', so origin/main moved fab0e3d7 -> c231a67e by push. The push's own output text is not in this record.

## Wired: module.createRequire for relative, absolute and file-URL paths (ranked gap 3, adapter-only, 2026-11-20)

Change: createRequire(filename) takes a path or a file: URL (converted with fileURLToPath). The require it returns accepts only requests that start with ./, ../ or /; it resolves against the file's directory and calls loadModule. loadModule caches by resolved path (requireCache), reads the file with readFileSync, returns JSON.parse for .json, and otherwise runs the text as a function body with (exports, require, module, __filename, __dirname) through the Function constructor. A bare specifier throws the gap 'module.createRequire with a bare specifier' (node_modules resolution and require.resolve stay gaps). The module object is withGaps('module', { createRequire, ...gapFunctions('module', ['stripTypeScriptTypes']) }). Record: shared 842 -> 845, gaps unchanged at 2 applied, 1 inactive.

Witness (freddie, both runtimes, three shared rows a stub cannot satisfy): a relative .js and a .json file load and give [7, 3]; a second require of the same file returns the same object (true); a file URL base resolves the same file (7). Node: 845/845 shared cases match (exit 0). Probe: shared 845, gaps 2, gapInactive 1, mismatches [], unexpectedGaps [] (exit 0, PID 1058592).

Red check (mutation, witness, restore, cmp, git status): loadModule returns {} instead of module.exports. Witness: 'parity failed' with mismatches 'module.createRequire loads a relative .js file and a .json file' (got [null, null], expected [7, 3]) and the identity row. PID 1060765. Restored; cmp RESTORED_IDENTICAL; git status shows this commit's files only.

Not covered: bare specifiers (Node: MODULE_NOT_FOUND for a missing package, node_modules lookup otherwise), require.resolve, require.cache, and a cycle that reads a partially filled exports object. These remain gaps. The call sites that need only path forms are framework/hmr, framework/loader, bundle/web-app and host/product-telemetry-otel; packages/boot/app-boot uses createRequire(anchor).resolve.paths, which is not wired.

## Call-site ranking of absent names and stubs (2026-11-21)

Method: the scan lists every file under the repo that imports @freddie/freddie-runtime/* (excluding node_modules, runs, dist, build and the runtime package itself): 197 files. For each name a binding is traced from the import clause (named imports by exported name; default and namespace imports by the member accessed). refs counts the references to the binding, calls counts those followed by ( or preceded by new. Counts are the scan output at c560fd11; zlib.createGunzip and zlib.createInflate are closed in the commit after this one. Script: runs/analysis/callsites-rank.py (host-local).

Totals: 110 absent names (excluding the process.process row, which is a false row from the spec) and 13 stubs. Absent names with at least one call site: 4. Absent names with no reference at all: 106. Stubs with at least one call site: 10; stubs referenced but not called: 3; stubs with no reference: 0.

Ranked (calls, then refs). Every row with a reference is listed; the remaining absent names have no reference and are not implemented (YAGNI).

| rank | name | status | calls | refs | consumer files |
|---|---|---|---|---|---|
| 1 | childProcess.spawnSync | stub | 5 | 5 | sandbox/sandbox-local/src/index.js, subprocess/subprocess-local/src/spawn.js, subprocess/subprocess-local/src/windows-inspector.js |
| 2 | asyncHooks.AsyncLocalStorage | stub | 3 | 3 | framework/hmr/src/index.js, core/agent/src/index.js |
| 3 | http.createServer | stub | 2 | 2 | host/webserver/src/index.js, runtime-diagnostics/inspector/src/worker.js |
| 4 | vm.createContext | stub | 2 | 2 | extensions/cordis-host-runner/src/sandbox.js, workflow/workflow-worker-thread/src/runtime.js |
| 5 | vm.runInContext | stub | 2 | 2 | extensions/cordis-host-runner/src/sandbox.js |
| 6 | childProcess.execFileSync | stub | 1 | 1 | subprocess/subprocess-local/src/process-inspector.js |
| 7 | dnsPromises.lookup | absent | 1 | 1 | web/web-fetch-http/src/network.js |
| 8 | inspector.Session | stub | 1 | 1 | runtime-diagnostics/inspector/src/cdp.js |
| 9 | module.stripTypeScriptTypes | stub | 1 | 1 | code-runtime/code-runtime-worker-thread/src/index.js |
| 10 | zlib.createBrotliDecompress | absent | 1 | 1 | web/web-fetch-http/src/network.js |
| 11 | zlib.createGunzip | absent | 1 | 1 | web/web-fetch-http/src/network.js |
| 12 | zlib.createInflate | absent | 1 | 1 | web/web-fetch-http/src/network.js |
| 13 | zlib.createZstdDecompress | stub | 1 | 1 | session/session-persistence-jsonl/src/zstd-private-decoder.js |
| 14 | zlib.zstdDecompressSync | stub | 1 | 1 | session/session-persistence-jsonl/src/zstd-public-decoder.js |
| 15 | zlib.brotliCompress | stub | 0 | 1 | host/webserver/src/static-file.js |
| 16 | zlib.zstdCompress | stub | 0 | 1 | session/session-persistence-jsonl/src/zstd.js |
| 17 | zlib.zstdDecompress | stub | 0 | 1 | session/session-persistence-jsonl/src/zstd.js |

GM requests with call-site counts (for gm to rank; each one needs a native capability, none is adapter-only):

- G1 asyncHooks.AsyncLocalStorage: calls 3 (framework/hmr, core/agent). Context propagation through promise jobs.
- G2 zlib brotli and zstd: zstdDecompressSync calls 1, createZstdDecompress calls 1, brotliCompress refs 1 (webserver static-file), zstdCompress refs 1, zstdDecompress refs 1 (session-persistence-jsonl), and zlib.createBrotliDecompress calls 1 (web-fetch-http). A compression library is needed.
- G3 vm.createContext calls 2 and vm.runInContext calls 2 (cordis-host-runner sandbox, workflow-worker-thread runtime). Object sandbox across realms.
- G4 childProcess.spawnSync calls 5 and childProcess.execFileSync calls 1 (sandbox-local, subprocess-local). A blocking spawn.
- G5 worker_threads.Worker with options: one construction with options (code-runtime-worker-thread index.js). workerData.
- G6 http.createServer calls 2 (host/webserver, runtime-diagnostics/inspector). Sockets; not implemented without a witness that exercises it.
- G7 dnsPromises.lookup calls 1 (web-fetch-http network.js). Name resolution.
- G8 inspector.Session calls 1 (runtime-diagnostics/inspector cdp.js). The inspector protocol.
- G9 module.stripTypeScriptTypes calls 1 (code-runtime-worker-thread index.js). Needs a TypeScript stripper, which is a dependency decision as well as a capability.

Stub removal: no stub has zero references (every stub in the table has at least one reference, most a call), so nothing is removed.
