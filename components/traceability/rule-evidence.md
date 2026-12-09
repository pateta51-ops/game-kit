# Executable rule evidence

The [token game arbiter suite](examples/arbiter.ts) uses the real engine to check that an affordable purchase debits two tokens and an unaffordable purchase is refused. The repository tests run this exact module directly and through the release gate.

Copy `trace.config.example.json` and set the discovery options for your build plan. For the token game, put `PAY-01` in the rules section and start with these settings.

```json
{
  "plan": "BUILD_PLAN.md",
  "ruleSection": 3,
  "families": ["PAY"],
  "executableRuleIds": ["PAY-01"],
  "executableSuite": "kit/traceability/examples/arbiter.ts"
}
```

Add a test title citing `PAY-01` and satisfy the existing citation settings, then run `node kit/traceability/check-traceability.ts --strict --release` from the game root. The configured module exports `{ adapter, cases, rules? }` as its default. `rules` classifies discovered IDs and can require a refusal control. By default each due rule needs passing action evidence.

Maintain `executableRuleIds` independently of discovery and include recognized deferred IDs. The gate compares this optional exact inventory with the plan before deferrals, so a partial match fails too. Zero recognized rules fails when the suite is configured. Set `allowEmptyExecutableReason` to a nonblank reason only for an intentionally empty inventory. Configured deferrals can leave zero due rules, and the gate reports both counts. Use nonblank rule prefixes in `deferredPrefixes` and give each ID in `deferred` a nonblank reason. The separate pending-file release check still applies.

The adapter's `setup(fixture, seed)` builds a fresh engine state per case. `act(state, action)` returns `{ accepted, state, events }`. Catch only the engine's illegal-action rejection. Let unexpected errors fail the case. `observe(state)` returns JSON containing relevant rule state, including the action queue, pending prompt and RNG when verifying rejection. A refusal that changes observed state or emits events fails even if its field assertion passes.

Each case names its rule IDs and maps them to executed checks. Use `{ rule: 'PAY-01', kind: 'action', step: 0, assertion: 0 }` for the first assertion on the first action. Use `{ rule: 'SET-01', kind: 'setup', assertion: 0 }` for a setup-only rule. If a rule requires both acceptance and refusal evidence, declare `{ id: 'PAY-01', kind: 'action', requireRefusal: true }`. Each required rule without passing evidence fails the release gate. Use `assertRuleCoverage(runRuleAssertions(adapter, requiredRules, cases))` for the direct API.

The arbiter owns the rule inventory, case inputs, expected outcomes and evidence bindings. Review those against the rule text. The runner verifies execution and outcomes against those bindings.

## Read the reports as separate evidence

| Condition | Source and meaning |
| --- | --- |
| Rule declared | The plan inventory and optional independent `executableRuleIds` agree. This does not imply an implementation. |
| Scenario assigned | The selected catalogue row assigns full rule IDs to an exact scenario ID; its existing owner/deferral record determines when it is due. |
| Test linked | Static title and comment counts provide navigation metadata. A linked test may still be tautological. |
| Test executed | The configured suite invokes `setup` and the declared actions in this command. `RuleReport.cases` identifies the executable case, its rules and current problems. |
| Required observations produced | Bound checks read paths from the adapter's current `observe`/event values; a missing required path fails. |
| Observations validated | The runner compares those values with the case's independently reviewed expected checks. Passing asserts only these bounded expectations. |
| Negative control detected | A required refusal and the integration controls below fail or pass as specified. This requires separate control evidence; citation counts do not establish it. |

The CLI prints static citations, pending-owner findings, the due rule inventory and (when configured) bound scenario results separately. For deeper diagnostics call the same `runRuleAssertions` API and inspect its current `RuleReport`; expected observations remain in each case's checks and actual observations come directly from the adapter. The report is a result of execution, not an alternative input accepted by the gate.

## Pending obligations with real owners

Pending entries describe future work. With `requirePendingOwners: true`, the gate reads the existing batch table and progress record and rejects an unknown or completed owner. It does not infer ownership from a rule's title or from the pending file itself. For a plan with a batch table under `### 11.1 Batches`, add:

```json
{
  "requirePendingOwners": true,
  "pendingOwnerTable": "### 11.1 Batches",
  "progress": "docs/PROGRESS.md",
  "phaseDone": "^- Batch ([A-Za-z0-9_-]+) merged"
}
```

The first table column names exact batch IDs, for example `SR6a` or `S09`; the ordinary Markdown header and delimiter row are required. If `phaseTable` already identifies this table, omit `pendingOwnerTable`. `phaseTable` additionally uses the third column's rule families to decide when they are due. A separate owner table only validates the owner lifecycle and does not introduce family deferrals. The arbiter still checks that each owner is substantively responsible for the assigned rule.

The pending file remains `{ "pending": { "PAY-01": "S09" } }`. A readable empty file is `{ "pending": {} }`. Missing or malformed pending/progress inputs fail in owner mode; a readable empty progress file means no batch has completed. Configure `phaseDone` to match the project's real completion records and capture the whole batch ID in group 1. Fenced examples and HTML comments cannot supply owners or pending directives, and duplicate live authoritative headings fail instead of choosing one silently. Inline directives must name the complete owner token: an invalid `S09/removed` cannot defer work to the known `S09` owner.

