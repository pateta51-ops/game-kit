# traceability

Rule-citation gate. The game passes a `trace.config.json` (any subset of the options; `trace.config.example.json` shows the base ones) and runs `node kit/traceability/check-traceability.ts [--config path] [--strict] [--release] [--quiet] [--warn]`. Defaults are the first game's check. Test titles are read with a TypeScript parse (the game's `typescript` package): the first argument of an `it`, `test` or `describe` call, so a call inside a string or a comment, or on another object (`helper.it(`), holds no title.

## Rules for agents

**What it does:** A rule-citation gate: every rule id in the plan must be cited by a test title (and, by default, a comment), and test titles may cite only defined ids.

**You must:**
1. Install the game's `typescript` package (test titles are read with a TypeScript parse) and keep a `trace.config.json` in the repository root (copy `trace.config.example.json`).
2. Run `node kit/traceability/check-traceability.ts [--config path] [--strict] [--release] [--quiet] [--warn]` from the repository root in the game's check.
3. Set `families`/`idTail` (or the whole `idPattern`) to the plan's id shape; defaults are `\d{2,3}` tails.
4. Put the id in the title string of the first argument of an `it` or `test` call (`describe` titles count only with `countDescribe: true`); ids in comments, strings or `helper.it(` calls are not read.
5. Keep a title to at most `maxIdsPerTitle` ids (default 6; more counts for none), and do not write titles as template literals when `rejectTemplateTitles` is on.
6. List ids that are not due in the pending file named by `pending` (id to batch); `--release` fails while it is not empty.
7. Use `citeFiles` to require rule citations in comments for engine folders.

