# check-runner (check lanes, item gates, test-cost limits and optional acceptance receipts and adoption checks)

## Rules for agents

**What it does:** Scripts a game runs with `node` from its root: the check chain in lanes, a per-item gate with a known-failing list, a cap on whole-game tests, optional acceptance receipts, and a focused test helper for critical public-operation adoption.

**You must:**
1. Run from the game root with `node kit/check-runner/<script>.ts`; `check-runner.ts`, `gate-all.ts` and `test-cost.ts` take `--config <path>` (defaults `check-runner.config.json`, `gate-all.config.json`, `test-cost.config.json`). `receipt.ts` takes `--verify <receipt.json>`.
2. Keep the lanes and the `checkScript` chain in agreement in `check-runner.config.json`: the run fails while they differ. A CI-only step goes in `extra`, a `--pr`-only one in `pr.own`.
3. Set `timeoutMinutes` (and `graceSeconds`): a timeout or cancel kills the check's whole process tree.
4. In `gate-all.config.json` put a failing item in `known` with the reason; remove its line when it passes (the run flags it with `::notice::`). Any unlisted failure fails the run.
5. In `test-cost.config.json` list the player functions in `players`/`playerFiles`; keep `allow` counts exact: a file over its count, unlisted, or now under it (stale) fails.
6. Run through the game's npm scripts or `heavy run`, not bare on a busy machine; never edit `kit/check-runner`.
7. (K766) For an acceptance receipt, provide the game-owned specification and acceptance definition, run a clean committed consumer with the full declared check plan, and keep the receipt output ignored by Git. Clear any assume-unchanged or skip-worktree entries first so binding covers all tracked source. Verify the receipt after any source or input change; exit zero alone does not describe which rules the acceptance tests cover.
8. (K780) Use recorded command milliseconds for elapsed duration and the receipt's UTC timestamps for the observed start and completion times. The runner measures command and total elapsed time on a monotonic clock. If the UTC completion precedes the start, the runner keeps both times, records an invalid receipt and exits nonzero.

9. (K901) For a critical architectural obligation, use `verifyAdoption` and `adoptionCoverage` from `adoption.ts` inside the existing acceptance test. Reuse its receipt-bound `componentObservations` row; generate scope from the plan where possible. Exercise the real production action through its adapter, with independently expected observations and isolated valid controls. Count the selected public entry point or its returned runtime operation, not an internal sibling binding or a factory call. Do not use a saved report as fresh execution evidence.

**Common mistakes:**
- Adding a script to the `package.json` chain but not to a lane (or the reverse): the run fails on the disagreement.
- Expecting a failure to stop the rest: by default every check runs; use `--fail-fast`, or `--keep-going` to override a config that sets `failFast`.
- Leaving a stale `allow` count in test-cost: it fails; lower or remove the line.