| Owner state | Required action |
| --- | --- |
| Known future batch | Keep the pending obligation until its evidence is implemented. |
| Completed batch | Remove the pending entry only after providing the required evidence; a retained entry fails even if a linked test title exists. |
| Explicitly deferred rule | Remove the pending entry and record a reviewed nonblank reason in the existing `deferred` map. A due executable scenario may not silently omit this rule. |
| Blank, `unassigned`, unknown or malformed owner | Correct the assignment using the authoritative batch table. |

Owner findings fail even with `--warn`. The existing `--release` rule still requires an empty pending map, including legitimate future entries. Without `requirePendingOwners`, legacy pending behavior is unchanged.

Keep delivery state in the project's existing batch/dependency records. A **future** obligation belongs to work not yet ready; **ready but not implemented** has satisfied dependencies but unfinished implementation; **implemented but not verified** has implementation recorded and missing or failing executable evidence; **verified** has reviewed expectations and passing current evidence; **overdue** retains a mandatory pending entry after its owner completes; **explicitly deferred** records its approved reason. This gate detects evidence/ownership failures and recognizes the configured deferrals. It does not infer readiness or implementation completion from a test title and does not create a second scheduler.

## Scenario obligations from the existing catalogue

The rule runner already rejects missing actions, missing observations and wrong expected results. By itself, rule coverage can be satisfied by a different case for the same rule. Set `executableScenarioTable` when the existing scenario catalogue requires particular cases:

```json
{
  "executableSuite": "tests/rules/arbiter.ts",
  "executableScenarioTable": {
    "heading": "### 10.1 Scenarios",
    "rulesColumn": 2
  }
}
```

This selects one live heading in the configured plan. Use the catalogue's current authoritative section, outside archived sections and fenced examples. The first column contains IDs in the configured `scenarioPrefix`, `scenarioDigits` and `scenarioSuffix` format. `rulesColumn` is one-based and at least 2. For the maintained token game, both acceptance and refusal belong to `PAY-01`:

| ID | Rules | Expected |
| --- | --- | --- |
| SC-001 | PAY-01 | A purchase from three tokens leaves one. |
| SC-002 | PAY-01 | A purchase from one token is refused without changes. |

Use case IDs `SC-001` and `SC-002` for these two fixtures, retain their `PAY-01` evidence bindings, and retain `requireRefusal: true` on the rule requirement. Every due row must have its own passing case and bindings for all its expected rules. Removing one case, renaming it, or moving its bindings to a different scenario fails even when every rule has passing evidence somewhere else.

The selected rule column contains full discovered IDs separated by commas or whitespace. Unresolved ranges, namespaces, prose and empty cells fail with a row-specific diagnostic. Normalize a richer catalogue's rule-reference column from its authoritative records before adopting this option; do not replace it with a manually maintained list copied from whichever cases happen to pass. `executableRuleIds` continues to check discovery independently, before deferrals.

A scenario row with `pending: S09` is future work only while `S09` is a known uncompleted owner. This requires `requirePendingOwners` and its authoritative table. When that owner completes, the scenario becomes due. Due scenarios cannot refer to pending or explicitly deferred rules. Export cases for the current due scope; the existing runner rejects evidence for rules outside its required inventory. A plan that records scenario ownership in another structure should derive these inline deferrals from that structure as part of its existing plan generation.

The CLI imports the suite and executes it for the current invocation. It does not accept a saved success report or an earlier scenario run as a replacement, so this integration needs no parallel timestamp manifest. The `card-harness` scenario log remains a separate integration with its own freshness requirements.

## Verify the adapter boundary

Keep the expected fixture and checks under rules-arbiter review and implement the adapter through the game's real setup/action APIs. Normalize observations from the resulting state and events. For an atomic refusal, include the relevant queues, prompt, RNG, counters and other mutable state; omitted state cannot be compared by a generic runner. Never synthesize an expected observation inside the adapter or derive expected values from the output being tested.

Verify the integration by running the actual gate command with these controls and checking its exit status:

| Control | Required result |
| --- | --- |
| Correct real-engine fixtures | Exit 0 with passing bound assertions for every due rule and scenario. |
| Leave a linked tautological test but remove the executable cases | Exit 1 for missing rule/scenario evidence. |
| Keep the case ID and bindings but remove the action steps | Exit 1 for invalid or absent bound action assertions. |
| Omit a required observed field | Exit 1 for the assertion on that field. |
| Change an action's observed result while preserving the expected fixture | Exit 1 for an assertion mismatch. |
| Rename a required scenario, swap cases for different rules, or omit one of two scenarios sharing a rule | Exit 1 for missing bound evidence for the catalogue row. |
| Keep an old success report but remove current cases | Exit 1; the current run must supply the evidence. |
| Mark a pending entry's owner completed | Exit 1 for the overdue obligation until evidence replaces the pending record or a reviewed explicit deferral applies. |

The synthetic tests in `scenario-evidence.test.ts` run these controls with the maintained engine adapter. A generic gate cannot authenticate a deliberately dishonest adapter or decide whether an arbitrary assertion captures the full rule. The game must preserve that review boundary, and should repeat the action/result controls against its own adapter.