8. (K744) For [executable arbiter fixtures](rule-evidence.md), set `executableSuite`, configure rule discovery, and declare the intended inventory in `executableRuleIds` to catch partial discovery. Bind every case rule to a setup or action assertion. Have the arbiter validate each mapping and require a rejection control for rules that forbid an action.
9. (K831) If the catalogue distinguishes `SC-10` and `SC-10b`, set `scenarioSuffix: '[a-z]?'` and cite the full id in test titles. Set `scenarioDigits: '2,3'` for mixed two- and three-digit ids.
10. (K860) To require a passing asserting test for each scenario, compare the catalogue against a fresh [`card-harness` scenario run log](../card-harness/README.md#rules-for-agents). Clear that log before Vitest runs, and fail the game check for either nonempty result after a successful run. The existing CLI still checks titles statically.
11. (K898) Set `requirePendingOwners: true` and point `pendingOwnerTable` at the existing batch table (or reuse `phaseTable`). Keep `progress` and `phaseDone` accurate. A pending rule needs an exact, known future owner; a completed owner in the pending file is an overdue finding even when its rule has a title (an inline `pending: <owner>` only waits, never retires: the owner must exist, and a completed one makes the rule due). Retire the pending entry with executable evidence, or remove it and record a reviewed nonblank reason in `deferred`.
12. (K898) For scenario-specific executable obligations, set `executableScenarioTable` to the current scenario catalogue heading and its one-based rule column. Give executable cases the catalogue's exact scenario IDs and bind each expected rule to an assertion in that case. Use the existing catalogue as the source of these obligations. Keep expected fixtures independent of the adapter, which must execute the real game engine. See [migration and negative controls](rule-evidence.md#scenario-obligations-from-the-existing-catalogue).

- `compareScenarioRuns(catalogueIds: readonly string[], records: readonly { readonly ids: readonly string[] }[]): { missing: string[]; unknown: string[] }` is a pure function in `check-traceability.ts`. Pass all applicable IDs, for example from `extractScenarioIds(plan, cfg)`. `missing` keeps catalogue order and `unknown` is sorted. Repeated IDs are counted once.

**Common mistakes:**
- Citing an id in a `.skip`, `.todo` or `.fails` test: it counts for none unless `countSkipped` is set.
- A sub-letter id (`LVL-01a`) is read as its base id; with `strictIdEnd` it is not.
- Enabling an executable suite with a section or pattern that finds no rule IDs. Fix discovery, or set `allowEmptyExecutableReason` to a nonblank justification for an intentionally empty scope.
- Treating a passing title check, a saved report, or a case ID without a bound action assertion as gameplay evidence. The configured suite executes again on every CLI invocation.
- Keeping `unassigned` pending entries or pointing at archived/example tables in owner mode. The authoritative heading must resolve once outside fenced examples and HTML comments, and its owner rows must be nonempty and unique. Inline owner tokens are checked whole; `S09/removed` does not mean `S09`.
- Expecting a saved report to count: the executable suite runs again on every invocation and nothing reads an earlier report, so a stale one (older run, plan or suite) cannot satisfy an obligation.
- Assuming the report wording matches a game's old script: it differs.

| Option (default) | What it does |
|---|---|
| `families`, `idTail` (`\d{2,3}`) | An id is a family (a regexp piece), a dash and the tail. `\d{2}` for two digits; `[A-Z0-9]+(?:-[A-Z0-9]+)*` with family `[A-Z][A-Z0-9]*` for word suffixes and one digit (`KW-FAST`, `SET-7`). A sub-letter in a title (`LVL-01a`) always names its id. |
| `idsAtLineStart` (false) | Only the bold id that opens a list item, or the first cell of a table row, defines a rule. |
| `deferredPrefixes` ([]), `deferred` ({}) | Ids never required. |
| `extraRuleHeadings` ([]) | Headings outside the rules section whose ids are rules too. |
| `countDescribe` (false) | `describe` titles count. |
| `countSkipped` (false) | `.skip`, `.todo`, `.fails` titles count. |
| `hollowTitlePrefixes` ([]) | Titles starting with one of these count for none. |
| `maxIdsPerTitle` (6) | Titles with more ids count for none; 0 is no cap. |
| `requireComment` (true) | false: a test title alone covers an id. |
| `reportUnknown` (true) | false: an undefined id in a title is not a finding. |
| `scenarioPrefix` (`SC`), `scenarioDigits` (`3`) | `''` turns the scenario check off; digits is the `\d{…}` count (`2`, `1,`). |
| `scenarioSuffix` (`''`) | Regex fragment after the digits. With `scenarioDigits: '2,3'` and an empty suffix, a title naming `SC-10b` covers `SC-10` and the catalogue skips the `SC-10b` row. With `[a-z]?`, rows and titles distinguish the two ids. The id must end before a non-alphanumeric character or at the end of the title, so `SC-10beta` matches neither. |
| `scenarios` (`once`) | `once`: at most one title per scenario, missing ones are fine. `required`: at least one title each, unless its row (or a `pending: <phase>` line under its heading) waits for a phase not yet merged. |
| `pending` | The pending file (id to batch); `--release` fails while it is not empty. |
| `requirePendingOwners` (unset), `pendingOwnerTable` (falls back to `phaseTable`) | Opt in to mandatory readable pending/progress inputs and exact owners from the first column of a Markdown batch table. Unknown, blank, placeholder or completed owners fail. This applies in warning mode too. Inline rule/scenario owners must also exist. Batch IDs may contain internal `.`, `_` or `-`. Owner mode reads completions only from the progress file's operative text (HTML comments and code fences are ignored, as in the plan), the default `phaseDone` then captures the whole batch ID (`- Batch SR-6a merged` completes `SR-6a`), and with any `phaseDone` an ID followed by `-`, `.` or `_` plus an ID character is another ID (`- Batch SR6a-old merged` does not complete `SR6a`). A fence opener is indented at most 3 spaces; an unclosed comment or fence in the plan or progress file is a finding, not a silent truncation. |
| `executableScenarioTable` (unset) | With `executableSuite`, `{ "heading": "### 10.1 Scenarios", "rulesColumn": 2 }` requires each due row's scenario ID to have passing assertions bound to every rule in that row. First column: scenario ID; selected rule column: full discovered IDs separated by commas or whitespace. Unknown IDs, ranges, empty cells, duplicate rows, or a missing/ambiguous heading fail. Future scenario rows use `pending: <owner>` and require owner mode. |
| `phaseTable` (`''`), `progress`, `phaseDone`, `strictFromPhase` | Phase mode: a family is due once the phase listing it in the table under this heading (phase in column 1, families in column 3) matches `phaseDone` in the progress file; a rule line with `pending: <phase>` waits for that phase; a family in no row is a finding; strict once `strictFromPhase` is merged. |
| `strictIdEnd` (false) | true: nothing may follow the id, so `R-05a` does not name `R-05`. |
| `skipInsideSkippedDescribe` (false), `ignoreTemplateSubstitutions` (false) | Tests inside a `describe.skip`/`xdescribe` count for none; a title built with `${…}` or `+` counts for none (by default it counts as written, a `+` title by its first string). |
| `rejectTemplateTitles` (false) | K183: a test title written as a template literal with `${` counts for none and is reported as a hollow title (the id in it is not covered). |
| `citeFiles` (`[]`) | Folders: every non-test source file under them must cite at least one rule id of the plan in a comment, else one finding lists the files (fails in strict mode); the folders are read even when outside `sourceDirs`. |
| `testFilePattern` (`''`) | A regexp the file names under `testDirs` must match (`\.(test\|spec)\.tsx?$`); empty reads every `.ts(x)`. |
| `staleFails` (true) | false: a pending id the plan does not define is reported, not failed. |
| `rulePendingInlineOnly` (false) | Phase mode: a rule waits only by `pending: <phase>` on its own line in the rules section; bare `pending:` lines then count for scenario rows only. |
| `unlistedCountsDeferred` (false) | Phase mode: deferred ids also need their family in the phase table. |
| `idPattern` (`''`) | The whole id regexp, as the game's plan gives it; `families` and `idTail` are then not read. Its own `\b` decides what may stand before an id: after a dash yes (`X-SET-01` defines `SET-01`), after an underscore no. |
| `headingDot` (false) | true: only `## 3.` with the dot opens or closes a section. |
| `countsLine` (false) | Prints `counts: n rules defined; n in implemented families (…); n cited or pending; n of n scenarios tested or pending.` |
| `rejectedTitles` (false) | Prints the ids named only by titles that count for none, each with why (skip or todo, expected failure, too many ids). |
| `scenarioReport` (false) | The missing-scenario line gives the count and `(pending: <phase>, which is merged)` beside a row whose phase has merged. |

A game whose check must be strict passes `--strict` in its npm script.

Not covered:
- One game's own missing-family check read only the bold list ids of the rules section; with `unlistedCountsDeferred` the kit also reads table rows and `extraRuleHeadings`.
- One game defined scenario rows with any digit count but found them in titles with 2 or 3 digits; `scenarioDigits` is one count for both (`2,3`).
- Some games' own checks scan test files as text: an id in a fixture string or a title after `helper.it(` counts there and not here; a title after `` it.each`…` `` counts here and not there.
- The report wording differs from every game's.

## Use it in 10 lines

```ts
import { compareScenarioRuns, extractScenarioIds } from '../kit/traceability/check-traceability.ts'

const catalogue = extractScenarioIds('| SC-001 | Setup |\n| SC-002 | Resolve |')
const records = [{ ids: ['SC-001', 'SC-009'] }] // from readScenarioLog(log)
console.log(compareScenarioRuns(catalogue, records)) // { missing: ['SC-002'], unknown: ['SC-009'] }
```

```sh
node kit/traceability/check-traceability.ts --config trace.config.json   # test titles must cite rule ids
```

## Executable rules-arbiter fixtures

`runRuleAssertions(adapter, requiredRules, cases)` executes independent seeded cases against the game adapter. The arbiter supplies the fixture, actions, acceptance expectations, and evidence mappings. The game supplies `setup`, `act` and normalized `observe`. Use real engine actions and observe every field relevant to the rule.

- A string in `requiredRules` declares an action rule. Declare a setup-only rule as `{ id: 'SET-01', kind: 'setup' }`.
- In each case add an `evidence` array. Use `{ rule: 'PAY-01', kind: 'action', step: 0, assertion: 0 }` to bind the first check of the first action. For setup evidence use `{ rule: 'SET-01', kind: 'setup', assertion: 0 }` to bind the first initial-state assertion. Indices are zero-based.
- Set `requireRefusal: true` on an action requirement to require passing evidence after both an accepted action and an expected rejection. A rejection must leave observed state unchanged and emit no events.
- Every declared rule needs a binding in the case. A failed case invalidates the rules it declares, even if they have passing evidence elsewhere. Paths are own-property keys or numeric array indices. Operations are `equals`, `notEquals`, `exists`, `absent`, `atLeast` and `atMost`.

The [executable evidence guide](rule-evidence.md) shows the CLI configuration, a maintained engine adapter, and how to verify acceptance and atomic rejection. An enabled suite fails when discovery recognizes zero rules unless an explicit reason allows an empty scope. Use `executableRuleIds` to check for omitted IDs even when discovery recognizes some rules.

Owner validation and catalogue-bound scenarios are separate opt-ins. Existing configurations keep their prior pending and rule-only suite behavior. Owner mode makes a completed batch's retained pending entries fail; scenario binding prevents a different scenario's passing rule assertion from satisfying a missing catalogue row. Neither option establishes that the adapter or its expectations are correct; the rules arbiter reviews that boundary.

**Migration from the original draft:** Keep the case inputs and list of rule IDs. Add explicit bindings and classify setup-only rules. A case containing rule IDs and checks without bindings now fails. The citation gate continues to work with existing configurations.

Executable evidence establishes that the mapped checks ran and passed. The arbiter must independently validate that the fixtures, observations, assertions, and rejection controls substantively test the rule. Fixtures and checks must come from the rules rather than the implementation under test.