## check-runner.ts: the checks of `npm run check`, in lanes
`node kit/check-runner/check-runner.ts [--config path] [--pr] [--fail-fast] [--keep-going]`
The game passes `check-runner.config.json` (see `check-runner.config.example.json`):
- `checkScript`: the package.json script that chains the checks (`npm run a && npm run b`).
- `first`: scripts run alone before the lanes. `lanes`: each lane runs in order, the lanes side by side.
- `extra`: CI-only steps that are in a lane but not in the chain. `pr`: the `first`/`lanes` subset of `--pr`.
- `timeoutMinutes`, `graceSeconds`: per check; a timeout or a cancel kills the check's whole process tree.
- `failFast` (default false): same as `--fail-fast`. `last`: scripts run alone after every lane ended (wall-clock budgets), also in `pr`. `pr.own`: scripts of `--pr` that need not be in the chain or `extra`. `env`: `{ "<script>": { "VAR": "value" } }`, `*` for every script; a value starting with `~/` is under the home folder. Opt-in (from STCC, K138): `stream` prints each output line as it arrives, prefixed `[lane]` (`laneNames`, also in `pr`; default the lane's first script), instead of each log whole at the end, and repeats a failing check's output after the summary. `npmSilent` runs `npm run --silent`. `skipLastAfterFailure` does not start `last` once a check failed (`--keep-going` still runs it).
The run fails while the lanes and the chain disagree. By default every check runs even after a failure.
With `--fail-fast` the first failing check stops the ones still running (shown as `stopped`, not failed),
no further check starts, and the failing check's output is printed again after the summary.
`--keep-going` runs everything, whatever the config says.

### Optional acceptance receipt

Add `"receipt": { "output": "evidence/acceptance.json", "spec": "game-spec.json", "acceptance": "acceptance.json" }` to the runner configuration and ignore `evidence/` in the consumer's Git repository. `kitLock` optionally changes the default `kit/kit.lock.json`. All paths are relative files in the consumer. The specification and acceptance definition are authored inputs; the runner hashes them and does not infer rules, test quality or a playable endpoint from their contents.

The existing runner writes schema version 1 evidence before starting and after each result. It binds the clean consumer commit/tree, full kit commit and lock bytes, spec, acceptance definition, runner configuration, package scripts and producer bytes. It checks the tracked checkout against Git's committed tree in a fresh temporary index so cached file timestamps cannot hide edits. Git's checkout conversions, including line endings and LFS filters, still apply to the tree check. A separate `workingSha256` fingerprints the checked-out bytes, executable bits and symlink targets, so a filter cannot hide a change after a run starts. Gitlinks identify the submodule commits. It records every declared command, exit code, duration and output digest. It rechecks the inputs when the run finishes. A changed input produces stale evidence and a nonzero exit even if each command passed. Receipt mode requires the full check plan; `--pr` cannot silently substitute a subset.

Run `node kit/check-runner/receipt.ts --verify evidence/acceptance.json` from the consumer root. Exit 0 means the local bindings still match and every recorded command completed successfully. Missing, invalid, not-run, failed, stopped, truncated and stale evidence exit 1 with a distinct JSON status. In particular, a stream forcibly closed while background processes still hold its pipes is truncated, and an unfinished runner cannot report passed. Keep the receipt and original CI logs together. The digest does not archive log bytes.

This is a local execution record, not a signed attestation or proof that the acceptance definition covers all game rules. It binds tracked source and explicit inputs; ignored files, environment variables, external services and dependency installations are outside that source identity. Run the existing trusted-source kit check in the plan to validate vendored bytes. Keep receipts local unless sharing is authorized: npm command text can contain private values. Existing callers that omit `receipt` retain the previous runner behavior.

## gate-all.ts: one gate process per item, with a known-failing list
`node kit/check-runner/gate-all.ts [--config path] [--jobs N]`
The game passes `gate-all.config.json`:
- `command`: the gate's command line as an array; `{id}` is replaced by the item.
- `items`: the ids (packs, scenarios); one process each, up to one per core (`--jobs`), rows printed in this order.
- `known`: `{ "id": "why it fails today" }`. A listed failure is reported, never red. A listed item that
  now passes is flagged (`::notice::`) so its line can be removed. Any other failure fails the run, with its output.
- `title`: the heading of the last line and of the job summary table. `codes`: a regular expression whose first group is an error code (`^\\s*error (E_[A-Z_]+)`); adds a column counting them per item. `timeoutMinutes`, `graceSeconds` (20): a gate past the limit is stopped with its whole process tree and fails.
A game whose items come from code imports `gateAll`, `gate(command, id, options)` and `report` instead of using the config.

## test-cost.ts: the test files that play whole games may not grow (from middle-earth-player, MIT)
`node kit/check-runner/test-cost.ts [--config path]`
A whole game is played once, in its golden test; every other test reads that golden's state or builds its table. The game passes `test-cost.config.json`:
- `players`: names of whole-game player functions; `playerFiles` (a `*` is one folder) and `playerPattern` add the names found in files such as `test/scenarios/*/game.ts`. A player imported under another name (`a as b`) counts too.
- `roots` (`src`, `test`), `testSuffix` (`.test.ts`), `skip` (file endings left out, e.g. `golden.test.ts`).
- `allow`: `{ "file": count }`, the calls of players each other test file makes today. A file over its count, or not listed, fails; a file now under its count fails as stale (lower or remove the line). Run it as a check script, or import `testCost(config, root)` (the list of problems) into a test.

## Use it in 10 lines

```sh
node kit/check-runner/check-runner.ts --config check-runner.config.json --pr   # the check chain in lanes
```

## Critical operation adoption (optional)

An import check establishes structural use. It cannot establish that an action depends on that operation. For critical stock movement, cost calculation, card resolution or timing, `adoption.ts` supplies two test functions. Existing imports, check lanes and receipts are unchanged unless the acceptance test opts in. A decorative helper need not carry this evidence burden.

| Level | Evidence and boundary |
|---|---|
| Declared | An architectural obligation names a component and public export. |
| Installed | The normal trusted-source kit check validates the exact installed pin. |
| Imported | The existing Must use check finds the required production import. |
| Integrated | A fresh nominated action invokes the selected operation at the consumer adapter boundary. |
| Verified | Independent expected observations detect a valid semantic substitution, and the same visible manual bypass fails the required-call condition. This covers the nominated action only. |
| Value demonstrated | Separate reviewed consumer observations show reduced effort, duplication or defects. Passing the helper does not establish this level. |

### Reuse the existing acceptance definition

A critical row extends the `componentObservations` already bound by the [acceptance receipt](#optional-acceptance-receipt):

```json
{
  "id":"stock-movement", "component":"token-bag", "script":"test:critical",
  "behavior":"The move action uses the authoritative stock operation.", "consumerKind":"consumer",
  "adoption":{
    "export":"moveIds", "entry":"stock.ts", "owner":"src/engine/stock.ts",
    "operation":"move physical piece", "callPath":["moveAction","stockAdapter","moveIds"],
    "scenario":"SC-stock", "negativeControl":"manual-stock-move", "batch":"B1", "status":"required"
  }
}
```

Import this row into the test rather than authoring another inventory. These fields scope one obligation; the helper validates their presence but does not authenticate the public-function identity, module ownership, reachability, model of the game or authorizing person. Check public exports at the installed pin and have the reviewer inspect the actual action import/wiring. Keep existing noncritical component observation rows without `adoption`.

Call `await verifyAdoption(row, { actual, substitute, prepare, bypass, expected, validate })`:

- `actual` is the required public function, or the runtime operation returned by its public factory. For `verbHandler`, instrument the returned handler during engine resolution; constructing the handler is insufficient.
- `prepare(operation)` constructs fresh game state with the injected operation and returns the real production action. Wrappers are valid when they delegate to this boundary. Setup always uses the actual operation and is excluded from the action count; substitution begins only during the action. Await all asynchronous action work before returning observations.
- `expected` contains independently authored structured observations and is copied before setup. `validate(observation)` returns schema/validity problems; an empty array means a valid observation. Both schema validity and independent expected equality matter.
- `substitute` is a same-interface, noncrashing semantic change. It must be reached during the action and change a valid observed result. A discarded decoy call, invalid result or exception cannot pass this control.
- `bypass(operation)` constructs fresh state and returns an isolated manual implementation of the same action. It must reproduce the same valid visible result without calling the required operation. The report thereby demonstrates that visible correctness alone would miss this architectural bypass.

Use `adoptionCoverage(acceptanceDefinition, reports)` in that same test invocation and assert its returned problems are empty. It requires one passing, exactly scoped report for every critical row, rejects duplicate/unknown/stale-scope reports, and leaves non-opted definitions compatible. Reports come directly from the current `verifyAdoption` calls. It does not authenticate arbitrary serialized reports or prove execution from their presence. The existing receipt binds the command, tracked implementation, acceptance bytes, kit pin and retained output; the existing component-observation reporter can then match the command to the same row. Do not add another manual compliance table or recorder.

The helper returns `status: verified` only if the baseline is valid, matches expectations and calls the operation; the valid substitution is called and changes observations; and the isolated bypass is valid, visibly equivalent and calls the operation zero times. Every crash, invalid observation, surviving substitution, wrong bypass or unused action boundary returns `failed` with problems. Invalid obligation scope throws. Assert the result in your normal test runner; this module does not add an automatic command to every consumer gate.

### Public wrappers, sibling functions and narrow exceptions

A spy on an exported function binding does not necessarily observe another public function's internal lexical call to it. In particular, valid `hasStatic` or `staticModifiers` use does not require a spy on `staticsOf` to fire. Select the public operation required by the architecture, instrument the consumer adapter invoking it, and use observable differences. The kit integration examples in `tests/k901-adoption.integration.test.ts` exercise both alternatives, a delegated stock wrapper, actual engine card dispatch and timing. They import public modules only.

Existing export-scoped Must use waivers remain available. Prefer a specific export and record the affected operation, owner module, batch, reason and applicable pin or retirement condition in the existing architect-owned plan/waiver. A waiver for one export does not prove another obligation. Whole-component waivers retain their legacy meaning; this helper neither broadens them nor silently treats a required row as exempt. A required row must be satisfied or deliberately changed by its authorizing owner. Do not record an exemption as behavioral verification.

### Cost, migration and limits

Run the targeted acceptance test when its production adapter, selected public contract, expected semantics or relevant data changes. Each nominated obligation executes three fresh bounded actions, not an entire game or exhaustive mutation suite. Keep the mutation inside the test; never edit the consumer's locked kit to obtain it. No new package, external service, event collector or mandatory reporting cadence is needed.

One-time work is choosing a useful adapter seam, independent expectations and a valid bypass/substitution. Reuse existing fixtures, engine scenarios and receipt commands. The adapter remains a trusted test boundary: a deliberately misleading adapter can manufacture evidence, and no general reachability or semantic proof is claimed. Factory wiring, selected public metadata and the expectations need independent review. Retain the controls only where the architectural obligation justifies their recurring cost.

For data-driven cards, supplement identity scanning with behavior tests that rename IDs/names, vary effect magnitude, move an effect to another card, remove it, and swap the order of two steps. Equal display names may carry different data. The synthetic integration examples run those changes through an unchanged engine and show the renaming control detects an introduced identity branch. Existing card-harness clause mutations provide deeper printed-clause coverage. These fixtures demonstrate the method, not adoption or correctness in a real consumer.
